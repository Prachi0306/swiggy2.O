import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Clock, MapPin, ShieldCheck, Users } from 'lucide-react';
import { SharedRequest } from '../../types';
import { formatCountdown } from '../../utils/format';
import { useApp } from '../../context/AppContext';
import { SafeImage } from '../common/SafeImage';
import { getBillingUiState } from '../../utils/billingState';

interface SharedRequestCardProps {
  request: SharedRequest;
  onJoin?: (requestId: string) => void;
  onView?: (requestId: string) => void;
  disabledReason?: string;
}

export const SharedRequestCard: React.FC<SharedRequestCardProps> = ({
  request,
  onJoin,
  onView,
  disabledReason,
}) => {
  const navigate = useNavigate();
  const { profile, restaurants, getCartItemCount } = useApp();
  const restaurant = restaurants.find((r) => r.id === request.restaurantId);
  if (!restaurant) return null;

  const userAlreadyIn = request.participants.some((p) => p.id === profile.id);
  const userCartItemCount = getCartItemCount(request.restaurantId);
  const billing = getBillingUiState({
    restaurantId: request.restaurantId,
    cartItemCount: userCartItemCount,
    currentUserId: profile.id,
    sharedRequest: request,
  });

  // Authoritative backend cost allocation & Haversine distance
  const serverUserAlloc = request.costAllocation?.allocations.find(
    (a) => a.userId === profile.id
  );
  const projectedCost =
    serverUserAlloc?.allocatedDeliveryFee ??
    request.costAllocation?.userAllocatedCost ??
    restaurant.individualDeliveryFee;
  const projectedSaving =
    serverUserAlloc?.estimatedSaving ??
    request.costAllocation?.userEstimatedSaving ??
    0;
  const twoPersonTier = request.costAllocation?.tiers?.find((t) => t.count === 2);
  const isExpired =
    request.status === 'expired' ||
    (request.status !== 'confirmed' &&
      request.status !== 'cancelled' &&
      request.remainingSeconds <= 0);
  const showConditionalOneJoin =
    request.participants.length === 1 &&
    projectedSaving === 0 &&
    !isExpired &&
    request.status !== 'infeasible' &&
    Boolean(twoPersonTier && twoPersonTier.estimatedSaving > 0);

  const hasTrusted =
    request.hasTrustedPeer ??
    request.participants.some((p) => !p.isCurrentUser && p.isTrustedCircle);

  const avgDistance = request.distanceKm ?? 0;

  const isFull = !userAlreadyIn && request.participants.length >= request.maxParticipants;

  const effectiveDisabledReason =
    disabledReason ??
    (isExpired
      ? 'Request window expired.'
      : request.compatible === false && !userAlreadyIn
      ? request.incompatibilityReason
      : undefined);

  return (
    <div
      className={`bg-white rounded-2xl border transition-all p-4 flex flex-col justify-between gap-3 ${
        effectiveDisabledReason
          ? 'border-[#F0E6DC] opacity-75'
          : 'border-[#F0E6DC] hover:border-[#FC8019]/60 shadow-xs'
      }`}
    >
      {/* Top row */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-12 h-12 rounded-xl overflow-hidden border border-[#F0E6DC] shrink-0">
            <SafeImage
              src={restaurant.bannerUrl}
              alt={restaurant.name}
              className="w-full h-full object-cover"
              fallbackLabel={restaurant.logoText}
            />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h3 className="type-restaurant-title truncate">
                {restaurant.name}
              </h3>
              {hasTrusted && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-[#16834A] border border-emerald-200 text-[11px] font-bold">
                  <ShieldCheck className="w-3 h-3" />
                  Trusted Circle
                </span>
              )}
            </div>
            <p className="type-card-meta text-[#686868] truncate mt-0.5">
              Started by{' '}
              {request.creatorId === profile.id
                ? `${profile.name} (You)`
                : request.creatorName}{' '}
              · {request.approximateArea}
            </p>
          </div>
        </div>

        <span
          className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg type-card-meta font-bold ${
            isExpired
              ? 'bg-red-50 text-red-700'
              : 'bg-[#FFF2E6] text-[#E96B10]'
          }`}
        >
          <Clock className="w-3.5 h-3.5" />
          {isExpired ? 'Expired' : formatCountdown(request.remainingSeconds)}
        </span>
      </div>

      {/* Metrics row */}
      <div className="grid grid-cols-3 gap-1.5 sm:gap-2 py-2.5 px-2.5 sm:px-3 rounded-xl bg-[#FFF9F3] border border-[#F0E6DC] type-card-meta">
        <div className="min-w-0">
          <span className="text-[#686868] block text-[11px] sm:text-xs leading-tight">Interested</span>
          <span className="font-bold text-[#242424] inline-flex items-center gap-1 mt-0.5 text-xs sm:text-[13px]">
            <Users className="w-3.5 h-3.5 text-[#FC8019] shrink-0" />
            <span className="truncate">{request.participants.length}/{request.maxParticipants}</span>
          </span>
        </div>

        <div className="min-w-0">
          <span className="text-[#686868] block text-[11px] sm:text-xs leading-tight">Distance</span>
          <span className="font-bold text-[#242424] inline-flex items-center gap-1 mt-0.5 text-xs sm:text-[13px]">
            <MapPin className="w-3.5 h-3.5 text-[#FC8019] shrink-0" />
            <span className="truncate">{avgDistance > 0 ? `${avgDistance.toFixed(1)} km` : 'Cluster'}</span>
          </span>
        </div>

        <div className="text-right min-w-0">
          <span className="text-[#686868] block text-[10.5px] sm:text-xs leading-tight">
            {showConditionalOneJoin ? 'If 1 joins (est.)' : 'Est. saving'}
          </span>
          <span className="font-extrabold text-[#16834A] block mt-0.5 text-xs sm:text-[13px]">
            {showConditionalOneJoin && twoPersonTier
              ? `~₹${twoPersonTier.estimatedSaving}`
              : `~₹${projectedSaving}`}
          </span>
        </div>
      </div>

      {/* Price comparison + CTA */}
      <div className="space-y-2 pt-1">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="type-card-meta">
            {showConditionalOneJoin && twoPersonTier ? (
              <>
                <span className="text-[#686868]">
                  Solo ₹{restaurant.individualDeliveryFee}
                </span>
                <span className="mx-1.5 text-[#686868]">→</span>
                <span className="font-bold text-[#16834A]">
                  Est. ~₹{twoPersonTier.estimatedCost} if 1 joins
                </span>
              </>
            ) : (
              <>
                <span className="text-[#686868]">Solo fee </span>
                <span className="line-through text-[#686868] font-medium">
                  ₹{restaurant.individualDeliveryFee}
                </span>
                <span className="mx-1.5 text-[#686868]">→</span>
                <span className="font-bold text-[#242424]">Est. ₹{projectedCost}</span>
              </>
            )}
          </div>

          {effectiveDisabledReason ? (
            <span className="text-xs sm:text-[13px] font-semibold text-[#686868] bg-gray-100 px-3 py-1.5 rounded-xl text-left sm:text-right">
              {effectiveDisabledReason}
            </span>
          ) : userAlreadyIn ? (
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center justify-end gap-1.5 w-full sm:w-auto">
              {userCartItemCount > 0 ? (
                <>
                  <Link
                    to={`/restaurant/${request.restaurantId}?joinRequest=${request.id}`}
                    className="min-h-[40px] inline-flex items-center justify-center px-3 py-2 rounded-xl text-xs sm:text-sm font-bold border border-[#F0E6DC] bg-[#FFF9F3] text-[#242424] hover:border-[#FC8019] whitespace-nowrap"
                  >
                    View Cart ({userCartItemCount})
                  </Link>
                  {billing.showBillingCta && (
                    <button
                      type="button"
                      disabled={!billing.canProceedToBilling}
                      aria-disabled={!billing.canProceedToBilling}
                      onClick={() => {
                        if (billing.canProceedToBilling && billing.checkoutPath) {
                          navigate(billing.checkoutPath);
                        }
                      }}
                      className={`min-h-[40px] px-3 py-2 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap transition-colors ${
                        billing.canProceedToBilling
                          ? 'bg-[#16834A] hover:bg-emerald-700 text-white'
                          : 'bg-gray-200 text-gray-500 cursor-not-allowed'
                      }`}
                    >
                      Proceed to Billing →
                    </button>
                  )}
                </>
              ) : (
                <Link
                  to={`/restaurant/${request.restaurantId}?joinRequest=${request.id}`}
                  className="min-h-[40px] inline-flex items-center justify-center px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold bg-[#FC8019] hover:bg-[#E96B10] text-white transition-colors whitespace-nowrap"
                >
                  Add Items
                </Link>
              )}
              <button
                type="button"
                onClick={() => onView?.(request.id)}
                className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold bg-[#242424] hover:bg-black text-white transition-colors whitespace-nowrap ${
                  userCartItemCount > 0 && billing.showBillingCta ? 'col-span-2 sm:col-span-1' : ''
                }`}
              >
                View Match Room
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={isExpired || isFull}
              onClick={() => onJoin?.(request.id)}
              className="w-full sm:w-auto min-h-[40px] px-4 py-2 rounded-xl type-btn font-bold bg-[#FC8019] hover:bg-[#E96B10] disabled:bg-gray-200 disabled:text-gray-500 text-white transition-colors whitespace-nowrap"
            >
              {isFull ? 'Group Full' : isExpired ? 'Expired' : 'Join & Save'}
            </button>
          )}
        </div>

        {!effectiveDisabledReason && userAlreadyIn && userCartItemCount > 0 && !billing.isAlreadyConfirmed && (
          <p className={`type-card-meta font-semibold ${billing.canProceedToBilling ? 'text-[#16834A]' : 'text-amber-800'}`}>
            {billing.statusMessage}
          </p>
        )}
      </div>
    </div>
  );
};
