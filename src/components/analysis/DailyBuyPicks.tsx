/**
 * Radar Scalping Cuan Harian (15–90 Menit) — 100% Terverifikasi Candlestick 15m + Order Flow Beli Live Indodax!
 *
 * Berbeda dari pantauan harga biasa, setiap koin di sini telah lolos 3 verifikasi real-time backend Rust:
 * 1. Candlestick tertutup `15m` resmi Indodax sedang naik / memantul sehat (EMA 9/21 & RSI tidak overbought)
 * 2. Arus transaksi `/api/trades` resmi Indodax dominan BELI (`>= 52,5%` Beli & Net Inflow Rupiah positif)
 * 3. Kedalaman orderbook `/api/depth` sehat & target Take Profit dipasang realistis di bawah Sell Wall
 *    lengkap dengan hitungan otomatis **Cuan Bersih Rupiah (`+Rp ...`)** sesuai modal pengguna!
 */

import React from 'react';
import {
  ArrowUpRight,
  CheckCircle2,
  Flame,
  Lock,
  ShieldCheck,
  Star,
  Zap,
} from 'lucide-react';
import type { DailyBuyPick, TimeframeOption } from '../../types/market';
import {
  formatCompactIdr,
  formatIdrAmount,
  formatIdrPrice,
  formatPercent,
} from '../../utils/formatters';
import { Sparkline } from '../common/Sparkline';
import { TokenAvatar } from '../common/TokenAvatar';

interface DailyBuyPicksProps {
  picks: DailyBuyPick[];
  userCapitalIdr?: number;
  selectedPair: string;
  isFavorite: (pair: string) => boolean;
  isPositionLocked?: (pair: string) => boolean;
  onLockPick?: (pick: DailyBuyPick) => void;
  onSelectPair: (pair: string) => void;
  onSelectCoinWithTf?: (pair: string, tf: TimeframeOption) => void;
  onToggleFavorite: (pair: string) => void;
  isLoading: boolean;
}

const DEFAULT_CAPITAL_IDR = 500_000;

