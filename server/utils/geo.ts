export interface GeoPoint {
  latitude: number;
  longitude: number;
}

const EARTH_RADIUS_KM = 6371;
export const MAX_CLUSTER_DISTANCE_KM = 2.5;
export const MAX_ROUTE_DETOUR_KM = 2.0;

/**
 * Computes great-circle distance in kilometers between two geographic coordinates
 * using the Haversine formula.
 */
export function haversineKm(a: GeoPoint, b: GeoPoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLon = Math.sin(dLon / 2);

  const h =
    sinDLat * sinDLat +
    Math.cos(lat1) * Math.cos(lat2) * sinDLon * sinDLon;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));

  return Number((EARTH_RADIUS_KM * c).toFixed(2));
}

/**
 * Estimates incremental detour in km added to a restaurant-to-cluster trip
 * based on Haversine distance from the cluster centroid / anchor.
 */
export function estimateParticipantDetourKm(
  restaurant: GeoPoint,
  participant: GeoPoint,
  anchor: GeoPoint
): number {
  const direct = haversineKm(restaurant, anchor);
  const viaParticipant =
    haversineKm(restaurant, participant) + haversineKm(participant, anchor);
  const rawDetour = Math.max(0.15, viaParticipant - direct);
  return Number(rawDetour.toFixed(2));
}

export interface FeasibilityEvaluation {
  feasible: boolean;
  reason?: string;
  maxSpreadKm: number;
  maxDetourKm: number;
}

export function evaluateGroupRouteFeasibility(
  participants: Array<{
    latitude: number;
    longitude: number;
    routeDetourKm: number;
  }>,
  maxCapacity: number
): FeasibilityEvaluation {
  if (participants.length === 0) {
    return {
      feasible: false,
      reason: 'No active participants in request.',
      maxSpreadKm: 0,
      maxDetourKm: 0,
    };
  }

  if (participants.length === 1) {
    return {
      feasible: true,
      maxSpreadKm: 0,
      maxDetourKm: participants[0].routeDetourKm,
    };
  }

  if (participants.length > maxCapacity) {
    return {
      feasible: false,
      reason: `Maximum group capacity (${maxCapacity} participants) exceeded.`,
      maxSpreadKm: 0,
      maxDetourKm: 0,
    };
  }

  let maxSpreadKm = 0;
  for (let i = 0; i < participants.length; i++) {
    for (let j = i + 1; j < participants.length; j++) {
      const dist = haversineKm(
        { latitude: participants[i].latitude, longitude: participants[i].longitude },
        { latitude: participants[j].latitude, longitude: participants[j].longitude }
      );
      if (dist > maxSpreadKm) {
        maxSpreadKm = dist;
      }
    }
  }

  const maxDetourKm = Math.max(...participants.map((p) => p.routeDetourKm));

  if (maxSpreadKm > MAX_CLUSTER_DISTANCE_KM || maxDetourKm > MAX_ROUTE_DETOUR_KM) {
    return {
      feasible: false,
      reason: `Destinations are ${maxSpreadKm.toFixed(1)} km apart and cannot be combined into an efficient delivery trip.`,
      maxSpreadKm,
      maxDetourKm,
    };
  }

  return {
    feasible: true,
    maxSpreadKm,
    maxDetourKm,
  };
}
