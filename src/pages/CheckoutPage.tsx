import React, { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Banknote,
  CheckCircle2,
  CreditCard,
  Lock,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SyncLoadingCard } from '../components/common/SyncLoadingCard';
import { DeliveryStop, PaymentMethod } from '../types';

export const CheckoutPage: React.FC = () => {
  const { restaurantId } = useParams<{ restaurantId: string }>();
  const [searchParams] = useSearchParams();
  const mode = searchParams.get('mode') === 'shared' ? 'shared' : 'solo';
  const requestId = searchParams.get('requestId') ?? undefined;

  const navigate = useNavigate();
  const {
    profile,
    restaurants,
    currentLocation,
    getCartItems,
    getCartSubtotal,
    requests,
    myRequests,
    placeOrder,
    isInitialLoading,
  } = useApp();

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [submitting, setSubmitting] = useState(false);

  const restaurant = restaurants.find((r) => r.id === restaurantId);
  const sharedReq = requestId
    ? requests.find((r) => r.id === requestId) ??
      myRequests.find((r) => r.id === requestId)
    : undefined;

  // Authoritative backend feasibility and cost allocation checks
  const isFeasible =
    sharedReq?.feasibility?.feasible !== false &&
    sharedReq?.costAllocation?.reconcilable !== false;

  const isSharedValid =
    mode === 'shared' &&
    restaurant !== undefined &&
    sharedReq !== undefined &&
    sharedReq.restaurantId === restaurant.id &&
    sharedReq.status === 'ready' &&
    (sharedReq.lifecycleStage === 'ALL_PARTICIPANTS_READY' ||
      sharedReq.lifecycleStage === 'INDIVIDUAL_CHECKOUT') &&
    Boolean(sharedReq.hasUserCartReady) &&
    !sharedReq.hasUserConfirmed &&
    sharedReq.remainingSeconds > 0 &&
    isFeasible &&
    sharedReq.participants.length >= sharedReq.minParticipants &&
    sharedReq.participants.some(
      (p) => p.id === profile.id || p.isCurrentUser
    );

  const isSharedBlocked = mode === 'shared' && !isSharedValid;

  const backendUserAlloc = sharedReq?.costAllocation?.allocations.find(
    (a) => a.userId === profile.id
  );

  if (isInitialLoading) {
    return (
      <SyncLoadingCard
        title="Syncing your checkout details..."
        description="Verifying your separate cart, participant readiness, and delivery fee allocation."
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

  if (cartItems.length === 0) {
    return (
      <div className="max-w-lg mx-auto bg-white rounded-3xl border border-[#F0E6DC] p-8 text-center space-y-3">
        <p className="text-base font-bold text-[#242424]">Your cart is empty</p>
        <p className="text-xs text-[#686868]">
          Add items from {restaurant.name} before confirming your order.
        </p>
        <Link
          to={`/restaurant/${restaurant.id}`}
          className="inline-block px-5 py-2.5 rounded-xl bg-[#FC8019] text-white text-sm font-bold"
        >
          Back to {restaurant.name}
        </Link>
      </div>
    );
  }

  if (isSharedBlocked) {
    const alreadyConfirmed = sharedReq?.status === 'confirmed';
    return (
      <div className="max-w-lg mx-auto bg-white rounded-3xl border border-[#F0E6DC] p-8 text-center space-y-4 animate-fade-up">
        <h1 className="text-xl font-extrabold text-[#242424]">
          {alreadyConfirmed
            ? 'This shared delivery order is already confirmed'
            : 'This shared delivery group is not ready for checkout'}
        </h1>
        <p className="text-sm text-[#686868]">
          {alreadyConfirmed
            ? 'Your separate order has already been placed. View its live delivery status in My Orders.'
            : `Every participant must add items and click Confirm My Order before individual billing unlocks. Your ${restaurant.name} cart is safe.`}
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          {alreadyConfirmed ? (
            <Link
              to="/orders"
              className="px-5 py-2.5 rounded-xl bg-[#16834A] text-white text-xs font-bold"
            >
              View My Orders
            </Link>
          ) : (
            <>
              {sharedReq && (
                <Link
                  to={`/matching/${restaurant.id}/${sharedReq.id}`}
                  className="px-4 py-2.5 rounded-xl bg-[#242424] text-white text-xs font-bold"
                >
                  Back to Match Room
                </Link>
              )}
              <Link
                to={`/fallback/${restaurant.id}${requestId ? `?requestId=${requestId}` : ''}`}
                className="px-4 py-2.5 rounded-xl bg-[#FC8019] text-white text-xs font-bold"
              >
                Open Solo Fallback
              </Link>
            </>
          )}
        </div>
      </div>
    );
  }

  const deliveryFee =
    isSharedValid && backendUserAlloc
      ? backendUserAlloc.allocatedDeliveryFee
      : isSharedValid && sharedReq?.costAllocation
      ? sharedReq.costAllocation.userAllocatedCost
      : restaurant.individualDeliveryFee;
  const totalAmount = subtotal + deliveryFee;
  const saving =
    isSharedValid && backendUserAlloc
      ? backendUserAlloc.estimatedSaving
      : isSharedValid && sharedReq?.costAllocation
      ? sharedReq.costAllocation.userEstimatedSaving
      : 0;

  const handleConfirmAndPay = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      const stops: DeliveryStop[] = isSharedValid && sharedReq
        ? sharedReq.participants.map((p, index) => ({
            id: `stop-${p.id}`,
            label: p.isCurrentUser
              ? `Your Drop-off (${currentLocation.clusterName})`
              : `Nearby Stop #${index + 1} (${p.trustGroup})`,
            areaLabel: p.isCurrentUser ? currentLocation.name : p.approximateZone,
            isCurrentUser: Boolean(p.isCurrentUser),
            completed: false,
            etaMinutes: 24 + index * 5,
            coords: p.coords,
          }))
        : [
            {
              id: 'stop-solo',
              label: `Your Drop-off (${currentLocation.clusterName})`,
              areaLabel: currentLocation.name,
              isCurrentUser: true,
              completed: false,
              etaMinutes: restaurant.deliveryTimeMin,
              coords: currentLocation.coords,
            },
          ];

      const orderedStops = isSharedValid
        ? [...stops.filter((s) => !s.isCurrentUser), ...stops.filter((s) => s.isCurrentUser)]
        : stops;

      const order = await placeOrder({
        restaurantId: restaurant.id,
        isShared: isSharedValid,
        sharedRequestId: isSharedValid ? sharedReq?.id : undefined,
        paymentMethod,
        chargedDeliveryFee: deliveryFee,
        participantCount: isSharedValid && sharedReq ? sharedReq.participants.length : 1,
        stops: orderedStops,
      });

      if (order) {
        navigate(`/tracking/${order.id}`);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const paymentOptions: Array<{
    id: PaymentMethod;
    label: string;
    sub: string;
    icon: React.FC<{ className?: string }>;
  }> = [
    {
      id: 'UPI',
      label: 'UPI (Demo)',
      sub: 'GPay, PhonePe, Paytm — simulated instant confirmation',
      icon: Smartphone,
    },
    {
      id: 'Card',
      label: 'Credit / Debit Card (Demo)',
      sub: 'Visa, Mastercard, RuPay — no real charge',
      icon: CreditCard,
    },
    {
      id: 'Cash on Delivery',
      label: 'Cash on Delivery (Demo)',
      sub: 'Pay at your own doorstep independently',
      icon: Banknote,
    },
  ];

  return (
    <div className="max-w-5xl mx-auto space-y-6 animate-fade-up">
      <button
        type="button"
        onClick={() => navigate(-1)}
        className="inline-flex items-center gap-1.5 type-card-meta font-bold text-[#686868] hover:text-[#242424]"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back</span>
      </button>

      <div>
        <div className="flex items-center gap-2 mb-1">
          <span
            className={`inline-flex items-center gap-1 px-3 py-1 rounded-full type-card-meta font-bold ${
              isSharedValid
                ? 'bg-emerald-50 text-[#16834A] border border-emerald-200'
                : 'bg-[#FFF2E6] text-[#E96B10]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>
              {isSharedValid
                ? `Shared Delivery Checkout (${sharedReq?.participants.length} students)`
                : 'Individual Solo Checkout'}
            </span>
          </span>
        </div>
        <h1 className="type-page-heading">
          Confirm Your Own Order
        </h1>
        <p className="type-section-subtitle mt-1">
          Ordering as <span className="font-bold text-[#242424]">{profile.name}</span> · {restaurant.name} · Drop-off at {currentLocation.clusterName}
        </p>
      </div>

      {/* Independence Guarantee Banner */}
      <div className="p-4 rounded-2xl bg-emerald-50/80 border border-emerald-200 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-[#16834A] shrink-0 mt-0.5" />
        <div>
          <p className="text-[15px] font-bold text-[#242424]">
            Your food order and payment remain completely separate.
          </p>
          <p className="text-[13px] sm:text-sm text-[#686868] mt-0.5">
            You are only paying for your own items and your own delivery allocation. No shared cart and no splitting food bills with anyone else.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
        {/* Left: Items & Payment Method */}
        <div className="md:col-span-7 space-y-5">
          <div className="bg-white rounded-2xl border border-[#F0E6DC] p-4 sm:p-5 space-y-3">
            <h2 className="text-[15px] font-bold text-[#242424]">
              Your Items ({restaurant.name})
            </h2>
            <div className="space-y-2">
              {cartItems.map(({ item, quantity }) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between text-[13px] sm:text-sm py-1.5 border-b border-[#F0E6DC] last:border-b-0"
                >
                  <div>
                    <span className="font-semibold text-[#242424]">
                      {quantity} × {item.name}
                    </span>
                  </div>
                  <span className="font-bold text-[#242424]">
                    ₹{item.price * quantity}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#F0E6DC] p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-bold text-[#242424]">
                Payment Method (Demo Only)
              </h2>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#686868]">
                <Lock className="w-3 h-3" />
                Simulated
              </span>
            </div>

            <div className="space-y-2.5">
              {paymentOptions.map((opt) => {
                const Icon = opt.icon;
                const active = paymentMethod === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPaymentMethod(opt.id)}
                    className={`w-full p-3.5 rounded-xl border text-left flex items-center justify-between gap-3 transition-all ${
                      active
                        ? 'border-[#FC8019] bg-[#FFF2E6]'
                        : 'border-[#F0E6DC] bg-white hover:border-[#FC8019]/50'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                          active
                            ? 'bg-[#FC8019] text-white'
                            : 'bg-[#FFF9F3] text-[#686868]'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-[#242424]">
                          {opt.label}
                        </p>
                        <p className="text-xs sm:text-[13px] text-[#686868]">{opt.sub}</p>
                      </div>
                    </div>
                    {active && <CheckCircle2 className="w-4 h-4 text-[#FC8019] shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Bill Summary */}
        <div className="md:col-span-5 bg-white rounded-2xl border border-[#F0E6DC] p-5 space-y-4 shadow-xs">
          <h2 className="text-[15px] font-bold text-[#242424]">Your Bill Summary</h2>

          <div className="space-y-2 text-[13px] sm:text-sm">
            <div className="flex justify-between text-[#686868]">
              <span>Your subtotal</span>
              <span className="font-semibold text-[#242424]">₹{subtotal}</span>
            </div>

            {isSharedValid ? (
              <>
                <div className="flex justify-between text-[#686868]">
                  <span>Solo delivery would be</span>
                  <span className="line-through">
                    ₹{restaurant.individualDeliveryFee}
                  </span>
                </div>
                <div className="flex justify-between text-[#16834A] font-semibold">
                  <span>Estimated shared delivery cost</span>
                  <span>₹{deliveryFee}</span>
                </div>
                <div className="flex justify-between text-[#16834A] font-bold bg-emerald-50 px-2.5 py-1.5 rounded-lg">
                  <span>Estimated saving</span>
                  <span>-₹{saving}</span>
                </div>
              </>
            ) : (
              <div className="flex justify-between text-[#686868]">
                <span>Individual delivery charge</span>
                <span className="font-semibold text-[#242424]">₹{deliveryFee}</span>
              </div>
            )}

            <div className="pt-2.5 border-t border-dashed border-[#F0E6DC] flex justify-between text-base sm:text-[17px] font-extrabold text-[#242424]">
              <span>Total to Pay</span>
              <span>₹{totalAmount}</span>
            </div>
          </div>

          <p className="text-xs text-[#686868] bg-[#FFF9F3] border border-[#F0E6DC] rounded-xl px-3 py-2">
            <strong className="text-[#242424]">Solo-price protected:</strong> your delivery fee will never exceed your ₹{restaurant.individualDeliveryFee} solo delivery fee.
          </p>

          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleConfirmAndPay()}
            className="w-full py-3.5 px-4 rounded-xl bg-[#FC8019] hover:bg-[#E96B10] disabled:opacity-60 text-white text-sm sm:text-[15px] font-extrabold transition-colors shadow-sm"
          >
            {submitting
              ? 'Confirming Order...'
              : `Place My Separate Order · ₹${totalAmount}`}
          </button>

          <p className="text-xs text-[#686868] text-center">
            Demo payment only. Clicking confirms your simulated order and starts delivery tracking.
          </p>
        </div>
      </div>
    </div>
  );
};
