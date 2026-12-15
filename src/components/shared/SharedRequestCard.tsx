import React from 'react';
import { Clock, MapPin, ShieldCheck, Users } from 'lucide-react';
import { SharedRequest } from '../../types';
import { formatCountdown } from '../../utils/format';
import { useApp } from '../../context/AppContext';
import { SafeImage } from '../common/SafeImage';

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
  const { profile, restaurants } = useApp();
  const restaurant = restaurants.find((r) => r.id === request.restaurantId);
  if (!restaurant) return null;

  const userAlreadyIn = request.participants.some((p) => p.id === profile.id);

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

  const hasTrusted =
    request.hasTrustedPeer ??
    request.participants.some((p) => !p.isCurrentUser && p.isTrustedCircle);

  const avgDistance = request.distanceKm ?? 0;

  const isExpired = request.status === 'expired' || request.remainingSeconds <= 0;
  const isFull = !userAlreadyIn && request.participants.length >= request.maxParticipants;

  const effectiveDisabledReason =
    disabledReason ??
    (request.compatible === false && !userAlreadyIn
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
              <h3 className="text-sm sm:text-base font-bold text-[#242424] truncate">
                {restaurant.name}
              </h3>
              {hasTrusted && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-[#16834A] border border-emerald-200 text-[10px] font-bold">
                  <ShieldCheck className="w-3 h-3" />
                  Trusted Circle
                </span>
              )}
            </div>
            <p className="text-xs text-[#686868] truncate mt-0.5">
              Started by{' '}
              {request.creatorId === profile.id
                ? `${profile.name} (You)`
                : request.creatorName}{' '}
              · {request.approximateArea}
            </p>
          </div>
        </div>

        <span
          className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold ${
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
      <div className="grid grid-cols-3 gap-2 py-2.5 px-3 rounded-xl bg-[#FFF9F3] border border-[#F0E6DC] text-xs">
        <div>
          <span className="text-[#686868] block text-[11px]">Interested</span>
          <span className="font-bold text-[#242424] inline-flex items-center gap-1 mt-0.5">
            <Users className="w-3.5 h-3.5 text-[#FC8019]" />
            {request.participants.length}/{request.maxParticipants} students
          </span>
        </div>

        <div>
          <span className="text-[#686868] block text-[11px]">Approx. distance</span>
          <span className="font-bold text-[#242424] inline-flex items-center gap-1 mt-0.5">
            <MapPin className="w-3.5 h-3.5 text-[#FC8019]" />
            {avgDistance > 0 ? `${avgDistance.toFixed(1)} km` : 'Same cluster'}
          </span>
        </div>

        <div className="text-right">
          <span className="text-[#686868] block text-[11px]">Est. saving</span>
          <span className="font-extrabold text-[#16834A] block mt-0.5">
            ~₹{projectedSaving}
          </span>
        </div>
      </div>

      {/* Price comparison + CTA */}
      <div className="flex items-center justify-between gap-3 pt-1">
        <div className="text-xs">
          <span className="text-[#686868]">Solo fee </span>
          <span className="line-through text-[#686868] font-medium">
            ₹{restaurant.individualDeliveryFee}
          </span>
          <span className="mx-1.5 text-[#686868]">→</span>
          <span className="font-bold text-[#242424]">Est. ₹{projectedCost}</span>
        </div>

        {effectiveDisabledReason ? (
          <span className="text-[11px] font-semibold text-[#686868] bg-gray-100 px-3 py-1.5 rounded-xl text-right">
            {effectiveDisabledReason}
          </span>
        ) : userAlreadyIn ? (
          <button
            type="button"
            onClick={() => onView?.(request.id)}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-[#242424] hover:bg-black text-white transition-colors"
          >
            View Match Room
          </button>
        ) : (
          <button
            type="button"
            disabled={isExpired || isFull}
            onClick={() => onJoin?.(request.id)}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-[#FC8019] hover:bg-[#E96B10] disabled:bg-gray-200 disabled:text-gray-500 text-white transition-colors"
          >
            {isFull ? 'Group Full' : isExpired ? 'Expired' : 'Join & Save'}
          </button>
        )}
      </div>
    </div>
  );
};
