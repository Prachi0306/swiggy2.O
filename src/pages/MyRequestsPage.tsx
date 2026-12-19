import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Clock, Compass, Radio, Users } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SyncLoadingCard } from '../components/common/SyncLoadingCard';
import { formatCountdown } from '../utils/format';

type RequestTab = 'active' | 'joined' | 'expired' | 'completed';

export const MyRequestsPage: React.FC = () => {
  const { myRequests, restaurants, profile, leaveSharedRequest, isInitialLoading } = useApp();
  const navigate = useNavigate();
  const [tab, setTab] = useState<RequestTab>('active');

  const userRequests = useMemo(() => myRequests, [myRequests]);

  const categorized = useMemo(() => {
    return {
      active: userRequests.filter(
        (r) =>
          (r.status === 'waiting' || r.status === 'ready' || r.status === 'infeasible') &&
          r.remainingSeconds > 0
      ),
      joined: userRequests.filter(
        (r) =>
          r.creatorId !== profile.id &&
          r.participants.some((p) => p.id === profile.id) &&
          r.status !== 'cancelled'
      ),
      expired: userRequests.filter(
        (r) => r.status === 'expired' || r.status === 'cancelled' || (r.remainingSeconds <= 0 && r.status !== 'confirmed')
      ),
      completed: userRequests.filter((r) => r.status === 'confirmed'),
    };
  }, [profile.id, userRequests]);

  const list = categorized[tab];

  const tabs: Array<{ id: RequestTab; label: string; count: number }> = [
    { id: 'active', label: 'Active', count: categorized.active.length },
    { id: 'joined', label: 'Joined', count: categorized.joined.length },
    { id: 'expired', label: 'Expired / Cancelled', count: categorized.expired.length },
    { id: 'completed', label: 'Completed', count: categorized.completed.length },
  ];

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="type-page-heading">My Shared Requests</h1>
          <p className="type-section-subtitle">
            Track requests you started or joined across nearby student clusters.
          </p>
        </div>

        <Link
          to="/discover"
          className="self-start sm:self-auto inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#FC8019] hover:bg-[#E96B10] text-white text-sm font-bold"
        >
          <Compass className="w-4 h-4" />
          <span>Discover Requests</span>
        </Link>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`min-h-[40px] px-3 py-2 rounded-xl text-xs sm:text-[13px] font-bold transition-colors text-center truncate ${
              tab === t.id
                ? 'bg-[#242424] text-white'
                : 'bg-white border border-[#F0E6DC] text-[#686868] hover:text-[#242424]'
            }`}
          >
            {t.label} ({t.count})
          </button>
        ))}
      </div>

      {/* List */}
      {isInitialLoading ? (
        <SyncLoadingCard
          title="Loading your shared requests..."
          description="Syncing requests you created or joined from SQLite."
        />
      ) : list.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#F0E6DC] p-8 text-center space-y-3">
          <Radio className="w-7 h-7 text-[#FC8019] mx-auto" />
          <p className="text-[15px] font-bold text-[#242424]">
            No requests in this category yet
          </p>
          <p className="text-sm text-[#686868] max-w-md mx-auto">
            Pick a restaurant, add your items, and start or join a nearby shared delivery request.
          </p>
          <Link
            to="/"
            className="inline-block px-4 py-2 rounded-xl bg-[#FFF2E6] text-[#E96B10] text-sm font-bold"
          >
            Browse Restaurants
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {list.map((req) => {
            const restaurant = restaurants.find((r) => r.id === req.restaurantId);
            return (
              <div
                key={req.id}
                className="bg-white rounded-2xl border border-[#F0E6DC] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="type-restaurant-title">
                      {restaurant?.name ?? req.restaurantId}
                    </span>
                    <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-[#FFF2E6] text-[#E96B10] capitalize">
                      {req.status}
                    </span>
                  </div>
                  <p className="text-[13px] text-[#686868]">
                    {req.approximateArea} · Started by{' '}
                    {req.creatorId === profile.id
                      ? `${profile.name} (You)`
                      : req.creatorName}
                  </p>
                  <div className="flex items-center gap-4 text-[13px] font-semibold text-[#242424] pt-1">
                    <span className="inline-flex items-center gap-1">
                      <Users className="w-3.5 h-3.5 text-[#FC8019]" />
                      {req.participants.length}/{req.maxParticipants} students
                    </span>
                    {req.remainingSeconds > 0 && req.status !== 'confirmed' && (
                      <span className="inline-flex items-center gap-1 text-[#E96B10]">
                        <Clock className="w-3.5 h-3.5" />
                        {formatCountdown(req.remainingSeconds)} left
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                  {(req.status === 'waiting' ||
                    req.status === 'ready' ||
                    req.status === 'infeasible') && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          navigate(`/matching/${req.restaurantId}/${req.id}`)
                        }
                        className="flex-1 sm:flex-initial min-h-[40px] px-4 py-2 rounded-xl bg-[#FC8019] hover:bg-[#E96B10] text-white text-sm font-bold"
                      >
                        Open Match Room
                      </button>
                      <button
                        type="button"
                        onClick={() => leaveSharedRequest(req.id)}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#F0E6DC] text-sm font-bold text-[#686868] hover:text-red-700"
                      >
                        Cancel
                      </button>
                    </>
                  )}
                  {req.status === 'expired' && (
                    <button
                      type="button"
                      onClick={() =>
                        navigate(`/fallback/${req.restaurantId}?requestId=${req.id}`)
                      }
                      className="w-full sm:w-auto min-h-[40px] px-4 py-2 rounded-xl bg-[#242424] text-white text-sm font-bold"
                    >
                      Solo Fallback
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
