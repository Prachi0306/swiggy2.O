import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Filter, PlusCircle, Search, ShieldCheck, ShoppingBag } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SharedRequestCard } from '../components/shared/SharedRequestCard';
import { SyncLoadingCard } from '../components/common/SyncLoadingCard';
import { getBillingUiState } from '../utils/billingState';
import { selectDiscoveryRequests } from '../utils/requestListing';

export const DiscoverPage: React.FC = () => {
  const {
    profile,
    restaurants,
    requests,
    myRequests,
    getCartItemCount,
    getActiveCartSummary,
    joinSharedRequest,
    setActiveRequestId,
    currentLocation,
    isInitialLoading,
  } = useApp();
  const navigate = useNavigate();

  const activeCart = getActiveCartSummary();
  const activeCartRequest = activeCart
    ? myRequests.find(
        (r) =>
          r.restaurantId === activeCart.restaurantId &&
          r.isUserInvolved &&
          !r.hasUserConfirmed &&
          (r.status === 'waiting' || r.status === 'ready') &&
          r.remainingSeconds > 0
      )
    : undefined;
  const activeCartBilling = activeCart
    ? getBillingUiState({
        restaurantId: activeCart.restaurantId,
        cartItemCount: activeCart.itemCount,
        currentUserId: profile.id,
        sharedRequest: activeCartRequest,
      })
    : null;

  const [selectedRestaurantId, setSelectedRestaurantId] = useState<string>('all');
  const [trustedOnly, setTrustedOnly] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  const discoveryRequests = useMemo(
    () => selectDiscoveryRequests(requests),
    [requests]
  );

  const filteredRequests = useMemo(() => {
    return discoveryRequests.filter((req) => {
      if (selectedRestaurantId !== 'all' && req.restaurantId !== selectedRestaurantId) {
        return false;
      }
      if (
        trustedOnly &&
        !req.participants.some((p) => !p.isCurrentUser && p.isTrustedCircle)
      ) {
        return false;
      }
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const rest = restaurants.find((r) => r.id === req.restaurantId);
        const hay = `${rest?.name ?? ''} ${req.creatorName} ${req.approximateArea}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [discoveryRequests, restaurants, selectedRestaurantId, trustedOnly, searchTerm]);

  const handleJoin = async (requestId: string) => {
    const req = requests.find((r) => r.id === requestId);
    if (!req) return;
    const res = await joinSharedRequest(requestId);
    if (!res.ok) return;

    if (getCartItemCount(req.restaurantId) === 0) {
      navigate(`/restaurant/${req.restaurantId}?joinRequest=${req.id}`);
    } else {
      navigate(`/matching/${req.restaurantId}/${requestId}`);
    }
  };

  const handleView = (requestId: string) => {
    const req = requests.find((r) => r.id === requestId);
    if (!req) return;
    setActiveRequestId(requestId);
    navigate(`/matching/${req.restaurantId}/${requestId}`);
  };

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="type-page-heading">
            Discover Nearby Shared Requests
          </h1>
          <p className="type-section-subtitle mt-0.5">
            {isInitialLoading
              ? 'Loading active student requests from the server...'
              : `Active student requests around ${currentLocation.clusterName}. Pick one matching your restaurant or start your own.`}
          </p>
        </div>

        <button
          type="button"
          disabled={isInitialLoading}
          onClick={() => navigate('/restaurant/mcdonalds')}
          className="self-start sm:self-auto inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#FC8019] hover:bg-[#E96B10] disabled:opacity-60 text-white type-btn font-bold transition-colors"
        >
          <PlusCircle className="w-4 h-4" />
          <span>New Shared Request</span>
        </button>
      </div>

      {/* Active Cart Summary Bar on Discover */}
      {activeCart && activeCartBilling && (
        <div className="p-3.5 rounded-2xl bg-[#FFF2E6] border border-[#FC8019]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-2.5">
            <ShoppingBag className="w-4 h-4 text-[#E96B10] shrink-0 mt-0.5 sm:mt-0" />
            <div>
              <p className="type-body font-bold text-[#242424]">
                {activeCart.restaurantName} cart · {activeCart.itemCount} item
                {activeCart.itemCount > 1 ? 's' : ''} · ₹{activeCart.subtotal}
              </p>
              <p className="type-card-meta font-medium text-[#686868]">
                {activeCartBilling.statusMessage}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto shrink-0">
            <Link
              to={`/restaurant/${activeCart.restaurantId}${
                activeCartRequest ? `?joinRequest=${activeCartRequest.id}` : ''
              }`}
              className="min-h-[40px] inline-flex items-center justify-center px-3.5 py-2 rounded-xl bg-white border border-[#FC8019]/40 text-[#242424] type-btn font-bold"
            >
              View Cart ({activeCart.itemCount})
            </Link>
            {activeCartBilling.showBillingCta && (
              <button
                type="button"
                disabled={!activeCartBilling.canProceedToBilling}
                aria-disabled={!activeCartBilling.canProceedToBilling}
                onClick={() => {
                  if (
                    activeCartBilling.canProceedToBilling &&
                    activeCartBilling.checkoutPath
                  ) {
                    navigate(activeCartBilling.checkoutPath);
                  }
                }}
                className={`min-h-[40px] px-4 py-2 rounded-xl type-btn font-bold transition-colors ${
                  activeCartBilling.canProceedToBilling
                    ? 'bg-[#16834A] hover:bg-emerald-700 text-white'
                    : 'bg-gray-200 text-gray-500 cursor-not-allowed'
                }`}
              >
                Proceed to Billing →
              </button>
            )}
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-[#F0E6DC] p-4 space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#686868] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search restaurant, student name, or PG/flat cluster..."
              className="w-full pl-9 pr-3 py-2 type-body rounded-xl border border-[#F0E6DC] focus:outline-none focus:border-[#FC8019]"
            />
          </div>

          <button
            type="button"
            onClick={() => setTrustedOnly((v) => !v)}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl border type-card-meta font-bold transition-colors ${
              trustedOnly
                ? 'bg-emerald-50 border-emerald-300 text-[#16834A]'
                : 'bg-[#FFF9F3] border-[#F0E6DC] text-[#242424]'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Trusted Circle Only</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#686868] mr-1">
            <Filter className="w-3.5 h-3.5 shrink-0" />
            <span>Restaurant:</span>
          </span>
          <button
            type="button"
            onClick={() => setSelectedRestaurantId('all')}
            className={`min-h-[36px] px-3 py-1.5 rounded-full text-xs sm:type-card-meta font-semibold shrink-0 transition-colors ${
              selectedRestaurantId === 'all'
                ? 'bg-[#242424] text-white'
                : 'bg-[#FFF9F3] text-[#686868] border border-[#F0E6DC]'
            }`}
          >
            All Restaurants
          </button>
          {restaurants.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setSelectedRestaurantId(r.id)}
              className={`min-h-[36px] px-3 py-1.5 rounded-full text-xs sm:type-card-meta font-semibold shrink-0 transition-colors ${
                selectedRestaurantId === r.id
                  ? 'bg-[#FC8019] text-white'
                  : 'bg-[#FFF9F3] text-[#686868] border border-[#F0E6DC]'
              }`}
            >
              {r.name}
            </button>
          ))}
        </div>
      </div>

      {/* Results */}
      {isInitialLoading ? (
        <SyncLoadingCard
          title="Loading nearby shared requests..."
          description="Fetching compatible orders and cluster distances from the server."
        />
      ) : filteredRequests.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#F0E6DC] p-8 text-center space-y-3">
          <p className="type-restaurant-title">
            No matching requests for these filters
          </p>
          <p className="type-section-subtitle max-w-md mx-auto">
            You can clear filters or pick a restaurant to create a new 5 or 10 minute shared delivery request.
          </p>
          <button
            type="button"
            onClick={() => {
              setSelectedRestaurantId('all');
              setTrustedOnly(false);
              setSearchTerm('');
            }}
            className="px-4 py-2 rounded-xl bg-[#FFF2E6] text-[#E96B10] type-btn font-bold"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 lg:gap-5">
          {filteredRequests.map((req) => (
            <SharedRequestCard
              key={req.id}
              request={req}
              onJoin={handleJoin}
              onView={handleView}
            />
          ))}
        </div>
      )}
    </div>
  );
};
