/**
 * Konsultan Analisis Chart Real-Time per Timeframe (1m / 3m / 5m):
 * Menampilkan:
 * - Keputusan realistis berdasarkan struktur chart aktif (tidak memblokir semua koin secara buta)
 * - Harga Antre Entry Limit (Maker), TP 1 realistis, TP 2 lanjutan, & SL wajib + simulasi Rp 400.000
 * - Proyeksi Arah Ke Depan spesifik timeframe (Skenario Naik vs Skenario Batal berbasis Swing Low/High)
 * - 4 Pilar Konteks (Tren 15m, Pola Candle, BTC & Biaya Nyata, Berita Indodax) + Langkah Harian
 */

import React, { useEffect, useState } from 'react';
import {
  AlertOctagon,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Lock,
  Newspaper,
  ShieldAlert,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  Unlock,
} from 'lucide-react';
import type { TradeAdvisor } from '../../types/market';
import {
  formatIdrAmount,
  formatIdrPrice,
  formatPercent,
} from '../../utils/formatters';

interface TradeAdvisorCardProps {
  advisor: TradeAdvisor | null | undefined;
  pair: string;
  symbol: string;
  livePrice: number;
  userCapitalIdr?: number;
  onOpenNewsTab: () => void;
}

interface LockedTrade {
  pair: string;
  symbol: string;
  entryPrice: number;
  tp1Price: number;
  tp2Price: number;
  slPrice: number;
  lockedAt: number;
}

const DEFAULT_SAMPLE_CAPITAL_IDR = 500_000;
const LOCKED_TRADE_KEY = 'indodax_locked_trade_plan_v1';

function readLockedTrade(): LockedTrade | null {
  try {
    const raw = window.localStorage.getItem(LOCKED_TRADE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LockedTrade>;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof parsed.pair !== 'string' ||
      !/^[a-z0-9]{4,20}$/.test(parsed.pair) ||
      typeof parsed.symbol !== 'string' ||
      parsed.symbol.length === 0 ||
      typeof parsed.entryPrice !== 'number' ||
      !Number.isFinite(parsed.entryPrice) ||
      parsed.entryPrice <= 0 ||
      typeof parsed.tp1Price !== 'number' ||
      !Number.isFinite(parsed.tp1Price) ||
      parsed.tp1Price <= 0 ||
      typeof parsed.tp2Price !== 'number' ||
      !Number.isFinite(parsed.tp2Price) ||
      parsed.tp2Price <= 0 ||
      typeof parsed.slPrice !== 'number' ||
      !Number.isFinite(parsed.slPrice) ||
      parsed.slPrice <= 0 ||
      typeof parsed.lockedAt !== 'number' ||
      !Number.isFinite(parsed.lockedAt)
    ) {
      return null;
    }
    return parsed as LockedTrade;
  } catch {
    return null;
  }
}

