import React from 'react';
import { Loader2 } from 'lucide-react';

interface SyncLoadingCardProps {
  title?: string;
  description?: string;
}

export const SyncLoadingCard: React.FC<SyncLoadingCardProps> = ({
  title = 'Connecting to Nearby Shared Delivery server...',
  description = 'Loading live student requests, separate carts, and orders from SQLite.',
}) => {
  return (
    <div className="bg-white rounded-3xl border border-[#F0E6DC] p-8 sm:p-10 text-center space-y-3 animate-fade-up">
      <Loader2 className="w-6 h-6 text-[#FC8019] animate-spin mx-auto" />
      <p className="type-body font-bold text-[#242424]">{title}</p>
      <p className="type-card-meta text-[#686868] max-w-md mx-auto">
        {description}
      </p>
    </div>
  );
};
