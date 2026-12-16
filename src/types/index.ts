export type AccommodationType =
  | 'pg'
  | 'rented_flat'
  | 'shared_apartment'
  | 'student_community';

export type TrustGroup =
  | 'Same PG'
  | 'Same Apartment'
  | 'Known Student Circle'
  | 'Nearby Student Community';

export type MatchingPreference = 'trusted_first' | 'nearby_all';

export type MatchingWindowMinutes = 5 | 10;

export interface MapCoords {
  /** Normalized 0..100 coordinates on schematic local map */
  x: number;
  y: number;
}

export interface StudentLocation {
  id: string;
  name: string;
  clusterName: string;
  accommodationType: AccommodationType;
  accommodationLabel: string;
  radiusLabel: string;
  coords: MapCoords;
  isDistantOutlier?: boolean;
}

export interface StudentProfile {
  id: string;
  name: string;
  initials: string;
  avatarColor: string;
  locationId: string;
  accommodationLabel: string;
  trustGroup: TrustGroup;
  defaultPreference: MatchingPreference;
  shareApproximateAreaOnly: boolean;
  hideExactFlatNumber: boolean;
}

export interface MenuItem {
  id: string;
  restaurantId: string;
  name: string;
  description: string;
  price: number;
  category: string;
  isVeg: boolean;
  isBestseller?: boolean;
  imageUrl: string;
}

export interface Restaurant {
  id: string;
  name: string;
  cuisine: string;
  rating: number;
  ratingNote: string;
  deliveryTimeMin: number;
  distanceKm: number;
  individualDeliveryFee: number;
  illustrativeTiers?: Array<{
    count: number;
    estimatedCost: number;
    estimatedSaving: number;
  }>;
  bannerUrl: string;
  logoText: string;
  logoBg: string;
  priceForTwo: string;
  coords: MapCoords;
  areaName: string;
}

export interface CartItem {
  item: MenuItem;
  quantity: number;
}

export type SharedRequestStatus =
  | 'waiting'
  | 'ready'
  | 'expired'
  | 'infeasible'
  | 'confirmed'
  | 'cancelled';

export interface ParticipantInfo {
  id: string;
  name: string;
  initials: string;
  avatarColor: string;
  trustGroup: TrustGroup;
  isTrustedCircle: boolean;
  accommodationLabel: string;
  approximateZone: string;
  distanceFromUserKm: number;
  routeDetourKm: number;
  soloDeliveryFee: number;
  coords: MapCoords;
  hasConfirmed: boolean;
  cartReady?: boolean;
  cartReadyAt?: string;
  paymentStatus: 'Pending' | 'Paid (Demo)';
  isCurrentUser?: boolean;
}

export type GroupLifecycleStage =
  | 'WAITING_FOR_PARTICIPANTS'
  | 'COLLECTING_CARTS'
  | 'AWAITING_CONFIRMATIONS'
  | 'ALL_PARTICIPANTS_READY'
  | 'INDIVIDUAL_CHECKOUT'
  | 'SHARED_TRIP_CONFIRMED';

export interface DemoPersona {
  id: string;
  name: string;
  initials: string;
  avatarColor: string;
  accommodationCluster: string;
  accommodationLabel: string;
  trustGroup: TrustGroup;
  approximateLatitude?: number;
  approximateLongitude?: number;
  coords: MapCoords;
  locationId?: string;
  defaultPreference?: MatchingPreference;
  shareApproximateAreaOnly?: boolean;
  hideExactFlatNumber?: boolean;
  isDemoPersona?: boolean;
}

export interface SharedRequest {
  id: string;
  restaurantId: string;
  creatorId: string;
  creatorName: string;
  matchingWindowMinutes: MatchingWindowMinutes;
  matchingPreference: MatchingPreference;
  status: SharedRequestStatus;
  lifecycleStage?: GroupLifecycleStage;
  createdAt: string;
  expiresAt?: string;
  expiredAt?: string;
  remainingSeconds: number;
  minParticipants: number;
  maxParticipants: number;
  participants: ParticipantInfo[];
  approximateArea: string;
  tripId?: string;
  isUserInvolved: boolean;
  hasUserConfirmed?: boolean;
  hasUserCartReady?: boolean;
  infeasibleReason?: string;
  compatible?: boolean;
  incompatibilityReason?: string;
  hasTrustedPeer?: boolean;
  distanceKm?: number;
  feasibility?: {
    feasible: boolean;
    reason?: string;
    maxSpreadKm: number;
    maxDetourKm: number;
  };
  costAllocation?: {
    reconcilable: boolean;
    reason?: string;
    soloDeliveryCost: number;
    estimatedPooledCost: number;
    userAllocatedCost: number;
    userEstimatedSaving: number;
    participantCount: number;
    breakdown: CostAllocationRow[];
    tiers: Array<{
      count: number;
      estimatedCost: number;
      estimatedSaving: number;
    }>;
    allocations: Array<{
      userId: string;
      soloDeliveryFee: number;
      allocatedDeliveryFee: number;
      estimatedSaving: number;
    }>;
  };
}

export interface OrderItemSnapshot {
  id: string;
  name: string;
  price: number;
  quantity: number;
  isVeg: boolean;
}

export interface DeliveryStop {
  id: string;
  label: string;
  areaLabel: string;
  isCurrentUser: boolean;
  completed: boolean;
  etaMinutes: number;
  coords: MapCoords;
}

export type PaymentMethod = 'UPI' | 'Card' | 'Cash on Delivery';

export interface Order {
  id: string;
  restaurantId: string;
  restaurantName: string;
  restaurantArea: string;
  restaurantCoords: MapCoords;
  isShared: boolean;
  sharedRequestId?: string;
  tripId?: string;
  deliveryPartnerName: string;
  deliveryPartnerPhoneMasked: string;
  items: OrderItemSnapshot[];
  foodSubtotal: number;
  soloDeliveryFee: number;
  chargedDeliveryFee: number;
  savings: number;
  totalAmount: number;
  paymentMethod: PaymentMethod;
  paymentStatus: string;
  createdAt: string;
  trackingStageIndex: number;
  stops: DeliveryStop[];
  participantCount: number;
}

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  type: 'success' | 'info' | 'warning' | 'error';
}

export interface CostAllocationRow {
  participantId: string;
  name: string;
  isCurrentUser: boolean;
  trustGroup: TrustGroup;
  isTrustedCircle: boolean;
  routeDetourKm: number;
  soloDeliveryFee: number;
  allocatedDeliveryFee: number;
  estimatedSaving: number;
}

export interface CostAllocationSummary {
  soloDeliveryCost: number;
  estimatedPooledCost: number;
  userAllocatedCost: number;
  userEstimatedSaving: number;
  participantCount: number;
  breakdown: CostAllocationRow[];
  tiers: Array<{
    count: number;
    estimatedCost: number;
    estimatedSaving: number;
  }>;
}

export interface RouteFeasibilityResult {
  feasible: boolean;
  reason?: string;
  totalRouteKm: number;
  extraDetourKm: number;
  efficiencyLabel: string;
}

export interface MatchEvaluation {
  request: SharedRequest;
  compatible: boolean;
  incompatibilityReason?: string;
  trustedMatchScore: number;
  hasTrustedPeer: boolean;
  distanceKm: number;
  feasibility: RouteFeasibilityResult;
  userProjectedCost: number;
  userProjectedSaving: number;
}
