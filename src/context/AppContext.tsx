import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  INITIAL_STUDENT_PROFILE,
  MENU_ITEMS,
  RESTAURANTS,
  STUDENT_LOCATIONS,
} from '../data/mockData';
import { apiClient } from '../services/api';
import {
  CartItem,
  DeliveryStop,
  DemoPersona,
  MatchingPreference,
  MatchingWindowMinutes,
  MenuItem,
  Order,
  PaymentMethod,
  Restaurant,
  SharedRequest,
  StudentLocation,
  StudentProfile,
  ToastMessage,
} from '../types';

const SESSION_USER_KEY = 'nsd_session_user_id';
const POLL_INTERVAL_MS = 2500;

interface NotificationItem {
  id: string;
  title: string;
  message: string;
  time: string;
  read: boolean;
}

export type ConnectionStatus = 'loading' | 'connected' | 'error';

interface AppContextValue {
  currentUserId: string;
  demoPersonas: DemoPersona[];
  profile: StudentProfile;
  locations: StudentLocation[];
  restaurants: Restaurant[];
  menuItems: MenuItem[];
  currentLocation: StudentLocation;
  customLocationLabel: string;
  carts: Record<string, CartItem[]>;
  requests: SharedRequest[];
  myRequests: SharedRequest[];
  activeRequestId: string | null;
  orders: Order[];
  notifications: NotificationItem[];
  toasts: ToastMessage[];
  connectionStatus: ConnectionStatus;
  connectionError: string | null;
  isPolling: boolean;
  switchPersona: (userId: string) => Promise<void>;
  refreshAll: () => Promise<void>;
  setActiveRequestId: (id: string | null) => void;
  updateLocation: (locationId: string, customLabel?: string) => Promise<void>;
  updateProfile: (patch: Partial<StudentProfile>) => Promise<void>;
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
  }) => Promise<SharedRequest | null>;
  joinSharedRequest: (requestId: string) => Promise<{ ok: boolean; error?: string }>;
  leaveSharedRequest: (requestId: string) => Promise<void>;
  confirmReady: (requestId: string) => Promise<{ ok: boolean; error?: string }>;
  simulatePeerJoin: (
    requestId: string,
    mode: 'trusted' | 'nearby' | 'far_outlier'
  ) => Promise<void>;
  simulatePeerLeave: (requestId: string) => Promise<void>;
  simulateRequestExpire: (requestId: string) => Promise<void>;
  retryMatching: (requestId: string) => Promise<void>;
  placeOrder: (params: {
    restaurantId: string;
    isShared: boolean;
    sharedRequestId?: string;
    paymentMethod: PaymentMethod;
    chargedDeliveryFee: number;
    participantCount: number;
    stops: DeliveryStop[];
  }) => Promise<Order | null>;
  advanceOrderTracking: (orderId: string) => Promise<void>;
  markNotificationsRead: () => void;
  showToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
  resetDemo: () => Promise<void>;
  refreshDemoSamples: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

function getInitialSessionUserId(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    const paramUser = params.get('user')?.toLowerCase();
    if (paramUser === 'rohan' || paramUser === 'user-rohan') {
      sessionStorage.setItem(SESSION_USER_KEY, 'user-rohan');
      return 'user-rohan';
    }
    if (paramUser === 'aarav' || paramUser === 'user-aarav') {
      sessionStorage.setItem(SESSION_USER_KEY, 'user-aarav');
      return 'user-aarav';
    }
    if (paramUser === 'prachi' || paramUser === 'user-prachi') {
      sessionStorage.setItem(SESSION_USER_KEY, 'user-prachi');
      return 'user-prachi';
    }

    const stored = sessionStorage.getItem(SESSION_USER_KEY);
    if (stored) return stored;
    sessionStorage.setItem(SESSION_USER_KEY, 'user-prachi');
  } catch {
    // Ignore sessionStorage restrictions
  }
  return 'user-prachi';
}

