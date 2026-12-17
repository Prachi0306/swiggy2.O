import React, { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Users,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatCountdown } from '../utils/format';
import { CostAllocationSummary, SharedRequest } from '../types';
import { LiveSavingsPreview } from '../components/shared/LiveSavingsPreview';
import { SchematicRouteMap } from '../components/shared/SchematicRouteMap';
import { SharedRequestCard } from '../components/shared/SharedRequestCard';
import { SyncLoadingCard } from '../components/common/SyncLoadingCard';
import { TrustBadge } from '../components/common/TrustBadge';
import { getBillingUiState } from '../utils/billingState';

export const SmartMatchingPage: React.FC = () => {
  const { restaurantId, requestId } = useParams<{
    restaurantId: string;
    requestId?: string;
  }>();
  const navigate = useNavigate();

  const {
    profile,
    restaurants,
    currentLocation,
    requests,
    myRequests,
    getCartItems,
    getCartSubtotal,
    joinSharedRequest,
    leaveSharedRequest,
    confirmReady,
    retryMatching,
    setActiveRequestId,
    isInitialLoading,
  } = useApp();

  const [confirmingReady, setConfirmingReady] = useState(false);

  const restaurant = restaurants.find((r) => r.id === restaurantId);
  const activeRequest =
    requests.find((r) => r.id === requestId) ??
    myRequests.find((r) => r.id === requestId);

  const cartItems = restaurant ? getCartItems(restaurant.id) : [];
  const cartItemCount = cartItems.reduce((s, c) => s + c.quantity, 0);
  const subtotal = restaurant ? getCartSubtotal(restaurant.id) : 0;

  const evaluatedMatches = useMemo(() => {
    if (!restaurant) return [] as Array<{ request: SharedRequest; compatible: boolean; incompatibilityReason?: string }>;
    const preference = activeRequest?.matchingPreference ?? profile.defaultPreference;
    const candidates = requests.filter(
      (r) =>
        r.id !== activeRequest?.id &&
        r.status !== 'cancelled' &&
        r.status !== 'confirmed' &&
        r.status !== 'expired' &&
        r.remainingSeconds > 0
    );

    const mapped = candidates.map((req) => {
      if (req.restaurantId !== restaurant.id) {
        return {
          request: req,
          compatible: false,
          incompatibilityReason: 'Different restaurant — cannot combine orders.',
        };
      }
      return {
        request: req,
        compatible: req.compatible !== false,
        incompatibilityReason: req.incompatibilityReason,
      };
    });

    return mapped.sort((a, b) => {
      if (a.compatible !== b.compatible) return a.compatible ? -1 : 1;
      const aTrusted = Boolean(a.request.hasTrustedPeer);
      const bTrusted = Boolean(b.request.hasTrustedPeer);
      if (preference === 'trusted_first' && aTrusted !== bTrusted) {
        return aTrusted ? -1 : 1;
      }
      return (a.request.distanceKm ?? 0) - (b.request.distanceKm ?? 0);
    });
  }, [activeRequest?.id, activeRequest?.matchingPreference, profile.defaultPreference, requests, restaurant]);

  if (isInitialLoading) {
    return (
      <SyncLoadingCard
        title="Connecting to Match Room..."
        description="Syncing live participants, readiness state, and route-aware savings from the backend."
      />
    );
  }

  if (!restaurant) {
    return (
      <div className="bg-white rounded-2xl border border-[#F0E6DC] p-8 text-center space-y-3">
        <p className="text-base font-bold text-[#242424]">Restaurant not found</p>
        <Link
          to="/"
          className="inline-block px-4 py-2 rounded-xl bg-[#FC8019] text-white text-sm font-bold"
        >
          Back to Home
        </Link>
      </div>
    );
  }

  const compatibleMatches = evaluatedMatches.filter((m) => m.compatible);
  const incompatibleMatches = evaluatedMatches.filter((m) => !m.compatible);

  const activeParticipants = activeRequest ? activeRequest.participants : [];

  // Backend-authoritative feasibility & cost allocation
  const activeFeasibility = activeRequest?.feasibility ?? {
    feasible: true,
    reason: undefined,
    maxSpreadKm: 0,
    maxDetourKm: 0,
  };
  const backendAlloc = activeRequest?.costAllocation;
  const costSummary: CostAllocationSummary = backendAlloc
    ? {
        soloDeliveryCost: backendAlloc.soloDeliveryCost,
        estimatedPooledCost: backendAlloc.estimatedPooledCost,
        userAllocatedCost: backendAlloc.userAllocatedCost,
        userEstimatedSaving: backendAlloc.userEstimatedSaving,
        participantCount: backendAlloc.participantCount,
        breakdown: backendAlloc.breakdown,
        tiers: backendAlloc.tiers,
      }
    : {
        soloDeliveryCost: restaurant.individualDeliveryFee,
        estimatedPooledCost: restaurant.individualDeliveryFee,
        userAllocatedCost: restaurant.individualDeliveryFee,
        userEstimatedSaving: 0,
        participantCount: 1,
        breakdown: [],
        tiers: restaurant.illustrativeTiers ?? [
          { count: 1, estimatedCost: restaurant.individualDeliveryFee, estimatedSaving: 0 },
        ],
      };

  const isCancelled = activeRequest?.status === 'cancelled';
  const isConfirmed = Boolean(
    activeRequest?.hasUserConfirmed || activeRequest?.status === 'confirmed'
  );
  const isExpired =
    activeRequest?.status === 'expired' ||
    (activeRequest !== undefined &&
      !isConfirmed &&
      activeRequest.remainingSeconds <= 0);
  const isInfeasible =
    activeRequest?.status === 'infeasible' ||
    (activeRequest !== undefined &&
      (!activeFeasibility.feasible || backendAlloc?.reconcilable === false));

  const lifecycleStage = activeRequest?.lifecycleStage ?? 'WAITING_FOR_PARTICIPANTS';
  const hasUserCartReady = Boolean(activeRequest?.hasUserCartReady);
  const billing = getBillingUiState({
    restaurantId: restaurant.id,
    cartItemCount,
    currentUserId: profile.id,
    sharedRequest: activeRequest,
  });
  const isGroupReadyForCheckout =
    activeRequest !== undefined &&
    !isCancelled &&
    !isConfirmed &&
    !isExpired &&
    !isInfeasible &&
    activeFeasibility.feasible &&
    backendAlloc?.reconcilable !== false &&
    activeParticipants.length >= activeRequest.minParticipants &&
    (lifecycleStage === 'ALL_PARTICIPANTS_READY' ||
      lifecycleStage === 'INDIVIDUAL_CHECKOUT');

  const canProceedToBilling = Boolean(
    isGroupReadyForCheckout && billing.canProceedToBilling && cartItems.length > 0
  );

  const isWaiting =
    activeRequest !== undefined &&
    !isCancelled &&
    !isConfirmed &&
    !isExpired &&
    !isInfeasible &&
    !isGroupReadyForCheckout;

  const handleJoinMatch = async (targetId: string) => {
    const res = await joinSharedRequest(targetId);
    if (res.ok) {
      if (
        activeRequest &&
        activeRequest.id !== targetId &&
        activeRequest.creatorId === profile.id &&
        activeRequest.participants.length <= 1
      ) {
        await leaveSharedRequest(activeRequest.id);
      }
      if (cartItems.length === 0) {
        navigate(`/restaurant/${restaurant.id}?joinRequest=${targetId}`);
      } else {
        navigate(`/matching/${restaurant.id}/${targetId}`);
      }
    }
  };

  const handleConfirmReady = async () => {
    if (!activeRequest || confirmingReady || cartItems.length === 0) return;
    setConfirmingReady(true);
    try {
      await confirmReady(activeRequest.id);
    } finally {
      setConfirmingReady(false);
    }
  };

  const handleProceedToBilling = () => {
    if (!canProceedToBilling || !activeRequest) return;
    navigate(`/checkout/${restaurant.id}?mode=shared&requestId=${activeRequest.id}`);
  };

  const handleSoloFallback = () => {
    if (activeRequest) {
      navigate(`/fallback/${restaurant.id}?requestId=${activeRequest.id}`);
    } else {
      navigate(`/checkout/${restaurant.id}?mode=solo`);
    }
  };

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Top navigation & summary */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate(`/restaurant/${restaurant.id}`)}
          className="inline-flex items-center gap-1.5 text-[13px] font-bold text-[#686868] hover:text-[#242424]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to {restaurant.name} menu</span>
        </button>

        {cartItems.length > 0 && (
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-white border border-[#F0E6DC] text-[13px]">
            <span className="text-[#686868]">Your personal cart:</span>
            <span className="font-extrabold text-[#242424]">
              {cartItems.reduce((s, c) => s + c.quantity, 0)} items · ₹{subtotal}
            </span>
          </div>
        )}
      </div>

      {/* Active Match Room */}
      {activeRequest && (
        <section className="space-y-4">
          {/* Waiting for Participants or Participant Confirmations */}
          {isWaiting && (
            <div className="bg-white rounded-3xl border-2 border-[#FC8019]/40 p-5 sm:p-6 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="relative w-10 h-10 rounded-2xl bg-[#FFF2E6] text-[#FC8019] flex items-center justify-center shrink-0">
                    <span className="absolute inset-0 rounded-2xl bg-[#FC8019]/25 animate-pulse-ring" />
                    <Clock className="w-5 h-5 relative z-10" />
                  </div>
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#E96B10]">
                      {activeParticipants.length < activeRequest.minParticipants
                        ? `Waiting for Participants · ${restaurant.name}`
                        : lifecycleStage === 'AWAITING_CONFIRMATIONS'
                        ? `Awaiting Confirmations · ${restaurant.name}`
                        : `Collecting Separate Carts · ${restaurant.name}`}
                    </span>
                    <h1 className="text-xl font-extrabold text-[#242424]">
                      {activeParticipants.length < activeRequest.minParticipants
                        ? `Waiting for ${activeRequest.minParticipants - activeParticipants.length} more student to join.`
                        : billing.statusMessage}
                    </h1>
                    <p className="text-xs sm:text-sm text-[#686868] mt-0.5">
                      Every participant confirms their own cart before individual billing opens. Visible near {currentLocation.clusterName}.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 self-start sm:self-auto">
                  <div className="px-3.5 py-2 rounded-2xl bg-[#FFF9F3] border border-[#F0E6DC] text-center">
                    <span className="block text-[10px] font-semibold text-[#686868]">
                      Time left
                    </span>
                    <span className="text-base font-extrabold text-[#E96B10] tabular-nums">
                      {formatCountdown(activeRequest.remainingSeconds)}
                    </span>
                  </div>
                  <div className="px-3.5 py-2 rounded-2xl bg-[#FFF9F3] border border-[#F0E6DC] text-center">
                    <span className="block text-[10px] font-semibold text-[#686868]">
                      Joined
                    </span>
                    <span className="text-base font-extrabold text-[#242424]">
                      {activeParticipants.length}/{activeRequest.maxParticipants}
                    </span>
                  </div>
                </div>
              </div>

              {/* Participant Readiness Status List */}
              <div className="p-3.5 rounded-2xl bg-[#FFF9F3] border border-[#F0E6DC] space-y-2">
                <p className="text-[13px] font-bold text-[#242424]">
                  Participant Readiness Status
                </p>
                <div className="space-y-1.5">
                  {activeParticipants.map((p) => {
                    const isMe = p.isCurrentUser || p.id === profile.id;
                    return (
                      <div
                        key={p.id}
                        className="flex items-center justify-between gap-2 text-[13px] bg-white px-3 py-2 rounded-xl border border-[#F0E6DC]"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-6 h-6 rounded-full text-white text-[11px] font-bold flex items-center justify-center shrink-0"
                            style={{ backgroundColor: p.avatarColor }}
                          >
                            {isMe ? profile.initials : p.initials}
                          </span>
                          <span className="font-bold text-[#242424] truncate">
                            {isMe ? `${profile.name} (You)` : p.name}
                          </span>
                          <TrustBadge
                            trustGroup={p.trustGroup}
                            isTrustedCircle={p.isTrustedCircle}
                            compact
                          />
                        </div>
                        <span
                          className={`text-xs font-bold px-2.5 py-0.5 rounded-full shrink-0 ${
                            p.hasConfirmed || p.cartReady
                              ? 'bg-emerald-50 text-[#16834A] border border-emerald-200'
                              : 'bg-amber-50 text-amber-800 border border-amber-200'
                          }`}
                        >
                          {p.hasConfirmed
                            ? 'Order Placed'
                            : p.cartReady
                            ? 'Ready'
                            : 'Waiting for confirmation'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Your Cart Review & Confirm / Join Actions */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-[#F0E6DC]">
                {!activeRequest.isUserInvolved ? (
                  <>
                    <p className="type-card-meta text-[#686868]">
                      You are viewing {activeRequest.creatorName}&apos;s request as {profile.name}. Join to combine delivery costs while keeping your cart separate.
                    </p>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleJoinMatch(activeRequest.id)}
                        className="px-5 py-2.5 rounded-xl bg-[#FC8019] hover:bg-[#E96B10] text-white type-btn font-bold transition-colors shadow-sm"
                      >
                        Join {activeRequest.creatorName.split(' ')[0]}&apos;s Request
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate(`/create-request/${restaurant.id}`)}
                        className="px-4 py-2.5 rounded-xl border border-[#F0E6DC] bg-white hover:border-[#FC8019] text-[#242424] type-btn font-bold"
                      >
                        Create My Own Request
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    to={`/restaurant/${restaurant.id}?joinRequest=${activeRequest.id}`}
                    className="px-3.5 py-2 rounded-xl border border-[#FC8019]/50 bg-[#FFF9F3] text-sm font-bold text-[#242424] hover:bg-[#FFF2E6]"
                  >
                    View Cart ({cartItems.reduce((s, c) => s + c.quantity, 0)} · ₹{subtotal})
                  </Link>
                  <button
                    type="button"
                    onClick={handleSoloFallback}
                    className="px-3.5 py-2 rounded-xl border border-[#F0E6DC] text-sm font-bold text-[#242424] hover:bg-[#FFF9F3]"
                  >
                    Order Solo Instead
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void leaveSharedRequest(activeRequest.id);
                      navigate(`/restaurant/${restaurant.id}`);
                    }}
                    className="px-3.5 py-2 rounded-xl border border-red-200 bg-red-50 text-sm font-bold text-red-700 hover:bg-red-100"
                  >
                    Cancel Request
                  </button>
                </div>

                {cartItems.length === 0 ? (
                  <Link
                    to={`/restaurant/${restaurant.id}?joinRequest=${activeRequest.id}`}
                    className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#FC8019] hover:bg-[#E96B10] text-white text-sm font-bold text-center"
                  >
                    Add Items to Cart First →
                  </Link>
                ) : (
                  <div className="flex flex-col sm:items-end gap-1.5 w-full sm:w-auto">
                    <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                      {!hasUserCartReady ? (
                        <button
                          type="button"
                          disabled={confirmingReady}
                          onClick={() => void handleConfirmReady()}
                          className="flex-1 sm:flex-initial px-5 py-2.5 rounded-xl bg-[#FC8019] hover:bg-[#E96B10] disabled:opacity-60 text-white text-sm font-bold transition-colors shadow-sm"
                        >
                          {confirmingReady ? 'Confirming...' : 'Confirm My Order'}
                        </button>
                      ) : (
                        <span className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-[13px] font-bold text-[#16834A]">
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Confirmed (Ready)</span>
                        </span>
                      )}
                      {billing.showBillingCta && (
                        <button
                          type="button"
                          disabled={!canProceedToBilling}
                          aria-disabled={!canProceedToBilling}
                          onClick={handleProceedToBilling}
                          className={`flex-1 sm:flex-initial px-5 py-2.5 rounded-xl text-sm font-bold transition-colors ${
                            canProceedToBilling
                              ? 'bg-[#16834A] hover:bg-emerald-700 text-white shadow-sm'
                              : 'bg-gray-200 text-gray-500 cursor-not-allowed'
                          }`}
                        >
                          Proceed to Billing →
                        </button>
                      )}
                    </div>
                    <p className="text-xs font-semibold text-amber-800">
                      {billing.statusMessage}
                    </p>
                  </div>
                )}
                  </>
                )}
              </div>
            </div>
          )}

          {/* All Participants Ready */}
          {isGroupReadyForCheckout && (
            <div className="bg-white rounded-3xl border-2 border-[#16834A]/50 p-5 sm:p-6 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-[#16834A] flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#16834A]">
                      All Participants Ready · {activeParticipants.length}/{activeRequest.maxParticipants} Confirmed
                    </span>
                    <h1 className="text-xl font-extrabold text-[#242424]">
                      Everyone is Ready!
                    </h1>
                    <p className="text-xs sm:text-sm text-[#686868] mt-0.5">
                      All participants have confirmed their separate orders. Proceed to your own billing to lock your ₹{costSummary.userAllocatedCost} delivery share.
                    </p>
                  </div>
                </div>

                <div className="px-3.5 py-2 rounded-2xl bg-emerald-50 border border-emerald-200 text-center self-start sm:self-auto">
                  <span className="block text-[10px] font-semibold text-[#16834A]">
                    Window active
                  </span>
                  <span className="text-base font-extrabold text-[#16834A] tabular-nums">
                    {formatCountdown(activeRequest.remainingSeconds)}
                  </span>
                </div>
              </div>

              {/* Participant Readiness List */}
              <div className="space-y-1.5">
                {activeParticipants.map((p) => {
                  const isMe = p.isCurrentUser || p.id === profile.id;
                  return (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#FFF9F3] border border-[#F0E6DC] text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-6 h-6 rounded-full text-white text-[10px] font-bold flex items-center justify-center shrink-0"
                          style={{ backgroundColor: p.avatarColor }}
                        >
                          {isMe ? profile.initials : p.initials}
                        </span>
                        <span className="font-bold text-[#242424] truncate">
                          {isMe ? `${profile.name} (You)` : p.name}
                        </span>
                        <TrustBadge
                          trustGroup={p.trustGroup}
                          isTrustedCircle={p.isTrustedCircle}
                          compact
                        />
                      </div>
                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-[#16834A] border border-emerald-200 shrink-0">
                        {p.hasConfirmed ? 'Order Placed (Demo)' : 'Ready'}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-[#F0E6DC]">
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    to={`/restaurant/${restaurant.id}?joinRequest=${activeRequest.id}`}
                    className="px-4 py-2.5 rounded-xl border border-[#F0E6DC] bg-[#FFF9F3] text-sm font-bold text-[#242424] hover:border-[#FC8019]"
                  >
                    View Cart ({cartItems.reduce((s, c) => s + c.quantity, 0)} · ₹{subtotal})
                  </Link>
                  {lifecycleStage !== 'INDIVIDUAL_CHECKOUT' && (
                    <button
                      type="button"
                      onClick={() => {
                        void leaveSharedRequest(activeRequest.id);
                        navigate(`/restaurant/${restaurant.id}`);
                      }}
                      className="px-4 py-2.5 rounded-xl border border-[#F0E6DC] text-sm font-bold text-[#686868] hover:text-red-700 hover:border-red-200"
                    >
                      Leave Request
                    </button>
                  )}
                </div>

                {canProceedToBilling ? (
                  <button
                    type="button"
                    onClick={handleProceedToBilling}
                    className="w-full sm:w-auto px-6 py-3 rounded-xl bg-[#16834A] hover:bg-emerald-700 text-white text-sm sm:text-[15px] font-extrabold transition-colors shadow-sm"
                  >
                    Proceed to Billing →
                  </button>
                ) : (
                  <Link
                    to={`/restaurant/${restaurant.id}?joinRequest=${activeRequest.id}`}
                    className="w-full sm:w-auto px-6 py-3 rounded-xl bg-[#FC8019] hover:bg-[#E96B10] text-white text-sm font-extrabold text-center transition-colors shadow-sm"
                  >
                    Add Items to Your Cart First
                  </Link>
                )}
              </div>
            </div>
          )}

          {/* Already Confirmed */}
          {isConfirmed && (
            <div className="bg-white rounded-3xl border-2 border-[#16834A]/40 p-5 sm:p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-[#16834A] flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#16834A]">
                    Separate Order Confirmed
                  </span>
                  <h1 className="text-xl font-extrabold text-[#242424]">
                    Your order is in a coordinated delivery trip.
                  </h1>
                  <p className="text-xs text-[#686868] mt-0.5">
                    Track your delivery stops and receipt in My Orders.
                  </p>
                </div>
              </div>
              <Link
                to="/orders"
                className="px-5 py-2.5 rounded-xl bg-[#16834A] hover:bg-emerald-700 text-white text-xs font-extrabold shrink-0 text-center"
              >
                View My Orders
              </Link>
            </div>
          )}

          {/* Request Expired */}
          {isExpired && (
            <div className="bg-white rounded-3xl border-2 border-amber-300 p-5 sm:p-6 shadow-sm space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                  <Clock className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700">
                    Matching Window Ended
                  </span>
                  <h1 className="text-xl font-extrabold text-[#242424]">
                    No compatible students joined in time.
                  </h1>
                  <p className="text-sm text-[#686868] mt-1">
                    Your {restaurant.name} cart is completely safe. Continue with your individual order or restart matching.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleSoloFallback}
                  className="px-5 py-2.5 rounded-xl bg-[#FC8019] hover:bg-[#E96B10] text-white text-xs sm:text-sm font-bold"
                >
                  Continue with Solo Order (₹{restaurant.individualDeliveryFee} delivery)
                </button>
                <button
                  type="button"
                  onClick={() => retryMatching(activeRequest.id)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#F0E6DC] bg-white text-xs sm:text-sm font-bold text-[#242424]"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Try Matching Again</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    leaveSharedRequest(activeRequest.id);
                    navigate('/');
                  }}
                  className="px-4 py-2.5 rounded-xl text-xs font-bold text-[#686868] hover:text-[#242424]"
                >
                  Cancel Request
                </button>
              </div>
            </div>
          )}

          {/* Route Not Feasible */}
          {isInfeasible && (
            <div className="bg-white rounded-3xl border-2 border-red-300 p-5 sm:p-6 shadow-sm space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-2xl bg-red-50 text-red-700 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-red-700">
                    Route Check Failed
                  </span>
                  <h1 className="text-xl font-extrabold text-[#242424]">
                    These destinations cannot be combined into an efficient delivery trip.
                  </h1>
                  <p className="text-sm text-[#686868] mt-1">
                    {activeRequest.infeasibleReason ||
                      activeFeasibility.reason ||
                      'Detour exceeds local cluster limit.'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleSoloFallback}
                  className="px-5 py-2.5 rounded-xl bg-[#FC8019] hover:bg-[#E96B10] text-white text-xs sm:text-sm font-bold"
                >
                  Continue Solo
                </button>
                <button
                  type="button"
                  onClick={() => retryMatching(activeRequest.id)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#F0E6DC] bg-white text-xs sm:text-sm font-bold text-[#242424]"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Try Matching Again</span>
                </button>
              </div>
            </div>
          )}

          {/* Live Savings Preview & Schematic Corridor Map */}
          {!isCancelled && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-7">
                <LiveSavingsPreview
                  summary={costSummary}
                  footer={
                    <div className="space-y-2.5">
                      {isGroupReadyForCheckout && (
                        <>
                          {canProceedToBilling ? (
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                              <div className="text-xs">
                                <p className="font-bold text-[#242424]">
                                  Your food ({cartItems.reduce((s, c) => s + c.quantity, 0)} items): ₹{subtotal} + Delivery: ₹{costSummary.userAllocatedCost}
                                </p>
                                <p className="text-[#686868]">
                                  Separate payable total: <span className="font-extrabold text-[#242424]">₹{subtotal + costSummary.userAllocatedCost}</span>
                                </p>
                              </div>
                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <Link
                                  to={`/restaurant/${restaurant.id}?joinRequest=${activeRequest.id}`}
                                  className="px-4 py-2.5 rounded-xl border border-[#F0E6DC] bg-white text-sm font-bold text-[#242424]"
                                >
                                  View Cart
                                </Link>
                                <button
                                  type="button"
                                  onClick={handleProceedToBilling}
                                  className="px-6 py-2.5 rounded-xl bg-[#FC8019] hover:bg-[#E96B10] text-white text-sm sm:text-[15px] font-extrabold transition-colors shadow-sm"
                                >
                                  Proceed to Billing →
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                              <p className="text-[13px] font-semibold text-[#686868]">
                                Add your own items from {restaurant.name} before proceeding to billing.
                              </p>
                              <Link
                                to={`/restaurant/${restaurant.id}?joinRequest=${activeRequest.id}`}
                                className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#FC8019] hover:bg-[#E96B10] text-white text-sm font-bold text-center shrink-0"
                              >
                                Add Items to Cart →
                              </Link>
                            </div>
                          )}
                        </>
                      )}

                      {isWaiting && (
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <p className="text-[13px] font-semibold text-amber-800">
                            {billing.statusMessage}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {cartItems.length > 0 ? (
                              <>
                                <Link
                                  to={`/restaurant/${restaurant.id}?joinRequest=${activeRequest.id}`}
                                  className="px-4 py-2.5 rounded-xl border border-[#F0E6DC] bg-white text-sm font-bold text-[#242424]"
                                >
                                  View Cart
                                </Link>
                                <button
                                  type="button"
                                  disabled={!canProceedToBilling}
                                  aria-disabled={!canProceedToBilling}
                                  onClick={handleProceedToBilling}
                                  className="px-5 py-2.5 rounded-xl bg-gray-200 text-gray-500 text-sm font-bold cursor-not-allowed"
                                >
                                  Proceed to Billing →
                                </button>
                              </>
                            ) : (
                              <Link
                                to={`/restaurant/${restaurant.id}?joinRequest=${activeRequest.id}`}
                                className="px-5 py-2.5 rounded-xl bg-[#FC8019] hover:bg-[#E96B10] text-white text-sm font-bold"
                              >
                                Add Items to Cart First →
                              </Link>
                            )}
                          </div>
                        </div>
                      )}

                      {(isExpired || isInfeasible) && (
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <p className="text-xs font-semibold text-red-700">
                            {isExpired
                              ? 'Shared window expired. Shared checkout is unavailable.'
                              : 'Route infeasible. Shared checkout is unavailable.'}
                          </p>
                          <button
                            type="button"
                            onClick={handleSoloFallback}
                            className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#FC8019] hover:bg-[#E96B10] text-white text-xs sm:text-sm font-extrabold shrink-0"
                          >
                            Solo Order Fallback →
                          </button>
                        </div>
                      )}

                      {isConfirmed && (
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <p className="text-xs font-semibold text-[#16834A]">
                            Your separate order for this request is already confirmed.
                          </p>
                          <Link
                            to="/orders"
                            className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#16834A] hover:bg-emerald-700 text-white text-xs font-extrabold text-center shrink-0"
                          >
                            View Order &amp; Tracking →
                          </Link>
                        </div>
                      )}
                    </div>
                  }
                />
              </div>
              <div className="lg:col-span-5">
                <SchematicRouteMap
                  restaurantName={restaurant.name}
                  restaurantCoords={restaurant.coords}
                  feasible={!isInfeasible}
                  points={activeParticipants.map((p) => ({
                    id: p.id,
                    label: p.isCurrentUser ? 'You' : p.name.split(' ')[0],
                    coords: p.coords,
                    kind: p.isCurrentUser ? 'user' : 'peer',
                  }))}
                  caption="Approximate clusters shown only. Exact street/flat details are never shared."
                />
              </div>
            </div>
          )}
        </section>
      )}

      {/* Nearby Compatible Requests */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="type-section-heading flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#FC8019]" />
              <span>Someone Nearby Wants {restaurant.name} Too</span>
            </h2>
            <p className="type-section-subtitle">
              Prioritising Trusted Circle matches first · Join an existing group to confirm faster
            </p>
          </div>
          {!activeRequest && (
            <button
              type="button"
              onClick={() => navigate(`/create-request/${restaurant.id}`)}
              className="px-4 py-2 rounded-xl bg-[#FC8019] text-white text-sm font-bold"
            >
              Create My Own Request
            </button>
          )}
        </div>

        {compatibleMatches.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[#F0E6DC] p-7 text-center space-y-2">
            <Users className="w-7 h-7 text-[#FC8019] mx-auto" />
            <p className="text-sm font-bold text-[#242424]">
              No matching requests yet. Your request is still visible to nearby students.
            </p>
            <p className="text-xs text-[#686868] max-w-md mx-auto">
              When another student nearby orders from {restaurant.name} within the window, they will appear here automatically.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 lg:gap-5">
            {compatibleMatches.map((match) => (
              <SharedRequestCard
                key={match.request.id}
                request={match.request}
                onJoin={handleJoinMatch}
                onView={(id) => {
                  setActiveRequestId(id);
                  navigate(`/matching/${restaurant.id}/${id}`);
                }}
              />
            ))}
          </div>
        )}
      </section>

      {/* Incompatible Requests */}
      {incompatibleMatches.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <XCircle className="w-4 h-4 text-[#686868]" />
            <h3 className="type-body font-bold text-[#686868]">
              Other Nearby Requests (Incompatible with {restaurant.name})
            </h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 lg:gap-5">
            {incompatibleMatches.map((match) => (
              <SharedRequestCard
                key={match.request.id}
                request={match.request}
                disabledReason={
                  match.incompatibilityReason || 'Different restaurant'
                }
              />
            ))}
          </div>
          <p className="text-[11px] text-[#686868] flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#16834A]" />
            <span>
              Orders can only be combined when students order from the same restaurant and fall within a feasible corridor.
            </span>
          </p>
        </section>
      )}

      {/* Sticky Mobile Cart & Billing CTA */}
      {activeRequest &&
        activeRequest.isUserInvolved &&
        cartItems.length > 0 &&
        !isCancelled &&
        !isConfirmed &&
        !isExpired &&
        !isInfeasible && (
          <div className="lg:hidden fixed bottom-16 inset-x-3 z-30 animate-fade-up">
            <div
              className={`rounded-2xl shadow-xl p-3 flex items-center justify-between gap-2 ${
                canProceedToBilling
                  ? 'bg-[#16834A] text-white'
                  : 'bg-[#242424] text-white border border-white/10'
              }`}
            >
              <div className="min-w-0">
                <p className="text-xs font-extrabold truncate">
                  {canProceedToBilling
                    ? `Everyone is Ready! · Delivery ₹${costSummary.userAllocatedCost}`
                    : `${cartItemCount} item${cartItemCount > 1 ? 's' : ''} · ₹${subtotal}`}
                </p>
                <p
                  className={`text-[11px] truncate ${
                    canProceedToBilling ? 'text-emerald-100' : 'text-amber-200'
                  }`}
                >
                  {canProceedToBilling
                    ? `Your cart: ₹${subtotal} · Est. saving ₹${costSummary.userEstimatedSaving}`
                    : billing.shortStatus}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <Link
                  to={`/restaurant/${restaurant.id}?joinRequest=${activeRequest.id}`}
                  className="px-3 py-2 rounded-xl bg-white/15 text-white text-xs font-bold"
                >
                  View Cart
                </Link>
                {billing.showBillingCta && (
                  <button
                    type="button"
                    disabled={!canProceedToBilling}
                    aria-disabled={!canProceedToBilling}
                    onClick={handleProceedToBilling}
                    className={`px-3.5 py-2 rounded-xl text-xs font-extrabold ${
                      canProceedToBilling
                        ? 'bg-white text-[#16834A]'
                        : 'bg-white/15 text-gray-300 cursor-not-allowed'
                    }`}
                  >
                    Proceed to Billing →
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
    </div>
  );
};
