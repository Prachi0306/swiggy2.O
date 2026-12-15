export interface AllocationInputParticipant {
  userId: string;
  soloDeliveryFee: number;
  routeDetourKm: number;
}

export interface AllocationOutputRow {
  userId: string;
  soloDeliveryFee: number;
  allocatedDeliveryFee: number;
  estimatedSaving: number;
}

export interface ServerAllocationResult {
  reconcilable: boolean;
  reason?: string;
  estimatedPooledCost: number;
  allocations: AllocationOutputRow[];
}

/**
 * Route-aware delivery cost allocation for backend persistence.
 *
 * Guarantees:
 * - No negative allocations
 * - No participant pays more than their soloDeliveryFee
 * - Sum of allocations equals estimatedPooledCost exactly
 * - If pooled cost exceeds sum of individual solo caps (cannot be reconciled),
 *   returns reconcilable: false so the caller marks the group infeasible.
 */
export function allocateSharedDeliveryCosts(
  soloBaseFee: number,
  participants: AllocationInputParticipant[]
): ServerAllocationResult {
  const safeSolo = Math.max(0, Math.round(soloBaseFee));

  if (participants.length === 0) {
    return {
      reconcilable: false,
      reason: 'No active participants to allocate costs.',
      estimatedPooledCost: 0,
      allocations: [],
    };
  }

  if (participants.length === 1) {
    const p = participants[0];
    const soloFee = Math.max(0, Math.round(p.soloDeliveryFee || safeSolo));
    return {
      reconcilable: true,
      estimatedPooledCost: soloFee,
      allocations: [
        {
          userId: p.userId,
          soloDeliveryFee: soloFee,
          allocatedDeliveryFee: soloFee,
          estimatedSaving: 0,
        },
      ],
    };
  }

  const count = participants.length;
  const totalDetour = participants.reduce(
    (sum, p) => sum + Math.max(0.1, p.routeDetourKm),
    0
  );

  const baseTripFee = Math.round(safeSolo * 0.9);
  const stopCoordinationOverhead = (count - 1) * 8;
  const detourCost = Math.round(totalDetour * 10);
  const estimatedPooledCost = Math.max(
    safeSolo,
    baseTripFee + stopCoordinationOverhead + detourCost
  );

  const totalSoloCap = participants.reduce(
    (sum, p) => sum + Math.max(0, Math.round(p.soloDeliveryFee || safeSolo)),
    0
  );

  // If the pooled route cost cannot be covered within participants' solo fee caps, fail explicitly
  if (estimatedPooledCost > totalSoloCap) {
    return {
      reconcilable: false,
      reason:
        'Estimated pooled delivery cost exceeds individual solo delivery caps and cannot be reconciled.',
      estimatedPooledCost,
      allocations: [],
    };
  }

  const weights = participants.map((p) => 1 + Math.max(0.1, p.routeDetourKm) * 0.4);
  const weightSum = weights.reduce((a, b) => a + b, 0);

  const rawAllocations = participants.map((p, idx) => {
    const cap = Math.max(0, Math.round(p.soloDeliveryFee || safeSolo));
    const share = Math.round((estimatedPooledCost * weights[idx]) / weightSum);
    return Math.max(0, Math.min(cap, share));
  });

  let currentSum = rawAllocations.reduce((a, b) => a + b, 0);
  let diff = estimatedPooledCost - currentSum;

  let guard = 0;
  while (diff !== 0 && guard < 100) {
    guard++;
    const step = diff > 0 ? 1 : -1;
    let moved = false;
    for (let i = rawAllocations.length - 1; i >= 0; i--) {
      if (diff === 0) break;
      const cap = Math.max(0, Math.round(participants[i].soloDeliveryFee || safeSolo));
      const candidate = rawAllocations[i] + step;
      if (candidate >= 0 && candidate <= cap) {
        rawAllocations[i] = candidate;
        diff -= step;
        moved = true;
      }
    }
    if (!moved) break;
  }

  const reconciledSum = rawAllocations.reduce((a, b) => a + b, 0);
  if (reconciledSum !== estimatedPooledCost) {
    return {
      reconcilable: false,
      reason: 'Could not reconcile route-aware delivery shares within solo fee caps.',
      estimatedPooledCost,
      allocations: [],
    };
  }

  const allocations: AllocationOutputRow[] = participants.map((p, idx) => {
    const cap = Math.max(0, Math.round(p.soloDeliveryFee || safeSolo));
    const allocated = rawAllocations[idx];
    return {
      userId: p.userId,
      soloDeliveryFee: cap,
      allocatedDeliveryFee: allocated,
      estimatedSaving: Math.max(0, cap - allocated),
    };
  });

  return {
    reconcilable: true,
    estimatedPooledCost,
    allocations,
  };
}

export interface IllustrativeTier {
  count: number;
  estimatedCost: number;
  estimatedSaving: number;
}

export function buildIllustrativeTiers(
  soloBaseFee: number,
  activeParticipantCount?: number,
  userAllocatedCost?: number,
  userEstimatedSaving?: number
): IllustrativeTier[] {
  const safeSolo = Math.max(0, Math.round(soloBaseFee));
  const twoPerson = allocateSharedDeliveryCosts(safeSolo, [
    { userId: 'u1', soloDeliveryFee: safeSolo, routeDetourKm: 0.25 },
    { userId: 'u2', soloDeliveryFee: safeSolo, routeDetourKm: 0.45 },
  ]).allocations[0]?.allocatedDeliveryFee ?? Math.round(safeSolo * 0.58);

  const threePerson = allocateSharedDeliveryCosts(safeSolo, [
    { userId: 'u1', soloDeliveryFee: safeSolo, routeDetourKm: 0.25 },
    { userId: 'u2', soloDeliveryFee: safeSolo, routeDetourKm: 0.45 },
    { userId: 'u3', soloDeliveryFee: safeSolo, routeDetourKm: 0.55 },
  ]).allocations[0]?.allocatedDeliveryFee ?? Math.round(safeSolo * 0.44);

  const fourPerson = allocateSharedDeliveryCosts(safeSolo, [
    { userId: 'u1', soloDeliveryFee: safeSolo, routeDetourKm: 0.25 },
    { userId: 'u2', soloDeliveryFee: safeSolo, routeDetourKm: 0.45 },
    { userId: 'u3', soloDeliveryFee: safeSolo, routeDetourKm: 0.55 },
    { userId: 'u4', soloDeliveryFee: safeSolo, routeDetourKm: 0.65 },
  ]).allocations[0]?.allocatedDeliveryFee ?? Math.round(safeSolo * 0.36);

  const baseTiers: IllustrativeTier[] = [
    { count: 1, estimatedCost: safeSolo, estimatedSaving: 0 },
    { count: 2, estimatedCost: twoPerson, estimatedSaving: Math.max(0, safeSolo - twoPerson) },
    { count: 3, estimatedCost: threePerson, estimatedSaving: Math.max(0, safeSolo - threePerson) },
    { count: 4, estimatedCost: fourPerson, estimatedSaving: Math.max(0, safeSolo - fourPerson) },
  ];

  if (
    activeParticipantCount !== undefined &&
    userAllocatedCost !== undefined &&
    userEstimatedSaving !== undefined
  ) {
    return baseTiers.map((t) =>
      t.count === activeParticipantCount
        ? {
            count: activeParticipantCount,
            estimatedCost: userAllocatedCost,
            estimatedSaving: userEstimatedSaving,
          }
        : t
    );
  }

  return baseTiers;
}