export const DailyBuyPicks: React.FC<DailyBuyPicksProps> = ({
  picks,
  userCapitalIdr = DEFAULT_CAPITAL_IDR,
  selectedPair,
  isFavorite,
  isPositionLocked,
  onLockPick,
  onSelectPair,
  onSelectCoinWithTf,
  onToggleFavorite,
  isLoading,
}) => {
  const safeCapital =
    Number.isFinite(userCapitalIdr) && userCapitalIdr >= 10_000
      ? userCapitalIdr
      : DEFAULT_CAPITAL_IDR;
  // Porsi aman per transaksi scalping: 50% modal (misal Rp 250.000 dari Rp 500.000) agar tidak all-in
  const perTradeIdr = Math.round(safeCapital * 0.5);

  const handleOpenChart = (pair: string) => {
    if (onSelectCoinWithTf) {
      onSelectCoinWithTf(pair, '15');
    } else {
      onSelectPair(pair);
    }
  };

  return (
    <section className="rounded-2xl border border-emerald-500/25 bg-[#0F141D] p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-[10px] font-extrabold text-emerald-300">
              <ShieldCheck className="w-3.5 h-3.5" />
              TERVERIFIKASI CHART 15M + ORDER FLOW BELI LIVE
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/[0.05] text-[10px] font-mono text-zinc-300">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Live Update 3,5 Detik
            </span>
          </div>
          <h2 className="text-base sm:text-lg font-bold text-white tracking-tight flex items-center gap-2">
            <Zap className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              Radar Scalping Cuan Harian (15–90 Menit · Target Cepat Bersih Setelah Fee)
            </span>
          </h2>
          <p className="text-xs text-zinc-400 max-w-3xl leading-relaxed">
            Dirancang khusus untuk peluang profit harian saat Anda ingin masuk pasar secara aman:
            setiap koin di bawah wajib memiliki <strong>tren candle 15m sehat</strong>,{' '}
            <strong>arus transaksi nyata Indodax dominan BELI</strong>, dan{' '}
            <strong>dukungan Bid Orderbook</strong>. Estimasi Rupiah dihitung dari porsi aman 50%
            modal Anda (<strong>{formatIdrAmount(perTradeIdr)}</strong>/transaksi).
          </p>
        </div>

        <span className="text-[11px] text-zinc-400 font-mono">
          Klik kartu → Buka Chart 15m Live
        </span>
      </div>

      {isLoading && picks.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="h-60 rounded-2xl border border-white/[0.06] bg-[#131823] animate-pulse"
            />
          ))}
        </div>
      ) : picks.length === 0 ? (
        <div className="rounded-2xl border border-amber-500/20 bg-[#141620] py-8 px-5 text-center space-y-1.5">
          <div className="text-sm font-bold text-amber-300">
            Belum Ada Koin yang Lulus Verifikasi Ketat 15m + Order Flow Beli Detik Ini
          </div>
          <p className="text-xs text-zinc-400 max-w-xl mx-auto leading-relaxed">
            Sistem memindai otomatis setiap 10 detik dan menolak koin yang arus transaksinya sedang
            dijual paus atau tren 15m-nya turun agar modal harian Anda tetap utuh 100%.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {picks.map((pick) => {
            const active = pick.pair === selectedPair;
            const starred = isFavorite(pick.pair);
            const isUp = pick.change24hPercent >= 0;
            const estNetIdr = Math.max(0, Math.round((perTradeIdr * pick.netProfitPct) / 100));
            const estLossIdr = Math.round((perTradeIdr * (pick.stopLossPct + 0.51)) / 100);

            const liveStatus =
              pick.lastPrice >= pick.takeProfitPrice
                ? {
                    text: '🎉 TP Tercapai — Siap Ambil Cuan!',
                    cls: 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200',
                  }
                : pick.lastPrice <= pick.entryPrice * 1.0025
                  ? {
                      text: '🎯 Di Zona Antre Limit — Siap Pasang!',
                      cls: 'bg-sky-500/15 border-sky-400/40 text-sky-200',
                    }
                  : {
                      text: '📈 Bergerak Naik Menuju TP',
                      cls: 'bg-amber-500/15 border-amber-400/35 text-amber-200',
                    };

            return (
              <div
                key={pick.pair}
                onClick={() => handleOpenChart(pick.pair)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleOpenChart(pick.pair);
                  }
                }}
                className={`group rounded-2xl border p-4 sm:p-5 transition-all cursor-pointer flex flex-col justify-between gap-3.5 ${
                  active
                    ? 'bg-[#142029] border-emerald-400/60 shadow-xl shadow-emerald-950/25'
                    : 'bg-[#121722] border-emerald-500/25 hover:border-emerald-400/50 hover:bg-[#151C29]'
                }`}
              >
                {/* Header Kartu: Avatar, Nama, Setup, Skor & Star */}
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <TokenAvatar symbol={pick.baseAsset} size="md" />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-extrabold text-white">
                            {pick.symbol}
                          </span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
                            {pick.setupLabel}
                          </span>
                        </div>
                        <div className="text-[11px] text-zinc-400 truncate mt-0.5">
                          Vol {formatCompactIdr(pick.volume24hIdr)} ·{' '}
                          <span className={isUp ? 'text-emerald-400 font-semibold' : 'text-rose-400'}>
                            {formatPercent(pick.change24hPercent)} (24j)
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <span className="text-xs font-mono num-tabular font-extrabold text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 rounded-xl">
                        {pick.score}/100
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

                  {/* Status Real-Time + Harga Live vs Antre Limit */}
                  <div className="rounded-xl bg-[#0B0F17] border border-white/[0.06] px-3 py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[10px] text-zinc-400">
                        Harga Live → <strong className="text-sky-300">Antre Limit Beli</strong>
                      </div>
                      <div className="text-sm font-mono num-tabular font-bold text-white mt-0.5">
                        {formatIdrPrice(pick.lastPrice)}{' '}
                        <span className="text-zinc-500">→</span>{' '}
                        <span className="text-sky-300">{formatIdrPrice(pick.entryPrice)}</span>
                      </div>
                      <span
                        className={`inline-block mt-1 px-2 py-0.5 rounded-md border text-[10px] font-semibold ${liveStatus.cls}`}
                      >
                        {liveStatus.text}
                      </span>
                    </div>

                    <Sparkline
                      data={pick.sparkline}
                      isPositive={isUp}
                      width={88}
                      height={34}
                    />
                  </div>

                  {/* Rencana TP & SL Real-Time + Estimasi Rupiah Bersih */}
                  <div className="grid grid-cols-2 gap-2 text-xs font-mono num-tabular">
                    <div className="rounded-xl bg-emerald-500/[0.08] border border-emerald-500/25 px-3 py-2">
                      <div className="text-[10px] font-sans text-emerald-300 font-bold flex items-center gap-1">
                        <Flame className="w-3 h-3" />
                        <span>Take Profit Cepat</span>
                      </div>
                      <div className="text-sm font-extrabold text-white mt-0.5 truncate">
                        {formatIdrPrice(pick.takeProfitPrice)}
                      </div>
                      <div className="text-[10px] text-emerald-300 mt-0.5">
                        Net +{pick.netProfitPct.toFixed(2)}% (
                        <strong>+{formatIdrAmount(estNetIdr)}</strong>)
                      </div>
                    </div>

                    <div className="rounded-xl bg-rose-500/[0.07] border border-rose-500/25 px-3 py-2">
                      <div className="text-[10px] font-sans text-rose-300 font-bold">
                        Stop Loss Wajib
                      </div>
                      <div className="text-sm font-extrabold text-white mt-0.5 truncate">
                        {formatIdrPrice(pick.stopLossPrice)}
                      </div>
                      <div className="text-[10px] text-rose-300 mt-0.5">
                        -{pick.stopLossPct.toFixed(1)}% (-{formatIdrAmount(estLossIdr)} · 1:
                        {pick.riskReward.toFixed(1)})
                      </div>
                    </div>
                  </div>

                  {/* Bukti Order Flow & Candle 15m */}
                  <div className="flex items-start gap-1.5 text-[11px] text-zinc-300 bg-white/[0.03] rounded-lg px-2.5 py-1.5 border border-white/[0.05]">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                    <span className="leading-snug">{pick.reason}</span>
                  </div>
                </div>

                {/* Footer Kartu */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.06] text-xs">
                  {onLockPick ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onLockPick(pick);
                      }}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl font-bold text-[11px] border transition-colors ${
                        isPositionLocked?.(pick.pair)
                          ? 'bg-sky-500/20 border-sky-400/40 text-sky-200'
                          : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/[0.1] text-zinc-100'
                      }`}
                    >
                      <Lock className="w-3 h-3 text-sky-400" />
                      <span>
                        {isPositionLocked?.(pick.pair) ? 'TP/SL Terkunci' : 'Saya Buy · Kunci'}
                      </span>
                    </button>
                  ) : (
                    <span />
                  )}
                  <span className="inline-flex items-center gap-1 text-emerald-400 group-hover:text-emerald-300 font-bold">
                    Buka Chart 15m
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
