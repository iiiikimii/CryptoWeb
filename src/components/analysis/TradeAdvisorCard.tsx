/**
 * Konsultan Analisis Grafik & Berita Anti-Minus (6-Gate Decision Engine).
 * Menggabungkan Multi-Timeframe 15m, Pola Candlestick, Tren BTC & Breadth Indodax,
 * Biaya Nyata (Spread + Fee 0,51%), Orderbook, dan Berita Resmi Indodax
 * untuk secara jujur melindungi trader dari entry yang berpotensi minus.
 */

import React from 'react';
import {
  AlertOctagon,
  CheckCircle2,
  Clock,
  Newspaper,
  ShieldAlert,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type { TradeAdvisor } from '../../types/market';
import { formatPercent } from '../../utils/formatters';

interface TradeAdvisorCardProps {
  advisor: TradeAdvisor | null | undefined;
  symbol: string;
  onOpenNewsTab: () => void;
}

export const TradeAdvisorCard: React.FC<TradeAdvisorCardProps> = ({
  advisor,
  symbol,
  onOpenNewsTab,
}) => {
  if (!advisor) {
    return (
      <section className="rounded-2xl border border-white/[0.06] bg-[#12161F] p-5 animate-pulse space-y-3">
        <div className="h-5 w-64 bg-zinc-800 rounded" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="h-16 bg-zinc-800/60 rounded-xl" />
          <div className="h-16 bg-zinc-800/60 rounded-xl" />
          <div className="h-16 bg-zinc-800/60 rounded-xl" />
          <div className="h-16 bg-zinc-800/60 rounded-xl" />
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
            border: 'border-rose-500/40',
            accent: 'border-l-rose-500',
            badge: 'bg-rose-500 text-white',
            score: 'text-rose-400',
            Icon: AlertOctagon,
          }
        : {
            border: 'border-amber-400/35',
            accent: 'border-l-amber-400',
            badge: 'bg-amber-400 text-zinc-950',
            score: 'text-amber-300',
            Icon: Clock,
          };

  const VerdictIcon = theme.Icon;

  const biasTextClass = (bias: string) =>
    bias === 'bullish'
      ? 'text-emerald-400'
      : bias === 'bearish'
        ? 'text-rose-400'
        : 'text-zinc-300';

  return (
    <section
      className={`rounded-2xl border ${theme.border} border-l-4 ${theme.accent} bg-[#12161F] p-4 sm:p-5 space-y-4`}
    >
      {/* 1. Header Keputusan Tegas + Skor Keamanan Setup */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#0C1017] border border-white/[0.08] flex items-center justify-center shrink-0">
            <VerdictIcon className={`w-5 h-5 ${theme.score}`} />
          </div>
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Filter Anti-Minus (Grafik 15m + Candle + BTC + Biaya + Berita Indodax) · {symbol}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <span
                className={`px-3 py-1 rounded-lg text-xs sm:text-sm font-extrabold tracking-wide ${theme.badge}`}
              >
                {advisor.actionLabel}
              </span>
              <span className="text-xs font-medium text-zinc-300 bg-[#0C1017] border border-white/[0.06] px-2.5 py-1 rounded-lg">
                Tipe Order: <strong className="text-white">{advisor.orderType}</strong>
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0 self-end sm:self-center">
          <div className="text-right">
            <div className="text-[10px] uppercase tracking-wider text-zinc-500">
              Skor Keamanan
            </div>
            <div className={`text-xl font-extrabold font-mono num-tabular ${theme.score}`}>
              {advisor.safetyScore}
              <span className="text-xs text-zinc-500 font-normal">/100</span>
            </div>
          </div>
        </div>
      </div>

      {/* 2. 4 Pilar Diagnostik Real-Time */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5 text-xs">
        {/* Pilar 1: Tren Besar 15m */}
        <div className="rounded-xl bg-[#0C1017] border border-white/[0.05] p-3 space-y-1">
          <div className="text-[10px] uppercase tracking-wider text-zinc-500 flex items-center justify-between">
            <span>Tren Besar 15m</span>
            {advisor.mtfTrend15m === 'bullish' ? (
              <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
            ) : advisor.mtfTrend15m === 'bearish' ? (
              <TrendingDown className="w-3.5 h-3.5 text-rose-400" />
            ) : null}
          </div>
          <div className={`font-bold ${biasTextClass(advisor.mtfTrend15m)}`}>
            {advisor.mtfTrend15m === 'bullish'
              ? 'Searah Naik'
              : advisor.mtfTrend15m === 'bearish'
                ? 'Sedang Turun'
                : 'Sideways / Transisi'}
          </div>
          <div className="text-[11px] text-zinc-400 leading-snug">{advisor.mtfSummary}</div>
        </div>

        {/* Pilar 2: Pola Candle */}
        <div className="rounded-xl bg-[#0C1017] border border-white/[0.05] p-3 space-y-1">
          <div className="text-[10px] uppercase tracking-wider text-zinc-500">
            Pola Price Action
          </div>
          <div className={`font-bold ${biasTextClass(advisor.candlePatternBias)}`}>
            {advisor.candlePatternBias === 'bullish'
              ? 'Konfirmasi Beli'
              : advisor.candlePatternBias === 'bearish'
                ? 'Sinyal Bahaya'
                : 'Belum Ada Pola'}
          </div>
          <div className="text-[11px] text-zinc-400 leading-snug">
            {advisor.candlePattern}
          </div>
        </div>

        {/* Pilar 3: BTC & Biaya Nyata Indodax */}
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

        {/* Pilar 4: Berita Resmi Indodax */}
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
                : 'Netral / Tidak Ada'}
          </div>
          <div className="text-[11px] text-zinc-400 line-clamp-2 leading-snug">
            {advisor.newsHeadline ?? advisor.newsNote}
          </div>
        </div>
      </div>

      {/* 3. Red Flags (Kenapa Berisiko Minus) vs Green Flags (Faktor Pendukung) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        {/* Red Flags */}
        <div className="rounded-xl bg-[#0C1017] border border-rose-500/20 p-3.5 space-y-2">
          <div className="font-bold text-rose-400 flex items-center gap-1.5">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            Peringatan Risiko / Penyebab Minus ({advisor.redFlags.length})
          </div>
          {advisor.redFlags.length === 0 ? (
            <p className="text-[11px] text-emerald-400/90">
              Tidak ada red flag berat terdeteksi saat ini.
            </p>
          ) : (
            <ul className="space-y-1.5 text-[11px] text-zinc-300 list-disc list-inside leading-relaxed">
              {advisor.redFlags.map((flag, i) => (
                <li key={i}>{flag}</li>
              ))}
            </ul>
          )}
        </div>

        {/* Green Flags */}
        <div className="rounded-xl bg-[#0C1017] border border-emerald-500/20 p-3.5 space-y-2">
          <div className="font-bold text-emerald-400 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            Faktor Pendukung Terkonfirmasi ({advisor.greenFlags.length})
          </div>
          {advisor.greenFlags.length === 0 ? (
            <p className="text-[11px] text-zinc-500">
              Belum ada faktor pendukung kuat — jangan paksakan transaksi.
            </p>
          ) : (
            <ul className="space-y-1.5 text-[11px] text-zinc-300 list-disc list-inside leading-relaxed">
              {advisor.greenFlags.map((flag, i) => (
                <li key={i}>{flag}</li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* 4. Syarat Tunggu Spesifik & Langkah Konkret */}
      <div className="rounded-xl bg-[#0C1017] border border-white/[0.06] p-3.5 space-y-2.5 text-xs">
        <div>
          <span className="font-bold text-white">Saran Spesifik Sekarang: </span>
          <span className="text-zinc-300">{advisor.waitCondition}</span>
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
