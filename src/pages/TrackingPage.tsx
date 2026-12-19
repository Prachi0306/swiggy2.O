import React from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  FastForward,
  Package,
  Phone,
  ShieldCheck,
  Truck,
  UserCheck,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SyncLoadingCard } from '../components/common/SyncLoadingCard';
import { SchematicRouteMap } from '../components/shared/SchematicRouteMap';

const SHARED_STAGES = [
  'Order confirmed',
  'Restaurant preparing orders',
  'Delivery partner collecting orders',
  'Pickup completed',
  'First nearby delivery',
  'Your delivery',
  'Completed',
];

const SOLO_STAGES = [
  'Order confirmed',
  'Restaurant preparing order',
  'Delivery partner picked up order',
  'On the way to your location',
  'Delivered',
];

export const TrackingPage: React.FC = () => {
  const { orderId } = useParams<{ orderId: string }>();
  const { orders, requests, myRequests, profile, advanceOrderTracking, isInitialLoading } = useApp();

  const order = orders.find((o) => o.id === orderId) ?? orders[0];
  const sharedReq = order?.sharedRequestId
    ? myRequests.find((r) => r.id === order.sharedRequestId) ??
      requests.find((r) => r.id === order.sharedRequestId)
    : undefined;
  const liveParticipantCount = sharedReq
    ? sharedReq.participants.length
    : order?.participantCount ?? 1;
  const liveOrdersConfirmedCount = sharedReq
    ? sharedReq.participants.filter((p) => p.hasConfirmed).length
    : undefined;
  const allTripOrdersConfirmed = sharedReq
    ? sharedReq.lifecycleStage === 'SHARED_TRIP_CONFIRMED' ||
      sharedReq.status === 'confirmed'
    : undefined;

  if (isInitialLoading) {
    return (
      <SyncLoadingCard
        title="Loading live trip tracking..."
        description="Syncing your order and coordinated drop-off stages from the backend."
      />
    );
  }

  if (!order) {
    return (
      <div className="bg-white rounded-2xl border border-[#F0E6DC] p-8 text-center space-y-3">
        <p className="text-base font-bold text-[#242424]">Order not found</p>
        <Link
          to="/orders"
          className="inline-block px-4 py-2 rounded-xl bg-[#FC8019] text-white text-sm font-bold"
        >
          View My Orders
        </Link>
      </div>
    );
  }

  const stages = order.isShared ? SHARED_STAGES : SOLO_STAGES;
  const maxStage = stages.length - 1;
  const isCompleted = order.trackingStageIndex >= maxStage;
  const currentStageLabel = stages[order.trackingStageIndex] ?? stages[0];

  const remainingEta = isCompleted
    ? 0
    : Math.max(4, (maxStage - order.trackingStageIndex) * 5);

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Top Banner */}
      <div className="bg-white rounded-3xl border border-[#F0E6DC] p-5 sm:p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-extrabold px-2.5 py-1 rounded-lg bg-[#FFF2E6] text-[#E96B10]">
              {order.id}
            </span>
            {order.tripId && (
              <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-emerald-50 text-[#16834A] border border-emerald-200">
                Trip {order.tripId} · {liveParticipantCount} stops
                {typeof liveOrdersConfirmedCount === 'number' &&
                  ` · ${
                    allTripOrdersConfirmed
                      ? 'Shared Trip Confirmed'
                      : `${liveOrdersConfirmedCount}/${liveParticipantCount} orders placed`
                  }`}
              </span>
            )}
            <span className="text-xs text-[#686868]">
              {order.paymentStatus} via {order.paymentMethod}
            </span>
          </div>

          <h1 className="type-section-heading sm:text-2xl pt-1">
            {isCompleted ? 'Delivered!' : currentStageLabel}
          </h1>
          <p className="type-section-subtitle">
            {order.isShared
              ? 'One coordinated trip. Separate orders. Separate destinations.'
              : `Individual order from ${order.restaurantName}`}
          </p>
        </div>

        <div className="flex items-center gap-3 self-start sm:self-auto">
          <div className="px-4 py-2.5 rounded-2xl bg-[#FFF9F3] border border-[#F0E6DC] text-center">
            <span className="block text-xs font-semibold text-[#686868]">
              {isCompleted ? 'Status' : 'Est. arrival'}
            </span>
            <span className="text-base font-extrabold text-[#242424] inline-flex items-center gap-1">
              <Clock className="w-4 h-4 text-[#FC8019]" />
              {isCompleted ? 'Done' : `${remainingEta} mins`}
            </span>
          </div>

          {!isCompleted && (
            <button
              type="button"
              onClick={() => advanceOrderTracking(order.id)}
              className="px-4 py-2.5 rounded-2xl bg-[#242424] hover:bg-black text-white text-sm font-bold inline-flex items-center gap-1.5 transition-colors"
            >
              <FastForward className="w-3.5 h-3.5" />
              <span>Next Trip Stage</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Schematic Route + Stops */}
        <div className="lg:col-span-7 space-y-5">
          <SchematicRouteMap
            restaurantName={order.restaurantName}
            restaurantCoords={order.restaurantCoords}
            feasible
            riderProgress={order.trackingStageIndex / Math.max(1, maxStage)}
            points={order.stops.map((s, i) => ({
              id: s.id,
              label: s.isCurrentUser ? 'You' : `Stop ${i + 1}`,
              coords: s.coords,
              kind: s.isCurrentUser ? 'user' : 'peer',
              completed: s.completed,
            }))}
            caption="Simulated live corridor. Other participants' exact room/flat numbers stay private."
          />

          {/* Drop-off Sequence */}
          <div className="bg-white rounded-2xl border border-[#F0E6DC] p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="type-restaurant-title">
                {order.isShared
                  ? 'Coordinated Multi-Stop Drop-Off Sequence'
                  : 'Delivery Destination'}
              </h2>
              <span className="type-card-meta font-semibold text-[#16834A]">
                Separately packed bags
              </span>
            </div>

            <div className="space-y-2.5">
              {/* Pickup */}
              <div className="flex items-center gap-3 p-3 rounded-xl bg-[#FFF9F3] border border-[#F0E6DC]">
                <div className="w-7 h-7 rounded-full bg-[#242424] text-white text-xs font-bold flex items-center justify-center shrink-0">
                  P
                </div>
                <div className="flex-1 min-w-0">
                  <p className="type-card-meta font-bold text-[#242424]">
                    Pickup: {order.restaurantName}
                  </p>
                  <p className="text-xs sm:text-[13px] text-[#686868]">
                    {order.restaurantArea} · {order.participantCount} sealed order{order.participantCount > 1 ? 's' : ''}
                  </p>
                </div>
                <span className="type-card-meta font-bold text-[#16834A]">
                  {order.trackingStageIndex >= 3 ? 'Picked up' : 'Scheduled'}
                </span>
              </div>

              {order.stops.map((stop, idx) => (
                <div
                  key={stop.id}
                  className={`flex items-center gap-3 p-3 rounded-xl border ${
                    stop.isCurrentUser
                      ? 'bg-[#FFF2E6] border-[#FC8019]/50'
                      : 'bg-white border-[#F0E6DC]'
                  }`}
                >
                  <div
                    className={`w-7 h-7 rounded-full text-white text-xs font-bold flex items-center justify-center shrink-0 ${
                      stop.completed
                        ? 'bg-[#16834A]'
                        : stop.isCurrentUser
                        ? 'bg-[#FC8019]'
                        : 'bg-blue-600'
                    }`}
                  >
                    {stop.completed ? '✓' : idx + 1}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="type-card-meta font-bold text-[#242424]">
                      {stop.label}
                    </p>
                    <p className="text-xs sm:text-[13px] text-[#686868]">{stop.areaLabel}</p>
                  </div>
                  <span className="type-card-meta font-bold text-[#686868] shrink-0">
                    {stop.completed
                      ? 'Delivered'
                      : stop.isCurrentUser
                      ? 'Your order'
                      : 'En route'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Stage Timeline + Partner + Your Own Order Summary */}
        <div className="lg:col-span-5 space-y-5">
          {/* Timeline */}
          <div className="bg-white rounded-2xl border border-[#F0E6DC] p-4 sm:p-5 space-y-3">
            <h2 className="type-restaurant-title flex items-center gap-2">
              <Truck className="w-4 h-4 text-[#FC8019]" />
              <span>Trip Progress</span>
            </h2>

            <div className="space-y-2.5 pt-1">
              {stages.map((label, idx) => {
                const done = idx < order.trackingStageIndex || isCompleted;
                const current = idx === order.trackingStageIndex && !isCompleted;
                return (
                  <div key={label} className="flex items-center gap-3">
                    <div
                      className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 text-xs font-bold ${
                        done
                          ? 'bg-[#16834A] text-white'
                          : current
                          ? 'bg-[#FC8019] text-white'
                          : 'bg-[#FFF9F3] border border-[#F0E6DC] text-[#686868]'
                      }`}
                    >
                      {done ? <CheckCircle2 className="w-3.5 h-3.5" /> : idx + 1}
                    </div>
                    <span
                      className={`type-card-meta ${
                        done || current
                          ? 'font-bold text-[#242424]'
                          : 'text-[#686868]'
                      }`}
                    >
                      {label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Delivery Partner */}
          <div className="bg-white rounded-2xl border border-[#F0E6DC] p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#FFF2E6] text-[#FC8019] flex items-center justify-center">
                <UserCheck className="w-5 h-5" />
              </div>
              <div>
                <p className="type-card-meta font-bold text-[#242424]">
                  {order.deliveryPartnerName} (Simulated Rider)
                </p>
                <p className="text-xs sm:text-[13px] text-[#686868]">
                  {order.deliveryPartnerPhoneMasked} · Carrying separate sealed bags
                </p>
              </div>
            </div>
            <span className="p-2 rounded-xl bg-[#FFF9F3] border border-[#F0E6DC] text-[#686868]">
              <Phone className="w-4 h-4" />
            </span>
          </div>

          {/* Your Own Order Summary */}
          <div className="bg-white rounded-2xl border border-[#F0E6DC] p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-[#242424] flex items-center gap-2">
                  <Package className="w-4 h-4 text-[#FC8019]" />
                  <span>Your Own Order Receipt</span>
                </h2>
                <p className="text-[11px] text-[#686868] mt-0.5">
                  Account: {profile.name}
                </p>
              </div>
              {order.savings > 0 && (
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-[#16834A]">
                  Saved ₹{order.savings}
                </span>
              )}
            </div>

            <div className="space-y-1.5 text-xs">
              {order.items.map((item) => (
                <div key={item.id} className="flex justify-between">
                  <span className="text-[#242424]">
                    {item.quantity} × {item.name}
                  </span>
                  <span className="font-semibold">₹{item.price * item.quantity}</span>
                </div>
              ))}
            </div>

            <div className="pt-2 border-t border-[#F0E6DC] space-y-1 text-xs">
              <div className="flex justify-between text-[#686868]">
                <span>Food subtotal</span>
                <span>₹{order.foodSubtotal}</span>
              </div>
              <div className="flex justify-between text-[#686868]">
                <span>
                  {order.isShared ? 'Shared delivery allocation' : 'Delivery fee'}
                </span>
                <span>₹{order.chargedDeliveryFee}</span>
              </div>
              <div className="flex justify-between text-sm font-extrabold text-[#242424] pt-1">
                <span>Total Paid ({order.paymentMethod})</span>
                <span>₹{order.totalAmount}</span>
              </div>
            </div>

            <p className="flex items-center gap-1.5 text-[11px] text-[#686868] pt-1">
              <ShieldCheck className="w-3.5 h-3.5 text-[#16834A] shrink-0" />
              <span>
                You only see and pay for your own food order. Rider dispatch is simulated in this prototype.
              </span>
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <Link
              to="/"
              className="min-h-[42px] inline-flex items-center justify-center py-2.5 rounded-xl bg-white border border-[#F0E6DC] text-center text-xs sm:text-sm font-bold text-[#242424] hover:bg-[#FFF9F3]"
            >
              Back to Home
            </Link>
            <Link
              to="/orders"
              className="min-h-[42px] inline-flex items-center justify-center py-2.5 rounded-xl bg-[#FC8019] text-center text-xs sm:text-sm font-bold text-white hover:bg-[#E96B10]"
            >
              All My Orders
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};
