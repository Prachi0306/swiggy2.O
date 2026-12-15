import React, { useMemo } from 'react';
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
import { RESTAURANTS } from '../data/mockData';
import { useApp } from '../context/AppContext';
import { formatCountdown } from '../utils/format';
import { calculateCostAllocation } from '../utils/costAllocation';
import {
  buildUserParticipant,
  evaluateMatchingRequests,
} from '../utils/matchingEngine';
import { evaluateRouteFeasibility } from '../utils/routeFeasibility';
import { LiveSavingsPreview } from '../components/shared/LiveSavingsPreview';
import { SchematicRouteMap } from '../components/shared/SchematicRouteMap';
import { SharedRequestCard } from '../components/shared/SharedRequestCard';
import { TrustBadge } from '../components/common/TrustBadge';

export const SmartMatchingPage: React.FC = () => {
  const { restaurantId, requestId } = useParams<{
    restaurantId: string;
    requestId?: string;
  }>();
  const navigate = useNavigate();

  const {
    profile,
    currentLocation,
    requests,
    getCartItems,
    getCartSubtotal,
    joinSharedRequest,
    leaveSharedRequest,
    retryMatching,
    setActiveRequestId,
  } = useApp();

  const restaurant = RESTAURANTS.find((r) => r.id === restaurantId);
  const activeRequest = requests.find((r) => r.id === requestId);

  const cartItems = restaurant ? getCartItems(restaurant.id) : [];
  const subtotal = restaurant ? getCartSubtotal(restaurant.id) : 0;

  const userParticipant = useMemo(() => {
    if (!restaurant) return null;
    return buildUserParticipant(profile, currentLocation, restaurant);
  }, [currentLocation, profile, restaurant]);

  const matchEvaluations = useMemo(() => {
    if (!restaurant || !userParticipant) return [];
    return evaluateMatchingRequests({
      requests: requests.filter((r) => r.id !== activeRequest?.id),
      targetRestaurant: restaurant,
      userParticipant,
      preference: activeRequest?.matchingPreference ?? profile.defaultPreference,
    });
  }, [
    activeRequest?.id,
    activeRequest?.matchingPreference,
    profile.defaultPreference,
    requests,
    restaurant,
    userParticipant,
  ]);

  if (!restaurant || !userParticipant) {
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

  const compatibleMatches = matchEvaluations.filter((m) => m.compatible);
  const incompatibleMatches = matchEvaluations.filter((m) => !m.compatible);

  const activeParticipants = activeRequest ? activeRequest.participants : [userParticipant];
  const activeFeasibility = evaluateRouteFeasibility(restaurant, activeParticipants);
  const costSummary = calculateCostAllocation(
    restaurant.individualDeliveryFee,
    activeParticipants,
    profile.id
  );

  const isCancelled = activeRequest?.status === 'cancelled';
  const isConfirmed = activeRequest?.status === 'confirmed';
  const isExpired =
    activeRequest?.status === 'expired' ||
    (activeRequest !== undefined &&
      activeRequest.status !== 'confirmed' &&
      activeRequest.remainingSeconds <= 0);
  const isInfeasible =
    activeRequest?.status === 'infeasible' ||
    (activeRequest !== undefined && !activeFeasibility.feasible);
  const isReady =
    activeRequest !== undefined &&
    !isCancelled &&
    !isConfirmed &&
    !isExpired &&
    !isInfeasible &&
    activeFeasibility.feasible &&
    activeParticipants.length >= activeRequest.minParticipants;
  const isWaiting =
    activeRequest !== undefined &&
    !isCancelled &&
    !isConfirmed &&
    !isExpired &&
    !isInfeasible &&
    !isReady;

  const handleJoinMatch = (targetId: string) => {
    if (cartItems.length === 0) {
      navigate(`/restaurant/${restaurant.id}?joinRequest=${targetId}`);
      return;
    }
    const res = joinSharedRequest(targetId);
    if (res.ok) {
      if (
        activeRequest &&
        activeRequest.id !== targetId &&
        activeRequest.creatorId === profile.id &&
        activeRequest.participants.length <= 1
      ) {
        leaveSharedRequest(activeRequest.id);
      }
      navigate(`/matching/${restaurant.id}/${targetId}`);
    }
  };

  const handleConfirmOrder = () => {
    if (!isReady || !activeRequest) return;
    if (cartItems.length === 0) {
      navigate(`/restaurant/${restaurant.id}?joinRequest=${activeRequest.id}`);
      return;
    }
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
          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#686868] hover:text-[#242424]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to {restaurant.name} menu</span>
        </button>

        {cartItems.length > 0 && (
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white border border-[#F0E6DC] text-xs">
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
          {/* Waiting for Participants */}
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
                      Matching Live · {restaurant.name}
                    </span>
                    <h1 className="text-xl font-extrabold text-[#242424]">
                      Waiting for 1 more student.
                    </h1>
                    <p className="text-xs sm:text-sm text-[#686868] mt-0.5">
                      Minimum {activeRequest.minParticipants} students needed before confirmation. Visible near {currentLocation.clusterName}.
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

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#F0E6DC]">
                <p className="text-xs text-[#686868]">
                  Or join a compatible {restaurant.name} request below to confirm right away.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSoloFallback}
                    className="px-3.5 py-2 rounded-xl border border-[#F0E6DC] text-xs font-bold text-[#242424] hover:bg-[#FFF9F3]"
                  >
                    Order Solo Instead
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      leaveSharedRequest(activeRequest.id);
                      navigate(`/restaurant/${restaurant.id}`);
                    }}
                    className="px-3.5 py-2 rounded-xl border border-red-200 bg-red-50 text-xs font-bold text-red-700 hover:bg-red-100"
                  >
                    Cancel Request
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Minimum Threshold Reached */}
          {isReady && (
            <div className="bg-white rounded-3xl border-2 border-[#16834A]/50 p-5 sm:p-6 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-[#16834A] flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#16834A]">
                      Group Ready · {activeParticipants.length}/{activeRequest.maxParticipants} Students Matched
                    </span>
                    <h1 className="text-xl font-extrabold text-[#242424]">
                      Your shared delivery is ready to confirm.
                    </h1>
                    <p className="text-xs sm:text-sm text-[#686868] mt-0.5">
                      Route feasibility verified for {restaurant.name}. Confirm your own separate order to lock your ₹{costSummary.userAllocatedCost} delivery share.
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

              {/* Participant chips */}
              <div className="flex flex-wrap gap-2">
                {activeParticipants.map((p) => {
                  const isMe = p.isCurrentUser || p.id === profile.id;
                  return (
                    <div
                      key={p.id}
                      className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#FFF9F3] border border-[#F0E6DC]"
                    >
                      <span
                        className="w-6 h-6 rounded-full text-white text-[10px] font-bold flex items-center justify-center"
                        style={{ backgroundColor: p.avatarColor }}
                      >
                        {isMe ? profile.initials : p.initials}
                      </span>
                      <span className="text-xs font-bold text-[#242424]">
                        {isMe ? `${profile.name} (You)` : p.name}
                      </span>
                      <TrustBadge
                        trustGroup={p.trustGroup}
                        isTrustedCircle={p.isTrustedCircle}
                        compact
                      />
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-[#F0E6DC]">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      leaveSharedRequest(activeRequest.id);
                      navigate(`/restaurant/${restaurant.id}`);
                    }}
                    className="px-4 py-2 rounded-xl border border-[#F0E6DC] text-xs font-bold text-[#686868] hover:text-red-700 hover:border-red-200"
                  >
                    Leave / Cancel Request
                  </button>
                  <span className="text-xs font-semibold text-[#16834A]">
                    Your delivery share: ₹{costSummary.userAllocatedCost} (saves ₹{costSummary.userEstimatedSaving})
                  </span>
                </div>

                {cartItems.length > 0 ? (
                  <button
                    type="button"
                    onClick={handleConfirmOrder}
                    className="w-full sm:w-auto px-6 py-3.5 rounded-xl bg-[#16834A] hover:bg-emerald-700 text-white text-sm font-extrabold transition-colors shadow-sm"
                  >
                    Confirm My Separate Order
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleConfirmOrder}
                    className="w-full sm:w-auto px-6 py-3.5 rounded-xl bg-[#FC8019] hover:bg-[#E96B10] text-white text-sm font-extrabold transition-colors shadow-sm"
                  >
                    Add Items to Your Cart First
                  </button>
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
                      {isReady && (
                        <>
                          {cartItems.length > 0 ? (
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                              <div className="text-xs">
                                <p className="font-bold text-[#242424]">
                                  Your food ({cartItems.reduce((s, c) => s + c.quantity, 0)} items): ₹{subtotal} + Delivery: ₹{costSummary.userAllocatedCost}
                                </p>
                                <p className="text-[#686868]">
                                  Separate payable total: <span className="font-extrabold text-[#242424]">₹{subtotal + costSummary.userAllocatedCost}</span>
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={handleConfirmOrder}
                                className="w-full sm:w-auto px-6 py-3 rounded-xl bg-[#FC8019] hover:bg-[#E96B10] text-white text-sm font-extrabold transition-colors shadow-sm shrink-0"
                              >
                                Proceed to Billing →
                              </button>
                            </div>
                          ) : (
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                              <p className="text-xs font-semibold text-[#686868]">
                                Add your own items from {restaurant.name} before proceeding to billing.
                              </p>
                              <button
                                type="button"
                                onClick={handleConfirmOrder}
                                className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#FC8019] hover:bg-[#E96B10] text-white text-xs font-extrabold shrink-0"
                              >
                                Add Items to Cart →
                              </button>
                            </div>
                          )}
                        </>
                      )}

                      {isWaiting && (
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <p className="text-xs font-semibold text-amber-800">
                            Waiting for another student to join before checkout.
                          </p>
                          <button
                            type="button"
                            disabled
                            aria-disabled="true"
                            className="w-full sm:w-auto px-6 py-3 rounded-xl bg-gray-200 text-gray-500 text-sm font-extrabold cursor-not-allowed shrink-0"
                          >
                            Proceed to Billing →
                          </button>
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
            <h2 className="text-lg font-extrabold text-[#242424] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#FC8019]" />
              <span>Someone Nearby Wants {restaurant.name} Too</span>
            </h2>
            <p className="text-xs text-[#686868]">
              Prioritising Trusted Circle matches first · Join an existing group to confirm faster
            </p>
          </div>
          {!activeRequest && (
            <button
              type="button"
              onClick={() => navigate(`/create-request/${restaurant.id}`)}
              className="px-4 py-2 rounded-xl bg-[#FC8019] text-white text-xs font-bold"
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
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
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
            <h3 className="text-sm font-bold text-[#686868]">
              Other Nearby Requests (Incompatible with {restaurant.name})
            </h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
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

      {/* Sticky Mobile Confirmation CTA when threshold & feasibility are met */}
      {isReady && cartItems.length > 0 && (
        <div className="lg:hidden fixed bottom-16 inset-x-3 z-30 animate-fade-up">
          <div className="bg-[#16834A] text-white rounded-2xl shadow-xl p-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-extrabold truncate">
                Group Ready ({activeParticipants.length}/{activeRequest.maxParticipants}) · Delivery ₹{costSummary.userAllocatedCost}
              </p>
              <p className="text-[11px] text-emerald-100 truncate">
                Your cart: ₹{subtotal} · Est. saving ₹{costSummary.userEstimatedSaving}
              </p>
            </div>
            <button
              type="button"
              onClick={handleConfirmOrder}
              className="px-3.5 py-2 rounded-xl bg-white text-[#16834A] text-xs font-extrabold shrink-0"
            >
              Confirm My Separate Order
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
