import { Router, Request, Response, NextFunction } from 'express';
import { DatabaseSync } from 'node:sqlite';
import {
  STUDENT_LOCATION_PRESETS,
  refreshUntouchedSeededSamples,
  resetAndSeedDatabase,
} from '../db';
import { buildIllustrativeTiers } from '../utils/costAllocation';
import {
  advanceOrderStage,
  confirmOrder,
  getUserCarts,
  listOrdersForUser,
  saveUserCart,
} from '../services/orderService';
import {
  ApiError,
  confirmParticipantReady,
  createSharedRequest,
  getRequestById,
  getUserOrThrow,
  joinSharedRequest,
  leaveSharedRequest,
  listActiveRequests,
  listUserRequests,
  retryExpiredOrInfeasibleRequest,
  triggerDemoExpire,
  updateUserLocation,
  updateUserPreferences,
} from '../services/requestService';

function getCurrentUserId(req: Request): string {
  const fromHeader = req.header('x-user-id');
  const fromQuery = typeof req.query.userId === 'string' ? req.query.userId : undefined;
  const userId = (fromHeader || fromQuery || '').trim();
  if (!userId) {
    throw new ApiError(400, 'Missing x-user-id header for demo persona.');
  }
  return userId;
}

export function createApiRouter(db: DatabaseSync): Router {
  const router = Router();

  router.get('/health', (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  router.get('/users', (_req, res) => {
    const users = db
      .prepare('SELECT * FROM users ORDER BY is_demo_persona DESC, name ASC')
      .all() as Array<Record<string, unknown>>;
    res.json({
      users: users.map((u) => ({
        id: u.id,
        name: u.name,
        initials: u.initials,
        avatarColor: u.avatar_color,
        accommodationCluster: u.accommodation_cluster,
        accommodationLabel: u.accommodation_label,
        trustGroup: u.trust_group,
        approximateLatitude: u.approximate_latitude,
        approximateLongitude: u.approximate_longitude,
        coords: { x: u.coords_x, y: u.coords_y },
        isDemoPersona: u.is_demo_persona === 1,
      })),
    });
  });

  router.get('/bootstrap', (req, res, next) => {
    try {
      const userId = getCurrentUserId(req);
      const currentUserRow = getUserOrThrow(db, userId);

      const restaurants = db
        .prepare('SELECT * FROM restaurants ORDER BY rowid ASC')
        .all() as Array<Record<string, unknown>>;
      const menuItems = db
        .prepare('SELECT * FROM menu_items ORDER BY rowid ASC')
        .all() as Array<Record<string, unknown>>;
      const users = db
        .prepare('SELECT * FROM users ORDER BY is_demo_persona DESC, name ASC')
        .all() as Array<Record<string, unknown>>;

      const carts = getUserCarts(db, userId);

      res.json({
        currentUser: {
          id: currentUserRow.id,
          name: currentUserRow.name,
          initials: currentUserRow.initials,
          avatarColor: currentUserRow.avatar_color,
          accommodationCluster: currentUserRow.accommodation_cluster,
          accommodationLabel: currentUserRow.accommodation_label,
          trustGroup: currentUserRow.trust_group,
          approximateLatitude: currentUserRow.approximate_latitude,
          approximateLongitude: currentUserRow.approximate_longitude,
          coords: { x: currentUserRow.coords_x, y: currentUserRow.coords_y },
          locationId: currentUserRow.location_id,
          defaultPreference: currentUserRow.default_preference,
          shareApproximateAreaOnly: currentUserRow.share_approximate_area_only === 1,
          hideExactFlatNumber: currentUserRow.hide_exact_flat_number === 1,
        },
        locations: STUDENT_LOCATION_PRESETS.map((loc) => ({
          id: loc.id,
          name: loc.name,
          clusterName: loc.clusterName,
          accommodationType: loc.accommodationType,
          accommodationLabel: loc.accommodationLabel,
          radiusLabel: loc.radiusLabel,
          coords: loc.coords,
          isDistantOutlier: loc.isDistantOutlier,
        })),
        users: users.map((u) => ({
          id: u.id,
          name: u.name,
          initials: u.initials,
          avatarColor: u.avatar_color,
          accommodationCluster: u.accommodation_cluster,
          accommodationLabel: u.accommodation_label,
          trustGroup: u.trust_group,
          approximateLatitude: u.approximate_latitude,
          approximateLongitude: u.approximate_longitude,
          coords: { x: u.coords_x, y: u.coords_y },
          locationId: u.location_id,
          isDemoPersona: u.is_demo_persona === 1,
        })),
        restaurants: restaurants.map((r) => ({
          id: r.id,
          name: r.name,
          cuisine: r.cuisine,
          rating: r.rating,
          ratingNote: r.rating_note,
          deliveryTimeMin: r.delivery_time_min,
          distanceKm: r.distance_km,
          individualDeliveryFee: r.individual_delivery_fee,
          illustrativeTiers: buildIllustrativeTiers(Number(r.individual_delivery_fee)),
          bannerUrl: r.banner_url,
          logoText: r.logo_text,
          logoBg: r.logo_bg,
          priceForTwo: r.price_for_two,
          areaName: r.area_name,
          latitude: r.latitude,
          longitude: r.longitude,
          coords: { x: r.coords_x, y: r.coords_y },
        })),
        menuItems: menuItems.map((m) => ({
          id: m.id,
          restaurantId: m.restaurant_id,
          name: m.name,
          description: m.description,
          price: m.price,
          category: m.category,
          isVeg: m.is_veg === 1,
          isBestseller: m.is_bestseller === 1,
          imageUrl: m.image_url,
        })),
        carts,
      });
    } catch (err) {
      next(err);
    }
  });

  // User location & preferences endpoints (persisted per user in SQLite)
  router.patch('/users/me/location', (req, res, next) => {
    try {
      const userId = getCurrentUserId(req);
      const locationId = String(req.body?.locationId || '').trim();
      const customLabel =
        typeof req.body?.customLabel === 'string' ? req.body.customLabel : undefined;
      if (!locationId) {
        throw new ApiError(400, 'locationId is required.');
      }
      const updated = updateUserLocation(db, { userId, locationId, customLabel });
      res.json({
        currentUser: {
          id: updated.id,
          name: updated.name,
          initials: updated.initials,
          avatarColor: updated.avatar_color,
          accommodationCluster: updated.accommodation_cluster,
          accommodationLabel: updated.accommodation_label,
          trustGroup: updated.trust_group,
          approximateLatitude: updated.approximate_latitude,
          approximateLongitude: updated.approximate_longitude,
          coords: { x: updated.coords_x, y: updated.coords_y },
          locationId: updated.location_id,
          defaultPreference: updated.default_preference,
          shareApproximateAreaOnly: updated.share_approximate_area_only === 1,
          hideExactFlatNumber: updated.hide_exact_flat_number === 1,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/users/me/preferences', (req, res, next) => {
    try {
      const userId = getCurrentUserId(req);
      const updated = updateUserPreferences(db, {
        userId,
        defaultPreference: req.body?.defaultPreference,
        shareApproximateAreaOnly: req.body?.shareApproximateAreaOnly,
        hideExactFlatNumber: req.body?.hideExactFlatNumber,
      });
      res.json({
        currentUser: {
          id: updated.id,
          name: updated.name,
          initials: updated.initials,
          avatarColor: updated.avatar_color,
          accommodationCluster: updated.accommodation_cluster,
          accommodationLabel: updated.accommodation_label,
          trustGroup: updated.trust_group,
          approximateLatitude: updated.approximate_latitude,
          approximateLongitude: updated.approximate_longitude,
          coords: { x: updated.coords_x, y: updated.coords_y },
          locationId: updated.location_id,
          defaultPreference: updated.default_preference,
          shareApproximateAreaOnly: updated.share_approximate_area_only === 1,
          hideExactFlatNumber: updated.hide_exact_flat_number === 1,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // Cart endpoints (isolated per user)
  router.get('/cart', (req, res, next) => {
    try {
      const userId = getCurrentUserId(req);
      res.json({ carts: getUserCarts(db, userId) });
    } catch (err) {
      next(err);
    }
  });

  router.put('/cart/:restaurantId', (req, res, next) => {
    try {
      const userId = getCurrentUserId(req);
      const { restaurantId } = req.params;
      const items = saveUserCart(db, {
        userId,
        restaurantId,
        items: req.body?.items ?? [],
      });
      res.json({ restaurantId, items });
    } catch (err) {
      next(err);
    }
  });

  // Requests endpoints
  router.get('/requests', (req, res, next) => {
    try {
      const userId = getCurrentUserId(req);
      const restaurantId =
        typeof req.query.restaurantId === 'string' && req.query.restaurantId !== 'all'
          ? req.query.restaurantId
          : undefined;
      const preference =
        req.query.preference === 'nearby_all' ? 'nearby_all' : 'trusted_first';

      const requests = listActiveRequests(db, userId, { restaurantId, preference });
      res.json({ requests });
    } catch (err) {
      next(err);
    }
  });

  router.get('/requests/mine', (req, res, next) => {
    try {
      const userId = getCurrentUserId(req);
      const requests = listUserRequests(db, userId);
      res.json({ requests });
    } catch (err) {
      next(err);
    }
  });

  router.get('/requests/:id', (req, res, next) => {
    try {
      const userId = getCurrentUserId(req);
      const request = getRequestById(db, req.params.id, userId);
      res.json({ request });
    } catch (err) {
      next(err);
    }
  });

  router.post('/requests', (req, res, next) => {
    try {
      const userId = getCurrentUserId(req);
      const restaurantId = String(req.body?.restaurantId || '').trim();
      const matchingWindowMinutes = Number(req.body?.matchingWindowMinutes ?? 10);
      const matchingPreference =
        req.body?.matchingPreference === 'nearby_all' ? 'nearby_all' : 'trusted_first';

      if (!restaurantId) {
        throw new ApiError(400, 'restaurantId is required.');
      }

      const request = createSharedRequest(db, {
        userId,
        restaurantId,
        matchingWindowMinutes,
        matchingPreference,
      });
      res.status(201).json({ request });
    } catch (err) {
      next(err);
    }
  });

  router.post('/requests/:id/join', (req, res, next) => {
    try {
      const userId = getCurrentUserId(req);
      const request = joinSharedRequest(db, {
        requestId: req.params.id,
        userId,
      });
      res.json({ request });
    } catch (err) {
      next(err);
    }
  });

  router.post('/requests/:id/leave', (req, res, next) => {
    try {
      const userId = getCurrentUserId(req);
      const request = leaveSharedRequest(db, {
        requestId: req.params.id,
        userId,
      });
      res.json({ request });
    } catch (err) {
      next(err);
    }
  });

  router.post('/requests/:id/confirm-ready', (req, res, next) => {
    try {
      const userId = getCurrentUserId(req);
      const request = confirmParticipantReady(db, {
        requestId: req.params.id,
        userId,
      });
      res.json({ request });
    } catch (err) {
      next(err);
    }
  });

  router.post('/requests/:id/retry', (req, res, next) => {
    try {
      const userId = getCurrentUserId(req);
      const request = retryExpiredOrInfeasibleRequest(db, req.params.id, userId);
      res.json({ request });
    } catch (err) {
      next(err);
    }
  });

  // Orders endpoints (strictly isolated per user)
  router.get('/orders', (req, res, next) => {
    try {
      const userId = getCurrentUserId(req);
      const orders = listOrdersForUser(db, userId);
      res.json({ orders });
    } catch (err) {
      next(err);
    }
  });

  router.post('/orders', (req, res, next) => {
    try {
      const userId = getCurrentUserId(req);
      const restaurantId = String(req.body?.restaurantId || '').trim();
      const isShared = Boolean(req.body?.isShared);
      const sharedRequestId = req.body?.sharedRequestId
        ? String(req.body.sharedRequestId)
        : undefined;
      const paymentMethod = req.body?.paymentMethod;

      if (!restaurantId) {
        throw new ApiError(400, 'restaurantId is required.');
      }

      const order = confirmOrder(db, {
        userId,
        restaurantId,
        isShared,
        sharedRequestId,
        paymentMethod,
      });
      res.status(201).json({ order });
    } catch (err) {
      next(err);
    }
  });

  router.post('/orders/:id/advance', (req, res, next) => {
    try {
      const userId = getCurrentUserId(req);
      const order = advanceOrderStage(db, req.params.id, userId);
      res.json({ order });
    } catch (err) {
      next(err);
    }
  });

  // Judge Demo Controls backed by real SQLite state
  router.post('/demo/requests/:id/expire', (req, res, next) => {
    try {
      const userId = getCurrentUserId(req);
      const request = triggerDemoExpire(db, req.params.id, userId);
      res.json({ request });
    } catch (err) {
      next(err);
    }
  });

  router.post('/demo/reset', (req, res, next) => {
    try {
      const includeSamples = req.body?.includeSampleRequests !== false;
      resetAndSeedDatabase(db, { includeSampleRequests: includeSamples });
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.post('/demo/refresh-samples', (_req, res, next) => {
    try {
      refreshUntouchedSeededSamples(db);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // Error handler
  router.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ApiError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    const message = err instanceof Error ? err.message : 'Internal server error';
    res.status(500).json({ error: message });
  });

  return router;
}
