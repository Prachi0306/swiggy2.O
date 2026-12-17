import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Compass,
  MapPin,
  PlusCircle,
  ShieldCheck,
  Sparkles,
  Star,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SafeImage } from '../components/common/SafeImage';
import { SharedRequestCard } from '../components/shared/SharedRequestCard';
import { LocationModal } from '../components/layout/LocationModal';
import { SyncLoadingCard } from '../components/common/SyncLoadingCard';
import { isRequestExpired, selectDiscoveryRequests } from '../utils/requestListing';

export const HomePage: React.FC = () => {
  const {
    customLocationLabel,
    currentLocation,
    restaurants,
    requests,
    getCartItemCount,
    getActiveCartSummary,
    joinSharedRequest,
    setActiveRequestId,
    isInitialLoading,
  } = useApp();
  const navigate = useNavigate();
  const [locModalOpen, setLocModalOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  const discoveryRequests = selectDiscoveryRequests(requests);
  const activeRequests = discoveryRequests.filter((r) => !isRequestExpired(r));
  const activeCart = getActiveCartSummary();

  const handleJoinFromHome = async (requestId: string) => {
    const target = requests.find((r) => r.id === requestId);
    if (!target) return;

    const res = await joinSharedRequest(requestId);
    if (!res.ok) return;

    const itemCount = getCartItemCount(target.restaurantId);
    if (itemCount === 0) {
      navigate(`/restaurant/${target.restaurantId}?joinRequest=${target.id}`);
    } else {
      navigate(`/matching/${target.restaurantId}/${requestId}`);
    }
  };

  const handleViewRequest = (requestId: string) => {
    const target = requests.find((r) => r.id === requestId);
    if (!target) return;
    setActiveRequestId(requestId);
    navigate(`/matching/${target.restaurantId}/${requestId}`);
  };

  return (
    <div className="space-y-7 animate-fade-up">
      {/* Compact Greeting & Editable Student Location */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="type-page-heading">
            Hungry? Let&apos;s make delivery smarter.
          </h1>
          <p className="type-section-subtitle mt-1">
            Coordinate nearby student orders from the same restaurant without sharing carts or payments.
          </p>
        </div>

        <button
          type="button"
          disabled={isInitialLoading}
          onClick={() => setLocModalOpen(true)}
          className="self-start sm:self-auto flex items-center gap-2.5 px-3.5 py-2 rounded-2xl bg-white border border-[#F0E6DC] hover:border-[#FC8019] disabled:opacity-70 shadow-xs transition-all text-left shrink-0"
        >
          <div className="w-8 h-8 rounded-lg bg-[#FFF2E6] text-[#FC8019] flex items-center justify-center shrink-0">
            <MapPin className="w-4 h-4" />
          </div>
          <div>
            <span className="block text-[11px] font-bold uppercase tracking-wider text-[#686868]">
              {isInitialLoading
                ? 'Syncing cluster...'
                : `${currentLocation.accommodationLabel} · Change`}
            </span>
            <span className="block type-location font-bold text-[#242424]">
              {isInitialLoading ? 'Connecting to server...' : customLocationLabel}
            </span>
          </div>
        </button>
      </section>

      {/* Main Promotional Banner */}
      <section className="relative overflow-hidden rounded-3xl bg-[#242424] text-white p-6 sm:p-8 lg:px-10 lg:py-9 shadow-md">
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6 lg:gap-10">
          <div className="max-w-2xl space-y-4">
            <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-white/10 border border-white/15 type-card-meta font-semibold text-amber-200">
              <ShieldCheck className="w-4 h-4 text-[#FC8019]" />
              <span>Separate carts · Independent checkout · Multi-stop trip</span>
            </div>

            <h2 className="type-hero-heading">
              Your favourite food.
              <span className="text-[#FC8019]"> Shared delivery cost.</span>
            </h2>

            <p className="type-body text-gray-300 max-w-xl">
              Match with PG neighbours or nearby flatmates ordering from the same distant restaurant within a short 5–10 minute window.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                to="/discover"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#FC8019] hover:bg-[#E96B10] text-white font-bold type-btn transition-colors shadow-sm"
              >
                <Compass className="w-4 h-4" />
                <span>Find shared deliveries</span>
              </Link>

              <button
                type="button"
                disabled={isInitialLoading}
                onClick={() => {
                  if (isInitialLoading) return;
                  if (activeCart) {
                    navigate(`/create-request/${activeCart.restaurantId}`);
                  } else {
                    setPickerOpen(true);
                  }
                }}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-60 border border-white/20 text-white font-bold type-btn transition-colors"
              >
                <PlusCircle className="w-4 h-4" />
                <span>
                  {isInitialLoading
                    ? 'Syncing live data...'
                    : activeCart
                    ? `Create request (${activeCart.restaurantName})`
                    : 'Create a request'}
                </span>
              </button>
            </div>
          </div>

          {/* Instant 5-second Visual Value Comparison */}
          <div className="bg-white/10 backdrop-blur-xs border border-white/15 rounded-2xl p-5 lg:w-80 xl:w-96 shrink-0 space-y-3">
            <div className="flex items-center justify-between type-card-meta font-bold text-amber-200">
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[#FC8019]" />
                Example Delivery Split
              </span>
              <span className="text-xs text-gray-300">Illustrative</span>
            </div>
            <div className="grid grid-cols-2 gap-3 text-center">
              <div className="p-3 rounded-xl bg-white/5 border border-white/10">
                <span className="block text-xs text-gray-300">Solo order</span>
                <span className="block text-xl font-extrabold line-through text-gray-400">
                  ₹55
                </span>
              </div>
              <div className="p-3 rounded-xl bg-emerald-500/20 border border-emerald-400/40">
                <span className="block text-xs text-emerald-200">2 students</span>
                <span className="block text-xl font-extrabold text-emerald-300">
                  ~₹31
                </span>
              </div>
            </div>
            <p className="text-xs sm:text-[13px] text-gray-300 leading-snug">
              Each student picks their own food and pays separately. Only eligible delivery fees are shared.
            </p>
          </div>
        </div>
      </section>

      {/* Nearby Active Requests */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="type-section-heading">
              Nearby Active Requests
            </h2>
            <p className="type-section-subtitle">
              {isInitialLoading
                ? 'Loading live student requests for your accommodation cluster...'
                : `Live student requests near ${currentLocation.clusterName}`}
            </p>
          </div>
          {!isInitialLoading && (
            <Link
              to="/discover"
              className="inline-flex items-center gap-1 type-btn font-bold text-[#FC8019] hover:text-[#E96B10] whitespace-nowrap"
            >
              <span>View all ({discoveryRequests.length})</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          )}
        </div>

        {isInitialLoading ? (
          <SyncLoadingCard
            title="Loading live Nearby Shared Delivery requests..."
            description="Waking the backend and fetching compatible student requests, carts, and readiness status."
          />
        ) : discoveryRequests.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[#F0E6DC] p-8 text-center">
            <p className="type-body font-bold text-[#242424]">
              No active nearby requests right now
            </p>
            <p className="type-section-subtitle mt-1">
              Pick a restaurant below to start a 5 or 10 minute shared request.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 lg:gap-5">
            {discoveryRequests.map((req) => (
              <SharedRequestCard
                key={req.id}
                request={req}
                onJoin={handleJoinFromHome}
                onView={handleViewRequest}
              />
            ))}
          </div>
        )}
      </section>

      {/* Popular Restaurants */}
      <section className="space-y-4">
        <div>
          <h2 className="type-section-heading">
            Order from Popular Restaurants
          </h2>
          <p className="type-section-subtitle">
            Illustrative demo restaurants · Order solo anytime or try Shared Delivery from your cart
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 lg:gap-5">
          {restaurants.map((rest) => {
            const matchingCount = activeRequests.filter(
              (r) => r.restaurantId === rest.id
            ).length;
            return (
              <Link
                key={rest.id}
                to={`/restaurant/${rest.id}`}
                className="group bg-white rounded-2xl border border-[#F0E6DC] hover:border-[#FC8019]/70 overflow-hidden shadow-xs hover:shadow-md transition-all flex flex-col"
              >
                <div className="relative h-44 overflow-hidden">
                  <SafeImage
                    src={rest.bannerUrl}
                    alt={rest.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    fallbackLabel={rest.name}
                  />
                  <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/65 to-transparent" />
                  <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-white">
                    <span className="type-card-meta font-bold px-2 py-0.5 rounded-md bg-black/50 backdrop-blur-xs">
                      {rest.deliveryTimeMin} mins · {rest.distanceKm} km
                    </span>
                    <span className="type-card-meta font-bold px-2 py-0.5 rounded-md bg-[#FC8019]">
                      Solo fee ₹{rest.individualDeliveryFee}
                    </span>
                  </div>
                </div>

                <div className="p-4 flex-1 flex flex-col justify-between gap-2.5">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="type-restaurant-title group-hover:text-[#E96B10] transition-colors">
                        {rest.name}
                      </h3>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-50 text-[#16834A] type-card-meta font-bold shrink-0">
                        <Star className="w-3.5 h-3.5 fill-[#16834A]" />
                        {rest.rating}
                      </span>
                    </div>
                    <p className="type-card-meta text-[#686868] mt-1">{rest.cuisine}</p>
                    <p className="text-xs sm:text-[13px] text-[#686868] mt-0.5">
                      {rest.areaName} · {rest.ratingNote}
                    </p>
                  </div>

                  <div className="pt-2.5 border-t border-[#F0E6DC] flex items-center justify-between type-card-meta">
                    {isInitialLoading ? (
                      <span className="text-[#686868]">Syncing live requests...</span>
                    ) : matchingCount > 0 ? (
                      <span className="font-semibold text-[#16834A]">
                        {matchingCount} active shared{' '}
                        {matchingCount === 1 ? 'request' : 'requests'} nearby
                      </span>
                    ) : (
                      <span className="text-[#686868]">Start first shared request</span>
                    )}
                    <span className="font-bold text-[#FC8019] inline-flex items-center gap-1 shrink-0">
                      View Menu <ArrowRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* How It Works */}
      <section className="bg-white rounded-3xl border border-[#F0E6DC] p-5 sm:p-7">
        <div className="mb-5">
          <h2 className="type-section-heading">
            How Nearby Shared Delivery Works
          </h2>
          <p className="type-section-subtitle">
            One coordinated trip. Separate orders. Separate destinations.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 lg:gap-5">
          <div className="p-5 rounded-2xl bg-[#FFF9F3] border border-[#F0E6DC]">
            <div className="w-9 h-9 rounded-xl bg-[#FC8019] text-white flex items-center justify-center font-extrabold text-sm mb-3">
              1
            </div>
            <h3 className="type-restaurant-title">
              Create or discover a request
            </h3>
            <p className="type-body text-[#686868] mt-1.5">
              Add your own food to your cart and open a 5 or 10 minute matching window, or join a nearby student wanting the same restaurant.
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-[#FFF9F3] border border-[#F0E6DC]">
            <div className="w-9 h-9 rounded-xl bg-[#FC8019] text-white flex items-center justify-center font-extrabold text-sm mb-3">
              <Users className="w-4 h-4" />
            </div>
            <h3 className="type-restaurant-title">
              Match with nearby students
            </h3>
            <p className="type-body text-[#686868] mt-1.5">
              Prioritise your Trusted Circle (same PG, apartment, or study circle) first. Only approximate cluster areas are visible.
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-[#FFF9F3] border border-[#F0E6DC]">
            <div className="w-9 h-9 rounded-xl bg-[#16834A] text-white flex items-center justify-center font-extrabold text-sm mb-3">
              <Truck className="w-4 h-4" />
            </div>
            <h3 className="type-restaurant-title">
              Order separately &amp; save
            </h3>
            <p className="type-body text-[#686868] mt-1.5">
              Once at least 2 students confirm and the route is feasible, pay for your own order separately and share eligible delivery costs.
            </p>
          </div>
        </div>
      </section>

      {/* Choose Restaurant Modal for "Create a request" */}
      {pickerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-2xl border border-[#F0E6DC] shadow-xl max-w-md w-full p-5 space-y-4 animate-fade-up">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-extrabold text-[#242424]">
                  Choose a Restaurant
                </h2>
                <p className="text-xs text-[#686868]">
                  Select a restaurant to add your food and open a shared request
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                className="p-1.5 rounded-lg text-[#686868] hover:bg-[#FFF9F3]"
                aria-label="Close restaurant picker"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              {restaurants.map((rest) => {
                const activeCount = activeRequests.filter(
                  (r) => r.restaurantId === rest.id
                ).length;
                return (
                  <button
                    key={rest.id}
                    type="button"
                    onClick={() => {
                      setPickerOpen(false);
                      navigate(`/restaurant/${rest.id}`);
                    }}
                    className="w-full p-3 rounded-xl border border-[#F0E6DC] hover:border-[#FC8019] bg-[#FFF9F3] flex items-center justify-between gap-3 text-left transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="w-9 h-9 rounded-xl text-white font-extrabold text-xs flex items-center justify-center shrink-0"
                        style={{ backgroundColor: rest.logoBg }}
                      >
                        {rest.logoText}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#242424] truncate">
                          {rest.name}
                        </p>
                        <p className="text-[11px] text-[#686868]">
                          Solo delivery ₹{rest.individualDeliveryFee} · {rest.distanceKm} km
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      {isInitialLoading ? (
                        <span className="text-[11px] text-[#686868] block">
                          Syncing...
                        </span>
                      ) : activeCount > 0 ? (
                        <span className="text-[11px] font-bold text-[#16834A] block">
                          {activeCount} active
                        </span>
                      ) : (
                        <span className="text-[11px] text-[#686868] block">
                          New
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <LocationModal open={locModalOpen} onClose={() => setLocModalOpen(false)} />
    </div>
  );
};
