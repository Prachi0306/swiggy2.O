import { SharedRequest } from '../types';

export interface BillingUiState {
  hasItems: boolean;
  showBillingCta: boolean;
  canProceedToBilling: boolean;
  isSharedUnavailable: boolean;
  isAlreadyConfirmed: boolean;
  needsUserConfirm: boolean;
  isUserReady: boolean;
  pendingParticipantNames: string[];
  statusMessage: string;
  shortStatus: string;
  checkoutPath: string | null;
}

function formatPendingNames(names: string[]): string {
  if (names.length === 0) return 'remaining participants';
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return names.join(', ');
}

/**
 * Derives consistent View Cart / Proceed to Billing visibility and lock status
 * from the backend-authoritative SharedRequest state and the user's own cart.
 * Never bypasses backend lifecycle or participant confirmation guards.
 */
export function getBillingUiState(params: {
  restaurantId: string;
  cartItemCount: number;
  currentUserId: string;
  sharedRequest?: SharedRequest;
  requireJoinBeforeCheckout?: boolean;
}): BillingUiState {
  const {
    restaurantId,
    cartItemCount,
    currentUserId,
    sharedRequest,
    requireJoinBeforeCheckout = false,
  } = params;

  const hasItems = cartItemCount > 0;

  if (!hasItems) {
    return {
      hasItems: false,
      showBillingCta: false,
      canProceedToBilling: false,
      isSharedUnavailable: false,
      isAlreadyConfirmed: false,
      needsUserConfirm: false,
      isUserReady: false,
      pendingParticipantNames: [],
      statusMessage: 'Add at least 1 item to your cart first.',
      shortStatus: 'Cart is empty',
      checkoutPath: null,
    };
  }

  // Solo restaurant browsing without an active joined shared request
  if (!sharedRequest || !sharedRequest.isUserInvolved) {
    if (sharedRequest && requireJoinBeforeCheckout) {
      return {
        hasItems: true,
        showBillingCta: true,
        canProceedToBilling: false,
        isSharedUnavailable: false,
        isAlreadyConfirmed: false,
        needsUserConfirm: true,
        isUserReady: false,
        pendingParticipantNames: [],
        statusMessage: 'Join this shared request and confirm your cart before shared billing.',
        shortStatus: 'Join & confirm cart first',
        checkoutPath: null,
      };
    }

    return {
      hasItems: true,
      showBillingCta: true,
      canProceedToBilling: true,
      isSharedUnavailable: false,
      isAlreadyConfirmed: false,
      needsUserConfirm: false,
      isUserReady: false,
      pendingParticipantNames: [],
      statusMessage: 'Ready for individual solo billing, or share delivery to save.',
      shortStatus: 'Ready for solo billing',
      checkoutPath: `/checkout/${restaurantId}?mode=solo`,
    };
  }

  const isAlreadyConfirmed = Boolean(
    sharedRequest.hasUserConfirmed || sharedRequest.status === 'confirmed'
  );
  if (isAlreadyConfirmed) {
    return {
      hasItems: true,
      showBillingCta: false,
      canProceedToBilling: false,
      isSharedUnavailable: false,
      isAlreadyConfirmed: true,
      needsUserConfirm: false,
      isUserReady: true,
      pendingParticipantNames: [],
      statusMessage: 'Your separate order for this shared request is already confirmed.',
      shortStatus: 'Order confirmed',
      checkoutPath: null,
    };
  }

  const isExpired =
    sharedRequest.status === 'expired' || sharedRequest.remainingSeconds <= 0;
  const isInfeasible =
    sharedRequest.status === 'infeasible' ||
    sharedRequest.feasibility?.feasible === false ||
    sharedRequest.costAllocation?.reconcilable === false;
  const isCancelled = sharedRequest.status === 'cancelled';

  if (isCancelled || isExpired || isInfeasible) {
    return {
      hasItems: true,
      showBillingCta: false,
      canProceedToBilling: false,
      isSharedUnavailable: true,
      isAlreadyConfirmed: false,
      needsUserConfirm: false,
      isUserReady: false,
      pendingParticipantNames: [],
      statusMessage: isExpired
        ? 'Shared window expired. Continue with Solo Order Fallback.'
        : isInfeasible
        ? 'Route is not feasible to combine. Continue with Solo Order Fallback.'
        : 'Shared request was cancelled.',
      shortStatus: isExpired ? 'Request expired' : isInfeasible ? 'Route infeasible' : 'Cancelled',
      checkoutPath: null,
    };
  }

  const activeParticipants = sharedRequest.participants;
  const isUserReady = Boolean(sharedRequest.hasUserCartReady);
  const pendingParticipants = activeParticipants.filter(
    (p) => !p.isCurrentUser && p.id !== currentUserId && !p.cartReady && !p.hasConfirmed
  );
  const pendingParticipantNames = pendingParticipants.map((p) => p.name.split(' ')[0]);
  const hasEnoughParticipants = activeParticipants.length >= sharedRequest.minParticipants;
  const lifecycleReady =
    sharedRequest.status === 'ready' &&
    (sharedRequest.lifecycleStage === 'ALL_PARTICIPANTS_READY' ||
      sharedRequest.lifecycleStage === 'INDIVIDUAL_CHECKOUT');

  if (!isUserReady) {
    const waitPeerNote = !hasEnoughParticipants
      ? ` Also waiting for ${sharedRequest.minParticipants - activeParticipants.length} more student to join.`
      : '';
    return {
      hasItems: true,
      showBillingCta: true,
      canProceedToBilling: false,
      isSharedUnavailable: false,
      isAlreadyConfirmed: false,
      needsUserConfirm: true,
      isUserReady: false,
      pendingParticipantNames,
      statusMessage: `Confirm your cart (click Confirm My Order) to unlock billing.${waitPeerNote}`,
      shortStatus: 'Confirm your cart first',
      checkoutPath: null,
    };
  }

  if (!hasEnoughParticipants) {
    const needed = sharedRequest.minParticipants - activeParticipants.length;
    return {
      hasItems: true,
      showBillingCta: true,
      canProceedToBilling: false,
      isSharedUnavailable: false,
      isAlreadyConfirmed: false,
      needsUserConfirm: false,
      isUserReady: true,
      pendingParticipantNames,
      statusMessage: `Your cart is confirmed! Waiting for ${needed} more student to join before checkout.`,
      shortStatus: 'Waiting for another student',
      checkoutPath: null,
    };
  }

  if (pendingParticipantNames.length > 0 || !lifecycleReady) {
    const who = formatPendingNames(pendingParticipantNames);
    const verb =
      pendingParticipantNames.length === 1 ? 'their order.' : 'their orders.';
    return {
      hasItems: true,
      showBillingCta: true,
      canProceedToBilling: false,
      isSharedUnavailable: false,
      isAlreadyConfirmed: false,
      needsUserConfirm: false,
      isUserReady: true,
      pendingParticipantNames,
      statusMessage: `Waiting for ${who} to confirm ${verb}`,
      shortStatus:
        pendingParticipantNames.length === 1
          ? `Waiting for ${pendingParticipantNames[0]}`
          : 'Waiting for confirmations',
      checkoutPath: null,
    };
  }

  return {
    hasItems: true,
    showBillingCta: true,
    canProceedToBilling: true,
    isSharedUnavailable: false,
    isAlreadyConfirmed: false,
    needsUserConfirm: false,
    isUserReady: true,
    pendingParticipantNames: [],
    statusMessage:
      'Everyone is Ready! Proceed to your individual billing.',
    shortStatus: 'Everyone ready! Proceed to billing',
    checkoutPath: `/checkout/${sharedRequest.restaurantId}?mode=shared&requestId=${sharedRequest.id}`,
  };
}
