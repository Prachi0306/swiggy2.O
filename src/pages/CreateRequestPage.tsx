import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Clock,
  Lock,
  MapPin,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  CostAllocationSummary,
  MatchingPreference,
  MatchingWindowMinutes,
} from '../types';
import { SafeImage } from '../components/common/SafeImage';
import { LiveSavingsPreview } from '../components/shared/LiveSavingsPreview';
import { SyncLoadingCard } from '../components/common/SyncLoadingCard';

export const CreateRequestPage: React.FC = () => {
  const { restaurantId } = useParams<{ restaurantId: string }>();
  const navigate = useNavigate();
  const {
    profile,
    restaurants,
    currentLocation,
    customLocationLabel,
    getCartItems,
    getCartSubtotal,
    createSharedRequest,
    isInitialLoading,
  } = useApp();

  const restaurant = restaurants.find((r) => r.id === restaurantId);
  const [windowMinutes, setWindowMinutes] = useState<MatchingWindowMinutes>(10);
  const [preference, setPreference] = useState<MatchingPreference>(
    profile.defaultPreference
  );
  const prefDirtyRef = useRef(false);
  const lastProfileIdRef = useRef(profile.id);

  useEffect(() => {
    if (lastProfileIdRef.current !== profile.id) {
      lastProfileIdRef.current = profile.id;
      prefDirtyRef.current = false;
      setPreference(profile.defaultPreference);
    } else if (!prefDirtyRef.current) {
      setPreference(profile.defaultPreference);
    }
  }, [profile.id, profile.defaultPreference]);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  if (isInitialLoading) {
    return (
      <SyncLoadingCard
        title="Syncing your cart before request creation..."
        description="Waiting for initial synchronization to complete before creating a live shared request."
      />
    );
  }

  if (!restaurant) {
    return (
      <div className="bg-white rounded-2xl border border-[#F0E6DC] p-8 text-center">
        <p className="text-base font-bold text-[#242424]">Restaurant not found</p>
        <Link
          to="/"
          className="mt-3 inline-block px-4 py-2 rounded-xl bg-[#FC8019] text-white text-sm font-bold"
        >
          Back to Home
        </Link>
      </div>
    );
  }

  const cartItems = getCartItems(restaurant.id);
  const subtotal = getCartSubtotal(restaurant.id);
  const previewAllocation: CostAllocationSummary = {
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

  if (cartItems.length === 0) {
    return (
      <div className="max-w-xl mx-auto bg-white rounded-3xl border border-[#F0E6DC] p-8 text-center space-y-4 animate-fade-up">
        <div className="w-12 h-12 rounded-2xl bg-[#FFF2E6] text-[#FC8019] flex items-center justify-center mx-auto">
          <ShoppingBag className="w-6 h-6" />
        </div>
        <h1 className="text-xl font-extrabold text-[#242424]">
          Add items to your {restaurant.name} cart first
        </h1>
        <p className="text-sm text-[#686868]">
          Each student maintains their own food selection and cart before opening a shared delivery window.
        </p>
        <Link
          to={`/restaurant/${restaurant.id}`}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#FC8019] hover:bg-[#E96B10] text-white text-sm font-bold"
        >
          Browse {restaurant.name} Menu
        </Link>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current || submitting) return;
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const created = await createSharedRequest({
        restaurantId: restaurant.id,
        matchingWindowMinutes: windowMinutes,
        matchingPreference: preference,
      });
      if (created) {
        navigate(`/matching/${restaurant.id}/${created.id}`);
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6 animate-fade-up">
      <button
        type="button"
        onClick={() => navigate(`/restaurant/${restaurant.id}`)}
        className="inline-flex items-center gap-1.5 type-card-meta font-bold text-[#686868] hover:text-[#242424]"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to {restaurant.name}</span>
      </button>

      <div>
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FFF2E6] text-[#E96B10] type-card-meta font-bold mb-2">
          <Sparkles className="w-3.5 h-3.5" />
          <span>Customer-initiated matching</span>
        </span>
        <h1 className="type-page-heading">
          Create Shared Delivery Request
        </h1>
        <p className="type-section-subtitle mt-1">
          Let nearby students ordering from {restaurant.name} discover your request. Your cart and payment remain completely separate.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Selected Restaurant & User Cart */}
        <div className="bg-white rounded-2xl border border-[#F0E6DC] p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#F0E6DC]">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl overflow-hidden border border-[#F0E6DC] shrink-0">
                <SafeImage
                  src={restaurant.bannerUrl}
                  alt={restaurant.name}
                  className="w-full h-full object-cover"
                  fallbackLabel={restaurant.logoText}
                />
              </div>
              <div>
                <p className="text-[13px] font-semibold text-[#686868]">
                  Selected Restaurant
                </p>
                <h2 className="type-restaurant-title">
                  {restaurant.name}
                </h2>
              </div>
            </div>

            <div className="text-right">
              <p className="text-xs text-[#686868]">Solo delivery fee</p>
              <p className="text-base font-extrabold text-[#242424]">
                ₹{restaurant.individualDeliveryFee}
              </p>
            </div>
          </div>

          <div>
            <p className="text-[13px] font-bold text-[#242424] mb-2">
              Your Selected Items (Private to you)
            </p>
            <div className="space-y-1.5">
              {cartItems.map(({ item, quantity }) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between text-[13px] sm:text-sm py-1"
                >
                  <span className="text-[#242424] font-medium">
                    {quantity} × {item.name}
                  </span>
                  <span className="font-bold text-[#242424]">
                    ₹{item.price * quantity}
                  </span>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between text-sm pt-2 mt-2 border-t border-dashed border-[#F0E6DC]">
              <span className="text-[#686868]">Your food subtotal</span>
              <span className="font-extrabold text-[#242424]">₹{subtotal}</span>
            </div>
          </div>
        </div>

        {/* Request Settings */}
        <div className="bg-white rounded-2xl border border-[#F0E6DC] p-4 sm:p-5 space-y-5">
          {/* 1. Matching Window */}
          <div>
            <div className="flex items-center gap-2 mb-2.5">
              <Clock className="w-4 h-4 text-[#FC8019]" />
              <h3 className="text-[15px] font-bold text-[#242424]">
                1. Matching Window
              </h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {([5, 10] as MatchingWindowMinutes[]).map((mins) => {
                const active = windowMinutes === mins;
                return (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => setWindowMinutes(mins)}
                    className={`p-3.5 rounded-xl border text-left transition-all ${
                      active
                        ? 'border-[#FC8019] bg-[#FFF2E6]'
                        : 'border-[#F0E6DC] bg-[#FFF9F3] hover:border-[#FC8019]/50'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[15px] font-extrabold text-[#242424]">
                        {mins} minutes
                      </span>
                      {mins === 10 && (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-white text-[#E96B10] border border-[#FC8019]/30">
                          Recommended
                        </span>
                      )}
                    </div>
                    <p className="text-[13px] text-[#686868] mt-1">
                      {mins === 5
                        ? 'Quick match when you want food faster'
                        : 'Higher chance of matching 2–3 students'}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Matching Preference */}
          <div>
            <div className="flex items-center gap-2 mb-2.5">
              <Users className="w-4 h-4 text-[#FC8019]" />
              <h3 className="text-[15px] font-bold text-[#242424]">
                2. Matching Preference
              </h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  prefDirtyRef.current = true;
                  setPreference('trusted_first');
                }}
                className={`p-3.5 rounded-xl border text-left transition-all ${
                  preference === 'trusted_first'
                    ? 'border-[#16834A] bg-emerald-50/70'
                    : 'border-[#F0E6DC] bg-[#FFF9F3] hover:border-[#FC8019]/50'
                }`}
              >
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#16834A]" />
                  <span className="text-[15px] font-extrabold text-[#242424]">
                    Trusted Circle First
                  </span>
                </div>
                <p className="text-[13px] text-[#686868] mt-1">
                  Prioritises students from your same PG, shared apartment, or known student circle.
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  prefDirtyRef.current = true;
                  setPreference('nearby_all');
                }}
                className={`p-3.5 rounded-xl border text-left transition-all ${
                  preference === 'nearby_all'
                    ? 'border-[#FC8019] bg-[#FFF2E6]'
                    : 'border-[#F0E6DC] bg-[#FFF9F3] hover:border-[#FC8019]/50'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#FC8019]" />
                  <span className="text-[15px] font-extrabold text-[#242424]">
                    Nearby Students
                  </span>
                </div>
                <p className="text-[13px] text-[#686868] mt-1">
                  Includes all compatible students within your nearby PG and rented flat cluster.
                </p>
              </button>
            </div>
          </div>

          {/* 3. Approximate Area & Radius */}
          <div className="p-3.5 rounded-xl bg-[#FFF9F3] border border-[#F0E6DC] flex items-start gap-3">
            <MapPin className="w-4 h-4 text-[#FC8019] shrink-0 mt-0.5" />
            <div>
              <p className="text-[13px] font-bold text-[#242424]">
                Approximate delivery area: {customLocationLabel}
              </p>
              <p className="text-[13px] text-[#686868] mt-0.5">
                {currentLocation.clusterName} · {currentLocation.radiusLabel}
              </p>
            </div>
          </div>

          {/* 4. Privacy & Request Visibility */}
          <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 flex items-start gap-3">
            <Lock className="w-4 h-4 text-[#16834A] shrink-0 mt-0.5" />
            <div>
              <p className="text-[13px] font-bold text-[#242424]">
                Request Visibility &amp; Privacy
              </p>
              <p className="text-[13px] text-[#686868] mt-0.5">
                Your request shares only your restaurant preference ({restaurant.name}) and approximate cluster area. Your exact flat/room number, phone number, and food order are never exposed publicly.
              </p>
            </div>
          </div>
        </div>

        {/* Compact Estimated Savings Tiers Preview */}
        <LiveSavingsPreview summary={previewAllocation} compact />

        {/* Submit CTA */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
          <p className="text-[13px] text-[#686868]">
            You can cancel anytime or fall back to solo ordering if no match is found.
          </p>
          <button
            type="submit"
            disabled={submitting}
            className="w-full sm:w-auto px-7 py-3.5 rounded-xl bg-[#FC8019] hover:bg-[#E96B10] disabled:opacity-60 text-white font-bold text-sm sm:text-[15px] transition-colors shadow-sm"
          >
            {submitting ? 'Creating Request...' : 'Create Shared Request'}
          </button>
        </div>
      </form>
    </div>
  );
};
