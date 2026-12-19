import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Compass, Home, Package, Radio, User } from 'lucide-react';
import { useApp } from '../../context/AppContext';

export const MobileNav: React.FC = () => {
  const location = useLocation();
  const { myRequests } = useApp();

  const activeUserRequests = myRequests.filter(
    (r) => r.isUserInvolved && (r.status === 'waiting' || r.status === 'ready')
  ).length;

  const items = [
    { to: '/', label: 'Home', icon: Home },
    { to: '/discover', label: 'Discover', icon: Compass },
    { to: '/my-requests', label: 'My Requests', icon: Radio, badge: activeUserRequests },
    { to: '/orders', label: 'Orders', icon: Package },
    { to: '/profile', label: 'Profile', icon: User },
  ];

  return (
    <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-[#F0E6DC] px-2 pt-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))]">
      <div className="max-w-md mx-auto grid grid-cols-5 gap-1">
        {items.map((item) => {
          const Icon = item.icon;
          const isActive =
            item.to === '/'
              ? location.pathname === '/'
              : location.pathname.startsWith(item.to);

          return (
            <Link
              key={item.to}
              to={item.to}
              className={`relative flex flex-col items-center justify-center py-1.5 rounded-xl text-[11px] font-semibold transition-colors ${
                isActive ? 'text-[#FC8019] bg-[#FFF2E6]/60' : 'text-[#686868]'
              }`}
            >
              <div className="relative">
                <Icon className="w-5 h-5" />
                {item.badge ? (
                  <span className="absolute -top-1 -right-2 px-1 min-w-[16px] h-4 text-[10px] font-bold rounded-full bg-[#FC8019] text-white flex items-center justify-center">
                    {item.badge}
                  </span>
                ) : null}
              </div>
              <span className="mt-0.5 truncate max-w-full">{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
};
