import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { STUDENT_LOCATION_PRESETS, resolveCanonicalClusterLabel } from '../db';
import { allocateSharedDeliveryCosts, buildIllustrativeTiers } from '../utils/costAllocation';
import {
  estimateParticipantDetourKm,
  evaluateGroupRouteFeasibility,
  haversineKm,
} from '../utils/geo';

export class ApiError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

interface UserRow {
  id: string;
  name: string;
  initials: string;
  avatar_color: string;
  accommodation_cluster: string;
  accommodation_label: string;
  trust_group: string;
  approximate_latitude: number;
  approximate_longitude: number;
  coords_x: number;
  coords_y: number;
  location_id: string;
  default_preference: 'trusted_first' | 'nearby_all';
  share_approximate_area_only: number;
  hide_exact_flat_number: number;
  is_demo_persona: number;
  created_at: string;
}

interface RestaurantRow {
  id: string;
  name: string;
  cuisine: string;
  rating: number;
  rating_note: string;
  delivery_time_min: number;
  distance_km: number;
  individual_delivery_fee: number;
  banner_url: string;
  logo_text: string;
  logo_bg: string;
  price_for_two: string;
  area_name: string;
  latitude: number;
  longitude: number;
  coords_x: number;
  coords_y: number;
}

export type GroupLifecycleStage =
  | 'WAITING_FOR_PARTICIPANTS'
  | 'COLLECTING_CARTS'
  | 'AWAITING_CONFIRMATIONS'
  | 'ALL_PARTICIPANTS_READY'
  | 'INDIVIDUAL_CHECKOUT'
  | 'SHARED_TRIP_CONFIRMED';

interface RequestRow {
  id: string;
  creator_id: string;
  restaurant_id: string;
  status: 'waiting' | 'ready' | 'expired' | 'infeasible' | 'confirmed' | 'cancelled';
  matching_preference: 'trusted_first' | 'nearby_all';
  minimum_participants: number;
  maximum_participants: number;
  matching_window_minutes: 5 | 10;
  approximate_area: string;
  trip_id: string | null;
  infeasible_reason: string | null;
  lifecycle_stage: GroupLifecycleStage;
  created_at: string;
  expires_at: string;
  expired_at: string | null;
}

interface ParticipantRow {
  id: string;
  request_id: string;
  user_id: string;
  status: 'joined' | 'confirmed' | 'cancelled';
  cart_ready: number;
  cart_ready_at: string | null;
  solo_delivery_fee: number;
  route_detour_km: number;
  delivery_allocation: number;
  joined_at: string;
  confirmed_at: string | null;
}

/**
 * Recomputes authoritative request `status` and `lifecycle_stage` from SQLite participant rows.
 * Must be called inside an active transaction whenever participants join, leave, confirm readiness,
 * modify carts, or place final individual orders.
 */
export function recomputeRequestLifecycle(
  db: DatabaseSync,
  requestId: string
): { status: RequestRow['status']; lifecycleStage: GroupLifecycleStage } {
  const req = db
    .prepare('SELECT * FROM requests WHERE id = ?')
    .get(requestId) as unknown as RequestRow | undefined;
  if (!req) {
    throw new ApiError(404, 'Shared delivery request not found.');
  }

  if (req.status === 'expired' || req.status === 'cancelled' || req.status === 'infeasible') {
    return { status: req.status, lifecycleStage: req.lifecycle_stage };
  }

  const activeParts = db
    .prepare(
      `SELECT * FROM participants WHERE request_id = ? AND status IN ('joined', 'confirmed')`
    )
    .all(requestId) as unknown as ParticipantRow[];

  let nextStatus: RequestRow['status'] = 'waiting';
  let nextStage: GroupLifecycleStage = 'WAITING_FOR_PARTICIPANTS';

  if (activeParts.length === 0) {
    nextStatus = 'cancelled';
    nextStage = 'WAITING_FOR_PARTICIPANTS';
  } else if (activeParts.length < req.minimum_participants) {
    nextStatus = 'waiting';
    nextStage = 'WAITING_FOR_PARTICIPANTS';
  } else {
    const allConfirmedOrders = activeParts.every((p) => p.status === 'confirmed');
    const someConfirmedOrders = activeParts.some((p) => p.status === 'confirmed');
    const allReadyOrConfirmed = activeParts.every(
      (p) => p.status === 'confirmed' || p.cart_ready === 1
    );
    const someReadyOrConfirmed = activeParts.some(
      (p) => p.status === 'confirmed' || p.cart_ready === 1
    );

    if (allConfirmedOrders) {
      nextStatus = 'confirmed';
      nextStage = 'SHARED_TRIP_CONFIRMED';
    } else if (someConfirmedOrders && allReadyOrConfirmed) {
      nextStatus = 'ready';
      nextStage = 'INDIVIDUAL_CHECKOUT';
    } else if (allReadyOrConfirmed) {
      nextStatus = 'ready';
      nextStage = 'ALL_PARTICIPANTS_READY';
    } else if (someReadyOrConfirmed) {
      nextStatus = 'waiting';
      nextStage = 'AWAITING_CONFIRMATIONS';
    } else {
      nextStatus = 'waiting';
      nextStage = 'COLLECTING_CARTS';
    }
  }

  db.prepare(
    `UPDATE requests SET status = ?, lifecycle_stage = ?, infeasible_reason = NULL WHERE id = ?`
  ).run(nextStatus, nextStage, requestId);

  return { status: nextStatus, lifecycleStage: nextStage };
}

