import { DatabaseSync } from 'node:sqlite';
import { resolveCanonicalClusterLabel } from '../db';
import {
  ApiError,
  expireStaleRequests,
  getRestaurantOrThrow,
  getUserOrThrow,
  recomputeRequestLifecycle,
} from './requestService';
import { allocateSharedDeliveryCosts } from '../utils/costAllocation';
import { evaluateGroupRouteFeasibility } from '../utils/geo';

export interface CartItemInput {
  itemId: string;
  quantity: number;
}

export interface StoredCartItem {
  id: string;
  name: string;
  price: number;
  quantity: number;
  isVeg: boolean;
  imageUrl: string;
  category: string;
  description: string;
}

export function getUserCarts(db: DatabaseSync, userId: string): Record<string, StoredCartItem[]> {
  getUserOrThrow(db, userId);
  const rows = db
    .prepare('SELECT restaurant_id, items_json FROM carts WHERE user_id = ?')
    .all(userId) as Array<{ restaurant_id: string; items_json: string }>;

  const result: Record<string, StoredCartItem[]> = {};
  for (const r of rows) {
    try {
      result[r.restaurant_id] = JSON.parse(r.items_json) as StoredCartItem[];
    } catch {
      result[r.restaurant_id] = [];
    }
  }
  return result;
}

