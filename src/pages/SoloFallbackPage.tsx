import React from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowRight, Clock, RotateCcw, ShoppingBag } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SyncLoadingCard } from '../components/common/SyncLoadingCard';

export const SoloFallbackPage: React.FC = () => {
  const { restaurantId } = useParams<{ restaurantId: string }>();
  const [searchParams] = useSearchParams();
  const requestId = searchParams.get('requestId');
  const navigate = useNavigate();

  const {
    restaurants,
    getCartItems,
    getCartSubtotal,
    requests,
    myRequests,
    leaveSharedRequest,
    retryMatching,
    isInitialLoading,
  } = useApp();

  const restaurant = restaurants.find((r) => r.id === restaurantId);
  if (isInitialLoading) {
    return (
      <SyncLoadingCard
        title="Syncing your saved cart..."
        description="Restoring your separate cart and request state from the server."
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
  const req = requestId
    ? requests.find((r) => r.id === requestId) ??
      myRequests.find((r) => r.id === requestId)
    : undefined;
  const soloTotal = subtotal + restaurant.individualDeliveryFee;

  const handleContinueSolo = async () => {
    if (req && req.isUserInvolved && !req.hasUserConfirmed) {
      await leaveSharedRequest(req.id);
    }
    navigate(`/checkout/${restaurant.id}?mode=solo`);
  };

  const handleCancelReturn = async () => {
    if (req && req.isUserInvolved && !req.hasUserConfirmed) {
      await leaveSharedRequest(req.id);
    }
    navigate('/');
  };

  const handleRetry = async () => {
    if (req) {
      await retryMatching(req.id);
      navigate(`/matching/${restaurant.id}/${req.id}`);
    } else {
      navigate(`/create-request/${restaurant.id}`);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6 animate-fade-up">
      <div className="bg-white rounded-3xl border border-[#F0E6DC] p-6 sm:p-8 shadow-sm space-y-5">
        <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center">
          <Clock className="w-6 h-6" />
        </div>

        <div>
          <span className="type-card-meta font-bold uppercase tracking-wider text-amber-700">
            Solo Order Fallback
          </span>
          <h1 className="type-page-heading mt-1">
            We couldn&apos;t find enough nearby students this time.
          </h1>
          <p className="type-section-subtitle mt-1.5">
            No match this time. You can still order individually from {restaurant.name} — your cart items are preserved.
          </p>
        </div>

        {/* Restored Cart Summary */}
        <div className="p-4 rounded-2xl bg-[#FFF9F3] border border-[#F0E6DC] space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-bold text-[#242424]">
            <ShoppingBag className="w-4 h-4 text-[#FC8019]" />
            <span>Your Restored {restaurant.name} Cart</span>
          </div>

          {cartItems.length === 0 ? (
            <p className="text-[13px] text-[#686868]">
              Your cart is currently empty. Return to {restaurant.name} to add items.
            </p>
          ) : (
            <>
              <div className="space-y-1">
                {cartItems.map(({ item, quantity }) => (
                  <div
                    key={item.id}
                    className="flex justify-between text-[13px] sm:text-sm text-[#242424]"
                  >
                    <span>
                      {quantity} × {item.name}
                    </span>
                    <span className="font-semibold">₹{item.price * quantity}</span>
                  </div>
                ))}
              </div>
              <div className="pt-2 border-t border-[#F0E6DC] space-y-1 text-[13px]">
                <div className="flex justify-between text-[#686868]">
                  <span>Food subtotal</span>
                  <span>₹{subtotal}</span>
                </div>
                <div className="flex justify-between text-[#686868]">
                  <span>Individual delivery fee</span>
                  <span>₹{restaurant.individualDeliveryFee}</span>
                </div>
                <div className="flex justify-between text-[15px] font-extrabold text-[#242424] pt-1">
                  <span>Solo Order Total</span>
                  <span>₹{soloTotal}</span>
                </div>
              </div>
            </>
          )}

          <p className="text-xs text-[#686868] pt-1">
            <strong className="text-[#242424]">Solo-price protected:</strong> your delivery fee will never exceed your ₹{restaurant.individualDeliveryFee} solo delivery fee.
          </p>
        </div>

        <div className="space-y-2.5 pt-1">
          {cartItems.length > 0 ? (
            <button
              type="button"
              onClick={handleContinueSolo}
              className="w-full py-3 px-5 rounded-xl bg-[#FC8019] hover:bg-[#E96B10] text-white text-sm font-extrabold flex items-center justify-center gap-2 transition-colors"
            >
              <span>Continue with your individual order (₹{soloTotal})</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <Link
              to={`/restaurant/${restaurant.id}`}
              className="w-full py-3 px-5 rounded-xl bg-[#FC8019] hover:bg-[#E96B10] text-white text-sm font-extrabold flex items-center justify-center gap-2 transition-colors"
            >
              <span>Go to {restaurant.name} Menu</span>
            </Link>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleRetry}
              className="py-2.5 px-4 rounded-xl border border-[#F0E6DC] bg-white hover:bg-[#FFF9F3] text-xs font-bold text-[#242424] inline-flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Try Matching Again</span>
            </button>
            <button
              type="button"
              onClick={handleCancelReturn}
              className="py-2.5 px-4 rounded-xl border border-[#F0E6DC] bg-white hover:bg-[#FFF9F3] text-xs font-bold text-[#686868]"
            >
              Cancel &amp; Return to Restaurants
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
