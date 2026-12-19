import React from 'react';
import { ShieldCheck, Users } from 'lucide-react';
import { TrustGroup } from '../../types';

interface TrustBadgeProps {
  trustGroup: TrustGroup;
  isTrustedCircle: boolean;
  compact?: boolean;
}

export const TrustBadge: React.FC<TrustBadgeProps> = ({
  trustGroup,
  isTrustedCircle,
  compact = false,
}) => {
  if (isTrustedCircle) {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full font-medium bg-emerald-50 text-[#16834A] border border-emerald-200 max-w-full leading-snug ${
          compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'
        }`}
      >
        <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
        <span className="wrap-break-word">Trusted Circle · {trustGroup}</span>
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full font-medium bg-amber-50 text-amber-800 border border-amber-200 max-w-full leading-snug ${
        compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'
      }`}
    >
      <Users className="w-3.5 h-3.5 shrink-0" />
      <span className="wrap-break-word">{trustGroup}</span>
    </span>
  );
};
