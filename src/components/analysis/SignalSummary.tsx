/**
 * Kartu "Kesimpulan Sinyal Otomatis" untuk trader pemula.
 * Menggabungkan hasil kalkulasi Rust (RSI 14, posisi harga vs EMA 9 & 21,
 * Buyer/Seller Pressure, Tembok Jual Terkuat, dan Kecepatan Pasar) menjadi
 * 1 status tindakan jelas + 3 Checklist Otomatis.
 */

import React, { useMemo } from 'react';
import {
  CheckCircle2,
  Clock,
  Sparkles,
  TrendingDown,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import type { MarketResponse } from '../../types/market';
import { formatIdrPrice } from '../../utils/formatters';

interface SignalSummaryProps {
  market: MarketResponse | null;
}

type SignalVerdict = 'buy' | 'sell' | 'wait';

interface ChecklistItem {
  label: string;
  passed: boolean;
  detail: string;
}

// Total fee beli + jual + pajak standar Indodax (Taker) = 0,51%
const INDODAX_ROUND_TRIP_FEE_PCT = 0.51;
// Minimal ruang kenaikan menuju Resistance agar profit menutup fee dengan aman
const MIN_UPSIDE_TO_COVER_FEE_PCT = 0.8;
// Batas jarak harga terhadap Tembok Jual Terkuat yang dianggap "mendekati Resistance"
const NEAR_SELL_WALL_THRESHOLD_PCT = 0.8;

export const SignalSummary: React.FC<SignalSummaryProps> = ({ market }) => {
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

    // Hitung jarak persentase dari harga live menuju Tembok Jual Terkuat (Resistance)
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

    // Evaluasi posisi harga terhadap EMA 9 & EMA 21
    const emaText =
      latestEma9 !== null && latestEma21 !== null
        ? lastPrice >= latestEma9 && latestEma9 >= latestEma21
          ? 'Harga di atas EMA 9 & EMA 21 (momentum naik aktif).'
          : lastPrice < latestEma9 && latestEma9 < latestEma21
            ? 'Harga di bawah EMA 9 & EMA 21 (tren jangka pendek masih turun).'
            : 'Harga berada di area transisi antara EMA 9 dan EMA 21.'
        : 'Data EMA 9 & EMA 21 sedang dihitung.';

    // Tentukan status sinyal utama
    let verdict: SignalVerdict = 'wait';
    let title = 'TUNGGU DULU (WAIT)';
    const reasons: string[] = [];

    if ((rsiValue !== null && rsiValue > 68) || isNearSellWall) {
      verdict = 'sell';
      title = 'SIAP JUAL / TAKE PROFIT';

      if (rsiValue !== null && rsiValue > 68) {
        reasons.push(
          `RSI(14) berada di level tinggi (${rsiValue.toFixed(1)} > 68), rawan koreksi turun.`
        );
      }
      if (isNearSellWall && sellWall && upsideToResistancePct !== null) {
        reasons.push(
          `Harga mendekati Tembok Jual terkuat di ${formatIdrPrice(
            sellWall.price
          )} (jarak hanya +${upsideToResistancePct.toFixed(2).replace('.', ',')}%).`
        );
      }
      reasons.push(emaText);
    } else if (!isQuiet && rsiValue !== null && rsiValue < 32 && buyerPct > 55) {
      verdict = 'buy';
      title = 'PELUANG BELI (BUY)';

      reasons.push(
        `RSI sudah jenuh jual (${rsiValue.toFixed(1)} < 32) & antrean beli lebih tebal dari jual (${buyerPct.toFixed(
          1
        )}% vs ${sellerPct.toFixed(1)}%).`
      );
      if (buyWall) {
        reasons.push(
          `Ada dukungan Tembok Beli terkuat di ${formatIdrPrice(buyWall.price)} sebagai area Support.`
        );
      }
      reasons.push(emaText);
    } else {
      verdict = 'wait';
      title = 'TUNGGU DULU (WAIT)';

      if (isQuiet) {
        reasons.push(
          `Kecepatan transaksi masih "Sepi" (${market.activity.tradesLast1m} trx/mnt) — rawan spread lebar & order sulit laku.`
        );
      }
      if (rsiValue !== null && rsiValue >= 32 && rsiValue <= 68) {
        reasons.push(
          `RSI berada di area netral (${rsiValue.toFixed(1)}, rentang 32–68) — belum ada sinyal jenuh jual/beli yang kuat.`
        );
      } else if (rsiValue !== null && rsiValue < 32 && buyerPct <= 55) {
        reasons.push(
          `RSI sudah rendah (${rsiValue.toFixed(1)}), tetapi tekanan beli belum dominan (${buyerPct.toFixed(
            1
          )}% ≤ 55%). Tunggu dorongan pembeli.`
        );
      }
      reasons.push(emaText);
    }

    // Checklist 1: RSI di Area Ideal (< 32 untuk entry pantulan)
    const rsiIdeal = rsiValue !== null && rsiValue < 32;

    // Checklist 2: Pasar Cukup Ramai (bukan "Sepi")
    const marketActive = !isQuiet;

    // Checklist 3: Potensi Profit Menutup Fee Indodax (ruang ke Resistance >= 0,8% > fee 0,51%)
    const range24hPct =
      market.low24h > 0 ? ((market.high24h - market.low24h) / market.low24h) * 100 : 0;
    const profitCoversFee =
      upsideToResistancePct !== null
        ? upsideToResistancePct >= MIN_UPSIDE_TO_COVER_FEE_PCT
        : range24hPct >= 1.5;

    const profitDetail =
      upsideToResistancePct !== null
        ? `Ruang ke Resistance +${upsideToResistancePct
            .toFixed(2)
            .replace('.', ',')}% (Fee ${INDODAX_ROUND_TRIP_FEE_PCT.toFixed(2).replace('.', ',')}%)`
        : `Volatilitas 24j ${range24hPct.toFixed(1).replace('.', ',')}%`;

    const checklist: ChecklistItem[] = [
      {
        label: 'RSI di Area Ideal',
        passed: rsiIdeal,
        detail:
          rsiValue !== null
            ? `RSI ${rsiValue.toFixed(1)} (Target < 32)`
            : 'Menunggu data RSI',
      },
      {
        label: 'Pasar Cukup Ramai',
        passed: marketActive,
        detail: `${market.activity.status} (${market.activity.tradesLast1m} trx/mnt)`,
      },
      {
        label: 'Potensi Profit Menutup Fee Indodax',
        passed: profitCoversFee,
        detail: profitDetail,
      },
    ];

    return { verdict, title, reasons, checklist };
  }, [market]);

  if (!analysis) {
    return (
      <section className="rounded-xl border border-[#232C3F] bg-[#121722] p-4 animate-pulse">
        <div className="h-4 w-48 bg-slate-800 rounded mb-2" />
        <div className="h-3 w-full max-w-md bg-slate-800/80 rounded" />
      </section>
    );
  }

  const theme =
    analysis.verdict === 'buy'
      ? {
          container: 'bg-emerald-950/35 border-emerald-500/45',
          badge: 'bg-emerald-500 text-slate-950',
          iconWrap: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
          Icon: TrendingUp,
        }
      : analysis.verdict === 'sell'
        ? {
            container: 'bg-rose-950/35 border-rose-500/45',
            badge: 'bg-rose-500 text-white',
            iconWrap: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
            Icon: TrendingDown,
          }
        : {
            container: 'bg-amber-950/20 border-amber-500/35',
            badge: 'bg-amber-400 text-slate-950',
            iconWrap: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
            Icon: Clock,
          };

  const VerdictIcon = theme.Icon;

  return (
    <section
      className={`rounded-xl border p-4 transition-colors duration-300 ${theme.container}`}
    >
      <div className="flex flex-col gap-3">
        {/* Baris Atas: Label Fitur + Badge Status Keputusan */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${theme.iconWrap}`}
            >
              <VerdictIcon className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-sky-400" />
                Kesimpulan Sinyal Otomatis ({market?.symbol})
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs sm:text-sm font-extrabold tracking-wide ${theme.badge}`}
                >
                  {analysis.title}
                </span>
              </div>
            </div>
          </div>

          <span className="text-[11px] text-slate-400">
            Gabungan RSI(14) + EMA 9/21 + Orderbook
          </span>
        </div>

        {/* Poin Alasan Singkat */}
        <ul className="space-y-1 text-xs text-slate-200 list-disc list-inside leading-relaxed">
          {analysis.reasons.map((reason, idx) => (
            <li key={idx}>{reason}</li>
          ))}
        </ul>

        {/* 3 Checklist Otomatis */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
          {analysis.checklist.map((item) => (
            <div
              key={item.label}
              className={`rounded-lg border px-2.5 py-2 flex items-start gap-2 ${
                item.passed
                  ? 'bg-emerald-500/10 border-emerald-500/30'
                  : 'bg-[#0B0E14]/70 border-[#232C3F]'
              }`}
            >
              {item.passed ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <XCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0">
                <div
                  className={`text-xs font-semibold leading-snug ${
                    item.passed ? 'text-emerald-200' : 'text-slate-200'
                  }`}
                >
                  {item.label}
                </div>
                <div className="text-[11px] text-slate-400 font-mono num-tabular truncate">
                  {item.detail}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
