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
import { RESTAURANTS } from '../data/mockData';
import { useApp } from '../context/AppContext';
import { SafeImage } from '../components/common/SafeImage';
import { SharedRequestCard } from '../components/shared/SharedRequestCard';
import { LocationModal } from '../components/layout/LocationModal';

export const HomePage: React.FC = () => {
  const {
    customLocationLabel,
    currentLocation,
    requests,
    getCartItemCount,
    getActiveCartSummary,
    joinSharedRequest,
    setActiveRequestId,
  } = useApp();
  const navigate = useNavigate();
  const [locModalOpen, setLocModalOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  const activeRequests = requests.filter(
    (r) =>
      (r.status === 'waiting' || r.status === 'ready') && r.remainingSeconds > 0
  );
  const activeCart = getActiveCartSummary();

  const handleJoinFromHome = (requestId: string) => {
    const target = requests.find((r) => r.id === requestId);
    if (!target) return;

    const itemCount = getCartItemCount(target.restaurantId);
    if (itemCount === 0) {
      navigate(`/restaurant/${target.restaurantId}?joinRequest=${target.id}`);
      return;
    }

    const res = joinSharedRequest(requestId);
    if (res.ok) {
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
          <h1 className="text-xl sm:text-2xl font-extrabold text-[#242424] tracking-tight">
            Hungry? Let&apos;s make delivery smarter.
          </h1>
          <p className="text-xs sm:text-sm text-[#686868] mt-0.5">
            Coordinate nearby student orders from the same restaurant without sharing carts or payments.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setLocModalOpen(true)}
          className="self-start sm:self-auto flex items-center gap-2.5 px-3.5 py-2 rounded-2xl bg-white border border-[#F0E6DC] hover:border-[#FC8019] shadow-xs transition-all text-left shrink-0"
        >
          <div className="w-7 h-7 rounded-lg bg-[#FFF2E6] text-[#FC8019] flex items-center justify-center shrink-0">
            <MapPin className="w-4 h-4" />
          </div>
          <div>
            <span className="block text-[10px] font-bold uppercase tracking-wider text-[#686868]">
              {currentLocation.accommodationLabel} · Change
            </span>
            <span className="block text-xs font-bold text-[#242424]">
              {customLocationLabel}
            </span>
          </div>
        </button>
      </section>

      {/* Main Promotional Banner */}
      <section className="relative overflow-hidden rounded-3xl bg-[#242424] text-white p-6 sm:p-8 shadow-md">
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="max-w-xl space-y-4">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-xs font-semibold text-amber-200">
              <ShieldCheck className="w-3.5 h-3.5 text-[#FC8019]" />
              <span>Separate carts · Independent checkout · Multi-stop trip</span>
            </div>

            <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight leading-tight">
              Your favourite food.
              <span className="text-[#FC8019]"> Shared delivery cost.</span>
            </h2>

            <p className="text-sm text-gray-300 leading-relaxed">
              Match with PG neighbours or nearby flatmates ordering from the same distant restaurant within a short 5–10 minute window.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                to="/discover"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#FC8019] hover:bg-[#E96B10] text-white font-bold text-sm transition-colors shadow-sm"
              >
                <Compass className="w-4 h-4" />
                <span>Find shared deliveries</span>
              </Link>

              <button
                type="button"
                onClick={() => {
                  if (activeCart) {
                    navigate(`/create-request/${activeCart.restaurantId}`);
                  } else {
                    setPickerOpen(true);
                  }
                }}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white font-bold text-sm transition-colors"
              >
                <PlusCircle className="w-4 h-4" />
                <span>
                  {activeCart
                    ? `Create request (${activeCart.restaurantName})`
                    : 'Create a request'}
                </span>
              </button>
            </div>
          </div>

          {/* Instant 5-second Visual Value Comparison */}
          <div className="bg-white/10 backdrop-blur-xs border border-white/15 rounded-2xl p-4 sm:p-5 lg:w-72 shrink-0 space-y-3">
            <div className="flex items-center justify-between text-xs font-bold text-amber-200">
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#FC8019]" />
                Example Delivery Split
              </span>
              <span className="text-[10px] text-gray-300">Illustrative</span>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-center">
              <div className="p-2.5 rounded-xl bg-white/5 border border-white/10">
                <span className="block text-[11px] text-gray-300">Solo order</span>
                <span className="block text-lg font-extrabold line-through text-gray-400">
                  ₹55
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-emerald-500/20 border border-emerald-400/40">
                <span className="block text-[11px] text-emerald-200">2 students</span>
                <span className="block text-lg font-extrabold text-emerald-300">
                  ~₹31
                </span>
              </div>
            </div>
            <p className="text-[11px] text-gray-300 leading-snug">
              Each student picks their own food and pays separately. Only eligible delivery fees are shared.
            </p>
          </div>
        </div>
      </section>

      {/* Nearby Active Requests */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-lg sm:text-xl font-extrabold text-[#242424]">
              Nearby Active Requests
            </h2>
            <p className="text-xs sm:text-sm text-[#686868]">
              Live sample student requests near {currentLocation.clusterName}
            </p>
          </div>
          <Link
            to="/discover"
            className="inline-flex items-center gap-1 text-xs sm:text-sm font-bold text-[#FC8019] hover:text-[#E96B10]"
          >
            <span>View all ({activeRequests.length})</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        {activeRequests.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[#F0E6DC] p-8 text-center">
            <p className="text-sm font-bold text-[#242424]">
              No active nearby requests right now
            </p>
            <p className="text-xs text-[#686868] mt-1">
              Pick a restaurant below to start a 5 or 10 minute shared request.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {activeRequests.slice(0, 4).map((req) => (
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
          <h2 className="text-lg sm:text-xl font-extrabold text-[#242424]">
            Order from Popular Restaurants
          </h2>
          <p className="text-xs sm:text-sm text-[#686868]">
            Illustrative demo restaurants · Order solo anytime or try Shared Delivery from your cart
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {RESTAURANTS.map((rest) => {
            const matchingCount = activeRequests.filter(
              (r) => r.restaurantId === rest.id
            ).length;
            return (
              <Link
                key={rest.id}
                to={`/restaurant/${rest.id}`}
                className="group bg-white rounded-2xl border border-[#F0E6DC] hover:border-[#FC8019]/70 overflow-hidden shadow-xs hover:shadow-md transition-all flex flex-col"
              >
                <div className="relative h-40 overflow-hidden">
                  <SafeImage
                    src={rest.bannerUrl}
                    alt={rest.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    fallbackLabel={rest.name}
                  />
                  <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/65 to-transparent" />
                  <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-white">
                    <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-black/50 backdrop-blur-xs">
                      {rest.deliveryTimeMin} mins · {rest.distanceKm} km
                    </span>
                    <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-[#FC8019]">
                      Solo fee ₹{rest.individualDeliveryFee}
                    </span>
                  </div>
                </div>

                <div className="p-4 flex-1 flex flex-col justify-between gap-2">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-base font-bold text-[#242424] group-hover:text-[#E96B10] transition-colors">
                        {rest.name}
                      </h3>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-50 text-[#16834A] text-xs font-bold">
                        <Star className="w-3 h-3 fill-[#16834A]" />
                        {rest.rating}
                      </span>
                    </div>
                    <p className="text-xs text-[#686868] mt-0.5">{rest.cuisine}</p>
                    <p className="text-[11px] text-[#686868] mt-0.5">
                      {rest.areaName} · {rest.ratingNote}
                    </p>
                  </div>

                  <div className="pt-2 border-t border-[#F0E6DC] flex items-center justify-between text-xs">
                    {matchingCount > 0 ? (
                      <span className="font-semibold text-[#16834A]">
                        {matchingCount} active shared{' '}
                        {matchingCount === 1 ? 'request' : 'requests'} nearby
                      </span>
                    ) : (
                      <span className="text-[#686868]">Start first shared request</span>
                    )}
                    <span className="font-bold text-[#FC8019] inline-flex items-center gap-1">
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
          <h2 className="text-lg sm:text-xl font-extrabold text-[#242424]">
            How Nearby Shared Delivery Works
          </h2>
          <p className="text-xs sm:text-sm text-[#686868]">
            One coordinated trip. Separate orders. Separate destinations.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 rounded-2xl bg-[#FFF9F3] border border-[#F0E6DC]">
            <div className="w-9 h-9 rounded-xl bg-[#FC8019] text-white flex items-center justify-center font-extrabold text-sm mb-3">
              1
            </div>
            <h3 className="text-sm font-bold text-[#242424]">
              Create or discover a request
            </h3>
            <p className="text-xs text-[#686868] mt-1 leading-relaxed">
              Add your own food to your cart and open a 5 or 10 minute matching window, or join a nearby student wanting the same restaurant.
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-[#FFF9F3] border border-[#F0E6DC]">
            <div className="w-9 h-9 rounded-xl bg-[#FC8019] text-white flex items-center justify-center font-extrabold text-sm mb-3">
              <Users className="w-4 h-4" />
            </div>
            <h3 className="text-sm font-bold text-[#242424]">
              Match with nearby students
            </h3>
            <p className="text-xs text-[#686868] mt-1 leading-relaxed">
              Prioritise your Trusted Circle (same PG, apartment, or study circle) first. Only approximate cluster areas are visible.
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-[#FFF9F3] border border-[#F0E6DC]">
            <div className="w-9 h-9 rounded-xl bg-[#16834A] text-white flex items-center justify-center font-extrabold text-sm mb-3">
              <Truck className="w-4 h-4" />
            </div>
            <h3 className="text-sm font-bold text-[#242424]">
              Order separately &amp; save
            </h3>
            <p className="text-xs text-[#686868] mt-1 leading-relaxed">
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
              {RESTAURANTS.map((rest) => {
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
                      {activeCount > 0 ? (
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
