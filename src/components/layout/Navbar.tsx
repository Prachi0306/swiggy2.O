import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Bell,
  Check,
  ChevronDown,
  Compass,
  Home,
  MapPin,
  Package,
  Radio,
  ShoppingBag,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { LocationModal } from './LocationModal';

export const Navbar: React.FC = () => {
  const {
    currentUserId,
    demoPersonas,
    switchPersona,
    profile,
    customLocationLabel,
    notifications,
    markNotificationsRead,
    myRequests,
    getActiveCartSummary,
    connectionStatus,
  } = useApp();
  const location = useLocation();
  const [locModalOpen, setLocModalOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [personaOpen, setPersonaOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);
  const personaRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (personaRef.current && !personaRef.current.contains(e.target as Node)) {
        setPersonaOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setNotifOpen(false);
        setPersonaOpen(false);
      }
    };
    if (notifOpen || personaOpen) {
      document.addEventListener('mousedown', handleOutside);
      document.addEventListener('keydown', handleKey);
    }
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [notifOpen, personaOpen]);

  const unreadCount = notifications.filter((n) => !n.read).length;
  const activeUserRequests = myRequests.filter(
    (r) => r.isUserInvolved && (r.status === 'waiting' || r.status === 'ready')
  ).length;
  const activeCart = getActiveCartSummary();

  const navLinks = [
    { to: '/', label: 'Home', icon: Home },
    { to: '/discover', label: 'Discover', icon: Compass },
    { to: '/my-requests', label: 'My Requests', icon: Radio, badge: activeUserRequests },
    { to: '/orders', label: 'Orders', icon: Package },
  ];

  return (
    <>
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-[#F0E6DC]">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between gap-2 sm:gap-3">
          {/* Left: Brand + Location */}
          <div className="flex items-center gap-3 sm:gap-4 min-w-0">
            <Link to="/" className="flex items-center gap-2.5 shrink-0 group">
              <div className="w-9 h-9 rounded-xl bg-[#FC8019] text-white flex items-center justify-center shadow-sm group-hover:bg-[#E96B10] transition-colors">
                <UtensilsCrossed className="w-5 h-5" />
              </div>
              <div className="leading-tight">
                <span className="block text-sm sm:text-base font-extrabold text-[#242424] tracking-tight">
                  Nearby Shared Delivery
                </span>
                <span className="hidden sm:flex items-center gap-1.5 text-[11px] font-medium text-[#686868]">
                  <span>Food for Thought 2.0</span>
                  <span
                    className={`inline-block w-1.5 h-1.5 rounded-full ${
                      connectionStatus === 'connected'
                        ? 'bg-[#16834A]'
                        : connectionStatus === 'error'
                        ? 'bg-red-600'
                        : 'bg-amber-500'
                    }`}
                    title={`Backend status: ${connectionStatus}`}
                  />
                </span>
              </div>
            </Link>

            <button
              type="button"
              onClick={() => setLocModalOpen(true)}
              className="hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FFF9F3] border border-[#F0E6DC] hover:border-[#FC8019] transition-colors text-left max-w-[220px]"
            >
              <MapPin className="w-4 h-4 text-[#FC8019] shrink-0" />
              <span className="text-xs font-semibold text-[#242424] truncate">
                {customLocationLabel}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-[#686868] shrink-0" />
            </button>
          </div>

          {/* Center: Desktop Nav */}
          <nav className="hidden lg:flex items-center gap-1">
            {navLinks.map((item) => {
              const Icon = item.icon;
              const isActive =
                item.to === '/'
                  ? location.pathname === '/'
                  : location.pathname.startsWith(item.to);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`relative flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-semibold transition-colors ${
                    isActive
                      ? 'bg-[#FFF2E6] text-[#E96B10]'
                      : 'text-[#686868] hover:text-[#242424] hover:bg-[#FFF9F3]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                  {item.badge ? (
                    <span className="ml-1 px-1.5 py-0.2 text-[10px] font-bold rounded-full bg-[#FC8019] text-white">
                      {item.badge}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </nav>

          {/* Right: Active Cart + Notifications + Session Persona Switcher */}
          <div className="flex items-center gap-2 shrink-0">
            {activeCart && (
              <Link
                to={`/restaurant/${activeCart.restaurantId}`}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FFF2E6] border border-[#FC8019]/40 text-xs font-bold text-[#E96B10] hover:bg-[#FFE8D1] transition-colors"
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                <span>
                  {activeCart.itemCount} · ₹{activeCart.subtotal}
                </span>
              </Link>
            )}

            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((o) => !o);
                  if (!notifOpen) markNotificationsRead();
                }}
                className="relative p-2 rounded-xl border border-[#F0E6DC] bg-white hover:bg-[#FFF9F3] text-[#242424] transition-colors"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#FC8019]" />
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white border border-[#F0E6DC] rounded-2xl shadow-xl p-3 z-50 animate-fade-up">
                  <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#F0E6DC]">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#686868]">
                      Activity & Nearby Alerts
                    </span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-xs font-semibold text-[#FC8019]"
                    >
                      Close
                    </button>
                  </div>
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <p className="text-xs text-[#686868] py-3 text-center">
                        No recent alerts for {profile.name.split(' ')[0]}.
                      </p>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          className="p-2.5 rounded-xl bg-[#FFF9F3] border border-[#F0E6DC]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[#242424]">
                              {n.title}
                            </span>
                            <span className="text-[10px] text-[#686868] shrink-0">
                              {n.time}
                            </span>
                          </div>
                          <p className="text-xs text-[#686868] mt-1">{n.message}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Per-browser Demo Persona Switcher */}
            <div className="relative" ref={personaRef}>
              <button
                type="button"
                onClick={() => setPersonaOpen((o) => !o)}
                className="flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-xl border border-[#F0E6DC] hover:border-[#FC8019] bg-white transition-colors"
                aria-label="Switch demo student user"
              >
                <div
                  className="w-7 h-7 rounded-lg text-white text-xs font-bold flex items-center justify-center shrink-0"
                  style={{ backgroundColor: profile.avatarColor }}
                >
                  {profile.initials}
                </div>
                <div className="hidden sm:block text-left leading-tight">
                  <span className="block text-xs font-bold text-[#242424]">
                    {profile.name}
                  </span>
                  <span className="block text-[10px] text-[#686868]">
                    Demo User · Switch
                  </span>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-[#686868]" />
              </button>

              {personaOpen && (
                <div className="absolute right-0 mt-2 w-72 bg-white border border-[#F0E6DC] rounded-2xl shadow-xl p-3 z-50 animate-fade-up space-y-2">
                  <div className="flex items-center justify-between pb-2 border-b border-[#F0E6DC]">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#686868] flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-[#FC8019]" />
                      <span>Browser Session User</span>
                    </span>
                    <Link
                      to="/profile"
                      onClick={() => setPersonaOpen(false)}
                      className="text-xs font-bold text-[#FC8019] hover:underline"
                    >
                      Profile
                    </Link>
                  </div>

                  <p className="text-[11px] text-[#686868] leading-snug">
                    Each browser tab/window keeps its own user identity, cart, and orders.
                  </p>

                  <div className="space-y-1.5">
                    {demoPersonas.map((persona) => {
                      const active = persona.id === currentUserId;
                      return (
                        <button
                          key={persona.id}
                          type="button"
                          onClick={() => {
                            setPersonaOpen(false);
                            void switchPersona(persona.id);
                          }}
                          className={`w-full p-2.5 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors ${
                            active
                              ? 'border-[#FC8019] bg-[#FFF2E6]'
                              : 'border-[#F0E6DC] hover:bg-[#FFF9F3]'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className="w-7 h-7 rounded-lg text-white text-xs font-bold flex items-center justify-center shrink-0"
                              style={{ backgroundColor: persona.avatarColor }}
                            >
                              {persona.initials}
                            </span>
                            <div className="min-w-0">
                              <span className="block text-xs font-bold text-[#242424] truncate">
                                {persona.name}
                              </span>
                              <span className="block text-[10px] text-[#686868] truncate">
                                {persona.accommodationCluster}
                              </span>
                            </div>
                          </div>
                          {active && <Check className="w-4 h-4 text-[#FC8019] shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      <LocationModal open={locModalOpen} onClose={() => setLocModalOpen(false)} />
    </>
  );
};