export function saveUserCart(
  db: DatabaseSync,
  params: { userId: string; restaurantId: string; items: CartItemInput[] }
): StoredCartItem[] {
  const { userId, restaurantId, items } = params;
  getUserOrThrow(db, userId);
  getRestaurantOrThrow(db, restaurantId);

  if (!Array.isArray(items)) {
    throw new ApiError(400, 'Cart items must be an array.');
  }

  const menuRows = db
    .prepare('SELECT * FROM menu_items WHERE restaurant_id = ?')
    .all(restaurantId) as Array<{
    id: string;
    name: string;
    description: string;
    price: number;
    category: string;
    is_veg: number;
    image_url: string;
  }>;
  const menuById = new Map(menuRows.map((m) => [m.id, m]));

  const sanitized: StoredCartItem[] = [];
  for (const entry of items) {
    if (!entry || typeof entry.itemId !== 'string') continue;
    const qty = Math.floor(Number(entry.quantity));
    if (!Number.isFinite(qty) || qty <= 0) continue;
    const menu = menuById.get(entry.itemId);
    if (!menu) {
      throw new ApiError(400, `Menu item ${entry.itemId} does not belong to ${restaurantId}.`);
    }
    sanitized.push({
      id: menu.id,
      name: menu.name,
      price: menu.price,
      quantity: Math.min(20, qty),
      isVeg: menu.is_veg === 1,
      imageUrl: menu.image_url,
      category: menu.category,
      description: menu.description,
    });
  }

  const nowIso = new Date().toISOString();
  db.exec('BEGIN IMMEDIATE;');
  try {
    if (sanitized.length === 0) {
      db.prepare('DELETE FROM carts WHERE user_id = ? AND restaurant_id = ?').run(
        userId,
        restaurantId
      );
    } else {
      db.prepare(
        `INSERT INTO carts (user_id, restaurant_id, items_json, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(user_id, restaurant_id) DO UPDATE SET
           items_json = excluded.items_json,
           updated_at = excluded.updated_at`
      ).run(userId, restaurantId, JSON.stringify(sanitized), nowIso);
    }

    // Modifying a cart invalidates prior readiness confirmation for active shared requests of this restaurant
    const readyRows = db
      .prepare(
        `SELECT r.id
         FROM requests r
         JOIN participants p ON p.request_id = r.id
         WHERE p.user_id = ?
           AND p.status = 'joined'
           AND p.cart_ready = 1
           AND r.restaurant_id = ?
           AND r.status IN ('waiting', 'ready')`
      )
      .all(userId, restaurantId) as Array<{ id: string }>;

    if (readyRows.length > 0) {
      const clearReadyStmt = db.prepare(
        `UPDATE participants SET cart_ready = 0, cart_ready_at = NULL
         WHERE request_id = ? AND user_id = ? AND status = 'joined'`
      );
      for (const row of readyRows) {
        clearReadyStmt.run(row.id, userId);
        recomputeRequestLifecycle(db, row.id);
      }
    }

    db.exec('COMMIT;');
    return sanitized;
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

export function confirmOrder(
  db: DatabaseSync,
  params: {
    userId: string;
    restaurantId: string;
    isShared: boolean;
    sharedRequestId?: string;
    paymentMethod: 'UPI' | 'Card' | 'Cash on Delivery';
  }
) {
  const { userId, restaurantId, isShared, sharedRequestId, paymentMethod } = params;
  if (!['UPI', 'Card', 'Cash on Delivery'].includes(paymentMethod)) {
    throw new ApiError(400, 'Invalid payment method.');
  }

  db.exec('BEGIN IMMEDIATE;');
  try {
    expireStaleRequests(db, true);

    const user = getUserOrThrow(db, userId);
    const restaurant = getRestaurantOrThrow(db, restaurantId);

    const cartRow = db
      .prepare('SELECT items_json FROM carts WHERE user_id = ? AND restaurant_id = ?')
      .get(userId, restaurantId) as { items_json: string } | undefined;

    const cartItems = cartRow ? (JSON.parse(cartRow.items_json) as StoredCartItem[]) : [];
    if (cartItems.length === 0) {
      throw new ApiError(400, 'Your personal cart is empty. Add items before confirming.');
    }

    const foodSubtotal = cartItems.reduce(
      (sum, item) => sum + item.price * item.quantity,
      0
    );

    let deliveryFee = restaurant.individual_delivery_fee;
    let tripId: string | null = null;
    let participantCount = 1;
    let stops: Array<{
      id: string;
      label: string;
      areaLabel: string;
      isCurrentUser: boolean;
      completed: boolean;
      etaMinutes: number;
      coords: { x: number; y: number };
    }> = [
      {
        id: 'stop-solo',
        label: `Your Drop-off (${user.accommodation_cluster})`,
        areaLabel: user.accommodation_cluster,
        isCurrentUser: true,
        completed: false,
        etaMinutes: restaurant.delivery_time_min,
        coords: { x: user.coords_x, y: user.coords_y },
      },
    ];

    if (isShared) {
      if (!sharedRequestId) {
        throw new ApiError(400, 'sharedRequestId is required for shared orders.');
      }

      const req = db
        .prepare('SELECT * FROM requests WHERE id = ?')
        .get(sharedRequestId) as
        | {
            id: string;
            restaurant_id: string;
            status: string;
            lifecycle_stage: string;
            minimum_participants: number;
            maximum_participants: number;
            trip_id: string | null;
            expires_at: string;
          }
        | undefined;

      if (!req) {
        throw new ApiError(404, 'Shared delivery request not found.');
      }
      if (req.restaurant_id !== restaurantId) {
        throw new ApiError(400, 'Shared request does not match selected restaurant.');
      }
      if (req.status === 'expired' || Date.parse(req.expires_at) <= Date.now()) {
        throw new ApiError(409, 'Shared delivery window has expired. Use Solo Order Fallback.');
      }
      if (req.status === 'infeasible') {
        throw new ApiError(409, 'Route is infeasible for shared delivery.');
      }
      if (req.status === 'cancelled') {
        throw new ApiError(409, 'Shared delivery request was cancelled.');
      }
      if (
        req.status !== 'ready' ||
        (req.lifecycle_stage !== 'ALL_PARTICIPANTS_READY' &&
          req.lifecycle_stage !== 'INDIVIDUAL_CHECKOUT')
      ) {
        throw new ApiError(
          409,
          'All participants must confirm their separate orders before proceeding to individual billing.'
        );
      }

      const activeParts = db
        .prepare(
          `SELECT p.*, u.accommodation_cluster, u.location_id, u.trust_group,
                  u.approximate_latitude, u.approximate_longitude, u.coords_x, u.coords_y
           FROM participants p
           JOIN users u ON u.id = p.user_id
           WHERE p.request_id = ? AND p.status IN ('joined', 'confirmed')
           ORDER BY p.joined_at ASC`
        )
        .all(req.id) as Array<{
        id: string;
        user_id: string;
        status: string;
        cart_ready: number;
        solo_delivery_fee: number;
        route_detour_km: number;
        delivery_allocation: number;
        accommodation_cluster: string;
        location_id: string;
        trust_group: string;
        approximate_latitude: number;
        approximate_longitude: number;
        coords_x: number;
        coords_y: number;
      }>;

      if (activeParts.length < req.minimum_participants) {
        throw new ApiError(
          409,
          `Minimum ${req.minimum_participants} participants required before confirming.`
        );
      }

      if (!activeParts.every((p) => p.status === 'confirmed' || p.cart_ready === 1)) {
        throw new ApiError(
          409,
          'Some participants have not confirmed their separate carts yet.'
        );
      }

      const myPart = activeParts.find((p) => p.user_id === userId);
      if (!myPart) {
        throw new ApiError(403, 'You are not a participant in this shared request.');
      }
      if (myPart.status === 'confirmed') {
        throw new ApiError(409, 'You have already confirmed your separate order for this request.');
      }
      if (myPart.cart_ready !== 1) {
        throw new ApiError(409, 'Please click Confirm My Order before proceeding to billing.');
      }

      const feas = evaluateGroupRouteFeasibility(
        activeParts.map((p) => ({
          latitude: p.approximate_latitude,
          longitude: p.approximate_longitude,
          routeDetourKm: p.route_detour_km,
        })),
        req.maximum_participants
      );
      if (!feas.feasible) {
        throw new ApiError(422, feas.reason || 'Route is no longer feasible.');
      }

      const alloc = allocateSharedDeliveryCosts(
        restaurant.individual_delivery_fee,
        activeParts.map((p) => ({
          userId: p.user_id,
          soloDeliveryFee: p.solo_delivery_fee,
          routeDetourKm: p.route_detour_km,
        }))
      );
      if (!alloc.reconcilable) {
        throw new ApiError(422, alloc.reason || 'Delivery allocation could not be reconciled.');
      }

      const myAlloc = alloc.allocations.find((a) => a.userId === userId)!;
      deliveryFee = myAlloc.allocatedDeliveryFee;
      tripId = req.trip_id || `TRIP-${Math.floor(1000 + Math.random() * 8999)}`;
      participantCount = activeParts.length;

      const peerStops = activeParts
        .filter((p) => p.user_id !== userId)
        .map((p, idx) => ({
          id: `stop-${p.user_id}`,
          label: `Nearby Stop #${idx + 1} (${p.trust_group})`,
          areaLabel: resolveCanonicalClusterLabel(p.location_id, p.accommodation_cluster),
          isCurrentUser: false,
          completed: false,
          etaMinutes: 24 + idx * 5,
          coords: { x: p.coords_x, y: p.coords_y },
        }));

      const myStop = {
        id: `stop-${user.id}`,
        label: `Your Drop-off (${user.accommodation_cluster})`,
        areaLabel: user.accommodation_cluster,
        isCurrentUser: true,
        completed: false,
        etaMinutes: 24 + peerStops.length * 5,
        coords: { x: user.coords_x, y: user.coords_y },
      };

      stops = [...peerStops, myStop];

      const nowIso = new Date().toISOString();
      db.prepare(
        `UPDATE participants SET status = 'confirmed', confirmed_at = ?, delivery_allocation = ?
         WHERE request_id = ? AND user_id = ?`
      ).run(nowIso, deliveryFee, req.id, userId);

      if (!req.trip_id) {
        db.prepare(`UPDATE requests SET trip_id = ? WHERE id = ?`).run(tripId, req.id);
      }
      recomputeRequestLifecycle(db, req.id);
    }

    const soloFee = restaurant.individual_delivery_fee;
    const savings = isShared ? Math.max(0, soloFee - deliveryFee) : 0;
    const finalAmount = foodSubtotal + deliveryFee;
    const orderId = `ORD-${Math.floor(10000 + Math.random() * 89999)}`;
    const nowIso = new Date().toISOString();
    const paymentStatus =
      paymentMethod === 'Cash on Delivery' ? 'COD Pending (Demo)' : 'Paid (Demo)';

    db.prepare(
      `INSERT INTO orders (
        id, user_id, restaurant_id, request_id, is_shared, trip_id,
        items_json, food_subtotal, solo_delivery_fee, delivery_allocation,
        savings, final_amount, payment_method, payment_status, order_status,
        tracking_stage_index, stops_json, participant_count,
        delivery_partner_name, delivery_partner_phone_masked, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Confirmed', 0, ?, ?, ?, '+91 97••• ••208', ?)`
    ).run(
      orderId,
      userId,
      restaurant.id,
      isShared ? sharedRequestId ?? null : null,
      isShared ? 1 : 0,
      tripId,
      JSON.stringify(
        cartItems.map((c) => ({
          id: c.id,
          name: c.name,
          price: c.price,
          quantity: c.quantity,
          isVeg: c.isVeg,
        }))
      ),
      foodSubtotal,
      soloFee,
      deliveryFee,
      savings,
      finalAmount,
      paymentMethod,
      paymentStatus,
      JSON.stringify(stops),
      participantCount,
      isShared ? 'Rakesh Yadav' : 'Manoj Verma',
      nowIso
    );

    // Clear only THIS user's cart for this restaurant
    db.prepare('DELETE FROM carts WHERE user_id = ? AND restaurant_id = ?').run(
      userId,
      restaurantId
    );

    db.exec('COMMIT;');
    return formatOrderRow(
      db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as unknown as OrderDbRow,
      restaurant
    );
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

interface OrderDbRow {
  id: string;
  user_id: string;
  restaurant_id: string;
  request_id: string | null;
  is_shared: number;
  trip_id: string | null;
  items_json: string;
  food_subtotal: number;
  solo_delivery_fee: number;
  delivery_allocation: number;
  savings: number;
  final_amount: number;
  payment_method: 'UPI' | 'Card' | 'Cash on Delivery';
  payment_status: string;
  order_status: string;
  tracking_stage_index: number;
  stops_json: string;
  participant_count: number;
  delivery_partner_name: string;
  delivery_partner_phone_masked: string;
  created_at: string;
}

function formatOrderRow(
  row: OrderDbRow,
  restaurant: {
    name: string;
    area_name: string;
    coords_x: number;
    coords_y: number;
  }
) {
  return {
    id: row.id,
    userId: row.user_id,
    restaurantId: row.restaurant_id,
    restaurantName: restaurant.name,
    restaurantArea: restaurant.area_name,
    restaurantCoords: { x: restaurant.coords_x, y: restaurant.coords_y },
    isShared: row.is_shared === 1,
    sharedRequestId: row.request_id ?? undefined,
    tripId: row.trip_id ?? undefined,
    deliveryPartnerName: row.delivery_partner_name,
    deliveryPartnerPhoneMasked: row.delivery_partner_phone_masked,
    items: JSON.parse(row.items_json),
    foodSubtotal: row.food_subtotal,
    soloDeliveryFee: row.solo_delivery_fee,
    chargedDeliveryFee: row.delivery_allocation,
    savings: row.savings,
    totalAmount: row.final_amount,
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status,
    orderStatus: row.order_status,
    createdAt: new Date(row.created_at).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    }),
    trackingStageIndex: row.tracking_stage_index,
    stops: (
      JSON.parse(row.stops_json) as Array<{
        id: string;
        label: string;
        areaLabel: string;
        isCurrentUser: boolean;
        completed: boolean;
        etaMinutes: number;
        coords: { x: number; y: number };
      }>
    ).map((stop) =>
      stop.isCurrentUser
        ? stop
        : {
            ...stop,
            areaLabel: resolveCanonicalClusterLabel(null, stop.areaLabel),
          }
    ),
    participantCount: row.participant_count,
  };
}

export function listOrdersForUser(db: DatabaseSync, userId: string) {
  getUserOrThrow(db, userId);
  const rows = db
    .prepare(
      `SELECT o.*, r.name as r_name, r.area_name as r_area, r.coords_x as r_x, r.coords_y as r_y
       FROM orders o
       JOIN restaurants r ON r.id = o.restaurant_id
       WHERE o.user_id = ?
       ORDER BY o.created_at DESC`
    )
    .all(userId) as unknown as Array<
    OrderDbRow & { r_name: string; r_area: string; r_x: number; r_y: number }
  >;

  return rows.map((row) =>
    formatOrderRow(row, {
      name: row.r_name,
      area_name: row.r_area,
      coords_x: row.r_x,
      coords_y: row.r_y,
    })
  );
}

export function advanceOrderStage(db: DatabaseSync, orderId: string, userId: string) {
  getUserOrThrow(db, userId);

  const computeUpdatedStops = (
    rawStopsJson: string,
    isShared: boolean,
    nextStage: number
  ) => {
    const stops = JSON.parse(rawStopsJson) as Array<{
      id: string;
      label: string;
      areaLabel: string;
      isCurrentUser: boolean;
      completed: boolean;
      etaMinutes: number;
      coords: { x: number; y: number };
    }>;

    return stops.map((stop, idx) => {
      if (!isShared) {
        return nextStage >= 4 ? { ...stop, completed: true } : stop;
      }
      if (nextStage >= 6) return { ...stop, completed: true };
      if (nextStage === 5 && !stop.isCurrentUser && idx === 0) {
        return { ...stop, completed: true };
      }
      return stop;
    });
  };

  db.exec('BEGIN IMMEDIATE;');
  try {
    const row = db
      .prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?')
      .get(orderId, userId) as unknown as OrderDbRow | undefined;

    if (!row) {
      throw new ApiError(404, 'Order not found for current user.');
    }

    const maxStage = row.is_shared === 1 ? 6 : 4;
    const nextStage = Math.min(maxStage, row.tracking_stage_index + 1);
    const nextOrderStatus = nextStage >= maxStage ? 'Delivered' : 'In Transit';

    const updateStmt = db.prepare(
      `UPDATE orders SET tracking_stage_index = ?, stops_json = ?, order_status = ? WHERE id = ?`
    );

    if (row.is_shared === 1 && row.request_id) {
      // Advance trip stage across all separate orders belonging to the same coordinated shared trip
      const coOrders = db
        .prepare('SELECT * FROM orders WHERE request_id = ? AND is_shared = 1')
        .all(row.request_id) as unknown as OrderDbRow[];

      for (const co of coOrders) {
        const syncedStage = Math.max(co.tracking_stage_index, nextStage);
        const syncedStatus = syncedStage >= 6 ? 'Delivered' : 'In Transit';
        const updatedStops = computeUpdatedStops(co.stops_json, true, syncedStage);
        updateStmt.run(syncedStage, JSON.stringify(updatedStops), syncedStatus, co.id);
      }
    } else {
      const updatedStops = computeUpdatedStops(row.stops_json, false, nextStage);
      updateStmt.run(nextStage, JSON.stringify(updatedStops), nextOrderStatus, row.id);
    }

    const rest = getRestaurantOrThrow(db, row.restaurant_id);
    const updated = db
      .prepare('SELECT * FROM orders WHERE id = ?')
      .get(orderId) as unknown as OrderDbRow;

    db.exec('COMMIT;');
    return formatOrderRow(updated, rest);
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}
