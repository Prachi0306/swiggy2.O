import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Package, Sparkles, Truck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SyncLoadingCard } from '../components/common/SyncLoadingCard';

export const OrdersPage: React.FC = () => {
  const { orders, profile, isInitialLoading } = useApp();

  const totalSaved = orders.reduce((sum, o) => sum + o.savings, 0);

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="type-page-heading">My Orders</h1>
          <p className="type-section-subtitle">
            Your individual order history, separate payment statuses, and live trip tracking.
          </p>
        </div>

        {totalSaved > 0 && (
          <div className="self-start sm:self-auto inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-[13px] font-bold text-[#16834A]">
            <Sparkles className="w-4 h-4" />
            <span>Total estimated delivery savings: ₹{totalSaved}</span>
          </div>
        )}
      </div>

      {isInitialLoading ? (
        <SyncLoadingCard
          title="Loading your orders..."
          description="Fetching your individual order history and live trip status."
        />
      ) : orders.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#F0E6DC] p-8 text-center space-y-3">
          <Package className="w-7 h-7 text-[#FC8019] mx-auto" />
          <p className="text-[15px] font-bold text-[#242424]">No orders yet</p>
          <Link
            to="/"
            className="inline-block px-4 py-2.5 rounded-xl bg-[#FC8019] text-white text-sm font-bold"
          >
            Explore Restaurants
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 lg:gap-5">
          {orders.map((order) => {
            const maxStage = order.isShared ? 6 : 4;
            const completed = order.trackingStageIndex >= maxStage;
            return (
              <div
                key={order.id}
                className="bg-white rounded-2xl border border-[#F0E6DC] p-4 sm:p-5 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="type-restaurant-title">
                        {order.restaurantName}
                      </h2>
                      <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-[#FFF9F3] border border-[#F0E6DC] text-[#686868]">
                        {order.id}
                      </span>
                      {order.isShared ? (
                        <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-[#16834A] border border-emerald-200">
                          Shared Trip ({order.participantCount} stops) · Saved ₹{order.savings}
                        </span>
                      ) : (
                        <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-gray-100 text-[#686868]">
                          Solo Order
                        </span>
                      )}
                    </div>
                    <p className="text-[13px] text-[#686868] mt-1">
                      Ordered by {profile.name} · {order.createdAt} · {order.paymentStatus} ({order.paymentMethod})
                    </p>
                  </div>

                  <div className="text-right">
                    <span className="block text-[17px] font-extrabold text-[#242424]">
                      ₹{order.totalAmount}
                    </span>
                    <span className="block text-xs text-[#686868]">
                      Delivery: ₹{order.chargedDeliveryFee}
                    </span>
                  </div>
                </div>

                <div className="text-[13px] sm:text-sm text-[#242424] bg-[#FFF9F3] rounded-xl px-3.5 py-2.5 border border-[#F0E6DC]">
                  {order.items
                    .map((i) => `${i.quantity} × ${i.name}`)
                    .join(', ')}
                </div>

                <div className="flex items-center justify-between pt-1">
                  <span className="inline-flex items-center gap-1.5 text-[13px] font-bold text-[#16834A]">
                    {completed ? (
                      <>
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Delivered</span>
                      </>
                    ) : (
                      <>
                        <Truck className="w-4 h-4 text-[#FC8019]" />
                        <span className="text-[#E96B10]">In Progress</span>
                      </>
                    )}
                  </span>

                  <Link
                    to={`/tracking/${order.id}`}
                    className="inline-flex items-center gap-1 text-sm font-bold text-[#FC8019] hover:text-[#E96B10]"
                  >
                    <span>{completed ? 'View Trip Details' : 'Track Delivery'}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
