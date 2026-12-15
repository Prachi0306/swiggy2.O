import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  INITIAL_ORDERS,
  INITIAL_STUDENT_PROFILE,
  RESTAURANTS,
  SAMPLE_PEERS,
  STUDENT_LOCATIONS,
  createInitialSharedRequests,
} from '../data/mockData';
import {
  CartItem,
  DeliveryStop,
  MatchingPreference,
  MatchingWindowMinutes,
  MenuItem,
  Order,
  ParticipantInfo,
  PaymentMethod,
  SharedRequest,
  StudentLocation,
  StudentProfile,
  ToastMessage,
} from '../types';
import { buildUserParticipant } from '../utils/matchingEngine';
import { evaluateRouteFeasibility } from '../utils/routeFeasibility';

const STORAGE_KEY = 'nsd_demo_state_v1';

interface NotificationItem {
  id: string;
  title: string;
  message: string;
  time: string;
  read: boolean;
}

interface PersistedState {
  profile: StudentProfile;
  customLocationLabel: string;
  carts: Record<string, CartItem[]>;
  requests: SharedRequest[];
  activeRequestId: string | null;
  orders: Order[];
  notifications: NotificationItem[];
}

interface AppContextValue {
  profile: StudentProfile;
  locations: StudentLocation[];
  currentLocation: StudentLocation;
  customLocationLabel: string;
  carts: Record<string, CartItem[]>;
  requests: SharedRequest[];
  activeRequestId: string | null;
  orders: Order[];
  notifications: NotificationItem[];
  toasts: ToastMessage[];
  setActiveRequestId: (id: string | null) => void;
  updateLocation: (locationId: string, customLabel?: string) => void;
  updateProfile: (patch: Partial<StudentProfile>) => void;
  addToCart: (restaurantId: string, item: MenuItem) => void;
  updateCartQuantity: (restaurantId: string, itemId: string, delta: number) => void;
  clearCart: (restaurantId: string) => void;
  getCartItems: (restaurantId: string) => CartItem[];
  getCartSubtotal: (restaurantId: string) => number;
  getCartItemCount: (restaurantId?: string) => number;
  getActiveCartSummary: () => {
    restaurantId: string;
    restaurantName: string;
    itemCount: number;
    subtotal: number;
  } | null;
  createSharedRequest: (params: {
    restaurantId: string;
    matchingWindowMinutes: MatchingWindowMinutes;
    matchingPreference: MatchingPreference;
  }) => SharedRequest | null;
  joinSharedRequest: (requestId: string) => { ok: boolean; error?: string };
  leaveSharedRequest: (requestId: string) => void;
  simulatePeerJoin: (
    requestId: string,
    mode: 'trusted' | 'nearby' | 'far_outlier'
  ) => void;
  simulatePeerLeave: (requestId: string) => void;
  simulateRequestExpire: (requestId: string) => void;
  retryMatching: (requestId: string) => void;
  placeOrder: (params: {
    restaurantId: string;
    isShared: boolean;
    sharedRequestId?: string;
    paymentMethod: PaymentMethod;
    chargedDeliveryFee: number;
    participantCount: number;
    stops: DeliveryStop[];
  }) => Order | null;
  advanceOrderTracking: (orderId: string) => void;
  markNotificationsRead: () => void;
  showToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
  resetDemo: () => void;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

function computeInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getInitialState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PersistedState;
      if (parsed && parsed.profile && Array.isArray(parsed.requests)) {
        // Migrate legacy default name if carried over from an earlier session
        const normalizedName =
          parsed.profile.name === 'Ananya Deshmukh'
            ? INITIAL_STUDENT_PROFILE.name
            : parsed.profile.name;
        const normalizedInitials = computeInitials(normalizedName);

        const syncedRequests = parsed.requests.map((req) => ({
          ...req,
          creatorName:
            req.creatorId === parsed.profile.id ? normalizedName : req.creatorName,
          participants: req.participants.map((p) =>
            p.id === parsed.profile.id || p.isCurrentUser
              ? {
                  ...p,
                  name: normalizedName,
                  initials: normalizedInitials,
                  isCurrentUser: true,
                }
              : p
          ),
        }));

        return {
          ...parsed,
          profile: {
            ...parsed.profile,
            name: normalizedName,
            initials: normalizedInitials,
          },
          requests: syncedRequests,
        };
      }
    }
  } catch {
    // Fall back to clean default state if storage is malformed
  }

  return {
    profile: INITIAL_STUDENT_PROFILE,
    customLocationLabel: STUDENT_LOCATIONS[0].name,
    carts: {},
    requests: createInitialSharedRequests(),
    activeRequestId: null,
    orders: INITIAL_ORDERS,
    notifications: [
      {
        id: 'notif-1',
        title: "McDonald's request nearby",
        message: 'Aarav Sharma (Same PG) is looking to share McDonald’s delivery (~0.4 km).',
        time: '2m ago',
        read: false,
      },
      {
        id: 'notif-2',
        title: 'Yesterday’s shared trip saved ₹21',
        message: 'Your Domino’s order was delivered in a 2-stop trip on Kolar Rd.',
        time: '1d ago',
        read: true,
      },
    ],
  };
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<PersistedState>(getInitialState);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Persist demo state across page refreshes
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, [state]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (toast: Omit<ToastMessage, 'id'>) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-2), { ...toast, id }]);
      window.setTimeout(() => {
        dismissToast(id);
      }, 3800);
    },
    [dismissToast]
  );

  // Live countdown ticker for active shared requests
  useEffect(() => {
    const interval = window.setInterval(() => {
      setState((prev) => {
        let changed = false;
        const nextRequests = prev.requests.map((req) => {
          if (
            (req.status === 'waiting' || req.status === 'ready') &&
            req.remainingSeconds > 0
          ) {
            changed = true;
            const nextSec = req.remainingSeconds - 1;
            if (nextSec <= 0) {
              return {
                ...req,
                remainingSeconds: 0,
                status: 'expired' as const,
              };
            }
            return { ...req, remainingSeconds: nextSec };
          }
          return req;
        });

        if (!changed) return prev;
        return { ...prev, requests: nextRequests };
      });
    }, 1000);

    return () => window.clearInterval(interval);
  }, []);

  const currentLocation = useMemo(() => {
    return (
      STUDENT_LOCATIONS.find((l) => l.id === state.profile.locationId) ??
      STUDENT_LOCATIONS[0]
    );
  }, [state.profile.locationId]);

  const setActiveRequestId = useCallback((id: string | null) => {
    setState((prev) => ({ ...prev, activeRequestId: id }));
  }, []);

  const updateLocation = useCallback(
    (locationId: string, customLabel?: string) => {
      const found = STUDENT_LOCATIONS.find((l) => l.id === locationId) ?? STUDENT_LOCATIONS[0];
      setState((prev) => ({
        ...prev,
        profile: {
          ...prev.profile,
          locationId: found.id,
          accommodationLabel: `${found.clusterName} (${found.accommodationLabel})`,
        },
        customLocationLabel: customLabel?.trim() ? customLabel.trim() : found.name,
      }));
      showToast({
        title: 'Location updated',
        description: customLabel?.trim() ? customLabel.trim() : found.name,
        type: 'info',
      });
    },
    [showToast]
  );

  const updateProfile = useCallback(
    (patch: Partial<StudentProfile>) => {
      setState((prev) => {
        const nextName =
          patch.name !== undefined && patch.name.trim()
            ? patch.name.trim()
            : prev.profile.name;
        const nextInitials =
          patch.name !== undefined ? computeInitials(nextName) : prev.profile.initials;

        const nextRequests = prev.requests.map((req) => ({
          ...req,
          creatorName:
            req.creatorId === prev.profile.id ? nextName : req.creatorName,
          participants: req.participants.map((p) =>
            p.id === prev.profile.id || p.isCurrentUser
              ? { ...p, name: nextName, initials: nextInitials, isCurrentUser: true }
              : p
          ),
        }));

        return {
          ...prev,
          profile: {
            ...prev.profile,
            ...patch,
            name: nextName,
            initials: nextInitials,
          },
          requests: nextRequests,
        };
      });
      showToast({
        title: 'Preferences saved',
        type: 'success',
      });
    },
    [showToast]
  );

  const addToCart = useCallback(
    (restaurantId: string, item: MenuItem) => {
      setState((prev) => {
        const current = prev.carts[restaurantId] ?? [];
        const existing = current.find((c) => c.item.id === item.id);
        const updated = existing
          ? current.map((c) =>
              c.item.id === item.id ? { ...c, quantity: c.quantity + 1 } : c
            )
          : [...current, { item, quantity: 1 }];
        return {
          ...prev,
          carts: { ...prev.carts, [restaurantId]: updated },
        };
      });
      showToast({
        title: `Added ${item.name}`,
        description: 'Added to your separate personal cart.',
        type: 'success',
      });
    },
    [showToast]
  );

  const updateCartQuantity = useCallback(
    (restaurantId: string, itemId: string, delta: number) => {
      setState((prev) => {
        const current = prev.carts[restaurantId] ?? [];
        const updated = current
          .map((c) =>
            c.item.id === itemId ? { ...c, quantity: c.quantity + delta } : c
          )
          .filter((c) => c.quantity > 0);
        return {
          ...prev,
          carts: { ...prev.carts, [restaurantId]: updated },
        };
      });
    },
    []
  );

  const clearCart = useCallback((restaurantId: string) => {
    setState((prev) => ({
      ...prev,
      carts: { ...prev.carts, [restaurantId]: [] },
    }));
  }, []);

  const getCartItems = useCallback(
    (restaurantId: string) => state.carts[restaurantId] ?? [],
    [state.carts]
  );

  const getCartSubtotal = useCallback(
    (restaurantId: string) =>
      (state.carts[restaurantId] ?? []).reduce(
        (sum, c) => sum + c.item.price * c.quantity,
        0
      ),
    [state.carts]
  );

  const getCartItemCount = useCallback(
    (restaurantId?: string) => {
      if (restaurantId) {
        return (state.carts[restaurantId] ?? []).reduce(
          (sum, c) => sum + c.quantity,
          0
        );
      }
      return Object.values(state.carts).reduce(
        (total, list) => total + list.reduce((s, c) => s + c.quantity, 0),
        0
      );
    },
    [state.carts]
  );

  const getActiveCartSummary = useCallback(() => {
    for (const [restId, items] of Object.entries(state.carts)) {
      if (items.length > 0) {
        const rest = RESTAURANTS.find((r) => r.id === restId);
        if (!rest) continue;
        return {
          restaurantId: restId,
          restaurantName: rest.name,
          itemCount: items.reduce((s, c) => s + c.quantity, 0),
          subtotal: items.reduce((s, c) => s + c.item.price * c.quantity, 0),
        };
      }
    }
    return null;
  }, [state.carts]);

  const createSharedRequest = useCallback(
    (params: {
      restaurantId: string;
      matchingWindowMinutes: MatchingWindowMinutes;
      matchingPreference: MatchingPreference;
    }) => {
      const restaurant = RESTAURANTS.find((r) => r.id === params.restaurantId);
      if (!restaurant) return null;

      const userParticipant = buildUserParticipant(
        state.profile,
        currentLocation,
        restaurant
      );

      const newReq: SharedRequest = {
        id: `req-${Date.now().toString().slice(-5)}`,
        restaurantId: restaurant.id,
        creatorId: state.profile.id,
        creatorName: state.profile.name,
        matchingWindowMinutes: params.matchingWindowMinutes,
        matchingPreference: params.matchingPreference,
        status: 'waiting',
        createdAt: 'Just now',
        remainingSeconds: params.matchingWindowMinutes * 60,
        minParticipants: 2,
        maxParticipants: 4,
        participants: [userParticipant],
        approximateArea: `${currentLocation.clusterName} (${currentLocation.radiusLabel})`,
        isUserInvolved: true,
      };

      setState((prev) => ({
        ...prev,
        requests: [newReq, ...prev.requests],
        activeRequestId: newReq.id,
        notifications: [
          {
            id: `notif-${Date.now()}`,
            title: `Shared request live for ${restaurant.name}`,
            message: `Visible to nearby students for ${params.matchingWindowMinutes} minutes.`,
            time: 'Just now',
            read: false,
          },
          ...prev.notifications,
        ],
      }));

      showToast({
        title: 'Shared request created',
        description: `Discoverable for ${params.matchingWindowMinutes} mins near ${currentLocation.clusterName}.`,
        type: 'success',
      });

      return newReq;
    },
    [currentLocation, showToast, state.profile]
  );

  const joinSharedRequest = useCallback(
    (requestId: string): { ok: boolean; error?: string } => {
      const target = state.requests.find((r) => r.id === requestId);
      if (!target) return { ok: false, error: 'Request not found.' };

      const restaurant = RESTAURANTS.find((r) => r.id === target.restaurantId);
      if (!restaurant) return { ok: false, error: 'Restaurant unavailable.' };

      if (target.status === 'expired' || target.remainingSeconds <= 0) {
        return { ok: false, error: 'This request window has expired.' };
      }
      if (target.status === 'cancelled' || target.status === 'confirmed') {
        return { ok: false, error: 'This request is no longer open to join.' };
      }

      const alreadyMember = target.participants.some(
        (p) => p.id === state.profile.id
      );
      if (alreadyMember) {
        setState((prev) => ({ ...prev, activeRequestId: requestId }));
        return { ok: true };
      }

      if (target.participants.length >= target.maxParticipants) {
        return { ok: false, error: 'This request is already full (4/4 students).' };
      }

      const userParticipant = buildUserParticipant(
        state.profile,
        currentLocation,
        restaurant
      );
      const nextParticipants = [...target.participants, userParticipant];
      const feasibility = evaluateRouteFeasibility(restaurant, nextParticipants);

      if (!feasibility.feasible) {
        setState((prev) => ({
          ...prev,
          activeRequestId: requestId,
          requests: prev.requests.map((r) =>
            r.id === requestId
              ? {
                  ...r,
                  participants: nextParticipants,
                  isUserInvolved: true,
                  status: 'infeasible',
                  infeasibleReason: feasibility.reason,
                }
              : r
          ),
        }));
        showToast({
          title: 'Route not feasible',
          description: feasibility.reason,
          type: 'warning',
        });
        return { ok: false, error: feasibility.reason };
      }

      const nextStatus =
        nextParticipants.length >= target.minParticipants ? 'ready' : 'waiting';

      setState((prev) => ({
        ...prev,
        activeRequestId: requestId,
        requests: prev.requests.map((r) =>
          r.id === requestId
            ? {
                ...r,
                participants: nextParticipants,
                isUserInvolved: true,
                status: nextStatus,
                infeasibleReason: undefined,
              }
            : r
        ),
      }));

      showToast({
        title: `Joined ${restaurant.name} request`,
        description:
          nextStatus === 'ready'
            ? 'Minimum threshold reached — ready to confirm your own order.'
            : 'Added to shared delivery window.',
        type: 'success',
      });

      return { ok: true };
    },
    [currentLocation, showToast, state.profile, state.requests]
  );

  const leaveSharedRequest = useCallback(
    (requestId: string) => {
      setState((prev) => {
        const nextRequests = prev.requests.map((req) => {
          if (req.id !== requestId) return req;
          const remaining = req.participants.filter(
            (p) => p.id !== prev.profile.id
          );
          if (remaining.length === 0 || req.creatorId === prev.profile.id) {
            return {
              ...req,
              participants: remaining,
              isUserInvolved: false,
              status: 'cancelled' as const,
            };
          }
          return {
            ...req,
            participants: remaining,
            isUserInvolved: false,
            status:
              remaining.length >= req.minParticipants
                ? ('ready' as const)
                : ('waiting' as const),
          };
        });

        return {
          ...prev,
          requests: nextRequests,
          activeRequestId:
            prev.activeRequestId === requestId ? null : prev.activeRequestId,
        };
      });

      showToast({
        title: 'Shared request cancelled',
        description: 'Your cart items are preserved if you want to order solo.',
        type: 'info',
      });
    },
    [showToast]
  );

  const simulatePeerJoin = useCallback(
    (requestId: string, mode: 'trusted' | 'nearby' | 'far_outlier') => {
      setState((prev) => {
        const target = prev.requests.find((r) => r.id === requestId);
        if (!target) return prev;
        const restaurant = RESTAURANTS.find((r) => r.id === target.restaurantId);
        if (!restaurant) return prev;

        if (target.participants.length >= target.maxParticipants) {
          return prev;
        }

        const existingIds = new Set(target.participants.map((p) => p.id));
        let candidate: ParticipantInfo | undefined;

        if (mode === 'far_outlier') {
          candidate = {
            ...SAMPLE_PEERS.kabirFar,
            soloDeliveryFee: restaurant.individualDeliveryFee,
          };
        } else if (mode === 'trusted') {
          const trustedOrder = [SAMPLE_PEERS.aarav, SAMPLE_PEERS.rohan, SAMPLE_PEERS.sneha];
          candidate = trustedOrder.find((p) => !existingIds.has(p.id));
        } else {
          const nearbyOrder = [SAMPLE_PEERS.priya, SAMPLE_PEERS.rohan, SAMPLE_PEERS.aarav];
          candidate = nearbyOrder.find((p) => !existingIds.has(p.id));
        }

        if (!candidate || existingIds.has(candidate.id)) return prev;

        const peerWithFee: ParticipantInfo = {
          ...candidate,
          soloDeliveryFee: restaurant.individualDeliveryFee,
        };

        const nextParticipants = [...target.participants, peerWithFee];
        const feasibility = evaluateRouteFeasibility(restaurant, nextParticipants);

        const nextRequests = prev.requests.map((r) => {
          if (r.id !== requestId) return r;
          if (!feasibility.feasible) {
            return {
              ...r,
              participants: nextParticipants,
              status: 'infeasible' as const,
              infeasibleReason: feasibility.reason,
            };
          }
          return {
            ...r,
            participants: nextParticipants,
            status:
              nextParticipants.length >= r.minParticipants
                ? ('ready' as const)
                : ('waiting' as const),
            infeasibleReason: undefined,
          };
        });

        return {
          ...prev,
          requests: nextRequests,
          notifications: [
            {
              id: `notif-${Date.now()}`,
              title: feasibility.feasible
                ? `${peerWithFee.name} joined your ${restaurant.name} request`
                : `Route check failed with ${peerWithFee.name}`,
              message: feasibility.feasible
                ? `${peerWithFee.trustGroup} • Estimated savings updated.`
                : feasibility.reason || 'Destinations cannot be combined.',
              time: 'Just now',
              read: false,
            },
            ...prev.notifications,
          ],
        };
      });
    },
    []
  );

  const simulatePeerLeave = useCallback(
    (requestId: string) => {
      setState((prev) => {
        const nextRequests = prev.requests.map((req) => {
          if (req.id !== requestId) return req;
          const nonUserPeers = req.participants.filter((p) => !p.isCurrentUser);
          if (nonUserPeers.length === 0) return req;
          const removed = nonUserPeers[nonUserPeers.length - 1];
          const remaining = req.participants.filter((p) => p.id !== removed.id);
          const restaurant = RESTAURANTS.find((r) => r.id === req.restaurantId);
          const feasibility = restaurant
            ? evaluateRouteFeasibility(restaurant, remaining)
            : { feasible: true };

          return {
            ...req,
            participants: remaining,
            status: !feasibility.feasible
              ? ('infeasible' as const)
              : remaining.length >= req.minParticipants
              ? ('ready' as const)
              : ('waiting' as const),
            infeasibleReason: feasibility.feasible ? undefined : req.infeasibleReason,
          };
        });
        return { ...prev, requests: nextRequests };
      });
      showToast({
        title: 'A participant left before confirmation',
        description: 'Participant count and estimated cost share recalculated.',
        type: 'warning',
      });
    },
    [showToast]
  );

  const simulateRequestExpire = useCallback(
    (requestId: string) => {
      setState((prev) => ({
        ...prev,
        requests: prev.requests.map((r) =>
          r.id === requestId
            ? { ...r, remainingSeconds: 0, status: 'expired' as const }
            : r
        ),
      }));
      showToast({
        title: 'Matching window expired',
        description: 'No compatible group confirmed in time. Solo fallback ready.',
        type: 'warning',
      });
    },
    [showToast]
  );

  const retryMatching = useCallback(
    (requestId: string) => {
      setState((prev) => ({
        ...prev,
        requests: prev.requests.map((r) => {
          if (r.id !== requestId) return r;
          // Keep current user + only nearby feasible peers (exclude far outlier)
          const cleanPeers = r.participants.filter(
            (p) => p.id !== SAMPLE_PEERS.kabirFar.id
          );
          const status =
            cleanPeers.length >= r.minParticipants ? ('ready' as const) : ('waiting' as const);
          return {
            ...r,
            participants: cleanPeers,
            remainingSeconds: r.matchingWindowMinutes * 60,
            status,
            infeasibleReason: undefined,
          };
        }),
      }));
      showToast({
        title: 'Matching restarted',
        description: 'Searching nearby feasible clusters again.',
        type: 'info',
      });
    },
    [showToast]
  );

  const placeOrder = useCallback(
    (params: {
      restaurantId: string;
      isShared: boolean;
      sharedRequestId?: string;
      paymentMethod: PaymentMethod;
      chargedDeliveryFee: number;
      participantCount: number;
      stops: DeliveryStop[];
    }): Order | null => {
      const restaurant = RESTAURANTS.find((r) => r.id === params.restaurantId);
      if (!restaurant) return null;

      const cartItems = state.carts[params.restaurantId] ?? [];
      if (cartItems.length === 0) return null;

      const foodSubtotal = cartItems.reduce(
        (sum, c) => sum + c.item.price * c.quantity,
        0
      );
      const chargedFee = Math.max(0, Math.round(params.chargedDeliveryFee));
      const soloFee = restaurant.individualDeliveryFee;
      const savings = params.isShared ? Math.max(0, soloFee - chargedFee) : 0;

      const order: Order = {
        id: `ORD-${Math.floor(10000 + Math.random() * 89999)}`,
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        restaurantArea: restaurant.areaName,
        restaurantCoords: restaurant.coords,
        isShared: params.isShared,
        sharedRequestId: params.sharedRequestId,
        tripId: params.isShared
          ? `TRIP-${Math.floor(1000 + Math.random() * 8999)}`
          : undefined,
        deliveryPartnerName: params.isShared ? 'Rakesh Yadav' : 'Manoj Verma',
        deliveryPartnerPhoneMasked: '+91 97••• ••208',
        items: cartItems.map((c) => ({
          id: c.item.id,
          name: c.item.name,
          price: c.item.price,
          quantity: c.quantity,
          isVeg: c.item.isVeg,
        })),
        foodSubtotal,
        soloDeliveryFee: soloFee,
        chargedDeliveryFee: chargedFee,
        savings,
        totalAmount: foodSubtotal + chargedFee,
        paymentMethod: params.paymentMethod,
        paymentStatus:
          params.paymentMethod === 'Cash on Delivery'
            ? 'COD Pending (Demo)'
            : 'Paid (Demo)',
        createdAt: 'Just now',
        trackingStageIndex: 0,
        stops: params.stops,
        participantCount: params.participantCount,
      };

      setState((prev) => ({
        ...prev,
        carts: { ...prev.carts, [params.restaurantId]: [] },
        orders: [order, ...prev.orders],
        requests: params.sharedRequestId
          ? prev.requests.map((r) =>
              r.id === params.sharedRequestId
                ? {
                    ...r,
                    status: 'confirmed' as const,
                    participants: r.participants.map((p) =>
                      p.isCurrentUser
                        ? { ...p, hasConfirmed: true, paymentStatus: 'Paid (Demo)' }
                        : p
                    ),
                  }
                : r
            )
          : prev.requests,
        notifications: [
          {
            id: `notif-${Date.now()}`,
            title: `Order ${order.id} confirmed`,
            message: params.isShared
              ? `Coordinated trip ${order.tripId} active. Separate food & payment.`
              : `Solo order placed with ${restaurant.name}.`,
            time: 'Just now',
            read: false,
          },
          ...prev.notifications,
        ],
      }));

      showToast({
        title: 'Order confirmed (Demo)',
        description: params.isShared
          ? `Trip ${order.tripId} assigned — estimated saving ₹${savings}.`
          : `Solo order with ${restaurant.name} placed.`,
        type: 'success',
      });

      return order;
    },
    [showToast, state.carts]
  );

  const advanceOrderTracking = useCallback((orderId: string) => {
    setState((prev) => ({
      ...prev,
      orders: prev.orders.map((ord) => {
        if (ord.id !== orderId) return ord;
        const maxStage = ord.isShared ? 6 : 4;
        const nextStage = Math.min(maxStage, ord.trackingStageIndex + 1);
        const updatedStops = ord.stops.map((stop, idx) => {
          if (!ord.isShared) {
            return nextStage >= 4 ? { ...stop, completed: true } : stop;
          }
          // Stage 4: first nearby stop completed, Stage 5: user stop in progress, Stage 6: all completed
          if (nextStage >= 6) return { ...stop, completed: true };
          if (nextStage === 5 && !stop.isCurrentUser && idx === 0) {
            return { ...stop, completed: true };
          }
          return stop;
        });
        return {
          ...ord,
          trackingStageIndex: nextStage,
          stops: updatedStops,
        };
      }),
    }));
  }, []);

  const markNotificationsRead = useCallback(() => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => ({ ...n, read: true })),
    }));
  }, []);

  const resetDemo = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    setState({
      profile: INITIAL_STUDENT_PROFILE,
      customLocationLabel: STUDENT_LOCATIONS[0].name,
      carts: {},
      requests: createInitialSharedRequests(),
      activeRequestId: null,
      orders: INITIAL_ORDERS,
      notifications: [
        {
          id: 'notif-reset',
          title: 'Demo reset complete',
          message: 'Sample student requests and restaurants restored.',
          time: 'Just now',
          read: false,
        },
      ],
    });
    showToast({
      title: 'Demo state reset',
      description: 'Restored fresh hackathon demonstration data.',
      type: 'info',
    });
  }, [showToast]);

  return (
    <AppContext.Provider
      value={{
        profile: state.profile,
        locations: STUDENT_LOCATIONS,
        currentLocation,
        customLocationLabel: state.customLocationLabel,
        carts: state.carts,
        requests: state.requests,
        activeRequestId: state.activeRequestId,
        orders: state.orders,
        notifications: state.notifications,
        toasts,
        setActiveRequestId,
        updateLocation,
        updateProfile,
        addToCart,
        updateCartQuantity,
        clearCart,
        getCartItems,
        getCartSubtotal,
        getCartItemCount,
        getActiveCartSummary,
        createSharedRequest,
        joinSharedRequest,
        leaveSharedRequest,
        simulatePeerJoin,
        simulatePeerLeave,
        simulateRequestExpire,
        retryMatching,
        placeOrder,
        advanceOrderTracking,
        markNotificationsRead,
        showToast,
        dismissToast,
        resetDemo,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}
