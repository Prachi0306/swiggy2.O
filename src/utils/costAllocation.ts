import {
  CostAllocationRow,
  CostAllocationSummary,
  ParticipantInfo,
} from '../types';

/**
 * Transparent, route-aware illustrative cost allocation model.
 *
 * Rules guaranteed by this model:
 * 1. Does NOT use a blind equal split when participants have different route detours.
 * 2. Computes an estimated pooled trip delivery cost based on solo baseline + incremental stop/detour overhead.
 * 3. Allocates costs proportionally to `(1 + routeDetourKm * 0.4)` so closer drops pay slightly less.
 * 4. Guarantees `sum(allocatedDeliveryFee) === estimatedPooledCost` via exact remainder adjustment.
 * 5. Guarantees no negative costs and no participant is charged more than their solo delivery cost.
 */
export function calculateCostAllocation(
  soloBaseFee: number,
  participants: ParticipantInfo[],
  currentUserId: string
): CostAllocationSummary {
  const safeSolo = Math.max(0, Math.round(soloBaseFee));

  if (participants.length <= 1) {
    const soloParticipant = participants[0];
    const row: CostAllocationRow | undefined = soloParticipant
      ? {
          participantId: soloParticipant.id,
          name: soloParticipant.name,
          isCurrentUser: soloParticipant.id === currentUserId,
          trustGroup: soloParticipant.trustGroup,
          isTrustedCircle: soloParticipant.isTrustedCircle,
          routeDetourKm: soloParticipant.routeDetourKm,
          soloDeliveryFee: safeSolo,
          allocatedDeliveryFee: safeSolo,
          estimatedSaving: 0,
        }
      : undefined;

    return {
      soloDeliveryCost: safeSolo,
      estimatedPooledCost: safeSolo,
      userAllocatedCost: safeSolo,
      userEstimatedSaving: 0,
      participantCount: participants.length,
      breakdown: row ? [row] : [],
      tiers: buildIllustrativeTiers(safeSolo),
    };
  }

  const count = participants.length;
  const totalDetour = participants.reduce((acc, p) => acc + Math.max(0.1, p.routeDetourKm), 0);

  // Pooled cost grows sub-linearly with extra stops & route detour
  // Example for solo=₹55, 2 participants (detours 0.25 + 0.35 = 0.6):
  // pooled = round(55 * 0.92 + 10 + 0.6 * 10) = 67 -> splits into ~₹32 and ~₹35
  const baseTripFee = Math.round(safeSolo * 0.9);
  const stopCoordinationOverhead = (count - 1) * 8;
  const detourCost = Math.round(totalDetour * 10);
  const rawPooled = baseTripFee + stopCoordinationOverhead + detourCost;

  // Cap pooled cost below sum of individual solo fees so shared delivery remains beneficial when feasible
  const maxAllowedPooled = participants.reduce(
    (sum, p) => sum + Math.max(0, p.soloDeliveryFee || safeSolo),
    0
  ) - count * 5;

  const estimatedPooledCost = Math.max(
    safeSolo,
    Math.min(rawPooled, Math.max(safeSolo, maxAllowedPooled))
  );

  // Route-aware weights: participants with higher route detour bear slightly more of the pooled cost
  const weights = participants.map((p) => 1 + Math.max(0.1, p.routeDetourKm) * 0.4);
  const weightSum = weights.reduce((a, b) => a + b, 0);

  const rawAllocations = participants.map((p, idx) => {
    const share = Math.round((estimatedPooledCost * weights[idx]) / weightSum);
    const individualMax = Math.max(0, p.soloDeliveryFee || safeSolo);
    return Math.max(0, Math.min(individualMax, share));
  });

  // Reconcile rounding difference so sum(allocated) === estimatedPooledCost exactly
  let currentSum = rawAllocations.reduce((a, b) => a + b, 0);
  let diff = estimatedPooledCost - currentSum;

  // Adjust last non-capped participant(s) by 1 rupee steps to preserve exact sum
  let safetyCounter = 0;
  while (diff !== 0 && safetyCounter < 50) {
    safetyCounter++;
    const step = diff > 0 ? 1 : -1;
    let changed = false;
    for (let i = rawAllocations.length - 1; i >= 0; i--) {
      if (diff === 0) break;
      const cap = Math.max(0, participants[i].soloDeliveryFee || safeSolo);
      const nextVal = rawAllocations[i] + step;
      if (nextVal >= 0 && nextVal <= cap) {
        rawAllocations[i] = nextVal;
        diff -= step;
        changed = true;
      }
    }
    if (!changed) break;
  }

  const finalPooledCost = rawAllocations.reduce((a, b) => a + b, 0);

  const breakdown: CostAllocationRow[] = participants.map((p, idx) => {
    const soloFee = Math.max(0, p.soloDeliveryFee || safeSolo);
    const allocated = rawAllocations[idx];
    return {
      participantId: p.id,
      name: p.name,
      isCurrentUser: p.id === currentUserId,
      trustGroup: p.trustGroup,
      isTrustedCircle: p.isTrustedCircle,
      routeDetourKm: p.routeDetourKm,
      soloDeliveryFee: soloFee,
      allocatedDeliveryFee: allocated,
      estimatedSaving: Math.max(0, soloFee - allocated),
    };
  });

  const userRow = breakdown.find((r) => r.isCurrentUser);
  const userAllocatedCost = userRow ? userRow.allocatedDeliveryFee : rawAllocations[0] ?? safeSolo;
  const userSoloCost = userRow ? userRow.soloDeliveryFee : safeSolo;
  const userEstimatedSaving = Math.max(0, userSoloCost - userAllocatedCost);

  const tiers = buildIllustrativeTiers(userSoloCost).map((tier) =>
    tier.count === count
      ? {
          count,
          estimatedCost: userAllocatedCost,
          estimatedSaving: userEstimatedSaving,
        }
      : tier
  );

  return {
    soloDeliveryCost: userSoloCost,
    estimatedPooledCost: finalPooledCost,
    userAllocatedCost,
    userEstimatedSaving,
    participantCount: count,
    breakdown,
    tiers,
  };
}

function buildIllustrativeTiers(soloFee: number) {
  const twoPerson = Math.round(soloFee * 0.58);
  const threePerson = Math.round(soloFee * 0.44);
  const fourPerson = Math.round(soloFee * 0.36);

  return [
    { count: 1, estimatedCost: soloFee, estimatedSaving: 0 },
    { count: 2, estimatedCost: twoPerson, estimatedSaving: Math.max(0, soloFee - twoPerson) },
    { count: 3, estimatedCost: threePerson, estimatedSaving: Math.max(0, soloFee - threePerson) },
    { count: 4, estimatedCost: fourPerson, estimatedSaving: Math.max(0, soloFee - fourPerson) },
  ];
}