/**
 * Lazily expires any active ('waiting' or 'ready') requests whose expires_at timestamp has passed.
 * Must be safe to call either standalone or inside an open transaction.
 */
export function expireStaleRequests(db: DatabaseSync, inTransaction = false): number {
  const nowIso = new Date().toISOString();
  const run = () => {
    const stale = db
      .prepare(
        `SELECT id, minimum_participants, expires_at FROM requests
         WHERE status IN ('waiting', 'ready', 'infeasible') AND expires_at <= ?`
      )
      .all(nowIso) as Array<{
      id: string;
      minimum_participants: number;
      expires_at: string;
    }>;

    if (stale.length === 0) return 0;

    const countConfirmedStmt = db.prepare(
      `SELECT COUNT(*) as cnt FROM participants WHERE request_id = ? AND status = 'confirmed'`
    );
    const updateStatusStmt = db.prepare(
      `UPDATE requests SET status = ?, expired_at = ? WHERE id = ?`
    );

    for (const r of stale) {
      const { cnt } = countConfirmedStmt.get(r.id) as { cnt: number };
      const nextStatus = cnt >= r.minimum_participants ? 'confirmed' : 'expired';
      updateStatusStmt.run(
        nextStatus,
        nextStatus === 'expired' ? r.expires_at : null,
        r.id
      );
    }
    return stale.length;
  };

  if (inTransaction) {
    return run();
  }

  db.exec('BEGIN IMMEDIATE;');
  try {
    const count = run();
    db.exec('COMMIT;');
    return count;
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

export function getUserOrThrow(db: DatabaseSync, userId: string): UserRow {
  const user = db
    .prepare('SELECT * FROM users WHERE id = ?')
    .get(userId) as UserRow | undefined;
  if (!user) {
    throw new ApiError(400, `Unknown user identity: ${userId}`);
  }
  return user;
}

export function getRestaurantOrThrow(db: DatabaseSync, restaurantId: string): RestaurantRow {
  const restaurant = db
    .prepare('SELECT * FROM restaurants WHERE id = ?')
    .get(restaurantId) as RestaurantRow | undefined;
  if (!restaurant) {
    throw new ApiError(404, `Restaurant not found: ${restaurantId}`);
  }
  return restaurant;
}

function getTrustedPeerSet(db: DatabaseSync, userId: string): Set<string> {
  const links = db
    .prepare('SELECT peer_id FROM trusted_links WHERE user_id = ?')
    .all(userId) as Array<{ peer_id: string }>;
  return new Set(links.map((l) => l.peer_id));
}

export function hydrateRequestForViewer(
  db: DatabaseSync,
  req: RequestRow,
  viewer: UserRow
) {
  const restaurant = getRestaurantOrThrow(db, req.restaurant_id);
  const creator = getUserOrThrow(db, req.creator_id);
  const trustedSet = getTrustedPeerSet(db, viewer.id);

  const partRows = db
    .prepare(
      `SELECT p.*, u.name, u.initials, u.avatar_color, u.accommodation_cluster,
              u.accommodation_label, u.trust_group, u.location_id,
              u.approximate_latitude, u.approximate_longitude, u.coords_x, u.coords_y
       FROM participants p
       JOIN users u ON u.id = p.user_id
       WHERE p.request_id = ? AND p.status IN ('joined', 'confirmed')
       ORDER BY p.joined_at ASC`
    )
    .all(req.id) as unknown as Array<
    ParticipantRow & {
      name: string;
      initials: string;
      avatar_color: string;
      accommodation_cluster: string;
      accommodation_label: string;
      trust_group: string;
      location_id: string;
      approximate_latitude: number;
      approximate_longitude: number;
      coords_x: number;
      coords_y: number;
    }
  >;

  const remainingSeconds = Math.max(
    0,
    Math.floor((Date.parse(req.expires_at) - Date.now()) / 1000)
  );

  // Server-only geographic records used for Haversine & route feasibility (never returned on peer DTOs)
  const partGeoById = new Map(
    partRows.map((p) => [
      p.user_id,
      {
        latitude: p.approximate_latitude,
        longitude: p.approximate_longitude,
        routeDetourKm: p.route_detour_km,
      },
    ])
  );

  const participants = partRows.map((p) => {
    const isCurrentUser = p.user_id === viewer.id;
    const isTrustedCircle =
      isCurrentUser ||
      trustedSet.has(p.user_id) ||
      p.accommodation_cluster === viewer.accommodation_cluster;
    const distanceFromUserKm = isCurrentUser
      ? 0
      : haversineKm(
          {
            latitude: viewer.approximate_latitude,
            longitude: viewer.approximate_longitude,
          },
          {
            latitude: p.approximate_latitude,
            longitude: p.approximate_longitude,
          }
        );

    return {
      id: p.user_id,
      participantRowId: p.id,
      name: p.name,
      initials: p.initials,
      avatarColor: p.avatar_color,
      trustGroup: p.trust_group,
      isTrustedCircle,
      accommodationLabel: p.accommodation_label,
      approximateZone: isCurrentUser
        ? p.accommodation_cluster
        : resolveCanonicalClusterLabel(p.location_id, p.accommodation_cluster),
      distanceFromUserKm,
      routeDetourKm: p.route_detour_km,
      soloDeliveryFee: p.solo_delivery_fee,
      coords: { x: p.coords_x, y: p.coords_y },
      hasConfirmed: p.status === 'confirmed',
      cartReady: p.status === 'confirmed' || p.cart_ready === 1,
      cartReadyAt: p.cart_ready_at ?? undefined,
      paymentStatus: p.status === 'confirmed' ? 'Paid (Demo)' : 'Pending',
      isCurrentUser,
    };
  });

  const viewerParticipant = participants.find((p) => p.isCurrentUser);
  const nonViewerPeers = participants.filter((p) => !p.isCurrentUser);

  const avgDistanceKm =
    nonViewerPeers.length > 0
      ? Number(
          (
            nonViewerPeers.reduce((s, p) => s + p.distanceFromUserKm, 0) /
            nonViewerPeers.length
          ).toFixed(2)
        )
      : 0;

  const hasTrustedPeer = nonViewerPeers.some((p) => p.isTrustedCircle);

  // Projected route feasibility & cost allocation from viewer's perspective
  const viewerDetourKm = estimateParticipantDetourKm(
    { latitude: restaurant.latitude, longitude: restaurant.longitude },
    {
      latitude: viewer.approximate_latitude,
      longitude: viewer.approximate_longitude,
    },
    {
      latitude: creator.approximate_latitude,
      longitude: creator.approximate_longitude,
    }
  );

  const candidateGeo = viewerParticipant
    ? Array.from(partGeoById.values())
    : [
        ...Array.from(partGeoById.values()),
        {
          latitude: viewer.approximate_latitude,
          longitude: viewer.approximate_longitude,
          routeDetourKm: viewerDetourKm,
        },
      ];

  const groupFeasibility = evaluateGroupRouteFeasibility(
    candidateGeo,
    req.maximum_participants
  );

  const projectedInputs = viewerParticipant
    ? participants.map((p) => ({
        userId: p.id,
        soloDeliveryFee: p.soloDeliveryFee,
        routeDetourKm: p.routeDetourKm,
      }))
    : [
        ...participants.map((p) => ({
          userId: p.id,
          soloDeliveryFee: p.soloDeliveryFee,
          routeDetourKm: p.routeDetourKm,
        })),
        {
          userId: viewer.id,
          soloDeliveryFee: restaurant.individual_delivery_fee,
          routeDetourKm: viewerDetourKm,
        },
      ];

  const allocationResult = allocateSharedDeliveryCosts(
    restaurant.individual_delivery_fee,
    projectedInputs
  );

  // Compatibility checks from viewer's perspective (identical to joinSharedRequest)
  let compatible = true;
  let incompatibilityReason: string | undefined;

  if (req.status === 'expired' || remainingSeconds <= 0) {
    compatible = false;
    incompatibilityReason = 'Request window expired.';
  } else if (req.status === 'cancelled' || req.status === 'confirmed' || req.status === 'infeasible') {
    compatible = false;
    incompatibilityReason = req.infeasible_reason || `Request is ${req.status}.`;
  } else if (!viewerParticipant && participants.length >= req.maximum_participants) {
    compatible = false;
    incompatibilityReason = `Group is already full (${req.maximum_participants}/${req.maximum_participants} students).`;
  } else if (!groupFeasibility.feasible) {
    compatible = false;
    incompatibilityReason =
      groupFeasibility.reason ||
      'Destinations cannot be combined into an efficient delivery trip.';
  } else if (!allocationResult.reconcilable) {
    compatible = false;
    incompatibilityReason = allocationResult.reason;
  }

  const viewerAlloc = allocationResult.allocations.find(
    (a) => a.userId === viewer.id
  );
  const userSoloCost = viewerAlloc?.soloDeliveryFee ?? restaurant.individual_delivery_fee;
  const userAllocatedCost = viewerAlloc?.allocatedDeliveryFee ?? userSoloCost;
  const userEstimatedSaving = viewerAlloc?.estimatedSaving ?? 0;
  const effectiveCount = projectedInputs.length;

  const participantById = new Map(participants.map((p) => [p.id, p]));
  const breakdown = allocationResult.allocations.map((a) => {
    const part = participantById.get(a.userId);
    const isMe = a.userId === viewer.id;
    return {
      participantId: a.userId,
      name: isMe ? viewer.name : part?.name ?? a.userId,
      isCurrentUser: isMe,
      trustGroup: isMe ? viewer.trust_group : part?.trustGroup ?? 'Nearby Student Community',
      isTrustedCircle: isMe ? true : Boolean(part?.isTrustedCircle),
      routeDetourKm: isMe ? viewerParticipant?.routeDetourKm ?? viewerDetourKm : part?.routeDetourKm ?? 0.3,
      soloDeliveryFee: a.soloDeliveryFee,
      allocatedDeliveryFee: a.allocatedDeliveryFee,
      estimatedSaving: a.estimatedSaving,
    };
  });

  const tiers = buildIllustrativeTiers(
    userSoloCost,
    effectiveCount,
    userAllocatedCost,
    userEstimatedSaving
  );

  return {
    id: req.id,
    restaurantId: req.restaurant_id,
    creatorId: req.creator_id,
    creatorName: creator.name,
    matchingWindowMinutes: req.matching_window_minutes,
    matchingPreference: req.matching_preference,
    status: req.status,
    lifecycleStage: req.lifecycle_stage ?? 'WAITING_FOR_PARTICIPANTS',
    createdAt: req.created_at,
    expiresAt: req.expires_at,
    expiredAt: req.expired_at ?? (req.status === 'expired' ? req.expires_at : undefined),
    remainingSeconds,
    minParticipants: req.minimum_participants,
    maxParticipants: req.maximum_participants,
    approximateArea: resolveCanonicalClusterLabel(creator.location_id, req.approximate_area),
    tripId: req.trip_id ?? undefined,
    infeasibleReason: req.infeasible_reason ?? undefined,
    isUserInvolved: Boolean(viewerParticipant),
    hasUserConfirmed: Boolean(viewerParticipant?.hasConfirmed),
    hasUserCartReady: Boolean(viewerParticipant?.cartReady),
    participants,
    compatible,
    incompatibilityReason,
    hasTrustedPeer,
    distanceKm: avgDistanceKm,
    feasibility: {
      feasible: groupFeasibility.feasible && req.status !== 'infeasible',
      reason: req.infeasible_reason ?? groupFeasibility.reason,
      maxSpreadKm: groupFeasibility.maxSpreadKm,
      maxDetourKm: groupFeasibility.maxDetourKm,
    },
    costAllocation: {
      ...allocationResult,
      soloDeliveryCost: userSoloCost,
      userAllocatedCost,
      userEstimatedSaving,
      participantCount: effectiveCount,
      breakdown,
      tiers,
    },
  };
}

export function listActiveRequests(
  db: DatabaseSync,
  viewerId: string,
  options: { restaurantId?: string; preference?: 'trusted_first' | 'nearby_all' } = {}
) {
  expireStaleRequests(db);
  const viewer = getUserOrThrow(db, viewerId);

  const rows = db
    .prepare(
      `SELECT * FROM requests
       WHERE status IN ('waiting', 'ready', 'infeasible', 'expired')
       ORDER BY created_at DESC`
    )
    .all() as unknown as RequestRow[];

  const hydratedById = new Map<string, ReturnType<typeof hydrateRequestForViewer>>();
  for (const r of rows) {
    if (!hydratedById.has(r.id)) {
      hydratedById.set(r.id, hydrateRequestForViewer(db, r, viewer));
    }
  }

  const pref = options.preference ?? viewer.default_preference ?? 'trusted_first';
  const prepared = Array.from(hydratedById.values()).map((item) => {
    if (
      options.restaurantId &&
      item.restaurantId !== options.restaurantId
    ) {
      return {
        ...item,
        compatible: false,
        incompatibilityReason: 'Different restaurant — cannot combine orders.',
      };
    }
    return item;
  });

  const active = prepared
    .filter((item) => item.status !== 'expired' && item.remainingSeconds > 0)
    .sort((a, b) => {
      if (a.compatible !== b.compatible) return a.compatible ? -1 : 1;
      if (pref === 'trusted_first' && a.hasTrustedPeer !== b.hasTrustedPeer) {
        return a.hasTrustedPeer ? -1 : 1;
      }
      if (a.distanceKm !== b.distanceKm) return a.distanceKm - b.distanceKm;
      const createdDiff = b.createdAt.localeCompare(a.createdAt);
      if (createdDiff !== 0) return createdDiff;
      return b.id.localeCompare(a.id);
    });

  const expired = prepared
    .filter((item) => item.status === 'expired' || item.remainingSeconds <= 0)
    .sort((a, b) => {
      const aExpMs = Date.parse(a.expiredAt ?? a.expiresAt ?? a.createdAt) || 0;
      const bExpMs = Date.parse(b.expiredAt ?? b.expiresAt ?? b.createdAt) || 0;
      if (bExpMs !== aExpMs) return bExpMs - aExpMs;
      const createdDiff = b.createdAt.localeCompare(a.createdAt);
      if (createdDiff !== 0) return createdDiff;
      return b.id.localeCompare(a.id);
    });

  return expired.length > 0 ? [...active, expired[0]] : active;
}

export function listUserRequests(db: DatabaseSync, userId: string) {
  expireStaleRequests(db);
  const viewer = getUserOrThrow(db, userId);

  const rows = db
    .prepare(
      `SELECT DISTINCT r.*
       FROM requests r
       LEFT JOIN participants p ON p.request_id = r.id
       WHERE r.creator_id = ? OR (p.user_id = ? AND p.status IN ('joined', 'confirmed'))
       ORDER BY r.created_at DESC`
    )
    .all(userId, userId) as unknown as RequestRow[];

  return rows.map((r) => hydrateRequestForViewer(db, r, viewer));
}

export function getRequestById(
  db: DatabaseSync,
  requestId: string,
  viewerId: string
) {
  expireStaleRequests(db);
  const viewer = getUserOrThrow(db, viewerId);
  const row = db
    .prepare('SELECT * FROM requests WHERE id = ?')
    .get(requestId) as unknown as RequestRow | undefined;
  if (!row) {
    throw new ApiError(404, 'Shared delivery request not found.');
  }
  return hydrateRequestForViewer(db, row, viewer);
}

export function createSharedRequest(
  db: DatabaseSync,
  params: {
    userId: string;
    restaurantId: string;
    matchingWindowMinutes: number;
    matchingPreference: 'trusted_first' | 'nearby_all';
  }
) {
  const { userId, restaurantId, matchingWindowMinutes, matchingPreference } = params;
  if (matchingWindowMinutes !== 5 && matchingWindowMinutes !== 10) {
    throw new ApiError(400, 'matchingWindowMinutes must be 5 or 10.');
  }
  if (matchingPreference !== 'trusted_first' && matchingPreference !== 'nearby_all') {
    throw new ApiError(400, 'matchingPreference must be trusted_first or nearby_all.');
  }

  db.exec('BEGIN IMMEDIATE;');
  try {
    expireStaleRequests(db, true);
    const creator = getUserOrThrow(db, userId);
    const restaurant = getRestaurantOrThrow(db, restaurantId);

    if (
      !Number.isFinite(creator.approximate_latitude) ||
      !Number.isFinite(creator.approximate_longitude) ||
      !Number.isFinite(restaurant.latitude) ||
      !Number.isFinite(restaurant.longitude)
    ) {
      throw new ApiError(400, 'Invalid geographic coordinates for user or restaurant.');
    }

    const nowMs = Date.now();
    const createdAt = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + matchingWindowMinutes * 60 * 1000).toISOString();
    const suffix = crypto.randomUUID().slice(0, 6);
    const reqId = `req-${nowMs.toString(36)}-${suffix}`;
    const partId = `part-${nowMs.toString(36)}-${suffix}`;
    const tripId = `TRIP-${crypto.randomInt(1000, 9999)}`;

    const detour = estimateParticipantDetourKm(
      { latitude: restaurant.latitude, longitude: restaurant.longitude },
      {
        latitude: creator.approximate_latitude,
        longitude: creator.approximate_longitude,
      },
      {
        latitude: creator.approximate_latitude,
        longitude: creator.approximate_longitude,
      }
    );

    db.prepare(
      `INSERT INTO requests (
        id, creator_id, restaurant_id, status, matching_preference,
        minimum_participants, maximum_participants, matching_window_minutes,
        approximate_area, trip_id, infeasible_reason, lifecycle_stage, created_at, expires_at
      ) VALUES (?, ?, ?, 'waiting', ?, 2, 4, ?, ?, ?, NULL, 'WAITING_FOR_PARTICIPANTS', ?, ?)`
    ).run(
      reqId,
      creator.id,
      restaurant.id,
      matchingPreference,
      matchingWindowMinutes,
      resolveCanonicalClusterLabel(creator.location_id, creator.accommodation_cluster),
      tripId,
      createdAt,
      expiresAt
    );

    db.prepare(
      `INSERT INTO participants (
        id, request_id, user_id, status, cart_ready, cart_ready_at, solo_delivery_fee,
        route_detour_km, delivery_allocation, joined_at, confirmed_at
      ) VALUES (?, ?, ?, 'joined', 0, NULL, ?, ?, ?, ?, NULL)`
    ).run(
      partId,
      reqId,
      creator.id,
      restaurant.individual_delivery_fee,
      detour,
      restaurant.individual_delivery_fee,
      createdAt
    );

    const insertedRow = db
      .prepare('SELECT * FROM requests WHERE id = ?')
      .get(reqId) as unknown as RequestRow | undefined;
    if (!insertedRow) {
      throw new ApiError(500, 'Failed to persist created shared request.');
    }

    const hydrated = hydrateRequestForViewer(db, insertedRow, creator);
    db.exec('COMMIT;');
    return hydrated;
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

export function joinSharedRequest(
  db: DatabaseSync,
  params: { requestId: string; userId: string }
) {
  const { requestId, userId } = params;

  db.exec('BEGIN IMMEDIATE;');
  try {
    expireStaleRequests(db, true);

    const joiner = getUserOrThrow(db, userId);
    const req = db
      .prepare('SELECT * FROM requests WHERE id = ?')
      .get(requestId) as unknown as RequestRow | undefined;

    if (!req) {
      throw new ApiError(404, 'Shared delivery request not found.');
    }

    if (req.status === 'expired' || Date.parse(req.expires_at) <= Date.now()) {
      db.prepare(
        `UPDATE requests SET status = 'expired', expired_at = COALESCE(expired_at, expires_at) WHERE id = ?`
      ).run(req.id);
      throw new ApiError(409, 'This shared delivery request has expired.');
    }
    if (req.status === 'cancelled') {
      throw new ApiError(409, 'This shared delivery request was cancelled.');
    }
    if (req.status === 'infeasible') {
      throw new ApiError(409, req.infeasible_reason || 'This route is marked infeasible.');
    }
    if (req.status === 'confirmed' || req.lifecycle_stage === 'SHARED_TRIP_CONFIRMED') {
      throw new ApiError(409, 'This shared delivery group has already confirmed its trip.');
    }
    if (req.lifecycle_stage === 'INDIVIDUAL_CHECKOUT') {
      throw new ApiError(
        409,
        'Individual checkout has already started for this shared trip.'
      );
    }

    const restaurant = getRestaurantOrThrow(db, req.restaurant_id);
    const creator = getUserOrThrow(db, req.creator_id);

    const existingParts = db
      .prepare(
        `SELECT p.*, u.approximate_latitude, u.approximate_longitude
         FROM participants p
         JOIN users u ON u.id = p.user_id
         WHERE p.request_id = ? AND p.status IN ('joined', 'confirmed')`
      )
      .all(req.id) as unknown as Array<
      ParticipantRow & { approximate_latitude: number; approximate_longitude: number }
    >;

    if (existingParts.some((p) => p.user_id === joiner.id)) {
      throw new ApiError(409, 'You have already joined this shared delivery request.');
    }

    if (existingParts.length >= req.maximum_participants) {
      throw new ApiError(
        409,
        `This shared delivery group is already full (${req.maximum_participants}/${req.maximum_participants} participants).`
      );
    }

    const joinerDetour = estimateParticipantDetourKm(
      { latitude: restaurant.latitude, longitude: restaurant.longitude },
      {
        latitude: joiner.approximate_latitude,
        longitude: joiner.approximate_longitude,
      },
      {
        latitude: creator.approximate_latitude,
        longitude: creator.approximate_longitude,
      }
    );

    const candidateGeo = [
      ...existingParts.map((p) => ({
        latitude: p.approximate_latitude,
        longitude: p.approximate_longitude,
        routeDetourKm: p.route_detour_km,
      })),
      {
        latitude: joiner.approximate_latitude,
        longitude: joiner.approximate_longitude,
        routeDetourKm: joinerDetour,
      },
    ];

    const feasibility = evaluateGroupRouteFeasibility(
      candidateGeo,
      req.maximum_participants
    );
    if (!feasibility.feasible) {
      throw new ApiError(
        422,
        feasibility.reason ||
          'These destinations cannot be combined into an efficient delivery trip.'
      );
    }

    const allocationInputs = [
      ...existingParts.map((p) => ({
        userId: p.user_id,
        soloDeliveryFee: p.solo_delivery_fee,
        routeDetourKm: p.route_detour_km,
      })),
      {
        userId: joiner.id,
        soloDeliveryFee: restaurant.individual_delivery_fee,
        routeDetourKm: joinerDetour,
      },
    ];

    const allocation = allocateSharedDeliveryCosts(
      restaurant.individual_delivery_fee,
      allocationInputs
    );
    if (!allocation.reconcilable) {
      throw new ApiError(
        422,
        allocation.reason ||
          'Pooled delivery cost cannot be reconciled within solo delivery caps.'
      );
    }

    const nowIso = new Date().toISOString();
    const partId = `part-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const joinerShare = allocation.allocations.find((a) => a.userId === joiner.id)!;

    db.prepare(
      `INSERT INTO participants (
        id, request_id, user_id, status, cart_ready, cart_ready_at, solo_delivery_fee,
        route_detour_km, delivery_allocation, joined_at, confirmed_at
      ) VALUES (?, ?, ?, 'joined', 0, NULL, ?, ?, ?, ?, NULL)`
    ).run(
      partId,
      req.id,
      joiner.id,
      restaurant.individual_delivery_fee,
      joinerDetour,
      joinerShare.allocatedDeliveryFee,
      nowIso
    );

    // Recalculate allocations for all existing participants in the same transaction
    const updateAllocStmt = db.prepare(
      `UPDATE participants SET delivery_allocation = ? WHERE request_id = ? AND user_id = ?`
    );
    for (const row of allocation.allocations) {
      updateAllocStmt.run(row.allocatedDeliveryFee, req.id, row.userId);
    }

    recomputeRequestLifecycle(db, req.id);

    db.exec('COMMIT;');
    return getRequestById(db, req.id, joiner.id);
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

export function leaveSharedRequest(
  db: DatabaseSync,
  params: { requestId: string; userId: string }
) {
  const { requestId, userId } = params;

  db.exec('BEGIN IMMEDIATE;');
  try {
    expireStaleRequests(db, true);
    getUserOrThrow(db, userId);

    const req = db
      .prepare('SELECT * FROM requests WHERE id = ?')
      .get(requestId) as unknown as RequestRow | undefined;
    if (!req) {
      throw new ApiError(404, 'Shared delivery request not found.');
    }

    const participant = db
      .prepare(
        `SELECT * FROM participants WHERE request_id = ? AND user_id = ? AND status IN ('joined', 'confirmed')`
      )
      .get(req.id, userId) as unknown as ParticipantRow | undefined;

    if (!participant) {
      throw new ApiError(404, 'You are not an active participant in this request.');
    }

    if (participant.status === 'confirmed') {
      throw new ApiError(
        409,
        'Your separate order is already confirmed and cannot be removed from the trip.'
      );
    }

    db.prepare(`DELETE FROM participants WHERE request_id = ? AND user_id = ?`).run(
      req.id,
      userId
    );

    const remaining = db
      .prepare(
        `SELECT * FROM participants WHERE request_id = ? AND status IN ('joined', 'confirmed') ORDER BY joined_at ASC`
      )
      .all(req.id) as unknown as ParticipantRow[];

    if (remaining.length === 0) {
      const terminalStatus = req.status === 'expired' ? 'expired' : 'cancelled';
      db.prepare(
        `UPDATE requests SET status = ?, lifecycle_stage = 'WAITING_FOR_PARTICIPANTS' WHERE id = ?`
      ).run(terminalStatus, req.id);
    } else {
      const restaurant = getRestaurantOrThrow(db, req.restaurant_id);
      const allocation = allocateSharedDeliveryCosts(
        restaurant.individual_delivery_fee,
        remaining.map((p) => ({
          userId: p.user_id,
          soloDeliveryFee: p.solo_delivery_fee,
          routeDetourKm: p.route_detour_km,
        }))
      );

      if (!allocation.reconcilable) {
        db.prepare(
          `UPDATE requests SET status = 'infeasible', infeasible_reason = ? WHERE id = ?`
        ).run(allocation.reason || 'Unable to reconcile remaining delivery fees.', req.id);
      } else {
        const updateAllocStmt = db.prepare(
          `UPDATE participants SET delivery_allocation = ? WHERE request_id = ? AND user_id = ?`
        );
        for (const row of allocation.allocations) {
          updateAllocStmt.run(row.allocatedDeliveryFee, req.id, row.userId);
        }

        recomputeRequestLifecycle(db, req.id);
      }
    }

    db.exec('COMMIT;');
    return getRequestById(db, req.id, userId);
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

export function confirmParticipantReady(
  db: DatabaseSync,
  params: { requestId: string; userId: string }
) {
  const { requestId, userId } = params;

  db.exec('BEGIN IMMEDIATE;');
  try {
    expireStaleRequests(db, true);
    getUserOrThrow(db, userId);

    const req = db
      .prepare('SELECT * FROM requests WHERE id = ?')
      .get(requestId) as unknown as RequestRow | undefined;
    if (!req) {
      throw new ApiError(404, 'Shared delivery request not found.');
    }

    if (req.status === 'expired' || Date.parse(req.expires_at) <= Date.now()) {
      db.prepare(
        `UPDATE requests SET status = 'expired', expired_at = COALESCE(expired_at, expires_at) WHERE id = ?`
      ).run(req.id);
      throw new ApiError(409, 'This shared delivery request has expired.');
    }
    if (req.status === 'cancelled') {
      throw new ApiError(409, 'This shared delivery request was cancelled.');
    }
    if (req.status === 'infeasible') {
      throw new ApiError(409, req.infeasible_reason || 'This route is infeasible.');
    }
    if (req.status === 'confirmed' || req.lifecycle_stage === 'SHARED_TRIP_CONFIRMED') {
      throw new ApiError(409, 'This shared trip is already confirmed.');
    }

    const participant = db
      .prepare(
        `SELECT * FROM participants WHERE request_id = ? AND user_id = ? AND status IN ('joined', 'confirmed')`
      )
      .get(req.id, userId) as unknown as ParticipantRow | undefined;

    if (!participant) {
      throw new ApiError(403, 'You are not an active participant in this request.');
    }
    if (participant.status === 'confirmed') {
      throw new ApiError(409, 'Your separate order is already placed.');
    }
    if (participant.cart_ready === 1) {
      throw new ApiError(409, 'You have already confirmed your order readiness.');
    }

    // Verify user has a non-empty cart for this restaurant in SQLite
    const cartRow = db
      .prepare('SELECT items_json FROM carts WHERE user_id = ? AND restaurant_id = ?')
      .get(userId, req.restaurant_id) as { items_json: string } | undefined;
    const cartItems = cartRow ? (JSON.parse(cartRow.items_json) as unknown[]) : [];
    if (!Array.isArray(cartItems) || cartItems.length === 0) {
      throw new ApiError(
        400,
        'Add at least 1 item to your separate cart before confirming.'
      );
    }

    const nowIso = new Date().toISOString();
    db.prepare(
      `UPDATE participants SET cart_ready = 1, cart_ready_at = ?
       WHERE request_id = ? AND user_id = ?`
    ).run(nowIso, req.id, userId);

    recomputeRequestLifecycle(db, req.id);

    db.exec('COMMIT;');
    return getRequestById(db, req.id, userId);
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

export function triggerDemoExpire(db: DatabaseSync, requestId: string, viewerId: string) {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const req = db
      .prepare('SELECT * FROM requests WHERE id = ?')
      .get(requestId) as unknown as RequestRow | undefined;
    if (!req) throw new ApiError(404, 'Request not found.');

    const nowIso = new Date().toISOString();
    const pastIso = new Date(Date.now() - 1000).toISOString();
    db.prepare(
      `UPDATE requests SET expires_at = ?, expired_at = ?, status = 'expired' WHERE id = ?`
    ).run(pastIso, nowIso, requestId);
    db.exec('COMMIT;');
    return getRequestById(db, requestId, viewerId);
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

export function retryExpiredOrInfeasibleRequest(
  db: DatabaseSync,
  requestId: string,
  viewerId: string
) {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const req = db
      .prepare('SELECT * FROM requests WHERE id = ?')
      .get(requestId) as unknown as RequestRow | undefined;
    if (!req) throw new ApiError(404, 'Request not found.');

    const newExpires = new Date(
      Date.now() + req.matching_window_minutes * 60 * 1000
    ).toISOString();

    db.prepare(
      `UPDATE requests SET status = 'waiting', expires_at = ?, expired_at = NULL, infeasible_reason = NULL WHERE id = ?`
    ).run(newExpires, req.id);
    recomputeRequestLifecycle(db, req.id);

    db.exec('COMMIT;');
    return getRequestById(db, req.id, viewerId);
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

export function updateUserLocation(
  db: DatabaseSync,
  params: { userId: string; locationId: string; customLabel?: string }
): UserRow {
  const { userId, locationId, customLabel } = params;
  const preset = STUDENT_LOCATION_PRESETS.find((l) => l.id === locationId);
  if (!preset) {
    throw new ApiError(400, `Unknown accommodation location: ${locationId}`);
  }

  const displayCluster =
    customLabel && customLabel.trim() ? customLabel.trim() : preset.name;

  db.exec('BEGIN IMMEDIATE;');
  try {
    getUserOrThrow(db, userId);

    db.prepare(
      `UPDATE users
       SET location_id = ?,
           accommodation_cluster = ?,
           accommodation_label = ?,
           approximate_latitude = ?,
           approximate_longitude = ?,
           coords_x = ?,
           coords_y = ?
       WHERE id = ?`
    ).run(
      preset.id,
      displayCluster,
      preset.accommodationLabel,
      preset.latitude,
      preset.longitude,
      preset.coords.x,
      preset.coords.y,
      userId
    );

    // Re-evaluate any active unconfirmed shared requests this user is participating in
    const activeReqRows = db
      .prepare(
        `SELECT DISTINCT r.*
         FROM requests r
         JOIN participants p ON p.request_id = r.id
         WHERE p.user_id = ? AND p.status = 'joined' AND r.status IN ('waiting', 'ready', 'infeasible')`
      )
      .all(userId) as unknown as RequestRow[];

    for (const req of activeReqRows) {
      const restaurant = getRestaurantOrThrow(db, req.restaurant_id);
      const creator = getUserOrThrow(db, req.creator_id);
      const parts = db
        .prepare(
          `SELECT p.*, u.approximate_latitude, u.approximate_longitude
           FROM participants p
           JOIN users u ON u.id = p.user_id
           WHERE p.request_id = ? AND p.status IN ('joined', 'confirmed')`
        )
        .all(req.id) as unknown as Array<
        ParticipantRow & { approximate_latitude: number; approximate_longitude: number }
      >;

      // Update detour for the moved user
      const newDetour = estimateParticipantDetourKm(
        { latitude: restaurant.latitude, longitude: restaurant.longitude },
        { latitude: preset.latitude, longitude: preset.longitude },
        {
          latitude: creator.approximate_latitude,
          longitude: creator.approximate_longitude,
        }
      );

      db.prepare(
        `UPDATE participants SET route_detour_km = ? WHERE request_id = ? AND user_id = ?`
      ).run(newDetour, req.id, userId);

      if (req.creator_id === userId) {
        db.prepare(`UPDATE requests SET approximate_area = ? WHERE id = ?`).run(
          resolveCanonicalClusterLabel(preset.id),
          req.id
        );
      }

      const geoInputs = parts.map((p) => ({
        latitude: p.user_id === userId ? preset.latitude : p.approximate_latitude,
        longitude: p.user_id === userId ? preset.longitude : p.approximate_longitude,
        routeDetourKm: p.user_id === userId ? newDetour : p.route_detour_km,
      }));

      const feas = evaluateGroupRouteFeasibility(geoInputs, req.maximum_participants);
      const alloc = allocateSharedDeliveryCosts(
        restaurant.individual_delivery_fee,
        parts.map((p) => ({
          userId: p.user_id,
          soloDeliveryFee: p.solo_delivery_fee,
          routeDetourKm: p.user_id === userId ? newDetour : p.route_detour_km,
        }))
      );

      if (!feas.feasible || !alloc.reconcilable) {
        db.prepare(
          `UPDATE requests SET status = 'infeasible', infeasible_reason = ? WHERE id = ?`
        ).run(
          feas.reason || alloc.reason || 'Route is no longer feasible from updated area.',
          req.id
        );
      } else {
        const updateAlloc = db.prepare(
          `UPDATE participants SET delivery_allocation = ? WHERE request_id = ? AND user_id = ?`
        );
        for (const a of alloc.allocations) {
          updateAlloc.run(a.allocatedDeliveryFee, req.id, a.userId);
        }
        db.prepare(`UPDATE requests SET status = 'waiting' WHERE id = ?`).run(req.id);
        recomputeRequestLifecycle(db, req.id);
      }
    }

    db.exec('COMMIT;');
    return getUserOrThrow(db, userId);
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

export function updateUserPreferences(
  db: DatabaseSync,
  params: {
    userId: string;
    defaultPreference?: 'trusted_first' | 'nearby_all';
    shareApproximateAreaOnly?: boolean;
    hideExactFlatNumber?: boolean;
  }
): UserRow {
  const {
    userId,
    defaultPreference,
    shareApproximateAreaOnly,
    hideExactFlatNumber,
  } = params;

  const existing = getUserOrThrow(db, userId);

  const nextPref =
    defaultPreference === undefined
      ? existing.default_preference
      : defaultPreference === 'nearby_all'
      ? 'nearby_all'
      : defaultPreference === 'trusted_first'
      ? 'trusted_first'
      : (() => {
          throw new ApiError(400, 'defaultPreference must be trusted_first or nearby_all.');
        })();

  const nextShareArea =
    shareApproximateAreaOnly === undefined
      ? existing.share_approximate_area_only
      : shareApproximateAreaOnly
      ? 1
      : 0;

  const nextHideFlat =
    hideExactFlatNumber === undefined
      ? existing.hide_exact_flat_number
      : hideExactFlatNumber
      ? 1
      : 0;

  db.prepare(
    `UPDATE users
     SET default_preference = ?,
         share_approximate_area_only = ?,
         hide_exact_flat_number = ?
     WHERE id = ?`
  ).run(nextPref, nextShareArea, nextHideFlat, userId);

  return getUserOrThrow(db, userId);
}
