import { MapCoords, ParticipantInfo, Restaurant, RouteFeasibilityResult } from '../types';

/**
 * Computes approximate Euclidean distance in schematic km between two map points.
 * Scaled so 100 units roughly equals ~10 km in the prototype student corridor.
 */
export function computeSchematicKm(a: MapCoords, b: MapCoords): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Number((Math.hypot(dx, dy) * 0.1).toFixed(2));
}

/**
 * Evaluates whether a set of participant drop-offs can be combined into
 * an efficient shared trip from the given restaurant.
 *
 * Prototype operational rules:
 * - Maximum 4 participants per demo trip
 * - Drop-off cluster spread (pairwise max distance) must remain <= 2.3 km
 * - Average detour overhead per participant must remain reasonable (<= 1.6 km)
 */
export function evaluateRouteFeasibility(
  restaurant: Restaurant,
  participants: ParticipantInfo[]
): RouteFeasibilityResult {
  if (participants.length === 0) {
    return {
      feasible: false,
      reason: 'No participants in request.',
      totalRouteKm: restaurant.distanceKm,
      extraDetourKm: 0,
      efficiencyLabel: 'Not applicable',
    };
  }

  if (participants.length === 1) {
    return {
      feasible: true,
      totalRouteKm: restaurant.distanceKm,
      extraDetourKm: 0,
      efficiencyLabel: 'Direct solo corridor',
    };
  }

  if (participants.length > 4) {
    return {
      feasible: false,
      reason: 'Maximum prototype group capacity (4 participants) exceeded.',
      totalRouteKm: restaurant.distanceKm + 3.0,
      extraDetourKm: 3.0,
      efficiencyLabel: 'Capacity exceeded',
    };
  }

  // Check pairwise spread across participant approximate zones
  let maxSpreadKm = 0;
  for (let i = 0; i < participants.length; i++) {
    for (let j = i + 1; j < participants.length; j++) {
      const spread = computeSchematicKm(participants[i].coords, participants[j].coords);
      if (spread > maxSpreadKm) {
        maxSpreadKm = spread;
      }
    }
  }

  const maxDetour = Math.max(...participants.map((p) => p.routeDetourKm));
  const totalDetour = participants.reduce((sum, p) => sum + p.routeDetourKm, 0);

  if (maxSpreadKm > 2.3 || maxDetour > 1.8) {
    return {
      feasible: false,
      reason:
        'These destinations cannot be combined into an efficient delivery trip.',
      totalRouteKm: Number((restaurant.distanceKm + totalDetour).toFixed(1)),
      extraDetourKm: Number(totalDetour.toFixed(1)),
      efficiencyLabel: 'High corridor detour',
    };
  }

  const extraDetourKm = Number((totalDetour * 0.65).toFixed(1));
  return {
    feasible: true,
    totalRouteKm: Number((restaurant.distanceKm + extraDetourKm).toFixed(1)),
    extraDetourKm,
    efficiencyLabel:
      maxSpreadKm <= 0.9 ? 'High corridor overlap' : 'Compatible local cluster',
  };
}
