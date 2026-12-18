/**
 * Halaman / Tab "Saran Buy Hari Ini" (Real-Time dari Backend Rust `/api/screener`).
 * Setiap kandidat menampilkan Token Avatar, Mini Grafik real-time, Skor Peluang,
 * Entry Live, Take Profit (TP), Stop Loss (SL), Rasio R:R, dan tombol Favorit.
 */

import React from 'react';
import { ArrowUpRight, Lock, Star } from 'lucide-react';
import type { DailyBuyPick } from '../../types/market';
import {
  formatCompactIdr,
  formatIdrPrice,
  formatPercent,
} from '../../utils/formatters';
import { Sparkline } from '../common/Sparkline';
import { TokenAvatar } from '../common/TokenAvatar';

interface DailyBuyPicksProps {
  picks: DailyBuyPick[];
  selectedPair: string;
  isFavorite: (pair: string) => boolean;
  isPositionLocked?: (pair: string) => boolean;
  onLockPick?: (pick: DailyBuyPick) => void;
  onSelectPair: (pair: string) => void;
  onToggleFavorite: (pair: string) => void;
  isLoading: boolean;
}

export const DailyBuyPicks: React.FC<DailyBuyPicksProps> = ({
  picks,
  selectedPair,
  isFavorite,
  isPositionLocked,
  onLockPick,
  onSelectPair,
  onToggleFavorite,
  isLoading,
}) => {
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base sm:text-lg font-bold text-white tracking-tight">
              Pantauan Cepat Volume &amp; Tren
            </h2>
            <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-[10px] font-bold text-amber-300">
              PANTAUAN SAJA · BELUM LULUS 6/6 GERBANG
            </span>
          </div>
          <p className="text-xs sm:text-sm text-zinc-400 mt-0.5">
            Daftar koin likuid hijau dari 400+ pasar Indodax untuk dipantau grafiknya dulu (tidak
            dikirim sebagai Saran Buy ke Telegram — sinyal beli resmi hanya dari Radar 6/6 Gerbang di atas).
          </p>
        </div>
        <span className="text-xs text-zinc-500">
          Klik kartu untuk cek grafik candlestick &amp; RSI
        </span>
      </div>

      {isLoading && picks.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[0, 1, 2, 3, 4, 5].map((idx) => (
            <div
              key={idx}
              className="h-56 rounded-2xl border border-white/[0.06] bg-[#12161F] animate-pulse"
            />
          ))}
        </div>
      ) : picks.length === 0 ? (
        <div className="rounded-2xl border border-amber-500/20 bg-[#151620] py-10 px-5 text-center space-y-1.5">
          <div className="text-sm font-bold text-amber-300">
            0 Koin Lolos Filter Ketat Hari Ini — Tahan Saldo Rupiah Anda
          </div>
          <p className="text-xs text-zinc-400 max-w-xl mx-auto leading-relaxed">
            Pasar Indodax sedang turun / merah sehingga tidak ada koin yang lolos syarat Anti Pisau
            Jatuh (wajib hijau sehat, kuat melawan BTC, volume ≥ Rp 1 Miliar, &amp; spread ≤ 0,45%).
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {picks.map((pick) => {
            const active = pick.pair === selectedPair;
            const starred = isFavorite(pick.pair);
            const isUp = pick.change24hPercent >= 0;

            return (
              <div
                key={pick.pair}
                onClick={() => onSelectPair(pick.pair)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectPair(pick.pair);
                  }
                }}
                className={`group rounded-2xl border p-5 transition-all cursor-pointer flex flex-col justify-between gap-4 ${
                  active
                    ? 'bg-[#161C28] border-emerald-500/50 shadow-xl shadow-emerald-950/20'
                    : 'bg-[#12161F] border-white/[0.06] hover:border-white/[0.16] hover:bg-[#151A25]'
                }`}
              >
                {/* Header Kartu: Avatar, Nama, Setup, Skor & Star */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <TokenAvatar symbol={pick.baseAsset} size="md" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-white">
                          {pick.symbol}
                        </span>
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-white/[0.06] text-zinc-300">
                          {pick.setupLabel}
                        </span>
                      </div>
                      <div className="text-xs text-zinc-500 truncate mt-0.5">
                        {pick.name} · Vol {formatCompactIdr(pick.volume24hIdr)}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-xs font-mono num-tabular font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/25 px-2 py-0.5 rounded-full">
                      {pick.score}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleFavorite(pick.pair);
                      }}
                      title={starred ? 'Hapus dari Favorit' : 'Tambahkan ke Favorit'}
                      className="p-1.5 rounded-lg hover:bg-white/[0.06] transition-colors"
                    >
                      <Star
                        className={`w-4 h-4 ${
                          starred
                            ? 'text-amber-400 fill-amber-400'
                            : 'text-zinc-500 hover:text-zinc-200'
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {/* Harga Live + Mini Grafik Tren */}
                <div className="flex items-end justify-between gap-3">
                  <div>
                    <div className="text-[11px] text-zinc-500">Harga Entry Live</div>
                    <div className="text-lg font-bold font-mono num-tabular text-white">
                      {formatIdrPrice(pick.entryPrice)}
                    </div>
                    <div
                      className={`text-xs font-mono num-tabular font-semibold ${
                        isUp ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {formatPercent(pick.change24hPercent)} (24j)
                    </div>
                  </div>

                  <Sparkline
                    data={pick.sparkline}
                    isPositive={isUp}
                    width={110}
                    height={38}
                  />
                </div>

                {/* Rencana TP & SL Real-Time */}
                <div className="grid grid-cols-2 gap-2.5 text-xs font-mono num-tabular">
                  <div className="rounded-xl bg-[#0C1017] border border-emerald-500/20 px-3 py-2.5">
                    <div className="text-[11px] font-sans text-emerald-400 font-medium">
                      Saran Take Profit
                    </div>
                    <div className="text-sm font-bold text-white mt-0.5 truncate">
                      {formatIdrPrice(pick.takeProfitPrice)}
                    </div>
                    <div className="text-[11px] text-emerald-400 mt-0.5">
                      +{pick.takeProfitPct.toFixed(1).replace('.', ',')}% (net +
                      {pick.netProfitPct.toFixed(1).replace('.', ',')}%)
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#0C1017] border border-rose-500/20 px-3 py-2.5">
                    <div className="text-[11px] font-sans text-rose-400 font-medium">
                      Saran Stop Loss
                    </div>
                    <div className="text-sm font-bold text-white mt-0.5 truncate">
                      {formatIdrPrice(pick.stopLossPrice)}
                    </div>
                    <div className="text-[11px] text-rose-400 mt-0.5">
                      -{pick.stopLossPct.toFixed(1).replace('.', ',')}% · R:R 1:
                      {pick.riskReward.toFixed(1)}
                    </div>
                  </div>
                </div>

                {/* Footer Kartu */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.05] text-xs">
                  <span className="text-zinc-500 truncate">{pick.reason}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    {onLockPick && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onLockPick(pick);
                        }}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold text-[11px] border transition-colors ${
                          isPositionLocked?.(pick.pair)
                            ? 'bg-sky-500/20 border-sky-400/40 text-sky-200'
                            : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/[0.1] text-zinc-100'
                        }`}
                      >
                        <Lock className="w-3 h-3 text-sky-400" />
                        <span>{isPositionLocked?.(pick.pair) ? 'Terkunci' : 'Kunci TP/SL'}</span>
                      </button>
                    )}
                    <span className="inline-flex items-center gap-1 text-emerald-400 group-hover:text-emerald-300 font-semibold">
                      Chart
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
