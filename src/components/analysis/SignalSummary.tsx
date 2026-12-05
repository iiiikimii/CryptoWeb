/**
 * Hero Bar & Kesimpulan Sinyal Koin Aktif (Desain Nyaman, Lapang, dan Fokus).
 * Menampilkan identitas koin aktif (Avatar, Harga Live, 24j %, Tombol Favorit),
 * status keputusan (PELUANG BELI / SIAP JUAL / TUNGGU DULU), 3 checklist otomatis,
 * dan Saran Real-Time Entry, Take Profit (TP) & Stop Loss (SL).
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Minus, Star } from 'lucide-react';
import type { MarketResponse } from '../../types/market';
import {
  formatCompactIdr,
  formatIdrPrice,
  formatPercent,
} from '../../utils/formatters';
import { TokenAvatar } from '../common/TokenAvatar';

interface SignalSummaryProps {
  market: MarketResponse | null;
  coinName: string;
  baseAsset: string;
  isFavorite: boolean;
  onToggleFavorite: () => void;
}

type SignalVerdict = 'buy' | 'sell' | 'wait';

const INDODAX_ROUND_TRIP_FEE_PCT = 0.51;
const MIN_UPSIDE_TO_COVER_FEE_PCT = 0.8;
const NEAR_SELL_WALL_THRESHOLD_PCT = 0.8;

export const SignalSummary: React.FC<SignalSummaryProps> = ({
  market,
  coinName,
  baseAsset,
  isFavorite,
  onToggleFavorite,
}) => {
  const prevPriceRef = useRef<{ pair: string; price: number } | null>(null);
  const [priceFlash, setPriceFlash] = useState<'up' | 'down' | null>(null);

  // Sorot kilas hijau/merah halus setiap kali harga live bergerak naik/turun
  useEffect(() => {
    if (!market || market.lastPrice <= 0) return;
    const prev = prevPriceRef.current;
    if (prev && prev.pair === market.pair && prev.price !== market.lastPrice) {
      setPriceFlash(market.lastPrice > prev.price ? 'up' : 'down');
      const id = window.setTimeout(() => setPriceFlash(null), 650);
      prevPriceRef.current = { pair: market.pair, price: market.lastPrice };
      return () => window.clearTimeout(id);
    }
    prevPriceRef.current = { pair: market.pair, price: market.lastPrice };
  }, [market?.pair, market?.lastPrice]);

  const analysis = useMemo(() => {
    if (!market) return null;

    const rsiValue = market.rsi.value;
    const buyerPct = market.orderbook.buyerPressurePct;
    const sellerPct = market.orderbook.sellerPressurePct;
    const lastPrice = market.lastPrice;
    const sellWall = market.orderbook.strongestSellWall;
    const buyWall = market.orderbook.strongestBuyWall;
    const isQuiet = market.activity.level === 'quiet';

    const latestEma9 =
      market.ema9.length > 0 ? market.ema9[market.ema9.length - 1].value : null;
    const latestEma21 =
      market.ema21.length > 0 ? market.ema21[market.ema21.length - 1].value : null;

    const upsideToResistancePct =
      sellWall && lastPrice > 0 && sellWall.price > lastPrice
        ? ((sellWall.price - lastPrice) / lastPrice) * 100
        : null;

    const isNearSellWall =
      sellWall !== null &&
      lastPrice > 0 &&
      sellWall.price >= lastPrice &&
      upsideToResistancePct !== null &&
      upsideToResistancePct <= NEAR_SELL_WALL_THRESHOLD_PCT;

    const emaNote =
      latestEma9 !== null && latestEma21 !== null
        ? lastPrice >= latestEma9 && latestEma9 >= latestEma21
          ? 'Harga di atas EMA 9 & 21'
          : lastPrice < latestEma9 && latestEma9 < latestEma21
            ? 'Harga di bawah EMA 9 & 21'
            : 'Area transisi EMA 9 & 21'
        : 'Menghitung EMA';

    let verdict: SignalVerdict = 'wait';
    let label = 'TUNGGU DULU';
    const reasons: string[] = [];

    // Selaraskan status utama dengan Filter Anti-Minus 6 Gerbang dari Rust bila tersedia
    if (market.advisor) {
      if (market.advisor.action === 'buy') {
        verdict = 'buy';
        label = market.advisor.setupType
          ? `PELUANG · ${market.advisor.setupType.toUpperCase()}`
          : 'PELUANG SCALP (LIMIT)';
      } else if (market.advisor.action === 'take_profit') {
        verdict = 'sell';
        label = 'AREA PUCUK / TP';
      } else if (market.advisor.action === 'avoid') {
        verdict = 'sell';
        label = 'TAHAN DULU';
      } else {
        verdict = 'wait';
        label = 'ANTRE LIMIT';
      }
      reasons.push(market.advisor.timeframeLabel ?? market.advisor.mtfSummary);
      reasons.push(market.advisor.candlePattern);
    } else if ((rsiValue !== null && rsiValue > 68) || isNearSellWall) {
      verdict = 'sell';
      label = 'SIAP JUAL / TP';
      if (rsiValue !== null && rsiValue > 68) {
        reasons.push(`RSI tinggi (${rsiValue.toFixed(1)}), rawan koreksi.`);
      }
      if (isNearSellWall && sellWall && upsideToResistancePct !== null) {
        reasons.push(
          `Dekat Tembok Jual ${formatIdrPrice(sellWall.price)} (+${upsideToResistancePct
            .toFixed(2)
            .replace('.', ',')}%).`
        );
      }
      reasons.push(emaNote);
    } else if (!isQuiet && rsiValue !== null && rsiValue < 32 && buyerPct > 55) {
      verdict = 'buy';
      label = 'PELUANG BELI';
      reasons.push(
        `RSI jenuh jual (${rsiValue.toFixed(1)}) & tekanan beli lebih tebal (${buyerPct.toFixed(
          1
        )}% vs ${sellerPct.toFixed(1)}%).`
      );
      if (buyWall) {
        reasons.push(`Support terkuat di ${formatIdrPrice(buyWall.price)}.`);
      }
    } else {
      verdict = 'wait';
      label = 'TUNGGU DULU';
      if (isQuiet) {
        reasons.push(`Pasar sepi (${market.activity.tradesLast1m} trx/mnt).`);
      } else if (rsiValue !== null && rsiValue >= 32 && rsiValue <= 68) {
        reasons.push(`RSI netral (${rsiValue.toFixed(1)}), tunggu momentum.`);
      } else if (rsiValue !== null && rsiValue < 32) {
        reasons.push(`RSI rendah (${rsiValue.toFixed(1)}), tunggu tekanan beli > 55%.`);
      }
      reasons.push(emaNote);
    }

    const range24hPct =
      market.low24h > 0 ? ((market.high24h - market.low24h) / market.low24h) * 100 : 0;
    const profitCoversFee =
      upsideToResistancePct !== null
        ? upsideToResistancePct >= MIN_UPSIDE_TO_COVER_FEE_PCT
        : range24hPct >= 1.5;

    const checklist = [
      {
        label: 'RSI Ideal',
        passed: rsiValue !== null && rsiValue < 32,
        meta: rsiValue !== null ? rsiValue.toFixed(1) : '-',
      },
      {
        label: 'Pasar Ramai',
        passed: !isQuiet,
        meta: `${market.activity.tradesLast1m} trx/m`,
      },
      {
        label: 'Tutup Fee 0,51%',
        passed: profitCoversFee,
        meta:
          upsideToResistancePct !== null
            ? `+${upsideToResistancePct.toFixed(1).replace('.', ',')}%`
            : `${range24hPct.toFixed(1).replace('.', ',')}%`,
      },
    ];

    const plan = market.tradePlan ?? {
      entryPrice: lastPrice,
      takeProfitPrice: lastPrice * 1.018,
      takeProfitPct: 1.8,
      netProfitPct: 1.8 - INDODAX_ROUND_TRIP_FEE_PCT,
      stopLossPrice: lastPrice * 0.99,
      stopLossPct: 1.0,
      riskReward: 1.8,
      basis: 'Target scalping standar setelah fee Indodax',
    };

    return { verdict, label, reasons, checklist, plan };
  }, [market]);

  const change24h = market?.change24hPercent ?? 0;
  const isUp = change24h >= 0;

  const badgeClass =
    analysis?.verdict === 'buy'
      ? 'bg-emerald-500 text-zinc-950'
      : analysis?.verdict === 'sell'
        ? 'bg-rose-500 text-white'
        : 'bg-amber-400/15 text-amber-300 border border-amber-400/30';

  return (
    <section className="rounded-2xl border border-white/[0.06] bg-[#12161F] p-4 sm:p-5 space-y-4">
      {/* Baris Atas: Identitas Koin + Harga Live + Verdict */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3.5">
          <TokenAvatar symbol={baseAsset} size="lg" />
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base sm:text-lg font-extrabold text-white tracking-tight">
                {coinName}
              </h1>
              <span className="text-xs font-semibold text-zinc-500">
                {market?.symbol ?? `${baseAsset}/IDR`}
              </span>
              <button
                type="button"
                onClick={onToggleFavorite}
                title={isFavorite ? 'Hapus dari Favorit' : 'Tambahkan ke Favorit'}
                className="p-1 rounded-lg hover:bg-white/[0.06] transition-colors"
              >
                <Star
                  className={`w-4 h-4 ${
                    isFavorite
                      ? 'text-amber-400 fill-amber-400'
                      : 'text-zinc-500 hover:text-zinc-200'
                  }`}
                />
              </button>
            </div>

            <div className="flex flex-wrap items-baseline gap-2.5 mt-0.5">
              <span
                className={`text-2xl sm:text-3xl font-extrabold font-mono num-tabular tracking-tight transition-colors duration-300 ${
                  priceFlash === 'up'
                    ? 'text-emerald-400'
                    : priceFlash === 'down'
                      ? 'text-rose-400'
                      : 'text-white'
                }`}
              >
                {market ? formatIdrPrice(market.lastPrice) : 'Memuat...'}
              </span>
              {market && (
                <span
                  className={`text-xs font-mono num-tabular font-bold px-2 py-0.5 rounded-full ${
                    isUp
                      ? 'bg-emerald-500/15 text-emerald-400'
                      : 'bg-rose-500/15 text-rose-400'
                  }`}
                >
                  {formatPercent(change24h)} (24j)
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Statistik Ringkas 24j + Pill Keputusan Sinyal */}
        <div className="flex flex-wrap items-center gap-4 lg:gap-5">
          {market && (
            <div className="flex items-center gap-4 text-xs">
              <div>
                <div className="text-[11px] text-zinc-500">High 24j</div>
                <div className="font-mono num-tabular font-semibold text-zinc-200">
                  {formatIdrPrice(market.high24h, false)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-zinc-500">Low 24j</div>
                <div className="font-mono num-tabular font-semibold text-zinc-200">
                  {formatIdrPrice(market.low24h, false)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-zinc-500">Volume 24j</div>
                <div className="font-mono num-tabular font-semibold text-zinc-200">
                  {formatCompactIdr(market.volume24hIdr)}
                </div>
              </div>
            </div>
          )}

          {analysis && (
            <span
              className={`px-3 py-1.5 rounded-full text-xs font-extrabold tracking-wide ${badgeClass}`}
            >
              {analysis.label}
            </span>
          )}
        </div>
      </div>

      {/* Baris Bawah: Rencana Entry / TP / SL Real-Time + 3 Checklist */}
      {analysis && analysis.plan.entryPrice > 0 && (
        <div className="pt-3.5 border-t border-white/[0.06] space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs font-mono num-tabular">
            <div className="rounded-xl bg-[#0C1017] border border-white/[0.05] px-3.5 py-2.5 flex items-center justify-between">
              <div>
                <div className="text-[11px] font-sans text-zinc-500">Saran Entry</div>
                <div className="text-sm font-bold text-white mt-0.5">
                  {formatIdrPrice(analysis.plan.entryPrice)}
                </div>
              </div>
              <span className="text-[11px] font-sans text-zinc-500">Live</span>
            </div>

            <div className="rounded-xl bg-[#0C1017] border border-emerald-500/20 px-3.5 py-2.5 flex items-center justify-between">
              <div>
                <div className="text-[11px] font-sans text-emerald-400 font-medium">
                  Saran Take Profit (TP)
                </div>
                <div className="text-sm font-bold text-white mt-0.5">
                  {formatIdrPrice(analysis.plan.takeProfitPrice)}
                </div>
              </div>
              <div className="text-right">
                <div className="text-xs font-bold text-emerald-400">
                  +{analysis.plan.takeProfitPct.toFixed(1).replace('.', ',')}%
                </div>
                <div className="text-[10px] font-sans text-zinc-500">
                  net +{analysis.plan.netProfitPct.toFixed(1).replace('.', ',')}%
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-[#0C1017] border border-rose-500/20 px-3.5 py-2.5 flex items-center justify-between">
              <div>
                <div className="text-[11px] font-sans text-rose-400 font-medium">
                  Saran Stop Loss (SL)
                </div>
                <div className="text-sm font-bold text-white mt-0.5">
                  {formatIdrPrice(analysis.plan.stopLossPrice)}
                </div>
              </div>
              <div className="text-right">
                <div className="text-xs font-bold text-rose-400">
                  -{analysis.plan.stopLossPct.toFixed(1).replace('.', ',')}%
                </div>
                <div className="text-[10px] font-sans text-zinc-500">
                  R:R 1:{analysis.plan.riskReward.toFixed(1)}
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-zinc-400">{analysis.reasons.join(' · ')}</span>
            <div className="flex flex-wrap items-center gap-1.5">
              {analysis.checklist.map((item) => (
                <span
                  key={item.label}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium border ${
                    item.passed
                      ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                      : 'bg-white/[0.03] border-white/[0.06] text-zinc-400'
                  }`}
                >
                  {item.passed ? (
                    <Check className="w-3 h-3 text-emerald-400" />
                  ) : (
                    <Minus className="w-3 h-3 text-zinc-500" />
                  )}
                  <span>{item.label}</span>
                  <span className="font-mono num-tabular text-[10px] opacity-80">
                    {item.meta}
                  </span>
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
