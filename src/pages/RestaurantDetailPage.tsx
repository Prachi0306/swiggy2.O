import React, { useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Clock,
  Info,
  MapPin,
  Minus,
  Plus,
  ShoppingBag,
  Sparkles,
  Star,
  Trash2,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SafeImage } from '../components/common/SafeImage';
import { getBillingUiState } from '../utils/billingState';

export const RestaurantDetailPage: React.FC = () => {
  const { restaurantId } = useParams<{ restaurantId: string }>();
  const [searchParams] = useSearchParams();
  const joinRequestId = searchParams.get('joinRequest');
  const navigate = useNavigate();

  const {
    profile,
    restaurants,
    menuItems,
    getCartItems,
    getCartSubtotal,
    addToCart,
    updateCartQuantity,
    clearCart,
    requests,
    myRequests,
    joinSharedRequest,
    confirmReady,
    isInitialLoading,
  } = useApp();

  const restaurant = restaurants.find((r) => r.id === restaurantId);
  const menu = useMemo(
    () => menuItems.filter((m) => m.restaurantId === restaurantId),
    [menuItems, restaurantId]
  );

  const categories = useMemo(
    () => ['All', ...Array.from(new Set(menu.map((m) => m.category)))],
    [menu]
  );

  const [selectedCategory, setSelectedCategory] = useState('All');
  const [vegOnly, setVegOnly] = useState(false);

  if (!restaurant) {
    return (
      <div className="bg-white rounded-2xl border border-[#F0E6DC] p-8 text-center space-y-3">
        <p className="text-base font-bold text-[#242424]">Restaurant not found</p>
        <Link
          to="/"
          className="inline-block px-4 py-2 rounded-xl bg-[#FC8019] text-white text-sm font-bold"
        >
          Back to Home
        </Link>
      </div>
    );
  }

  const cartItems = getCartItems(restaurant.id);
  const cartItemCount = cartItems.reduce((s, c) => s + c.quantity, 0);
  const subtotal = getCartSubtotal(restaurant.id);
  const individualTotal = subtotal > 0 ? subtotal + restaurant.individualDeliveryFee : 0;

  const targetJoinRequest = joinRequestId
    ? requests.find((r) => r.id === joinRequestId && r.restaurantId === restaurant.id) ??
      myRequests.find((r) => r.id === joinRequestId && r.restaurantId === restaurant.id)
    : undefined;

  const activeUserRequest =
    targetJoinRequest ??
    myRequests.find(
      (r) =>
        r.restaurantId === restaurant.id &&
        r.isUserInvolved &&
        !r.hasUserConfirmed &&
        (r.status === 'waiting' || r.status === 'ready') &&
        r.remainingSeconds > 0
    );

  const isInGroup = Boolean(activeUserRequest?.isUserInvolved);
  const billing = getBillingUiState({
    restaurantId: restaurant.id,
    cartItemCount,
    currentUserId: profile.id,
    sharedRequest: activeUserRequest,
    requireJoinBeforeCheckout: Boolean(
      joinRequestId && activeUserRequest && !activeUserRequest.isUserInvolved
    ),
  });
  const canCheckoutSharedNow = Boolean(
    isInGroup && billing.canProceedToBilling && activeUserRequest
  );

  const filteredMenu = menu.filter((item) => {
    if (selectedCategory !== 'All' && item.category !== selectedCategory) return false;
    if (vegOnly && !item.isVeg) return false;
    return true;
  });

  const getItemQty = (itemId: string) =>
    cartItems.find((c) => c.item.id === itemId)?.quantity ?? 0;

  const scrollToCart = () => {
    document
      .getElementById('separate-cart-panel')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleProceedShared = async () => {
    if (cartItems.length === 0) return;

    if (activeUserRequest) {
      if (activeUserRequest.isUserInvolved) {
        if (canCheckoutSharedNow) {
          navigate(
            `/checkout/${restaurant.id}?mode=shared&requestId=${activeUserRequest.id}`
          );
          return;
        }
        navigate(`/matching/${restaurant.id}/${activeUserRequest.id}`);
        return;
      }

      const res = await joinSharedRequest(activeUserRequest.id);
      if (res.ok) {
        navigate(`/matching/${restaurant.id}/${activeUserRequest.id}`);
      }
      return;
    }
    navigate(`/create-request/${restaurant.id}`);
  };

  const handleConfirmOrderFromMenu = async () => {
    if (cartItems.length === 0 || !activeUserRequest) return;
    if (!activeUserRequest.isUserInvolved) {
      const joined = await joinSharedRequest(activeUserRequest.id);
      if (!joined.ok) return;
    }
    const res = await confirmReady(activeUserRequest.id);
    if (res.ok) {
      navigate(`/matching/${restaurant.id}/${activeUserRequest.id}`);
    }
  };

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Back link */}
      <button
        type="button"
        onClick={() => navigate(-1)}
        className="inline-flex items-center gap-1.5 text-xs font-bold text-[#686868] hover:text-[#242424]"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back</span>
      </button>

      {/* Join Request / Active Cart Action Banner */}
      {activeUserRequest ? (
        <div className="p-4 rounded-2xl bg-[#FFF2E6] border border-[#FC8019]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <Users className="w-5 h-5 text-[#E96B10] shrink-0 mt-0.5" />
            <div>
              <p className="text-[15px] font-bold text-[#242424]">
                {isInGroup
                  ? `Joined ${activeUserRequest.creatorName}'s ${restaurant.name} shared request`
                  : `Adding your own items to join ${activeUserRequest.creatorName}'s ${restaurant.name} request`}
              </p>
              <p className="text-[13px] text-[#686868]">
                {billing.statusMessage}
              </p>
            </div>
          </div>
          {cartItems.length > 0 && (
            <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto shrink-0">
              <button
                type="button"
                onClick={scrollToCart}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white border border-[#FC8019]/40 text-[#242424] text-sm font-bold"
              >
                View Cart ({cartItemCount})
              </button>
              {billing.needsUserConfirm && (
                <button
                  type="button"
                  onClick={() => void handleConfirmOrderFromMenu()}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#FC8019] hover:bg-[#E96B10] text-white text-sm font-bold"
                >
                  {isInGroup ? 'Confirm My Order' : 'Join & Confirm Order'}
                </button>
              )}
              {billing.showBillingCta ? (
                <button
                  type="button"
                  disabled={!billing.canProceedToBilling}
                  aria-disabled={!billing.canProceedToBilling}
                  onClick={() => {
                    if (billing.canProceedToBilling && billing.checkoutPath) {
                      navigate(billing.checkoutPath);
                    }
                  }}
                  className={`min-h-[40px] px-4 py-2 rounded-xl text-sm font-bold transition-colors ${
                    billing.canProceedToBilling
                      ? 'bg-[#16834A] hover:bg-emerald-700 text-white'
                      : 'bg-gray-200 text-gray-500 cursor-not-allowed'
                  }`}
                >
                  Proceed to Billing →
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleProceedShared()}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#FC8019] hover:bg-[#E96B10] text-white text-sm font-bold"
                >
                  View Match Room
                </button>
              )}
            </div>
          )}
        </div>
      ) : (
        cartItems.length > 0 && (
          <div className="p-3.5 rounded-2xl bg-[#FFF2E6] border border-[#FC8019]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <ShoppingBag className="w-4 h-4 text-[#E96B10] shrink-0" />
              <p className="text-sm font-bold text-[#242424]">
                {cartItemCount} item{cartItemCount > 1 ? 's' : ''} in your separate cart · ₹{subtotal}
                <span className="font-normal text-[#686868] ml-1.5">
                  ({billing.shortStatus})
                </span>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={scrollToCart}
                className="px-3.5 py-2 rounded-xl bg-white border border-[#FC8019]/40 text-[#242424] text-sm font-bold"
              >
                View Cart ({cartItemCount})
              </button>
              <button
                type="button"
                onClick={() => {
                  if (billing.canProceedToBilling && billing.checkoutPath) {
                    navigate(billing.checkoutPath);
                  }
                }}
                className="px-4 py-2 rounded-xl bg-[#16834A] hover:bg-emerald-700 text-white text-sm font-bold"
              >
                Proceed to Billing →
              </button>
            </div>
          </div>
        )
      )}

      {/* Restaurant Hero Card */}
      <div className="bg-white rounded-3xl border border-[#F0E6DC] overflow-hidden shadow-xs">
        <div className="relative h-44 sm:h-56">
          <SafeImage
            src={restaurant.bannerUrl}
            alt={restaurant.name}
            className="w-full h-full object-cover"
            fallbackLabel={restaurant.name}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent" />
          <div className="absolute bottom-4 left-4 right-4 flex flex-col sm:flex-row sm:items-end justify-between gap-3 text-white">
            <div>
              <div className="flex items-center gap-2">
                <span
                  className="w-9 h-9 rounded-xl font-extrabold text-sm flex items-center justify-center shadow-sm border border-white/20"
                  style={{ backgroundColor: restaurant.logoBg }}
                >
                  {restaurant.logoText}
                </span>
                <h1 className="text-2xl sm:text-3xl font-extrabold">{restaurant.name}</h1>
              </div>
              <p className="text-xs sm:text-sm text-gray-200 mt-1">
                {restaurant.cuisine} · {restaurant.areaName}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white">
                <Star className="w-3.5 h-3.5 fill-white" />
                {restaurant.rating} ({restaurant.ratingNote})
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-black/50 backdrop-blur-xs">
                <Clock className="w-3.5 h-3.5" />
                {restaurant.deliveryTimeMin} mins
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-black/50 backdrop-blur-xs">
                <MapPin className="w-3.5 h-3.5" />
                {restaurant.distanceKm} km away
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content: Menu + Cart Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Menu Column */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2.5 bg-white p-3 rounded-2xl border border-[#F0E6DC]">
            <div className="flex flex-wrap items-center gap-1.5">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3.5 py-2 min-h-[36px] rounded-xl text-[13px] font-bold shrink-0 transition-colors ${
                    selectedCategory === cat
                      ? 'bg-[#242424] text-white'
                      : 'bg-[#FFF9F3] text-[#686868] hover:text-[#242424]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setVegOnly((v) => !v)}
              className={`px-3.5 py-2 min-h-[36px] rounded-xl text-[13px] font-bold border transition-colors ${
                vegOnly
                  ? 'bg-emerald-50 border-emerald-300 text-[#16834A]'
                  : 'bg-white border-[#F0E6DC] text-[#686868]'
              }`}
            >
              Veg Only
            </button>
          </div>

          <div className="grid grid-cols-1 min-[1440px]:grid-cols-2 gap-3.5">
            {filteredMenu.map((item) => {
              const qty = getItemQty(item.id);
              return (
                <div
                  key={item.id}
                  className="bg-white rounded-2xl border border-[#F0E6DC] p-4 flex items-center justify-between gap-4 hover:border-[#FC8019]/50 transition-colors"
                >
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-3.5 h-3.5 rounded-xs border flex items-center justify-center ${
                          item.isVeg ? 'border-emerald-600' : 'border-red-600'
                        }`}
                        title={item.isVeg ? 'Vegetarian' : 'Non-vegetarian'}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            item.isVeg ? 'bg-emerald-600' : 'bg-red-600'
                          }`}
                        />
                      </span>
                      {item.isBestseller && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-[#E96B10] border border-amber-200">
                          Bestseller
                        </span>
                      )}
                    </div>

                    <h3 className="type-restaurant-title">
                      {item.name}
                    </h3>
                    <p className="type-body font-extrabold text-[#242424]">
                      ₹{item.price}
                    </p>
                    <p className="type-card-meta text-[#686868] line-clamp-2">
                      {item.description}
                    </p>
                  </div>

                  <div className="flex flex-col items-center gap-2 shrink-0">
                    <div className="w-24 h-20 rounded-xl overflow-hidden border border-[#F0E6DC]">
                      <SafeImage
                        src={item.imageUrl}
                        alt={item.name}
                        className="w-full h-full object-cover"
                        fallbackLabel={item.name}
                      />
                    </div>

                    {qty === 0 ? (
                      <button
                        type="button"
                        disabled={isInitialLoading}
                        onClick={() => addToCart(restaurant.id, item)}
                        className="w-24 py-2 rounded-xl bg-white border border-[#FC8019] text-[#E96B10] hover:bg-[#FC8019] hover:text-white disabled:opacity-50 disabled:cursor-not-allowed type-btn font-extrabold transition-colors"
                      >
                        {isInitialLoading ? 'Sync...' : 'ADD +'}
                      </button>
                    ) : (
                      <div className="w-24 flex items-center justify-between rounded-xl bg-[#FC8019] text-white px-2 py-1.5 font-bold type-btn">
                        <button
                          type="button"
                          disabled={isInitialLoading}
                          onClick={() => updateCartQuantity(restaurant.id, item.id, -1)}
                          aria-label={`Decrease quantity of ${item.name}`}
                          className="p-0.5 hover:bg-black/10 rounded disabled:opacity-50"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span>{qty}</span>
                        <button
                          type="button"
                          disabled={isInitialLoading}
                          onClick={() => updateCartQuantity(restaurant.id, item.id, 1)}
                          aria-label={`Increase quantity of ${item.name}`}
                          className="p-0.5 hover:bg-black/10 rounded disabled:opacity-50"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Cart & Delivery Cost Panel */}
        <aside
          id="separate-cart-panel"
          className="lg:col-span-5 xl:col-span-4 lg:sticky lg:top-20 space-y-4 scroll-mt-20"
        >
          <div className="bg-white rounded-2xl border border-[#F0E6DC] shadow-sm overflow-hidden">
            <div className="px-4 py-3.5 bg-[#FFF9F3] border-b border-[#F0E6DC] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShoppingBag className="w-4 h-4 text-[#FC8019]" />
                <h2 className="text-[15px] font-bold text-[#242424]">
                  Your Separate Cart
                </h2>
              </div>
              {cartItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => clearCart(restaurant.id)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#686868] hover:text-red-600"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear
                </button>
              )}
            </div>

            {isInitialLoading ? (
              <div className="p-6 text-center space-y-2">
                <p className="text-[15px] font-bold text-[#242424]">
                  Syncing your separate cart...
                </p>
                <p className="text-[13px] text-[#686868]">
                  Waiting for the live server to restore your saved cart and shared delivery status.
                </p>
              </div>
            ) : cartItems.length === 0 ? (
              <div className="p-6 text-center space-y-2">
                <p className="text-[15px] font-bold text-[#242424]">Your cart is empty</p>
                <p className="text-[13px] text-[#686868]">
                  Add items from {restaurant.name} to see your individual delivery fee or start a shared request.
                </p>
              </div>
            ) : (
              <div className="p-4 space-y-4">
                <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
                  {cartItems.map(({ item, quantity }) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 text-[13px]"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-[#242424] truncate">
                          {item.name}
                        </p>
                        <p className="text-[#686868] text-xs">₹{item.price} each</p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="flex items-center gap-1.5 border border-[#F0E6DC] rounded-lg px-1.5 py-0.5 bg-[#FFF9F3]">
                          <button
                            type="button"
                            onClick={() =>
                              updateCartQuantity(restaurant.id, item.id, -1)
                            }
                            aria-label="Remove one"
                            className="text-[#686868] hover:text-[#242424]"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="font-bold w-4 text-center">{quantity}</span>
                          <button
                            type="button"
                            onClick={() =>
                              updateCartQuantity(restaurant.id, item.id, 1)
                            }
                            aria-label="Add one"
                            className="text-[#686868] hover:text-[#242424]"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                        <span className="font-bold text-[#242424] w-12 text-right">
                          ₹{item.price * quantity}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Delivery Cost Breakdown */}
                <div className="pt-3 border-t border-[#F0E6DC] space-y-1.5 text-[13px]">
                  <div className="flex justify-between text-[#686868]">
                    <span>Food subtotal</span>
                    <span className="font-semibold text-[#242424]">₹{subtotal}</span>
                  </div>
                  <div className="flex justify-between text-[#686868]">
                    <span>Individual delivery charge ({restaurant.distanceKm} km)</span>
                    <span className="font-semibold text-[#242424]">
                      ₹{restaurant.individualDeliveryFee}
                    </span>
                  </div>
                  <div className="flex justify-between text-[15px] font-extrabold text-[#242424] pt-1.5 border-t border-dashed border-[#F0E6DC]">
                    <span>Solo Total</span>
                    <span>₹{individualTotal}</span>
                  </div>
                </div>

                {/* Shared Delivery Upsell Card */}
                <div className="p-3.5 rounded-2xl bg-[#FFF2E6] border border-[#FC8019]/35 space-y-2.5">
                  <div className="flex items-start gap-2">
                    <Sparkles className="w-4 h-4 text-[#E96B10] shrink-0 mt-0.5" />
                    <div>
                      <p className="text-[13px] font-extrabold text-[#242424]">
                        Delivery feels expensive? (₹{restaurant.individualDeliveryFee} solo)
                      </p>
                      <p className="text-xs text-[#686868] mt-0.5">
                        Share delivery with nearby students ordering from {restaurant.name}. Your items &amp; payment stay separate.
                      </p>
                    </div>
                  </div>

                  {isInGroup && activeUserRequest ? (
                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-[#242424]">
                        {billing.statusMessage}
                      </p>
                      {billing.needsUserConfirm && (
                        <button
                          type="button"
                          onClick={() => void handleConfirmOrderFromMenu()}
                          className="w-full py-2.5 px-4 rounded-xl bg-[#FC8019] hover:bg-[#E96B10] text-white text-sm font-bold transition-colors shadow-xs"
                        >
                          Confirm My Order
                        </button>
                      )}
                      {billing.showBillingCta && (
                        <button
                          type="button"
                          disabled={!billing.canProceedToBilling}
                          aria-disabled={!billing.canProceedToBilling}
                          onClick={() => {
                            if (billing.canProceedToBilling && billing.checkoutPath) {
                              navigate(billing.checkoutPath);
                            }
                          }}
                          className={`w-full py-2.5 px-4 rounded-xl text-sm font-bold transition-colors shadow-xs ${
                            billing.canProceedToBilling
                              ? 'bg-[#16834A] hover:bg-emerald-700 text-white'
                              : 'bg-gray-200 text-gray-500 cursor-not-allowed'
                          }`}
                        >
                          Proceed to Billing →
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          navigate(
                            `/matching/${restaurant.id}/${activeUserRequest.id}`
                          )
                        }
                        className="w-full py-2.5 px-4 rounded-xl bg-white border border-[#FC8019]/40 text-[#242424] text-sm font-bold"
                      >
                        {activeUserRequest.hasUserCartReady
                          ? 'View Match Room (Ready ✓)'
                          : 'View Group Match Room'}
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {activeUserRequest && billing.needsUserConfirm && (
                        <p className="text-xs font-semibold text-[#242424]">
                          {billing.statusMessage}
                        </p>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleProceedShared()}
                        className="w-full py-2.5 px-4 rounded-xl bg-[#FC8019] hover:bg-[#E96B10] text-white text-sm font-bold transition-colors shadow-xs"
                      >
                        {activeUserRequest
                          ? `Join ${activeUserRequest.creatorName}'s Shared Request`
                          : 'Try Shared Delivery'}
                      </button>
                      {billing.showBillingCta && activeUserRequest && (
                        <button
                          type="button"
                          disabled={!billing.canProceedToBilling}
                          aria-disabled={!billing.canProceedToBilling}
                          onClick={() => {
                            if (billing.canProceedToBilling && billing.checkoutPath) {
                              navigate(billing.checkoutPath);
                            }
                          }}
                          className={`w-full py-2.5 px-4 rounded-xl text-sm font-bold transition-colors ${
                            billing.canProceedToBilling
                              ? 'bg-[#16834A] hover:bg-emerald-700 text-white'
                              : 'bg-gray-200 text-gray-500 cursor-not-allowed'
                          }`}
                        >
                          Proceed to Billing →
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Normal Solo Order Option */}
                <button
                  type="button"
                  onClick={() => navigate(`/checkout/${restaurant.id}?mode=solo`)}
                  className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-[#FFF9F3] border border-[#F0E6DC] text-[#242424] text-sm font-bold transition-colors"
                >
                  {!isInGroup && !activeUserRequest
                    ? `Proceed to Billing → (Solo ₹${individualTotal})`
                    : `Continue with Solo Order (₹${individualTotal})`}
                </button>

                <p className="flex items-center gap-1.5 text-xs text-[#686868]">
                  <Info className="w-3.5 h-3.5 shrink-0 text-[#FC8019]" />
                  <span>Shared delivery is optional. Normal solo ordering is always available.</span>
                </p>
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Sticky Mobile Cart Bar so mobile users immediately see View Cart and Proceed to Billing */}
      {cartItems.length > 0 && (
        <div className="lg:hidden fixed bottom-[66px] inset-x-3 z-30 animate-fade-up">
          <div className="bg-[#242424] text-white rounded-2xl shadow-xl border border-white/10 p-2.5 flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-extrabold truncate">
                {cartItemCount} item{cartItemCount > 1 ? 's' : ''} · ₹{subtotal}
              </p>
              <p className="text-[11px] text-amber-200 truncate">
                {activeUserRequest
                  ? billing.shortStatus
                  : `Solo fee ₹${restaurant.individualDeliveryFee} (₹${individualTotal})`}
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={scrollToCart}
                className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-[11px] sm:text-xs font-bold whitespace-nowrap"
              >
                View Cart
              </button>
              {billing.showBillingCta ? (
                <button
                  type="button"
                  disabled={!billing.canProceedToBilling}
                  aria-disabled={!billing.canProceedToBilling}
                  onClick={() => {
                    if (billing.canProceedToBilling && billing.checkoutPath) {
                      navigate(billing.checkoutPath);
                    }
                  }}
                  className={`min-h-[38px] px-2.5 sm:px-3.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-extrabold transition-colors whitespace-nowrap ${
                    billing.canProceedToBilling
                      ? 'bg-[#16834A] hover:bg-emerald-700 text-white'
                      : 'bg-white/15 text-gray-300 cursor-not-allowed'
                  }`}
                >
                  Proceed to Billing →
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleProceedShared()}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#FC8019] hover:bg-[#E96B10] text-white text-[11px] sm:text-xs font-extrabold whitespace-nowrap"
                >
                  {isInGroup
                    ? 'Match Room'
                    : activeUserRequest
                    ? 'Join Match Room'
                    : 'Try Shared Delivery'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
