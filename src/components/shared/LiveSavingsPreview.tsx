import React from 'react';
import { Info, Route, Sparkles, TrendingDown } from 'lucide-react';
import { CostAllocationSummary } from '../../types';
import { TrustBadge } from '../common/TrustBadge';
import { useApp } from '../../context/AppContext';

interface LiveSavingsPreviewProps {
  summary: CostAllocationSummary;
  compact?: boolean;
  footer?: React.ReactNode;
}

export const LiveSavingsPreview: React.FC<LiveSavingsPreviewProps> = ({
  summary,
  compact = false,
  footer,
}) => {
  const { profile } = useApp();
  const savingPercent =
    summary.soloDeliveryCost > 0
      ? Math.round((summary.userEstimatedSaving / summary.soloDeliveryCost) * 100)
      : 0;
  const twoPersonTier = summary.tiers.find((t) => t.count === 2);
  const showConditionalTwoPerson =
    summary.participantCount === 1 &&
    summary.userEstimatedSaving === 0 &&
    Boolean(twoPersonTier && twoPersonTier.estimatedSaving > 0);

  return (
    <div className="bg-white rounded-2xl border border-[#F0E6DC] shadow-sm overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3.5 bg-[#FFF9F3] border-b border-[#F0E6DC] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-[#FC8019]/15 text-[#E96B10] flex items-center justify-center">
            <TrendingDown className="w-4 h-4" />
          </div>
          <div>
            <h3 className="type-restaurant-title">
              Live Savings Preview
            </h3>
            <p className="type-card-meta text-[#686868]">
              Route-aware delivery cost allocation ({summary.participantCount}{' '}
              {summary.participantCount === 1 ? 'student' : 'students'})
            </p>
          </div>
        </div>
        {summary.userEstimatedSaving > 0 && (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-[#16834A] border border-emerald-200 text-xs font-bold">
            <Sparkles className="w-3.5 h-3.5" />
            Save ~{savingPercent}%
          </span>
        )}
      </div>

      {/* Hero numbers */}
      <div className="p-4 space-y-4">
        <div className="grid grid-cols-3 gap-2.5">
          <div className="p-3 rounded-xl bg-[#FFF9F3] border border-[#F0E6DC]">
            <span className="block text-xs font-medium text-[#686868]">
              Your solo cost
            </span>
            <span className="block text-lg font-bold text-[#242424] mt-0.5 line-through decoration-[#686868]/50">
              ₹{summary.soloDeliveryCost}
            </span>
          </div>

          <div className="p-3 rounded-xl bg-[#FFF2E6] border border-[#FC8019]/30">
            <span className="block text-xs font-medium text-[#E96B10]">
              Shared estimate
            </span>
            <span className="block text-lg font-extrabold text-[#242424] mt-0.5">
              ₹{summary.userAllocatedCost}
            </span>
          </div>

          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
            <span className="block text-xs font-medium text-[#16834A]">
              Est. saving
            </span>
            <span className="block text-lg font-extrabold text-[#16834A] mt-0.5">
              ₹{summary.userEstimatedSaving}
            </span>
          </div>
        </div>

        {showConditionalTwoPerson && twoPersonTier && (
          <div className="p-3 rounded-xl bg-emerald-50/80 border border-emerald-200 text-xs sm:text-[13px] space-y-0.5">
            <p className="font-bold text-[#16834A]">
              If 1 nearby student joins: estimated delivery fee ₹{twoPersonTier.estimatedCost} (estimated saving ₹{twoPersonTier.estimatedSaving}).
            </p>
            <p className="text-[#686868]">
              This is an illustrative estimate only, not a guaranteed charge — final share depends on route feasibility and peer confirmation.
            </p>
          </div>
        )}

        {/* Visual bar comparison */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[13px]">
            <span className="font-medium text-[#686868]">
              How group size lowers estimated delivery cost
            </span>
            <span className="text-xs text-[#686868]">Demo illustration</span>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {summary.tiers.map((tier) => {
              const active = summary.participantCount === tier.count;
              return (
                <div
                  key={tier.count}
                  className={`p-2 rounded-xl border text-center transition-all ${
                    active
                      ? 'border-[#FC8019] bg-[#FFF2E6] shadow-xs'
                      : 'border-[#F0E6DC] bg-white'
                  }`}
                >
                  <span className="block text-xs font-semibold text-[#686868]">
                    {tier.count} {tier.count === 1 ? 'person' : 'people'}
                  </span>
                  <span
                    className={`block text-[15px] font-bold mt-0.5 ${
                      active ? 'text-[#E96B10]' : 'text-[#242424]'
                    }`}
                  >
                    ₹{tier.estimatedCost}
                  </span>
                  {tier.estimatedSaving > 0 ? (
                    <span className="block text-xs font-semibold text-[#16834A]">
                      -₹{tier.estimatedSaving}
                    </span>
                  ) : (
                    <span className="block text-xs text-[#686868]">Solo</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Participant Route-Aware Breakdown */}
        {!compact && summary.breakdown.length > 0 && (
          <div className="pt-2 border-t border-[#F0E6DC]">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[13px] font-bold text-[#242424] flex items-center gap-1.5">
                <Route className="w-3.5 h-3.5 text-[#FC8019]" />
                Participant Breakdown (Pooled trip: ₹{summary.estimatedPooledCost})
              </span>
              <span className="text-xs text-[#686868]">
                Weighted by detour
              </span>
            </div>

            <div className="space-y-1.5">
              {summary.breakdown.map((row) => (
                <div
                  key={row.participantId}
                  className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-[13px] ${
                    row.isCurrentUser
                      ? 'bg-[#FFF9F3] border-[#FC8019]/40'
                      : 'bg-white border-[#F0E6DC]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-semibold text-[#242424] truncate">
                        {row.isCurrentUser ? `${profile.name} (You)` : row.name}
                      </span>
                      <TrustBadge
                        trustGroup={row.trustGroup}
                        isTrustedCircle={row.isTrustedCircle}
                        compact
                      />
                    </div>
                    <span className="text-xs text-[#686868]">
                      Approx. detour +{row.routeDetourKm.toFixed(2)} km · Solo ₹{row.soloDeliveryFee}
                    </span>
                  </div>

                  <div className="text-right shrink-0">
                    <span className="block font-bold text-[#242424]">
                      ₹{row.allocatedDeliveryFee}
                    </span>
                    {row.estimatedSaving > 0 && (
                      <span className="block text-[10px] font-semibold text-[#16834A]">
                        Saves ₹{row.estimatedSaving}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <p className="flex items-start gap-1.5 text-[11px] sm:text-xs text-[#686868] bg-[#FFF9F3] px-3 py-2.5 rounded-xl border border-[#F0E6DC]">
          <Info className="w-3.5 h-3.5 text-[#FC8019] shrink-0 mt-0.5" />
          <span>
            <strong className="text-[#242424]">Solo-price protected:</strong> your delivery fee will never exceed your ₹{summary.soloDeliveryCost} solo delivery fee. Shared savings are estimates only; your food items and payment stay strictly separate.
          </span>
        </p>

        {footer && (
          <div className="pt-2 border-t border-[#F0E6DC]">{footer}</div>
        )}
      </div>
    </div>
  );
};
