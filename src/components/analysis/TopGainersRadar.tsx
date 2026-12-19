/**
 * Radar Pembacaan Transaksi Order Signifikan (Whale Order Flow) & Calon Top Gainer Indodax.
 * 100% data transaksi live `/api/trades` & orderbook `/api/depth` resmi Indodax.
 */

import React from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Flame,
  Lock,
  RefreshCw,
  Rocket,
  ShieldAlert,
  Star,
  Zap,
} from 'lucide-react';
import type {
  TimeframeOption,
  TopGainerCandidate,
  TopGainersResponse,
} from '../../types/market';
import {
  formatCompactIdr,
  formatIdrPrice,
  formatPercent,
  formatWibTime,
} from '../../utils/formatters';
import { TokenAvatar } from '../common/TokenAvatar';

interface TopGainersRadarProps {
  gainers: TopGainersResponse | null;
  selectedPair: string;
  isFavorite: (pair: string) => boolean;
  isPositionLocked: (pair: string) => boolean;
  onLockGainer: (coin: TopGainerCandidate) => void;
  onSelectCoinWithTf: (pair: string, tf: TimeframeOption) => void;
  onToggleFavorite: (pair: string) => void;
  isLoading: boolean;
  error: string | null;
  onRefresh: () => void;
}

export const TopGainersRadar: React.FC<TopGainersRadarProps> = ({
  gainers,
  selectedPair,
  isFavorite,
  isPositionLocked,
  onLockGainer,
  onSelectCoinWithTf,
  onToggleFavorite,
  isLoading,
  error,
  onRefresh,
}) => {
  const buyBreakouts = gainers?.buyBreakouts ?? [];
  const earlyRadar = gainers?.earlyRadar ?? [];
  const whaleSellAlerts = gainers?.whaleSellAlerts ?? [];

  const renderCard = (coin: TopGainerCandidate, isBreakoutBuy: boolean) => {
    const active = coin.pair === selectedPair;
    const starred = isFavorite(coin.pair);
    const locked = isPositionLocked(coin.pair);

    return (
      <div
        key={coin.pair}
        className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 transition-all ${
          isBreakoutBuy
            ? active
              ? 'bg-[#131F1D] border-emerald-400/60 shadow-xl shadow-emerald-950/30'
              : 'bg-[#10181B] border-emerald-500/35 hover:border-emerald-400/60'
            : active
              ? 'bg-[#161B26] border-amber-400/50'
              : 'bg-[#12161F] border-white/[0.08] hover:border-amber-400/35'
        }`}
      >
        {/* Header Koin + Skor Order Flow */}
        <div className="space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <TokenAvatar symbol={coin.baseAsset} size="md" />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-sm sm:text-base font-extrabold text-white">
                    {coin.symbol}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                      isBreakoutBuy
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                        : 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                    }`}
                  >
                    {coin.badgeLabel}
                  </span>
                </div>
                <div className="text-[11px] text-zinc-400 mt-0.5 truncate">
                  {coin.horizonLabel} · Vol 24j {formatCompactIdr(coin.volume24hIdr)}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <span className="px-2 py-0.5 rounded-lg bg-white/[0.06] text-xs font-mono font-bold text-emerald-300">
                {coin.gainerScore}/100
              </span>
              <button
                type="button"
                onClick={() => onToggleFavorite(coin.pair)}
                className="p-1.5 rounded-lg hover:bg-white/[0.08] text-zinc-400 hover:text-amber-300"
                aria-label={`Favorit ${coin.symbol}`}
              >
                <Star
                  className={`w-4 h-4 ${starred ? 'fill-amber-400 text-amber-400' : ''}`}
                />
              </button>
            </div>
          </div>

          {/* Harga Live & Performa 24j */}
          <div className="flex items-baseline justify-between gap-2 pt-1">
            <div className="text-lg font-mono font-extrabold text-white num-tabular">
              {formatIdrPrice(coin.lastPrice)}
            </div>
            <div className="flex items-center gap-2 text-xs font-mono">
              <span
                className={`font-bold ${
                  coin.change24hPercent >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {formatPercent(coin.change24hPercent)} (24j)
              </span>
              <span className="text-zinc-500">· Spread {coin.spreadPct.toFixed(2)}%</span>
            </div>
          </div>

          {/* Bar Arus Transaksi BELI vs JUAL Live Indodax */}
          <div className="rounded-xl bg-[#0B0F17] border border-white/[0.06] p-3 space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-emerald-300 font-bold">
                Arus BELI Agresif {coin.buyFlowPct.toFixed(1)}%
              </span>
              <span className="text-rose-300 font-semibold">
                Jual {coin.sellFlowPct.toFixed(1)}%
              </span>
            </div>
            <div className="h-2 rounded-full bg-rose-500/35 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-emerald-500 to-teal-300 rounded-full"
                style={{ width: `${Math.min(100, Math.max(5, coin.buyFlowPct))}%` }}
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-[11px]">
              <div>
                <div className="text-zinc-500">Net Inflow</div>
                <div className="font-mono font-bold text-emerald-300">
                  +{formatCompactIdr(coin.netInflowIdr)}
                </div>
              </div>
              <div>
                <div className="text-zinc-500">Order Paus</div>
                <div className="font-mono font-bold text-amber-300">
                  {coin.whaleBuyCount}x ({formatCompactIdr(coin.largestBuyIdr)})
                </div>
              </div>
              <div>
                <div className="text-zinc-500">Orderbook Bid</div>
                <div className="font-mono font-bold text-sky-300">
                  {coin.orderbookBidPct.toFixed(0)}% Bid
                </div>
              </div>
              <div>
                <div className="text-zinc-500">Serapan Ask +5%</div>
                <div className="font-mono font-bold text-fuchsia-300">
                  {coin.thinAskRatio.toFixed(2)}x
                </div>
              </div>
            </div>
          </div>

          {/* Rencana Entry & Target Bertahap (TP 1 Aman -> TP 2 +10%-18% -> Runner +25%-55% & SL Wajib) */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px]">
            <div className="rounded-xl bg-white/[0.03] border border-white/[0.06] p-2">
              <div className="text-zinc-400">Antre Limit</div>
              <div className="font-mono font-bold text-white mt-0.5">
                {formatIdrPrice(coin.entryLimitPrice)}
              </div>
            </div>
            <div className="rounded-xl bg-emerald-500/[0.08] border border-emerald-500/25 p-2">
              <div className="text-emerald-300">TP 1 (40%)</div>
              <div className="font-mono font-bold text-emerald-200 mt-0.5">
                {formatIdrPrice(coin.tp1Price)}
              </div>
              <div className="text-[10px] text-emerald-400">+{coin.tp1Pct.toFixed(1)}%</div>
            </div>
            <div className="rounded-xl bg-sky-500/[0.08] border border-sky-500/25 p-2">
              <div className="text-sky-300">TP 2 Gainer</div>
              <div className="font-mono font-bold text-sky-200 mt-0.5">
                {formatIdrPrice(coin.tp2Price)}
              </div>
              <div className="text-[10px] text-sky-400">+{coin.tp2Pct.toFixed(1)}%</div>
            </div>
            <div className="rounded-xl bg-fuchsia-500/[0.08] border border-fuchsia-500/25 p-2">
              <div className="text-fuchsia-300">Runner*</div>
              <div className="font-mono font-bold text-fuchsia-200 mt-0.5">
                {formatIdrPrice(coin.runnerPrice)}
              </div>
              <div className="text-[10px] text-fuchsia-400">+{coin.runnerPct.toFixed(0)}%</div>
            </div>
            <div className="rounded-xl bg-rose-500/[0.08] border border-rose-500/25 p-2">
              <div className="text-rose-300">SL Wajib</div>
              <div className="font-mono font-bold text-rose-200 mt-0.5">
                {formatIdrPrice(coin.slPrice)}
              </div>
              <div className="text-[10px] text-rose-400">-{coin.slPct.toFixed(1)}%</div>
            </div>
          </div>

          {/* Alasan Kuantitatif Nyata dari Transaksi Indodax */}
          <div className="space-y-1 pt-1">
            <div className="text-[11px] font-bold text-zinc-300 flex items-center gap-1">
              <Activity className="w-3.5 h-3.5 text-emerald-400" />
              <span>Alasan Potensi Top Gainer (100% Data Order Resmi Indodax):</span>
            </div>
            <ul className="space-y-1 text-[11px] text-zinc-300 leading-relaxed">
              {coin.reasons.map((reason, idx) => (
                <li key={idx}>• {reason}</li>
              ))}
            </ul>
          </div>
        </div>

        {/* Tombol Aksi */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
          <button
            type="button"
            onClick={() => onSelectCoinWithTf(coin.pair, '15')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white text-zinc-950 hover:bg-zinc-200 font-bold text-xs transition-colors"
          >
            <span>Buka Chart 15m</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onLockGainer(coin)}
            disabled={locked}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold text-xs transition-colors ${
              locked
                ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 cursor-default'
                : 'bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300'
            }`}
          >
            <Lock className="w-3.5 h-3.5" />
            <span>{locked ? 'Posisi Terkunci' : 'Saya Buy · Kunci Posisi'}</span>
          </button>
        </div>
      </div>
    );
  };

  return (
    <section className="rounded-2xl border border-fuchsia-500/25 bg-[#10141E] p-5 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-fuchsia-500/15 border border-fuchsia-500/35 text-[11px] font-bold text-fuchsia-300">
              <Rocket className="w-3.5 h-3.5" />
              ORDER FLOW PAUS · CALON TOP GAINER
            </span>
            {gainers && (
              <span className="text-[11px] text-zinc-400 font-mono">
                {gainers.scannedPairs} koin → {gainers.orderflowAnalyzed} orderbook &amp; transaksi
                live dianalisis · {formatWibTime(gainers.updatedAt)} WIB
              </span>
            )}
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight flex items-center gap-2">
            <Flame className="w-5 h-5 text-amber-400 shrink-0" />
            <span>Radar Transaksi Order Signifikan &amp; Calon Top Gainer (Hari Ini / Esok Hari)</span>
          </h2>
          <p className="text-xs sm:text-sm text-zinc-400 max-w-3xl leading-relaxed">
            Membaca langsung riwayat transaksi nyata (<code className="text-zinc-300">/api/trades</code>)
            dan kedalaman orderbook (<code className="text-zinc-300">/api/depth</code>) resmi Indodax
            untuk mendeteksi koin yang sedang diserap <strong>order beli paus signifikan</strong> dengan{' '}
            <strong>tembok jual tipis</strong> — menolak tegas koin distribusi/dumping.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isLoading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-white/[0.1] bg-white/[0.04] hover:bg-white/[0.09] text-xs font-semibold text-zinc-200 transition-colors disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Scan Order Paus</span>
        </button>
      </div>

      {/* Peringatan Risiko Jujur (Anti-Overpromise +10% - 100%+) */}
      <div className="rounded-xl border border-amber-500/30 bg-amber-500/[0.06] px-4 py-3 flex items-start gap-2.5 text-xs text-amber-200/90">
        <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong>Catatan Jujur Risiko Tinggi:</strong> Tidak ada indikator yang bisa{' '}
          <strong>menjamin pasti</strong> koin naik +10% hingga +100%+. Koin berpotensi Top Gainer
          bergerak sangat cepat naik maupun turun. Gunakan <strong>maks 15%–25% modal</strong> untuk
          mode breakout ini, wajib <strong>jual bertahap</strong> (40% di TP 1, 40% di TP 2, sisakan
          20% untuk Runner + Trailing SL), dan <strong>patuhi SL wajib</strong>!
        </p>
      </div>

      {error && !gainers && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>Gagal memuat Radar Order Flow: {error}</span>
        </div>
      )}

      {isLoading && !gainers ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {[0, 1].map((i) => (
            <div
              key={i}
              className="h-64 rounded-2xl border border-white/[0.06] bg-[#141925] animate-pulse"
            />
          ))}
        </div>
      ) : (
        <div className="space-y-5">
          {/* 1. Saran Buy Breakout — Akumulasi Order Paus Kuat */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-emerald-300">
              <Zap className="w-4 h-4" />
              <span>
                Saran Buy Breakout — Akumulasi Order Signifikan ({buyBreakouts.length})
              </span>
            </div>

            {buyBreakouts.length === 0 ? (
              <div className="rounded-xl border border-white/[0.07] bg-[#0B0F17] p-5 text-center space-y-1">
                <div className="text-xs font-bold text-zinc-200">
                  Belum Ada Koin dengan Lonjakan Order Beli Paus Terkonfirmasi Saat Ini
                </div>
                <p className="text-[11px] text-zinc-400 max-w-xl mx-auto">
                  Sistem menolak semua koin yang didominasi transaksi jual (&lt;60% Beli) atau sudah
                  turun &gt;12% dari pucuk agar Anda tidak terjebak pump-and-dump.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                {buyBreakouts.map((coin) => renderCard(coin, true))}
              </div>
            )}
          </div>

          {/* 2. Radar Awal / Pantau Akumulasi */}
          {earlyRadar.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-amber-300">
                <Flame className="w-4 h-4" />
                <span>Radar Awal Calon Top Gainer — Pantau Konfirmasi ({earlyRadar.length})</span>
              </div>
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                {earlyRadar.map((coin) => renderCard(coin, false))}
              </div>
            </div>
          )}

          {/* 3. Alarm Order Paus JUAL / Distribusi (Waspada Potensi Turun!) */}
          {whaleSellAlerts.length > 0 && (
            <div className="space-y-3 pt-2 border-t border-white/[0.06]">
              <div className="flex items-center gap-2 text-sm font-bold text-rose-300">
                <AlertTriangle className="w-4 h-4 text-rose-400" />
                <span>
                  Alarm Paus JUAL Besar / Distribusi — Waspada Potensi Turun ({whaleSellAlerts.length})
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {whaleSellAlerts.map((ws) => (
                  <div
                    key={ws.pair}
                    className="rounded-xl border border-rose-500/40 bg-rose-500/[0.08] p-4 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <TokenAvatar symbol={ws.baseAsset} size="sm" />
                        <div>
                          <div className="text-sm font-extrabold text-white">{ws.symbol}</div>
                          <div className="text-[11px] font-mono text-rose-300">
                            {formatIdrPrice(ws.lastPrice)} ({formatPercent(ws.change24hPercent)})
                          </div>
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-rose-500/25 border border-rose-500/50 text-[10px] font-extrabold text-rose-200">
                        {ws.sellFlowPct.toFixed(0)}% JUAL
                      </span>
                    </div>
                    <p className="text-[11px] text-rose-100/90 leading-relaxed">
                      {ws.warningReason}
                    </p>
                    <button
                      type="button"
                      onClick={() => onSelectCoinWithTf(ws.pair, '15')}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-200 hover:text-white underline underline-offset-2"
                    >
                      <span>Cek Chart 15m (Jangan FOMO)</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
