/**
 * Avatar identitas koin yang bersih & konsisten (mirip Coinbase / Pintu / Stockbit)
 * agar ratusan koin Indodax mudah dibedakan secara visual sekilas pandang.
 */

import React from 'react';

interface TokenAvatarProps {
  symbol: string;
  size?: 'sm' | 'md' | 'lg';
}

const KNOWN_COLORS: Record<string, string> = {
  BTC: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
  ETH: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/30',
  SOL: 'bg-violet-500/20 text-violet-300 border-violet-500/30',
  XRP: 'bg-sky-500/20 text-sky-300 border-sky-500/30',
  BNB: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/30',
  DOGE: 'bg-amber-400/20 text-amber-200 border-amber-400/30',
  PEPE: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
  SHIB: 'bg-orange-500/20 text-orange-300 border-orange-500/30',
  SUI: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30',
  ADA: 'bg-blue-500/20 text-blue-300 border-blue-500/30',
  AVAX: 'bg-rose-500/20 text-rose-300 border-rose-500/30',
  TRX: 'bg-red-500/20 text-red-300 border-red-500/30',
  TON: 'bg-sky-400/20 text-sky-200 border-sky-400/30',
  HYPE: 'bg-teal-500/20 text-teal-300 border-teal-500/30',
  USDT: 'bg-emerald-600/20 text-emerald-300 border-emerald-600/30',
  USDC: 'bg-blue-600/20 text-blue-300 border-blue-600/30',
};

const FALLBACK_PALETTE = [
  'bg-sky-500/15 text-sky-300 border-sky-500/25',
  'bg-emerald-500/15 text-emerald-300 border-emerald-500/25',
  'bg-violet-500/15 text-violet-300 border-violet-500/25',
  'bg-amber-500/15 text-amber-300 border-amber-500/25',
  'bg-rose-500/15 text-rose-300 border-rose-500/25',
  'bg-cyan-500/15 text-cyan-300 border-cyan-500/25',
  'bg-indigo-500/15 text-indigo-300 border-indigo-500/25',
];

function getColorClass(code: string): string {
  const upper = code.toUpperCase();
  if (KNOWN_COLORS[upper]) return KNOWN_COLORS[upper];
  let hash = 0;
  for (let i = 0; i < upper.length; i++) {
    hash = (hash * 31 + upper.charCodeAt(i)) % FALLBACK_PALETTE.length;
  }
  return FALLBACK_PALETTE[Math.abs(hash) % FALLBACK_PALETTE.length];
}

export const TokenAvatar: React.FC<TokenAvatarProps> = ({
  symbol,
  size = 'md',
}) => {
  const clean = symbol.replace(/\/IDR$/i, '').toUpperCase();
  const initials = clean.slice(0, 3);
  const colorClass = getColorClass(clean);

  const sizeClass =
    size === 'sm'
      ? 'w-7 h-7 text-[10px]'
      : size === 'lg'
        ? 'w-10 h-10 text-xs'
        : 'w-8 h-8 text-[11px]';

  return (
    <span
      className={`inline-flex items-center justify-center rounded-full border font-bold tracking-tight shrink-0 select-none ${sizeClass} ${colorClass}`}
    >
      {initials}
    </span>
  );
};
