/**
 * Kartu Posisi Buy Aktif Anda (Terkunci Permanen di Browser — Tidak Akan Menghilang!).
 * Menampilkan harga live real-time dari Indodax, estimasi Profit/Rugi bersih setelah fee 0,51%,
 * progress bar posisi harga di antara SL & TP 1, serta status panduan tenang (HOLD / TP / SL).
 */

import React from 'react';
import {
  ArrowUpRight,
  CheckCircle2,
  Lock,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { LockedBuyPosition } from '../../hooks/useLockedPositions';
import type { ScreenerCoin } from '../../types/market';
import { formatIdrPrice, formatPercent } from '../../utils/formatters';
import { TokenAvatar } from '../common/TokenAvatar';

interface LockedBuyPositionsBarProps {
  positions: LockedBuyPosition[];
  screener: ScreenerCoin[];
  onSelectPair: (pair: string) => void;
  onUnlockPosition: (pair: string) => void;
}

export const LockedBuyPositionsBar: React.FC<LockedBuyPositionsBarProps> = ({
  positions,
  screener,
  onSelectPair,
  onUnlockPosition,
}) => {
  if (positions.length === 0) return null;

  return (
    <section className="rounded-2xl border border-sky-500/35 bg-gradient-to-br from-[#101A28] via-[#121723] to-[#11151E] p-4 sm:p-5 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Lock className="w-4 h-4 text-sky-400 shrink-0" />
          <h2 className="text-sm sm:text-base font-bold text-white tracking-tight">
            Posisi Buy Aktif Anda ({positions.length} Terkunci — Tidak Akan Menghilang)
          </h2>
        </div>
        <span className="text-[11px] text-sky-300/90">
          Entry, TP 1, TP 2 &amp; SL tetap terkunci sampai Anda tutup sendiri
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {positions.map((pos) => {
          const liveCoin = screener.find((c) => c.pair === pos.pair);
          const livePrice =
            liveCoin && liveCoin.lastPrice > 0 ? liveCoin.lastPrice : pos.entryPrice;
          const grossPct = ((livePrice - pos.entryPrice) / pos.entryPrice) * 100;
          const netPct = grossPct - 0.51;

          const hitTp2 = livePrice >= pos.tp2Price;
          const hitTp1 = livePrice >= pos.tp1Price;
          const hitSl = livePrice <= pos.slPrice;

          // Posisi bar antara SL (0%) dan TP1 (100%)
          const span = Math.max(1e-9, pos.tp1Price - pos.slPrice);
          const progressPct = Math.min(100, Math.max(0, ((livePrice - pos.slPrice) / span) * 100));

          const statusUI = hitTp2
            ? {
                badge: '🎯 TP 2 TERCAPAI — AMANKAN PROFIT!',
                boxClass: 'border-emerald-400/55 bg-emerald-500/[0.08]',
                badgeClass: 'bg-emerald-500 text-zinc-950',
                Icon: CheckCircle2,
              }
            : hitTp1
              ? {
                  badge: '✅ TP 1 TERCAPAI — JUAL 60% & GESER SL KE IMPAS',
                  boxClass: 'border-emerald-500/45 bg-emerald-500/[0.06]',
                  badgeClass: 'bg-emerald-500 text-zinc-950',
                  Icon: CheckCircle2,
                }
              : hitSl
                ? {
                    badge: '🛑 SENTUH STOP LOSS — CUT LOSS DISIPLIN SEKARANG!',
                    boxClass: 'border-rose-500/55 bg-rose-500/[0.09]',
                    badgeClass: 'bg-rose-500 text-white',
                    Icon: ShieldAlert,
                  }
                : {
                    badge: '🛡️ HOLD TENANG — MASIH DI ZONA AMAN DI ATAS SL',
                    boxClass: 'border-white/[0.09] bg-[#0B1018]',
                    badgeClass: 'bg-sky-500/20 text-sky-200 border border-sky-500/35',
                    Icon: ShieldCheck,
                  };

          const StatusIcon = statusUI.Icon;

          return (
            <div
              key={pos.pair}
              className={`rounded-xl border p-4 space-y-3 ${statusUI.boxClass}`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <TokenAvatar symbol={pos.baseAsset} size="sm" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-white">{pos.symbol}</span>
                      <span className="text-[10px] text-zinc-400">{pos.horizonLabel}</span>
                    </div>
                    <div className="text-xs font-mono num-tabular text-zinc-300 mt-0.5">
                      Live: <strong className="text-white">{formatIdrPrice(livePrice)}</strong> ·{' '}
                      Net:{' '}
                      <strong className={netPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                        {formatPercent(netPct)}
                      </strong>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onSelectPair(pos.pair)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] text-[11px] font-semibold text-zinc-100"
                  >
                    <span>Chart</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onUnlockPosition(pos.pair)}
                    title="Tutup / Selesai Pantau Posisi Ini"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-[11px] font-semibold text-rose-300"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Tutup</span>
                  </button>
                </div>
              </div>

              <div
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold ${statusUI.badgeClass}`}
              >
                <StatusIcon className="w-3.5 h-3.5 shrink-0" />
                <span>{statusUI.badge}</span>
              </div>

              {/* Progress Bar SL -> Entry -> TP 1 */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[10px] font-mono text-zinc-400">
                  <span className="text-rose-400">SL {formatIdrPrice(pos.slPrice)}</span>
                  <span className="text-sky-300">Entry {formatIdrPrice(pos.entryPrice)}</span>
                  <span className="text-emerald-400">TP1 {formatIdrPrice(pos.tp1Price)}</span>
                </div>
                <div className="h-2 w-full rounded-full bg-white/[0.08] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      hitSl
                        ? 'bg-rose-500'
                        : hitTp1
                          ? 'bg-emerald-400'
                          : 'bg-gradient-to-r from-rose-500 via-sky-400 to-emerald-400'
                    }`}
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <div className="text-[10px] text-zinc-500 text-right font-mono">
                  Target TP 2 Lanjutan: {formatIdrPrice(pos.tp2Price)}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
