import {
  MatchEvaluation,
  MatchingPreference,
  ParticipantInfo,
  Restaurant,
  SharedRequest,
  StudentLocation,
  StudentProfile,
} from '../types';
import { calculateCostAllocation } from './costAllocation';
import { computeSchematicKm, evaluateRouteFeasibility } from './routeFeasibility';

export function buildUserParticipant(
  profile: StudentProfile,
  location: StudentLocation,
  restaurant: Restaurant
): ParticipantInfo {
  const detour = location.isDistantOutlier ? 2.5 : 0.25;
  return {
    id: profile.id,
    name: profile.name,
    initials: profile.initials,
    avatarColor: profile.avatarColor,
    trustGroup: profile.trustGroup,
    isTrustedCircle: true,
    accommodationLabel: location.clusterName,
    approximateZone: location.name,
    distanceFromUserKm: 0,
    routeDetourKm: detour,
    soloDeliveryFee: restaurant.individualDeliveryFee,
    coords: location.coords,
    hasConfirmed: false,
    paymentStatus: 'Pending',
    isCurrentUser: true,
  };
}

/**
 * Evaluates all active requests against the current user's selected restaurant,
 * location, time window, capacity, and trusted-circle preference.
 */
export function evaluateMatchingRequests(params: {
  requests: SharedRequest[];
  targetRestaurant: Restaurant;
  userParticipant: ParticipantInfo;
  preference: MatchingPreference;
}): MatchEvaluation[] {
  const { requests, targetRestaurant, userParticipant, preference } = params;

  const activeCandidates = requests.filter(
    (r) =>
      r.status !== 'cancelled' &&
      r.status !== 'confirmed' &&
      r.status !== 'expired' &&
      r.remainingSeconds > 0
  );

  const evaluations: MatchEvaluation[] = activeCandidates.map((req) => {
    const alreadyIn = req.participants.some((p) => p.id === userParticipant.id);
    const hypotheticalGroup = alreadyIn
      ? req.participants
      : [...req.participants, userParticipant];

    const feasibility = evaluateRouteFeasibility(targetRestaurant, hypotheticalGroup);

    let compatible = true;
    let incompatibilityReason: string | undefined;

    if (req.restaurantId !== targetRestaurant.id) {
      compatible = false;
      incompatibilityReason = 'Different restaurant — cannot combine orders.';
    } else if (!alreadyIn && req.participants.length >= req.maxParticipants) {
      compatible = false;
      incompatibilityReason = 'Group is already at maximum capacity (4 students).';
    } else if (!feasibility.feasible) {
      compatible = false;
      incompatibilityReason =
        feasibility.reason || 'Destinations are too far apart for one trip.';
    }

    const hasTrustedPeer = req.participants.some(
      (p) => !p.isCurrentUser && p.isTrustedCircle
    );
    const trustedMatchScore = hasTrustedPeer ? 2 : 1;

    const avgDistance =
      req.participants.reduce(
        (sum, p) => sum + computeSchematicKm(userParticipant.coords, p.coords),
        0
      ) / Math.max(1, req.participants.length);

    const allocation = calculateCostAllocation(
      targetRestaurant.individualDeliveryFee,
      hypotheticalGroup,
      userParticipant.id
    );

    return {
      request: req,
      compatible,
      incompatibilityReason,
      trustedMatchScore,
      hasTrustedPeer,
      distanceKm: Number(Math.max(0.2, avgDistance).toFixed(1)),
      feasibility,
      userProjectedCost: allocation.userAllocatedCost,
      userProjectedSaving: allocation.userEstimatedSaving,
    };
  });

  // Sort deterministically:
  // 1. Compatible requests first
  // 2. If preference === 'trusted_first', trusted circle requests first
  // 3. Higher projected saving / closer proximity
  return evaluations.sort((a, b) => {
    if (a.compatible !== b.compatible) return a.compatible ? -1 : 1;
    if (preference === 'trusted_first' && a.hasTrustedPeer !== b.hasTrustedPeer) {
      return a.hasTrustedPeer ? -1 : 1;
    }
    if (a.distanceKm !== b.distanceKm) return a.distanceKm - b.distanceKm;
    return a.request.id.localeCompare(b.request.id);
  });
}
