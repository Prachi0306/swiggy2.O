import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useLocation } from 'react-router-dom';
import {
  INITIAL_STUDENT_PROFILE,
  MENU_ITEMS,
  RESTAURANTS,
  STUDENT_LOCATIONS,
} from '../data/mockData';
import { apiClient } from '../services/api';
import {
  cartsEqual,
  mapStoredCarts,
  mergeServerCarts,
  shouldCommitSyncResult,
} from '../utils/syncGuards';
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
  isInitialLoading: boolean;
  isServerReady: boolean;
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
  const [hasSyncedInitial, setHasSyncedInitial] = useState(false);

  const location = useLocation();
  const userIdRef = useRef(currentUserId);
  userIdRef.current = currentUserId;
  const menuItemsRef = useRef<MenuItem[]>(menuItems);
  menuItemsRef.current = menuItems;

  const creatingRequestRef = useRef(false);
  const initialBootDoneRef = useRef(false);
  const personaEpochRef = useRef(0);
  const syncSeqRef = useRef(0);
  const loadAbortRef = useRef<AbortController | null>(null);
  const pollAbortRef = useRef<AbortController | null>(null);
  const pollInFlightRef = useRef(false);
  const pendingCartRestaurantsRef = useRef<Set<string>>(new Set());
  const pendingProfileSyncRef = useRef(false);
  const profileRef = useRef<StudentProfile>(profile);
  profileRef.current = profile;
  const customLocationLabelRef = useRef<string>(customLocationLabel);
  customLocationLabelRef.current = customLocationLabel;
  const cartWriteSeqRef = useRef<Record<string, number>>({});
  const cartWriteChainRef = useRef<Record<string, Promise<void>>>({});
  const lastSyncedPathRef = useRef(location.pathname);

  const applySyncedUser = useCallback((user: DemoPersona) => {
    const mappedLoc = mapPersonaToLocation(user);
    const nextProfile: StudentProfile = {
      id: user.id,
      name: user.name,
      initials: user.initials,
      avatarColor: user.avatarColor,
      locationId: user.locationId ?? mappedLoc.id,
      accommodationLabel: user.accommodationCluster,
      trustGroup: user.trustGroup,
      defaultPreference: user.defaultPreference ?? 'trusted_first',
      shareApproximateAreaOnly: user.shareApproximateAreaOnly ?? true,
      hideExactFlatNumber: user.hideExactFlatNumber ?? true,
    };

    const prev = profileRef.current;
    const profileChanged =
      prev.id !== nextProfile.id ||
      prev.name !== nextProfile.name ||
      prev.initials !== nextProfile.initials ||
      prev.avatarColor !== nextProfile.avatarColor ||
      prev.locationId !== nextProfile.locationId ||
      prev.accommodationLabel !== nextProfile.accommodationLabel ||
      prev.trustGroup !== nextProfile.trustGroup ||
      prev.defaultPreference !== nextProfile.defaultPreference ||
      prev.shareApproximateAreaOnly !== nextProfile.shareApproximateAreaOnly ||
      prev.hideExactFlatNumber !== nextProfile.hideExactFlatNumber;

    if (profileChanged) {
      profileRef.current = nextProfile;
      setProfile(nextProfile);
    }

    if (customLocationLabelRef.current !== user.accommodationCluster) {
      customLocationLabelRef.current = user.accommodationCluster;
      setCustomLocationLabel(user.accommodationCluster);
    }
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (toast: Omit<ToastMessage, 'id'>) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => {
        const hasIdentical = prev.some(
          (t) =>
            t.type === toast.type &&
            t.title === toast.title &&
            t.description === toast.description
        );
        if (hasIdentical) return prev;
        return [...prev.slice(-2), { ...toast, id }];
      });
      window.setTimeout(() => {
        dismissToast(id);
      }, 3800);
    },
    [dismissToast]
  );

  const ensureInitialSyncReady = useCallback(() => {
    if (initialBootDoneRef.current) return true;
    showToast({
      title: 'Connecting to live server',
      description: 'Please wait a moment for initial synchronization to complete.',
      type: 'info',
    });
    return false;
  }, [showToast]);

  const loadForUser = useCallback(
    async (userId: string, showInitialSkeleton = false) => {
      loadAbortRef.current?.abort();
      pollAbortRef.current?.abort();
      pollInFlightRef.current = false;

      const controller = new AbortController();
      loadAbortRef.current = controller;
      const capturedEpoch = personaEpochRef.current;
      const startedSeq = ++syncSeqRef.current;

      if (showInitialSkeleton) {
        setConnectionStatus('loading');
      } else {
        setIsPolling(true);
      }

      try {
        const [boot, reqRes, myReqRes, ordRes] = await Promise.all([
          apiClient.bootstrap(userId, controller.signal),
          apiClient.listRequests(userId, undefined, controller.signal),
          apiClient.listMyRequests(userId, controller.signal),
          apiClient.listOrders(userId, controller.signal),
        ]);

        if (
          !shouldCommitSyncResult({
            aborted: controller.signal.aborted,
            capturedEpoch,
            currentEpoch: personaEpochRef.current,
            capturedUserId: userId,
            currentUserId: userIdRef.current,
            startedSeq,
            currentSeq: syncSeqRef.current,
            force: true,
          })
        ) {
          return;
        }

        initialBootDoneRef.current = true;
        setHasSyncedInitial(true);
        setDemoPersonas(boot.users.filter((u) => u.isDemoPersona));
        if (Array.isArray(boot.locations) && boot.locations.length > 0) {
          setLocations(boot.locations);
        }
        setRestaurants(boot.restaurants);
        setMenuItems(boot.menuItems);
        menuItemsRef.current = boot.menuItems;

        applySyncedUser(boot.currentUser);

        const serverCarts = mapStoredCarts(boot.carts, boot.menuItems);
        const mergedCarts = mergeServerCarts(
          cartsRef.current,
          serverCarts,
          pendingCartRestaurantsRef.current
        );
        cartsRef.current = mergedCarts;
        setCarts(mergedCarts);
        setRequests(reqRes.requests);
        setMyRequests(myReqRes.requests);
        setOrders(ordRes.orders);
        setConnectionStatus('connected');
        setConnectionError(null);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        if (
          capturedEpoch !== personaEpochRef.current ||
          userIdRef.current !== userId
        ) {
          return;
        }
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to connect to the backend API.';
        setConnectionStatus('error');
        setConnectionError(message);
      } finally {
        if (loadAbortRef.current === controller) {
          setIsPolling(false);
        }
      }
    },
    []
  );

  const pollUpdates = useCallback(
    async (options?: { force?: boolean; bumpSeq?: boolean }) => {
      if (!initialBootDoneRef.current) {
        return;
      }
      const force = Boolean(options?.force);
      if (options?.bumpSeq) {
        syncSeqRef.current += 1;
      }

      if (!force && pollInFlightRef.current) {
        return;
      }
      if (force && pollAbortRef.current) {
        pollAbortRef.current.abort();
      }

      const controller = new AbortController();
      pollAbortRef.current = controller;
      pollInFlightRef.current = true;

      const uid = userIdRef.current;
      const capturedEpoch = personaEpochRef.current;
      const startedSeq = syncSeqRef.current;

      setIsPolling(true);
      try {
        const [reqRes, myReqRes, ordRes, cartRes, meRes] = await Promise.all([
          apiClient.listRequests(uid, undefined, controller.signal),
          apiClient.listMyRequests(uid, controller.signal),
          apiClient.listOrders(uid, controller.signal),
          apiClient.getCarts(uid, controller.signal),
          apiClient.getMe(uid, controller.signal),
        ]);

        if (
          !shouldCommitSyncResult({
            aborted: controller.signal.aborted,
            capturedEpoch,
            currentEpoch: personaEpochRef.current,
            capturedUserId: uid,
            currentUserId: userIdRef.current,
            startedSeq,
            currentSeq: syncSeqRef.current,
            force,
          })
        ) {
          return;
        }

        setRequests(reqRes.requests);
        setMyRequests(myReqRes.requests);
        setOrders(ordRes.orders);

        if (!pendingProfileSyncRef.current) {
          applySyncedUser(meRes.currentUser);
        }

        const serverCarts = mapStoredCarts(cartRes.carts, menuItemsRef.current);
        const mergedCarts = mergeServerCarts(
          cartsRef.current,
          serverCarts,
          pendingCartRestaurantsRef.current
        );
        if (!cartsEqual(cartsRef.current, mergedCarts)) {
          cartsRef.current = mergedCarts;
          setCarts(mergedCarts);
        }

        setConnectionStatus('connected');
        setConnectionError(null);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        if (
          capturedEpoch !== personaEpochRef.current ||
          userIdRef.current !== uid
        ) {
          return;
        }
        // Preserve existing valid state on temporary network interruption
        const message =
          err instanceof Error
            ? err.message
            : 'Lost connection to backend API.';
        setConnectionStatus('error');
        setConnectionError(message);
      } finally {
        if (pollAbortRef.current === controller) {
          pollInFlightRef.current = false;
          setIsPolling(false);
        }
      }
    },
    []
  );

  // Initial load on mount & persona changes
  useEffect(() => {
    const showSkeleton = !initialBootDoneRef.current;
    void loadForUser(currentUserId, showSkeleton);
    return () => {
      loadAbortRef.current?.abort();
    };
  }, [currentUserId, loadForUser]);

  // Background polling every 2.5 seconds (pauses when tab hidden or before initial sync completes)
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (initialBootDoneRef.current && document.visibilityState === 'visible') {
        void pollUpdates();
      }
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [pollUpdates]);

  // Immediate refresh on tab visibility, window focus, and network reconnect (only after initial sync)
  useEffect(() => {
    const handleVisibility = () => {
      if (initialBootDoneRef.current && document.visibilityState === 'visible') {
        void pollUpdates({ force: true });
      }
    };
    const handleFocus = () => {
      if (initialBootDoneRef.current) {
        void pollUpdates({ force: true });
      }
    };
    const handleOnline = () => {
      if (initialBootDoneRef.current) {
        void pollUpdates({ force: true });
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('online', handleOnline);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('online', handleOnline);
    };
  }, [pollUpdates]);

  // Silent background refresh on route navigation
  useEffect(() => {
    if (lastSyncedPathRef.current !== location.pathname) {
      lastSyncedPathRef.current = location.pathname;
      if (initialBootDoneRef.current) {
        void pollUpdates({ force: true });
      }
    }
  }, [location.pathname, pollUpdates]);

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
      setMyRequests((prev) =>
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
      if (!ensureInitialSyncReady()) return;
      try {
        sessionStorage.setItem(SESSION_USER_KEY, userId);
      } catch {
        // Ignore sessionStorage errors
      }
      if (userId === userIdRef.current) {
        await loadForUser(userId, false);
        return;
      }

      // Advance epoch synchronously & abort any pending requests for previous persona
      personaEpochRef.current += 1;
      syncSeqRef.current += 1;
      loadAbortRef.current?.abort();
      pollAbortRef.current?.abort();
      pollInFlightRef.current = false;
      pendingCartRestaurantsRef.current.clear();
      pendingProfileSyncRef.current = false;
      cartWriteSeqRef.current = {};

      // Synchronously clear previous persona state so stale persona data never leaks
      userIdRef.current = userId;
      cartsRef.current = {};
      setCarts({});
      setRequests([]);
      setMyRequests([]);
      setOrders([]);
      setNotifications([]);
      setActiveRequestId(null);
      setCurrentUserId(userId);

      const target = demoPersonas.find((u) => u.id === userId);
      showToast({
        title: `Switched demo user to ${target?.name ?? userId}`,
        description: 'Session identity, cart, and orders are isolated to this browser tab.',
        type: 'info',
      });
    },
    [demoPersonas, loadForUser, showToast]
  );

  const refreshAll = useCallback(async () => {
    await loadForUser(userIdRef.current, !initialBootDoneRef.current);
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
      if (!ensureInitialSyncReady()) return;
      const uid = userIdRef.current;
      const capturedEpoch = personaEpochRef.current;
      pendingProfileSyncRef.current = true;
      try {
        const { currentUser } = await apiClient.updateMyLocation(uid, {
          locationId,
          customLabel,
        });
        if (capturedEpoch !== personaEpochRef.current || userIdRef.current !== uid) {
          return;
        }
        applySyncedUser(currentUser);
        pendingProfileSyncRef.current = false;
        await pollUpdates({ force: true, bumpSeq: true });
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
      } finally {
        if (capturedEpoch === personaEpochRef.current && userIdRef.current === uid) {
          pendingProfileSyncRef.current = false;
        }
      }
    },
    [applySyncedUser, pollUpdates, showToast]
  );

  const updateProfile = useCallback(
    async (patch: Partial<StudentProfile>) => {
      if (!ensureInitialSyncReady()) return;
      const uid = userIdRef.current;
      const capturedEpoch = personaEpochRef.current;
      pendingProfileSyncRef.current = true;
      try {
        const { currentUser } = await apiClient.updateMyPreferences(uid, {
          defaultPreference: patch.defaultPreference,
          shareApproximateAreaOnly: patch.shareApproximateAreaOnly,
          hideExactFlatNumber: patch.hideExactFlatNumber,
        });
        if (capturedEpoch !== personaEpochRef.current || userIdRef.current !== uid) {
          return;
        }
        applySyncedUser(currentUser);
        pendingProfileSyncRef.current = false;
        await pollUpdates({ force: true, bumpSeq: true });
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
      } finally {
        if (capturedEpoch === personaEpochRef.current && userIdRef.current === uid) {
          pendingProfileSyncRef.current = false;
        }
      }
    },
    [applySyncedUser, pollUpdates, showToast]
  );

  const syncCartToServer = useCallback(
    async (restaurantId: string, nextItems: CartItem[]) => {
      const uid = userIdRef.current;
      const capturedEpoch = personaEpochRef.current;
      const seq = (cartWriteSeqRef.current[restaurantId] ?? 0) + 1;
      cartWriteSeqRef.current[restaurantId] = seq;
      pendingCartRestaurantsRef.current.add(restaurantId);

      const prevChain = cartWriteChainRef.current[restaurantId] ?? Promise.resolve();
      const nextChain = prevChain
        .catch(() => undefined)
        .then(async () => {
          if (capturedEpoch !== personaEpochRef.current || userIdRef.current !== uid) {
            return;
          }
          try {
            await apiClient.saveCart(
              uid,
              restaurantId,
              nextItems.map((c) => ({ itemId: c.item.id, quantity: c.quantity }))
            );
            if (capturedEpoch !== personaEpochRef.current || userIdRef.current !== uid) {
              return;
            }
            if (cartWriteSeqRef.current[restaurantId] === seq) {
              pendingCartRestaurantsRef.current.delete(restaurantId);
              await pollUpdates({ force: true, bumpSeq: true });
            }
          } catch (err) {
            if (capturedEpoch !== personaEpochRef.current || userIdRef.current !== uid) {
              return;
            }
            if (cartWriteSeqRef.current[restaurantId] === seq) {
              pendingCartRestaurantsRef.current.delete(restaurantId);
            }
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
        });

      cartWriteChainRef.current[restaurantId] = nextChain;
      await nextChain;
    },
    [pollUpdates, showToast]
  );

  const invalidateLocalReadiness = useCallback((restaurantId: string) => {
    const uid = userIdRef.current;
    const apply = (list: typeof requests) =>
      list.map((req) => {
        if (
          req.restaurantId !== restaurantId ||
          !req.isUserInvolved ||
          req.hasUserConfirmed ||
          (req.status !== 'waiting' && req.status !== 'ready') ||
          !req.hasUserCartReady
        ) {
          return req;
        }
        const updatedParticipants = req.participants.map((p) =>
          p.id === uid || p.isCurrentUser ? { ...p, cartReady: false } : p
        );
        const someReady = updatedParticipants.some(
          (p) => p.hasConfirmed || p.cartReady
        );
        return {
          ...req,
          hasUserCartReady: false,
          status: 'waiting' as const,
          lifecycleStage:
            updatedParticipants.length < req.minParticipants
              ? ('WAITING_FOR_PARTICIPANTS' as const)
              : someReady
              ? ('AWAITING_CONFIRMATIONS' as const)
              : ('COLLECTING_CARTS' as const),
          participants: updatedParticipants,
        };
      });
    setRequests((prev) => apply(prev));
    setMyRequests((prev) => apply(prev));
  }, []);

  const addToCart = useCallback(
    (restaurantId: string, item: MenuItem) => {
      if (!ensureInitialSyncReady()) return;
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
      invalidateLocalReadiness(restaurantId);
      void syncCartToServer(restaurantId, nextForRest);
      showToast({
        title: `Added ${item.name}`,
        description: `Saved to ${profile.name.split(' ')[0]}'s separate cart.`,
        type: 'success',
      });
    },
    [invalidateLocalReadiness, profile.name, showToast, syncCartToServer]
  );

  const updateCartQuantity = useCallback(
    (restaurantId: string, itemId: string, delta: number) => {
      if (!ensureInitialSyncReady()) return;
      const current = cartsRef.current[restaurantId] ?? [];
      const nextForRest = current
        .map((c) =>
          c.item.id === itemId ? { ...c, quantity: c.quantity + delta } : c
        )
        .filter((c) => c.quantity > 0);
      const nextCarts = { ...cartsRef.current, [restaurantId]: nextForRest };
      cartsRef.current = nextCarts;
      setCarts(nextCarts);
      invalidateLocalReadiness(restaurantId);
      void syncCartToServer(restaurantId, nextForRest);
    },
    [invalidateLocalReadiness, syncCartToServer]
  );

  const clearCart = useCallback(
    (restaurantId: string) => {
      if (!ensureInitialSyncReady()) return;
      const nextCarts = { ...cartsRef.current, [restaurantId]: [] };
      cartsRef.current = nextCarts;
      setCarts(nextCarts);
      invalidateLocalReadiness(restaurantId);
      void syncCartToServer(restaurantId, []);
    },
    [invalidateLocalReadiness, syncCartToServer]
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
      if (!ensureInitialSyncReady()) return null;
      if (creatingRequestRef.current) {
        return null;
      }
      creatingRequestRef.current = true;
      try {
        const { request } = await apiClient.createRequest(
          userIdRef.current,
          params
        );
        setActiveRequestId(request.id);
        await pollUpdates({ force: true, bumpSeq: true });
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
      } finally {
        creatingRequestRef.current = false;
      }
    },
    [pollUpdates, showToast]
  );

  const joinSharedRequest = useCallback(
    async (requestId: string): Promise<{ ok: boolean; error?: string }> => {
      if (!ensureInitialSyncReady()) {
        return { ok: false, error: 'Waiting for initial server sync.' };
      }
      try {
        const { request } = await apiClient.joinRequest(
          userIdRef.current,
          requestId
        );
        setActiveRequestId(request.id);
        await pollUpdates({ force: true, bumpSeq: true });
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
        await pollUpdates({ force: true, bumpSeq: true });
        return { ok: false, error: message };
      }
    },
    [pollUpdates, showToast]
  );

  const leaveSharedRequest = useCallback(
    async (requestId: string) => {
      if (!ensureInitialSyncReady()) return;
      try {
        await apiClient.leaveRequest(userIdRef.current, requestId);
        if (activeRequestId === requestId) {
          setActiveRequestId(null);
        }
        await pollUpdates({ force: true, bumpSeq: true });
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
      if (!ensureInitialSyncReady()) {
        return { ok: false, error: 'Waiting for initial server sync.' };
      }
      try {
        const { request } = await apiClient.confirmParticipantReady(
          userIdRef.current,
          requestId
        );
        await pollUpdates({ force: true, bumpSeq: true });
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
        await pollUpdates({ force: true, bumpSeq: true });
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
      if (!ensureInitialSyncReady()) return;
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
        await pollUpdates({ force: true, bumpSeq: true });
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
      if (!ensureInitialSyncReady()) return;
      const req =
        requests.find((r) => r.id === requestId) ??
        myRequests.find((r) => r.id === requestId);
      const nonUser = req?.participants.filter((p) => !p.isCurrentUser && !p.hasConfirmed);
      const targetPeer = nonUser?.[nonUser.length - 1];
      if (!targetPeer) return;
      try {
        await apiClient.leaveRequest(targetPeer.id, requestId);
        await pollUpdates({ force: true, bumpSeq: true });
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
      if (!ensureInitialSyncReady()) return;
      try {
        await apiClient.expireRequestDemo(userIdRef.current, requestId);
        await pollUpdates({ force: true, bumpSeq: true });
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
      if (!ensureInitialSyncReady()) return;
      try {
        await apiClient.retryRequest(userIdRef.current, requestId);
        await pollUpdates({ force: true, bumpSeq: true });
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
      if (!ensureInitialSyncReady()) return null;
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
        await pollUpdates({ force: true, bumpSeq: true });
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
        await pollUpdates({ force: true, bumpSeq: true });
        return null;
      }
    },
    [pollUpdates, showToast]
  );

  const advanceOrderTracking = useCallback(
    async (orderId: string) => {
      if (!ensureInitialSyncReady()) return;
      const uid = userIdRef.current;
      const capturedEpoch = personaEpochRef.current;
      try {
        const { order } = await apiClient.advanceOrder(uid, orderId);
        if (capturedEpoch !== personaEpochRef.current || userIdRef.current !== uid) {
          return;
        }
        setOrders((prev) => prev.map((o) => (o.id === orderId ? order : o)));
        await pollUpdates({ force: true, bumpSeq: true });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Failed to advance stage.';
        showToast({ title: 'Error', description: message, type: 'error' });
      }
    },
    [pollUpdates, showToast]
  );

  const markNotificationsRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  }, []);

  const resetDemo = useCallback(async () => {
    if (!ensureInitialSyncReady()) return;
    try {
      await apiClient.resetDemo(userIdRef.current, true);
      pendingCartRestaurantsRef.current.clear();
      cartWriteSeqRef.current = {};
      setActiveRequestId(null);
      await loadForUser(userIdRef.current, false);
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
    if (!ensureInitialSyncReady()) return;
    try {
      await apiClient.refreshSamples(userIdRef.current);
      await pollUpdates({ force: true, bumpSeq: true });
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
        isInitialLoading: !hasSyncedInitial && connectionStatus === 'loading',
        isServerReady: hasSyncedInitial,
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