function formatCountdownSecs(secs: number): string {
  const s = Math.max(0, Math.floor(secs));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export const TradeAdvisorCard: React.FC<TradeAdvisorCardProps> = ({
  advisor,
  pair,
  symbol,
  livePrice,
  userCapitalIdr = DEFAULT_SAMPLE_CAPITAL_IDR,
  onOpenNewsTab,
}) => {
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));
  const [lockedTrade, setLockedTrade] = useState<LockedTrade | null>(readLockedTrade);

  useEffect(() => {
    const id = window.setInterval(() => setNowSec(Math.floor(Date.now() / 1000)), 1000);
    return () => window.clearInterval(id);
  }, []);

  const handleLockCurrentPlan = () => {
    if (!advisor || !Number.isFinite(livePrice) || livePrice <= 0) return;
    // Pastikan TP1 selalu di atas harga beli (+min 0.6%) & SL selalu di bawah harga beli (-min 0.5%)
    // sehingga tidak langsung memicu status "TP TERCAPAI" palsu jika harga sudah sempat bergerak naik.
    const rawTp1 = advisor.realisticTp1Price;
    const tp1Price =
      typeof rawTp1 === 'number' && Number.isFinite(rawTp1) && rawTp1 > livePrice * 1.005
        ? rawTp1
        : livePrice * 1.015;
    const rawTp2 = advisor.realisticTp2Price;
    const tp2Price =
      typeof rawTp2 === 'number' && Number.isFinite(rawTp2) && rawTp2 > tp1Price * 1.002
        ? rawTp2
        : Math.max(tp1Price * 1.01, livePrice * 1.025);
    const rawSl = advisor.realisticSlPrice;
    const slPrice =
      typeof rawSl === 'number' && Number.isFinite(rawSl) && rawSl > 0 && rawSl < livePrice * 0.995
        ? rawSl
        : livePrice * 0.99;

    const plan: LockedTrade = {
      pair,
      symbol,
      entryPrice: livePrice,
      tp1Price,
      tp2Price,
      slPrice,
      lockedAt: Math.floor(Date.now() / 1000),
    };
    setLockedTrade(plan);
    try {
      window.localStorage.setItem(LOCKED_TRADE_KEY, JSON.stringify(plan));
    } catch {
      // Abaikan error storage
    }
  };

  const handleUnlockPlan = () => {
    setLockedTrade(null);
    try {
      window.localStorage.removeItem(LOCKED_TRADE_KEY);
    } catch {
      // Abaikan
    }
  };
  if (!advisor) {
    return (
      <section className="rounded-2xl border border-white/[0.06] bg-[#12161F] p-5 animate-pulse space-y-3">
        <div className="h-5 w-64 bg-zinc-800 rounded" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="h-20 bg-zinc-800/60 rounded-xl" />
          <div className="h-20 bg-zinc-800/60 rounded-xl" />
          <div className="h-20 bg-zinc-800/60 rounded-xl" />
          <div className="h-20 bg-zinc-800/60 rounded-xl" />
        </div>
      </section>
    );
  }

  const theme =
    advisor.action === 'buy'
      ? {
          border: 'border-emerald-500/40',
          accent: 'border-l-emerald-500',
          badge: 'bg-emerald-500 text-zinc-950',
          score: 'text-emerald-400',
          Icon: ShieldCheck,
        }
      : advisor.action === 'avoid' || advisor.action === 'take_profit'
        ? {
            border: 'border-rose-500/35',
            accent: 'border-l-rose-500',
            badge: 'bg-rose-500 text-white',
            score: 'text-rose-400',
            Icon: AlertOctagon,
          }
        : {
            border: 'border-sky-500/35',
            accent: 'border-l-sky-400',
            badge: 'bg-sky-400 text-zinc-950',
            score: 'text-sky-300',
            Icon: Clock,
          };

  const VerdictIcon = theme.Icon;

  const biasTextClass = (bias: string) =>
    bias === 'bullish'
      ? 'text-emerald-400'
      : bias === 'bearish'
        ? 'text-rose-400'
        : 'text-zinc-300';

  // Estimasi profit & rugi bersih Rupiah berdasarkan modal pengguna (default Rp 500.000)
  const sampleCapital =
    Number.isFinite(userCapitalIdr) && userCapitalIdr >= 10_000
      ? userCapitalIdr
      : DEFAULT_SAMPLE_CAPITAL_IDR;
  const estNetTp1Idr =
    typeof advisor.realisticTp1NetPct === 'number'
      ? (sampleCapital * advisor.realisticTp1NetPct) / 100
      : null;
  const estSlIdr =
    typeof advisor.realisticSlPct === 'number'
      ? -(sampleCapital * (advisor.realisticSlPct + 0.51)) / 100
      : null;

  const secsToNextClose =
    advisor.nextCandleCloseTs && advisor.nextCandleCloseTs > nowSec
      ? advisor.nextCandleCloseTs - nowSec
      : 0;

  const activeLockedForPair =
    lockedTrade && lockedTrade.pair === pair ? lockedTrade : null;

  const lockedLivePct =
    activeLockedForPair && livePrice > 0
      ? ((livePrice - activeLockedForPair.entryPrice) / activeLockedForPair.entryPrice) * 100
      : 0;

  return (
    <section
      className={`rounded-2xl border ${theme.border} border-l-4 ${theme.accent} bg-[#12161F] p-4 sm:p-5 space-y-4`}
    >
      {/* Bar Anti-Repainting (Sinyal Berbasis Candle Tutup) + Tombol Kunci Posisi */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.06] text-[11px]">
        <div className="inline-flex items-center gap-2 text-zinc-300">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 font-semibold">
            <Lock className="w-3 h-3" />
            Anti-Repainting (Candle Tutup)
          </span>
          <span className="text-zinc-400 font-mono num-tabular">
            Evaluasi ulang dalam{' '}
            <strong className="text-white">{formatCountdownSecs(secsToNextClose)}</strong>
          </span>
        </div>

        {!activeLockedForPair ? (
          <button
            type="button"
            disabled={livePrice <= 0}
            onClick={handleLockCurrentPlan}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-zinc-100 font-semibold transition-colors disabled:opacity-40"
            title="Klik jika Anda baru saja masuk posisi di Indodax agar TP & SL Anda terkunci dan tidak panik saat harga berfluktuasi"
          >
            <Lock className="w-3 h-3 text-sky-400" />
            Kunci Posisi Saya (Pantau TP/SL)
          </button>
        ) : (
          <button
            type="button"
            onClick={handleUnlockPlan}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 font-semibold transition-colors"
          >
            <Unlock className="w-3 h-3" />
            Lepas Kunci Posisi
          </button>
        )}
      </div>

      {/* Pelacak Posisi Terkunci (Anti-Panik Jual Saat Harga Goyang Tipis) */}
      {activeLockedForPair && livePrice > 0 && (
        <div
          className={`rounded-xl border p-3.5 space-y-2 text-xs ${
            livePrice >= activeLockedForPair.tp1Price
              ? 'bg-emerald-500/10 border-emerald-500/40'
              : livePrice <= activeLockedForPair.slPrice
                ? 'bg-rose-500/10 border-rose-500/40'
                : 'bg-sky-500/[0.08] border-sky-500/30'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-white">
              {livePrice >= activeLockedForPair.tp1Price
                ? 'TARGET TP 1 TERCAPAI — SIAP AMANKAN PROFIT!'
                : livePrice <= activeLockedForPair.slPrice
                  ? 'BATAS SL TERSENTUH — DISIPLIN CUT LOSS SEKARANG!'
                  : 'TAHAN POSISI — Masih Aman di Atas Batas SL (Jangan Panik Jual!)'}
            </span>
            <span
              className={`font-mono num-tabular font-bold ${
                lockedLivePct - 0.51 >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              Gerak {formatPercent(lockedLivePct)} (est. bersih{' '}
              {formatPercent(lockedLivePct - 0.51)})
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono num-tabular text-zinc-300">
            <span>Entry Anda: {formatIdrPrice(activeLockedForPair.entryPrice)}</span>
            <span className="text-emerald-400">
              TP 1: {formatIdrPrice(activeLockedForPair.tp1Price)}
            </span>
            <span className="text-rose-400">
              SL Wajib: {formatIdrPrice(activeLockedForPair.slPrice)}
            </span>
          </div>
        </div>
      )}

      {/* 1. Header Keputusan Real-Time per Timeframe */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#0C1017] border border-white/[0.08] flex items-center justify-center shrink-0">
            <VerdictIcon className={`w-5 h-5 ${theme.score}`} />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-zinc-400">
              <span>{advisor.timeframeLabel ?? 'Analisis Chart Real-Time'}</span>
              <span className="text-zinc-600">·</span>
              <span className="text-zinc-300">{symbol}</span>
              {advisor.setupType && (
                <span className="px-2 py-0.5 rounded-full bg-white/[0.06] text-zinc-200 text-[10px]">
                  {advisor.setupType}
                </span>
              )}
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <span
                className={`px-3 py-1 rounded-lg text-xs sm:text-sm font-extrabold tracking-wide ${theme.badge}`}
              >
                {advisor.actionLabel}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0 self-end sm:self-center">
          <div className="text-right">
            <div className="text-[10px] uppercase tracking-wider text-zinc-500">
              Skor Setup
            </div>
            <div className={`text-xl font-extrabold font-mono num-tabular ${theme.score}`}>
              {advisor.safetyScore}
              <span className="text-xs text-zinc-500 font-normal">/100</span>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Harga Antre Limit Entry, TP 1 Realistis, TP 2, & SL Wajib */}
      {typeof advisor.idealEntryPrice === 'number' && advisor.idealEntryPrice > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5 text-xs font-mono num-tabular">
          <div className="rounded-xl bg-[#0C1017] border border-sky-500/25 p-3">
            <div className="text-[11px] font-sans font-semibold text-sky-400">
              Saran Antre Beli (Limit)
            </div>
            <div className="text-base font-bold text-white mt-0.5">
              {formatIdrPrice(advisor.idealEntryPrice)}
            </div>
            <div className="text-[11px] font-sans text-zinc-400 mt-0.5">
              {typeof advisor.entryDiscountPct === 'number' && advisor.entryDiscountPct < 0
                ? `${advisor.entryDiscountPct.toFixed(2).replace('.', ',')}% di bawah live (hemat spread)`
                : 'Area Support terdekat'}
            </div>
          </div>

          <div className="rounded-xl bg-[#0C1017] border border-emerald-500/25 p-3">
            <div className="text-[11px] font-sans font-semibold text-emerald-400">
              Target TP 1 (Realistis)
            </div>
            <div className="text-base font-bold text-white mt-0.5">
              {advisor.realisticTp1Price ? formatIdrPrice(advisor.realisticTp1Price) : '-'}
            </div>
            <div className="text-[11px] text-emerald-400 mt-0.5">
              +{advisor.realisticTp1Pct?.toFixed(2).replace('.', ',')}%
              {estNetTp1Idr !== null && (
                <span className="text-zinc-400 font-sans">
                  {' '}
                  · {formatIdrAmount(estNetTp1Idr, true)} /{Math.round(sampleCapital / 1000)}rb
                </span>
              )}
            </div>
          </div>

          <div className="rounded-xl bg-[#0C1017] border border-emerald-500/15 p-3">
            <div className="text-[11px] font-sans font-semibold text-emerald-300">
              Target TP 2 (Lanjutan)
            </div>
            <div className="text-base font-bold text-white mt-0.5">
              {advisor.realisticTp2Price ? formatIdrPrice(advisor.realisticTp2Price) : '-'}
            </div>
            <div className="text-[11px] text-emerald-300 mt-0.5">
              +{advisor.realisticTp2Pct?.toFixed(2).replace('.', ',')}%{' '}
              <span className="text-zinc-500 font-sans">(jika momentum kuat)</span>
            </div>
          </div>

          <div className="rounded-xl bg-[#0C1017] border border-rose-500/25 p-3">
            <div className="text-[11px] font-sans font-semibold text-rose-400">
              Batas Cut Loss (Wajib)
            </div>
            <div className="text-base font-bold text-white mt-0.5">
              {advisor.realisticSlPrice ? formatIdrPrice(advisor.realisticSlPrice) : '-'}
            </div>
            <div className="text-[11px] text-rose-400 mt-0.5">
              -{advisor.realisticSlPct?.toFixed(2).replace('.', ',')}%
              {estSlIdr !== null && (
                <span className="text-zinc-400 font-sans">
                  {' '}
                  · {formatIdrAmount(estSlIdr, true)} /{Math.round(sampleCapital / 1000)}rb
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 3. Proyeksi Arah Chart Ke Depan (Skenario Naik vs Skenario Batal) */}
      {advisor.bullishScenario && advisor.bearishScenario && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
          <div className="rounded-xl bg-emerald-500/[0.06] border border-emerald-500/20 p-3.5 space-y-1">
            <div className="font-bold text-emerald-400 flex items-center gap-1.5">
              <ArrowUpRight className="w-4 h-4 shrink-0" />
              Skenario Naik Ke Depan
            </div>
            <p className="text-[11px] text-zinc-200 leading-relaxed">
              {advisor.bullishScenario}
            </p>
          </div>

          <div className="rounded-xl bg-rose-500/[0.06] border border-rose-500/20 p-3.5 space-y-1">
            <div className="font-bold text-rose-400 flex items-center gap-1.5">
              <ArrowDownRight className="w-4 h-4 shrink-0" />
              Batas Batal / Risiko Turun
            </div>
            <p className="text-[11px] text-zinc-200 leading-relaxed">
              {advisor.bearishScenario}
            </p>
          </div>
        </div>
      )}

      {/* 4. 4 Pilar Konteks Real-Time */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5 text-xs">
        <div className="rounded-xl bg-[#0C1017] border border-white/[0.05] p-3 space-y-1">
          <div className="text-[10px] uppercase tracking-wider text-zinc-500 flex items-center justify-between">
            <span>Rentang Swing Chart</span>
            {advisor.mtfTrend15m === 'bullish' ? (
              <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
            ) : advisor.mtfTrend15m === 'bearish' ? (
              <TrendingDown className="w-3.5 h-3.5 text-rose-400" />
            ) : null}
          </div>
          <div className="font-mono num-tabular font-semibold text-white text-[11px]">
            {advisor.swingLow && advisor.swingHigh
              ? `${formatIdrPrice(advisor.swingLow, false)} – ${formatIdrPrice(
                  advisor.swingHigh,
                  false
                )}`
              : '-'}
          </div>
          <div className="text-[11px] text-zinc-400 leading-snug">{advisor.mtfSummary}</div>
        </div>

        <div className="rounded-xl bg-[#0C1017] border border-white/[0.05] p-3 space-y-1">
          <div className="text-[10px] uppercase tracking-wider text-zinc-500">
            Pola Candlestick Aktif
          </div>
          <div className={`font-bold ${biasTextClass(advisor.candlePatternBias)}`}>
            {advisor.candlePatternBias === 'bullish'
              ? 'Konfirmasi Naik'
              : advisor.candlePatternBias === 'bearish'
                ? 'Sinyal Waspada'
                : 'Konsolidasi'}
          </div>
          <div className="text-[11px] text-zinc-400 leading-snug">
            {advisor.candlePattern}
          </div>
        </div>

        <div className="rounded-xl bg-[#0C1017] border border-white/[0.05] p-3 space-y-1">
          <div className="text-[10px] uppercase tracking-wider text-zinc-500">
            BTC &amp; Biaya Nyata
          </div>
          <div className="font-mono num-tabular font-bold text-white flex items-center gap-2">
            <span className={advisor.btcChange24h >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
              BTC {formatPercent(advisor.btcChange24h)}
            </span>
            <span className="text-zinc-600">·</span>
            <span className="text-zinc-300">{advisor.indodaxGreenPct}% Hijau</span>
          </div>
          <div className="text-[11px] text-zinc-400 font-mono num-tabular">
            Spread {advisor.liveSpreadPct.toFixed(2).replace('.', ',')}% + Fee 0,51% ={' '}
            <strong className={advisor.totalCostPct > 0.85 ? 'text-rose-400' : 'text-zinc-200'}>
              -{advisor.totalCostPct.toFixed(2).replace('.', ',')}%
            </strong>
          </div>
        </div>

        <div className="rounded-xl bg-[#0C1017] border border-white/[0.05] p-3 space-y-1">
          <div className="text-[10px] uppercase tracking-wider text-zinc-500 flex items-center justify-between">
            <span>Berita Indodax</span>
            <button
              type="button"
              onClick={onOpenNewsTab}
              className="text-sky-400 hover:text-sky-300 inline-flex items-center gap-0.5 normal-case font-medium"
            >
              <Newspaper className="w-3 h-3" />
              Buka
            </button>
          </div>
          <div className={`font-bold ${biasTextClass(advisor.newsSentiment)}`}>
            {advisor.newsSentiment === 'bullish'
              ? 'Katalis Positif'
              : advisor.newsSentiment === 'bearish'
                ? 'Sentimen Waspada'
                : 'Netral'}
          </div>
          <div className="text-[11px] text-zinc-400 line-clamp-2 leading-snug">
            {advisor.newsHeadline ?? advisor.newsNote}
          </div>
        </div>
      </div>

      {/* 5. Faktor Pendukung vs Catatan Risiko */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <div className="rounded-xl bg-[#0C1017] border border-emerald-500/20 p-3.5 space-y-1.5">
          <div className="font-bold text-emerald-400 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            Faktor Pendukung ({advisor.greenFlags.length})
          </div>
          {advisor.greenFlags.length === 0 ? (
            <p className="text-[11px] text-zinc-500">
              Menunggu konfirmasi buyer / candle hijau berikutnya.
            </p>
          ) : (
            <ul className="space-y-1 text-[11px] text-zinc-300 list-disc list-inside leading-relaxed">
              {advisor.greenFlags.map((flag, i) => (
                <li key={i}>{flag}</li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-xl bg-[#0C1017] border border-rose-500/20 p-3.5 space-y-1.5">
          <div className="font-bold text-rose-400 flex items-center gap-1.5">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            Catatan Risiko ({advisor.redFlags.length})
          </div>
          {advisor.redFlags.length === 0 ? (
            <p className="text-[11px] text-emerald-400/90">
              Tidak ada peringatan risiko besar pada chart saat ini.
            </p>
          ) : (
            <ul className="space-y-1 text-[11px] text-zinc-300 list-disc list-inside leading-relaxed">
              {advisor.redFlags.map((flag, i) => (
                <li key={i}>{flag}</li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* 6. Langkah Eksekusi Harian Spesifik */}
      <div className="rounded-xl bg-[#0C1017] border border-white/[0.06] p-3.5 space-y-2 text-xs">
        <div>
          <span className="font-bold text-white">Rekomendasi Praktis: </span>
          <span className="text-zinc-200">{advisor.waitCondition}</span>
        </div>
        <ol className="space-y-1 text-[11px] text-zinc-400 list-decimal list-inside leading-relaxed pt-1 border-t border-white/[0.05]">
          {advisor.actionPlan.map((step, i) => (
            <li key={i}>{step}</li>
          ))}
        </ol>
      </div>
    </section>
  );
};
