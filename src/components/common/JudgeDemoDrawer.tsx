import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Clock,
  RotateCcw,
  SlidersHorizontal,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';

interface JudgeDemoDrawerProps {
  open: boolean;
  onClose: () => void;
}

export const JudgeDemoDrawer: React.FC<JudgeDemoDrawerProps> = ({
  open,
  onClose,
}) => {
  const {
    requests,
    myRequests,
    restaurants,
    activeRequestId,
    simulatePeerJoin,
    simulatePeerLeave,
    simulateRequestExpire,
    retryMatching,
    resetDemo,
    refreshDemoSamples,
  } = useApp();
  const navigate = useNavigate();

  if (!open) return null;

  const targetReq =
    requests.find((r) => r.id === activeRequestId) ??
    myRequests.find((r) => r.id === activeRequestId) ??
    myRequests.find(
      (r) =>
        r.isUserInvolved &&
        (r.status === 'waiting' || r.status === 'ready' || r.status === 'infeasible')
    ) ??
    requests.find((r) => r.status === 'waiting' || r.status === 'ready');

  const restaurant = targetReq
    ? restaurants.find((r) => r.id === targetReq.restaurantId)
    : undefined;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/35">
      <div className="w-full max-w-sm bg-white h-full shadow-2xl border-l border-[#F0E6DC] flex flex-col justify-between p-5 animate-fade-up overflow-y-auto">
        <div className="space-y-5">
          <div className="flex items-center justify-between border-b border-[#F0E6DC] pb-3">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-[#FC8019]" />
              <h2 className="text-sm font-extrabold text-[#242424]">
                Hackathon Judge Scenario Controls
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-[#686868] hover:bg-[#FFF9F3]"
              aria-label="Close demo drawer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <p className="text-xs text-[#686868] leading-relaxed">
            These controls execute real backend API requests against SQLite so judges can also test peer joins, route rejections, and window expiry from a single screen.
          </p>

          {targetReq ? (
            <div className="space-y-3">
              <div className="p-3 rounded-xl bg-[#FFF9F3] border border-[#F0E6DC] text-xs">
                <p className="font-bold text-[#242424]">
                  Target Request: {restaurant?.name ?? targetReq.restaurantId}
                </p>
                <p className="text-[#686868] mt-0.5">
                  Status:{' '}
                  <span className="font-semibold capitalize">{targetReq.status}</span> ·{' '}
                  {targetReq.participants.length}/{targetReq.maxParticipants} students
                </p>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={async () => {
                    await simulatePeerJoin(targetReq.id, 'trusted');
                    navigate(`/matching/${targetReq.restaurantId}/${targetReq.id}`);
                    onClose();
                  }}
                  disabled={targetReq.participants.length >= targetReq.maxParticipants}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 text-[#16834A] text-xs font-bold flex items-center gap-2 text-left"
                >
                  <UserPlus className="w-4 h-4 shrink-0" />
                  <span>Join as Trusted Circle Peer (SQLite)</span>
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    await simulatePeerJoin(targetReq.id, 'nearby');
                    navigate(`/matching/${targetReq.restaurantId}/${targetReq.id}`);
                    onClose();
                  }}
                  disabled={targetReq.participants.length >= targetReq.maxParticipants}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#FFF2E6] hover:bg-[#FFE6CE] disabled:opacity-50 text-[#E96B10] text-xs font-bold flex items-center gap-2 text-left"
                >
                  <UserPlus className="w-4 h-4 shrink-0" />
                  <span>Join as Nearby Student (Priya · SQLite)</span>
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    await simulatePeerJoin(targetReq.id, 'far_outlier');
                    navigate(`/matching/${targetReq.restaurantId}/${targetReq.id}`);
                    onClose();
                  }}
                  disabled={targetReq.participants.length >= targetReq.maxParticipants}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-red-50 hover:bg-red-100 disabled:opacity-50 text-red-700 text-xs font-bold flex items-center gap-2 text-left"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Test Far-Corridor Join (Haversine Rejection)</span>
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    await simulatePeerLeave(targetReq.id);
                    navigate(`/matching/${targetReq.restaurantId}/${targetReq.id}`);
                    onClose();
                  }}
                  disabled={
                    targetReq.participants.filter((p) => !p.isCurrentUser && !p.hasConfirmed)
                      .length === 0
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl bg-gray-100 hover:bg-gray-200 disabled:opacity-50 text-[#242424] text-xs font-bold flex items-center gap-2 text-left"
                >
                  <UserMinus className="w-4 h-4 shrink-0" />
                  <span>Remove Unconfirmed Peer &amp; Recalculate</span>
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    await simulateRequestExpire(targetReq.id);
                    navigate(`/matching/${targetReq.restaurantId}/${targetReq.id}`);
                    onClose();
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-bold flex items-center gap-2 text-left"
                >
                  <Clock className="w-4 h-4 shrink-0" />
                  <span>Trigger Window Expired (No-Match Fallback)</span>
                </button>

                {(targetReq.status === 'expired' || targetReq.status === 'infeasible') && (
                  <button
                    type="button"
                    onClick={async () => {
                      await retryMatching(targetReq.id);
                      navigate(`/matching/${targetReq.restaurantId}/${targetReq.id}`);
                      onClose();
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#F0E6DC] bg-white hover:bg-[#FFF9F3] text-[#242424] text-xs font-bold flex items-center gap-2 text-left"
                  >
                    <RotateCcw className="w-4 h-4 shrink-0" />
                    <span>Recover &amp; Retry Matching</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <p className="text-xs text-[#686868] p-3 rounded-xl bg-[#FFF9F3] border border-[#F0E6DC]">
              No active open request found. Create or join a shared request first, or reset the demo below.
            </p>
          )}
        </div>

        <div className="pt-4 border-t border-[#F0E6DC] space-y-2">
          <button
            type="button"
            onClick={async () => {
              await refreshDemoSamples();
              onClose();
            }}
            className="w-full py-2.5 px-4 rounded-xl border border-[#F0E6DC] bg-[#FFF9F3] hover:border-[#FC8019] text-[#242424] text-xs font-bold inline-flex items-center justify-center gap-2"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[#FC8019]" />
            <span>Refresh Sample Request Timers (Safe)</span>
          </button>
          <button
            type="button"
            onClick={async () => {
              await resetDemo();
              navigate('/');
              onClose();
            }}
            className="w-full py-2.5 px-4 rounded-xl bg-[#242424] hover:bg-black text-white text-xs font-bold inline-flex items-center justify-center gap-2"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset SQLite Demo Database</span>
          </button>
        </div>
      </div>
    </div>
  );
};