function mapPersonaToLocation(persona: DemoPersona): StudentLocation {
  const matched = STUDENT_LOCATIONS.find((loc) =>
    persona.accommodationCluster.toLowerCase().includes(loc.clusterName.split(' ')[0].toLowerCase())
  );
  if (matched) return matched;
  return {
    id: `loc-${persona.id}`,
    name: persona.accommodationCluster,
    clusterName: persona.accommodationCluster,
    accommodationType: 'pg',
    accommodationLabel: persona.accommodationLabel,
    radiusLabel: 'Within 2.5 km cluster',
    coords: persona.coords,
  };
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUserId, setCurrentUserId] = useState<string>(getInitialSessionUserId);
  const [demoPersonas, setDemoPersonas] = useState<DemoPersona[]>([]);
  const [locations, setLocations] = useState<StudentLocation[]>(STUDENT_LOCATIONS);
  const [restaurants, setRestaurants] = useState<Restaurant[]>(RESTAURANTS);
  const [menuItems, setMenuItems] = useState<MenuItem[]>(MENU_ITEMS);
  const [profile, setProfile] = useState<StudentProfile>(INITIAL_STUDENT_PROFILE);
  const [customLocationLabel, setCustomLocationLabel] = useState<string>(
    STUDENT_LOCATIONS[0].name
  );
  const [carts, setCarts] = useState<Record<string, CartItem[]>>({});
  const cartsRef = useRef<Record<string, CartItem[]>>({});
  const [requests, setRequests] = useState<SharedRequest[]>([]);
  const [myRequests, setMyRequests] = useState<SharedRequest[]>([]);
  const [activeRequestId, setActiveRequestId] = useState<string | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [connectionStatus, setConnectionStatus] =
    useState<ConnectionStatus>('loading');
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [isPolling, setIsPolling] = useState(false);

  const userIdRef = useRef(currentUserId);
  userIdRef.current = currentUserId;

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

  const loadForUser = useCallback(
    async (userId: string, initialLoad = false) => {
      if (initialLoad) {
        setConnectionStatus('loading');
      }
      try {
        const [boot, reqRes, myReqRes, ordRes] = await Promise.all([
          apiClient.bootstrap(userId),
          apiClient.listRequests(userId),
          apiClient.listMyRequests(userId),
          apiClient.listOrders(userId),
        ]);

        if (userIdRef.current !== userId) return;

        setDemoPersonas(boot.users.filter((u) => u.isDemoPersona));
        if (Array.isArray(boot.locations) && boot.locations.length > 0) {
          setLocations(boot.locations);
        }
        setRestaurants(boot.restaurants);
        setMenuItems(boot.menuItems);

        const mappedLoc = mapPersonaToLocation(boot.currentUser);
        setProfile({
          id: boot.currentUser.id,
          name: boot.currentUser.name,
          initials: boot.currentUser.initials,
          avatarColor: boot.currentUser.avatarColor,
          locationId: boot.currentUser.locationId ?? mappedLoc.id,
          accommodationLabel: boot.currentUser.accommodationCluster,
          trustGroup: boot.currentUser.trustGroup,
          defaultPreference: boot.currentUser.defaultPreference ?? 'trusted_first',
          shareApproximateAreaOnly: boot.currentUser.shareApproximateAreaOnly ?? true,
          hideExactFlatNumber: boot.currentUser.hideExactFlatNumber ?? true,
        });
        setCustomLocationLabel(boot.currentUser.accommodationCluster);

        // Convert backend cart map into CartItem[]
        const menuMap = new Map(boot.menuItems.map((m) => [m.id, m]));
        const nextCarts: Record<string, CartItem[]> = {};
        for (const [restId, storedList] of Object.entries(boot.carts)) {
          nextCarts[restId] = storedList
            .map((entry) => {
              const found = menuMap.get(entry.id);
              const item: MenuItem = found ?? {
                id: entry.id,
                restaurantId: restId,
                name: entry.name,
                description: entry.description,
                price: entry.price,
                category: entry.category,
                isVeg: entry.isVeg,
                imageUrl: entry.imageUrl,
              };
              return { item, quantity: entry.quantity };
            })
            .filter((c) => c.quantity > 0);
        }

        cartsRef.current = nextCarts;
        setCarts(nextCarts);
        setRequests(reqRes.requests);
        setMyRequests(myReqRes.requests);
        setOrders(ordRes.orders);
        setConnectionStatus('connected');
        setConnectionError(null);
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to connect to the backend API.';
        setConnectionStatus('error');
        setConnectionError(message);
      }
    },
    []
  );

  const pollUpdates = useCallback(async () => {
    const uid = userIdRef.current;
    setIsPolling(true);
    try {
      const [reqRes, myReqRes, ordRes] = await Promise.all([
        apiClient.listRequests(uid),
        apiClient.listMyRequests(uid),
        apiClient.listOrders(uid),
      ]);
      if (userIdRef.current !== uid) return;

      setRequests(reqRes.requests);
      setMyRequests(myReqRes.requests);
      setOrders(ordRes.orders);
      setConnectionStatus('connected');
      setConnectionError(null);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Lost connection to backend API.';
      setConnectionStatus('error');
      setConnectionError(message);
    } finally {
      setIsPolling(false);
    }
  }, []);

  // Initial load on mount & whenever persona changes
  useEffect(() => {
    void loadForUser(currentUserId, true);
  }, [currentUserId, loadForUser]);

  // Poll backend every 2.5 seconds for multi-user updates
  useEffect(() => {
    const timer = window.setInterval(() => {
      void pollUpdates();
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [pollUpdates]);

  // Smooth 1-second local countdown tick between polls
  useEffect(() => {
    const ticker = window.setInterval(() => {
      setRequests((prev) =>
        prev.map((r) =>
          (r.status === 'waiting' || r.status === 'ready') && r.remainingSeconds > 0
            ? { ...r, remainingSeconds: r.remainingSeconds - 1 }
            : r
        )
      );
    }, 1000);
    return () => window.clearInterval(ticker);
  }, []);

  const switchPersona = useCallback(
    async (userId: string) => {
      try {
        sessionStorage.setItem(SESSION_USER_KEY, userId);
      } catch {
        // Ignore sessionStorage errors
      }
      setActiveRequestId(null);
      setCurrentUserId(userId);
      const target = demoPersonas.find((u) => u.id === userId);
      showToast({
        title: `Switched demo user to ${target?.name ?? userId}`,
        description: 'Session identity, cart, and orders are isolated to this browser tab.',
        type: 'info',
      });
    },
    [demoPersonas, showToast]
  );

  const refreshAll = useCallback(async () => {
    await loadForUser(userIdRef.current, true);
  }, [loadForUser]);

  const currentLocation = useMemo(() => {
    return (
      locations.find((l) => l.id === profile.locationId) ?? {
        id: profile.locationId,
        name: customLocationLabel,
        clusterName: profile.accommodationLabel,
        accommodationType: 'pg' as const,
        accommodationLabel: 'Student Accommodation',
        radiusLabel: 'Within 2.5 km cluster',
        coords: { x: 64, y: 66 },
      }
    );
  }, [customLocationLabel, locations, profile.accommodationLabel, profile.locationId]);

  const updateLocation = useCallback(
    async (locationId: string, customLabel?: string) => {
      try {
        const { currentUser } = await apiClient.updateMyLocation(
          userIdRef.current,
          { locationId, customLabel }
        );
        setProfile((prev) => ({
          ...prev,
          locationId: currentUser.locationId ?? locationId,
          accommodationLabel: currentUser.accommodationCluster,
        }));
        setCustomLocationLabel(currentUser.accommodationCluster);
        await pollUpdates();
        showToast({
          title: 'Area updated & saved',
          description: currentUser.accommodationCluster,
          type: 'info',
        });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Failed to save location.';
        showToast({
          title: 'Could not update area',
          description: message,
          type: 'error',
        });
      }
    },
    [pollUpdates, showToast]
  );

  const updateProfile = useCallback(
    async (patch: Partial<StudentProfile>) => {
      try {
        const { currentUser } = await apiClient.updateMyPreferences(
          userIdRef.current,
          {
            defaultPreference: patch.defaultPreference,
            shareApproximateAreaOnly: patch.shareApproximateAreaOnly,
            hideExactFlatNumber: patch.hideExactFlatNumber,
          }
        );
        setProfile((prev) => ({
          ...prev,
          ...patch,
          defaultPreference:
            currentUser.defaultPreference ?? prev.defaultPreference,
          shareApproximateAreaOnly:
            currentUser.shareApproximateAreaOnly ?? prev.shareApproximateAreaOnly,
          hideExactFlatNumber:
            currentUser.hideExactFlatNumber ?? prev.hideExactFlatNumber,
        }));
        await pollUpdates();
        showToast({
          title: 'Preferences saved',
          type: 'success',
        });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Failed to save preferences.';
        showToast({
          title: 'Could not save preferences',
          description: message,
          type: 'error',
        });
      }
    },
    [pollUpdates, showToast]
  );

  const syncCartToServer = useCallback(
    async (restaurantId: string, nextItems: CartItem[]) => {
      try {
        await apiClient.saveCart(
          userIdRef.current,
          restaurantId,
          nextItems.map((c) => ({ itemId: c.item.id, quantity: c.quantity }))
        );
        await pollUpdates();
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Failed to persist cart to server.';
        setConnectionStatus('error');
        setConnectionError(message);
        showToast({
          title: 'Cart sync failed',
          description: message,
          type: 'error',
        });
      }
    },
    [pollUpdates, showToast]
  );

  const addToCart = useCallback(
    (restaurantId: string, item: MenuItem) => {
      const current = cartsRef.current[restaurantId] ?? [];
      const existing = current.find((c) => c.item.id === item.id);
      const nextForRest = existing
        ? current.map((c) =>
            c.item.id === item.id ? { ...c, quantity: c.quantity + 1 } : c
          )
        : [...current, { item, quantity: 1 }];
      const nextCarts = { ...cartsRef.current, [restaurantId]: nextForRest };
      cartsRef.current = nextCarts;
      setCarts(nextCarts);
      void syncCartToServer(restaurantId, nextForRest);
      showToast({
        title: `Added ${item.name}`,
        description: `Saved to ${profile.name.split(' ')[0]}'s separate cart.`,
        type: 'success',
      });
    },
    [profile.name, showToast, syncCartToServer]
  );

  const updateCartQuantity = useCallback(
    (restaurantId: string, itemId: string, delta: number) => {
      const current = cartsRef.current[restaurantId] ?? [];
      const nextForRest = current
        .map((c) =>
          c.item.id === itemId ? { ...c, quantity: c.quantity + delta } : c
        )
        .filter((c) => c.quantity > 0);
      const nextCarts = { ...cartsRef.current, [restaurantId]: nextForRest };
      cartsRef.current = nextCarts;
      setCarts(nextCarts);
      void syncCartToServer(restaurantId, nextForRest);
    },
    [syncCartToServer]
  );

  const clearCart = useCallback(
    (restaurantId: string) => {
      const nextCarts = { ...cartsRef.current, [restaurantId]: [] };
      cartsRef.current = nextCarts;
      setCarts(nextCarts);
      void syncCartToServer(restaurantId, []);
    },
    [syncCartToServer]
  );

  const getCartItems = useCallback(
    (restaurantId: string) => carts[restaurantId] ?? [],
    [carts]
  );

  const getCartSubtotal = useCallback(
    (restaurantId: string) =>
      (carts[restaurantId] ?? []).reduce(
        (sum, c) => sum + c.item.price * c.quantity,
        0
      ),
    [carts]
  );

  const getCartItemCount = useCallback(
    (restaurantId?: string) => {
      if (restaurantId) {
        return (carts[restaurantId] ?? []).reduce(
          (sum, c) => sum + c.quantity,
          0
        );
      }
      return Object.values(carts).reduce(
        (total, list) => total + list.reduce((s, c) => s + c.quantity, 0),
        0
      );
    },
    [carts]
  );

  const getActiveCartSummary = useCallback(() => {
    for (const [restId, items] of Object.entries(carts)) {
      if (items.length > 0) {
        const rest = restaurants.find((r) => r.id === restId);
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
  }, [carts, restaurants]);

  const createSharedRequest = useCallback(
    async (params: {
      restaurantId: string;
      matchingWindowMinutes: MatchingWindowMinutes;
      matchingPreference: MatchingPreference;
    }): Promise<SharedRequest | null> => {
      try {
        const { request } = await apiClient.createRequest(
          userIdRef.current,
          params
        );
        setActiveRequestId(request.id);
        await pollUpdates();
        setNotifications((prev) => [
          {
            id: `notif-${Date.now()}`,
            title: 'Shared request live',
            message: `Discoverable to nearby students for ${params.matchingWindowMinutes} minutes.`,
            time: 'Just now',
            read: false,
          },
          ...prev,
        ]);
        showToast({
          title: 'Shared request created',
          description: `Live for ${params.matchingWindowMinutes} mins in SQLite database.`,
          type: 'success',
        });
        return request;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Failed to create request.';
        showToast({
          title: 'Could not create request',
          description: message,
          type: 'error',
        });
        return null;
      }
    },
    [pollUpdates, showToast]
  );

  const joinSharedRequest = useCallback(
    async (requestId: string): Promise<{ ok: boolean; error?: string }> => {
      try {
        const { request } = await apiClient.joinRequest(
          userIdRef.current,
          requestId
        );
        setActiveRequestId(request.id);
        await pollUpdates();
        showToast({
          title: 'Joined shared request',
          description:
            request.status === 'ready'
              ? 'Minimum threshold met — you can now proceed to separate billing.'
              : 'Added to shared delivery window.',
          type: 'success',
        });
        return { ok: true };
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Unable to join request.';
        showToast({
          title: 'Cannot join request',
          description: message,
          type: 'warning',
        });
        await pollUpdates();
        return { ok: false, error: message };
      }
    },
    [pollUpdates, showToast]
  );

  const leaveSharedRequest = useCallback(
    async (requestId: string) => {
      try {
        await apiClient.leaveRequest(userIdRef.current, requestId);
        if (activeRequestId === requestId) {
          setActiveRequestId(null);
        }
        await pollUpdates();
        showToast({
          title: 'Left shared request',
          description: 'Remaining participants and delivery shares recalculated.',
          type: 'info',
        });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Unable to leave request.';
        showToast({
          title: 'Action failed',
          description: message,
          type: 'error',
        });
      }
    },
    [activeRequestId, pollUpdates, showToast]
  );

  const confirmReady = useCallback(
    async (requestId: string): Promise<{ ok: boolean; error?: string }> => {
      try {
        const { request } = await apiClient.confirmParticipantReady(
          userIdRef.current,
          requestId
        );
        await pollUpdates();
        const stage = request.lifecycleStage;
        showToast({
          title:
            stage === 'ALL_PARTICIPANTS_READY'
              ? 'Everyone is Ready!'
              : 'Your order is marked Ready',
          description:
            stage === 'ALL_PARTICIPANTS_READY'
              ? 'All participants confirmed. You can proceed to billing.'
              : 'Waiting for remaining participant(s) to confirm.',
          type: 'success',
        });
        return { ok: true };
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to confirm order readiness.';
        showToast({
          title: 'Confirmation failed',
          description: message,
          type: 'warning',
        });
        await pollUpdates();
        return { ok: false, error: message };
      }
    },
    [pollUpdates, showToast]
  );

  const simulatePeerJoin = useCallback(
    async (
      requestId: string,
      mode: 'trusted' | 'nearby' | 'far_outlier'
    ) => {
      const targetUserId =
        mode === 'trusted'
          ? 'user-aarav'
          : mode === 'nearby'
          ? 'user-priya'
          : 'user-kabir';
      const actor =
        targetUserId === userIdRef.current && mode === 'trusted'
          ? 'user-rohan'
          : targetUserId;
      try {
        await apiClient.joinRequest(actor, requestId);
        await pollUpdates();
        showToast({
          title: 'Peer joined request',
          description: 'Database updated and delivery costs recalculated.',
          type: 'success',
        });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Peer join rejected by backend.';
        showToast({
          title: 'Peer join rejected',
          description: message,
          type: 'warning',
        });
      }
    },
    [pollUpdates, showToast]
  );

  const simulatePeerLeave = useCallback(
    async (requestId: string) => {
      const req =
        requests.find((r) => r.id === requestId) ??
        myRequests.find((r) => r.id === requestId);
      const nonUser = req?.participants.filter((p) => !p.isCurrentUser && !p.hasConfirmed);
      const targetPeer = nonUser?.[nonUser.length - 1];
      if (!targetPeer) return;
      try {
        await apiClient.leaveRequest(targetPeer.id, requestId);
        await pollUpdates();
        showToast({
          title: `${targetPeer.name} left the request`,
          description: 'Cost shares recalculated cleanly.',
          type: 'warning',
        });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Could not remove peer.';
        showToast({ title: 'Error', description: message, type: 'error' });
      }
    },
    [myRequests, pollUpdates, requests, showToast]
  );

  const simulateRequestExpire = useCallback(
    async (requestId: string) => {
      try {
        await apiClient.expireRequestDemo(userIdRef.current, requestId);
        await pollUpdates();
        showToast({
          title: 'Matching window expired',
          description: 'Solo Order Fallback is now active.',
          type: 'warning',
        });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Failed to expire request.';
        showToast({ title: 'Error', description: message, type: 'error' });
      }
    },
    [pollUpdates, showToast]
  );

  const retryMatching = useCallback(
    async (requestId: string) => {
      try {
        await apiClient.retryRequest(userIdRef.current, requestId);
        await pollUpdates();
        showToast({
          title: 'Matching restarted',
          description: 'Matching window refreshed.',
          type: 'info',
        });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Could not retry matching.';
        showToast({ title: 'Error', description: message, type: 'error' });
      }
    },
    [pollUpdates, showToast]
  );

  const placeOrder = useCallback(
    async (params: {
      restaurantId: string;
      isShared: boolean;
      sharedRequestId?: string;
      paymentMethod: PaymentMethod;
      chargedDeliveryFee: number;
      participantCount: number;
      stops: DeliveryStop[];
    }): Promise<Order | null> => {
      try {
        const { order } = await apiClient.createOrder(userIdRef.current, {
          restaurantId: params.restaurantId,
          isShared: params.isShared,
          sharedRequestId: params.sharedRequestId,
          paymentMethod: params.paymentMethod,
        });
        const nextCarts = { ...cartsRef.current, [params.restaurantId]: [] };
        cartsRef.current = nextCarts;
        setCarts(nextCarts);
        await pollUpdates();
        setNotifications((prev) => [
          {
            id: `notif-${Date.now()}`,
            title: `Order ${order.id} confirmed`,
            message: order.isShared
              ? `Trip ${order.tripId} active. Separate food & payment.`
              : `Solo order placed with ${order.restaurantName}.`,
            time: 'Just now',
            read: false,
          },
          ...prev,
        ]);
        showToast({
          title: 'Order confirmed (Demo)',
          description: order.isShared
            ? `Trip ${order.tripId} assigned — saving ₹${order.savings}.`
            : `Solo order with ${order.restaurantName} placed.`,
          type: 'success',
        });
        return order;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Order confirmation failed.';
        showToast({
          title: 'Order not confirmed',
          description: message,
          type: 'error',
        });
        await pollUpdates();
        return null;
      }
    },
    [pollUpdates, showToast]
  );

  const advanceOrderTracking = useCallback(
    async (orderId: string) => {
      try {
        const { order } = await apiClient.advanceOrder(userIdRef.current, orderId);
        setOrders((prev) => prev.map((o) => (o.id === orderId ? order : o)));
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Failed to advance stage.';
        showToast({ title: 'Error', description: message, type: 'error' });
      }
    },
    [showToast]
  );

  const markNotificationsRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  }, []);

  const resetDemo = useCallback(async () => {
    try {
      await apiClient.resetDemo(userIdRef.current, true);
      setActiveRequestId(null);
      await loadForUser(userIdRef.current, true);
      showToast({
        title: 'Demo database reset',
        description: 'SQLite tables restored to fresh demo state.',
        type: 'info',
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to reset demo.';
      showToast({ title: 'Reset failed', description: message, type: 'error' });
    }
  }, [loadForUser, showToast]);

  const refreshDemoSamples = useCallback(async () => {
    try {
      await apiClient.refreshSamples(userIdRef.current);
      await pollUpdates();
      showToast({
        title: 'Demo windows refreshed',
        description: 'Untouched sample requests now have fresh countdown timers.',
        type: 'info',
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to refresh demo windows.';
      showToast({ title: 'Refresh failed', description: message, type: 'error' });
    }
  }, [pollUpdates, showToast]);

  return (
    <AppContext.Provider
      value={{
        currentUserId,
        demoPersonas,
        profile,
        locations,
        restaurants,
        menuItems,
        currentLocation,
        customLocationLabel,
        carts,
        requests,
        myRequests,
        activeRequestId,
        orders,
        notifications,
        toasts,
        connectionStatus,
        connectionError,
        isPolling,
        switchPersona,
        refreshAll,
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
        confirmReady,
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
        refreshDemoSamples,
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
