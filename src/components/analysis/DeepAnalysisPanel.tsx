/**
 * Panel Analisis Teknikal Lengkap (7 Indikator + Skor Konfluensi + Strategi Entry Bertahap).
 * Memberikan bedah mendalam dari Rust Engine:
 * - Skor Konfluensi 0–100 (gabungan RSI, EMA 9/21/50, MACD, Bollinger Bands, VWAP, StochRSI, Orderbook & RVOL)
 * - Rencana Entry Bertahap (Entry 1 Cicil 40% + Entry 2 Pullback 60%) & Multi-Target (TP1, TP2, SL)
 * - Langkah Eksekusi Praktis Bahasa Indonesia
 * - Level Support/Resistance Pivot Klasik (S2, S1, Pivot, R1, R2) + ATR(14) + Bollinger Band Levels
 */

import React from 'react';
import { Layers, Shield, TrendingUp } from 'lucide-react';
import type { DeepAnalysis } from '../../types/market';
import { formatIdrPrice } from '../../utils/formatters';

interface DeepAnalysisPanelProps {
  analysis: DeepAnalysis | null | undefined;
  symbol: string;
}

export const DeepAnalysisPanel: React.FC<DeepAnalysisPanelProps> = ({
  analysis,
  symbol,
}) => {
  if (!analysis) {
    return (
      <section className="rounded-2xl border border-white/[0.06] bg-[#12161F] p-5 animate-pulse space-y-3">
        <div className="h-5 w-56 bg-zinc-800 rounded" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="h-24 bg-zinc-800/60 rounded-xl" />
          <div className="h-24 bg-zinc-800/60 rounded-xl" />
        </div>
      </section>
    );
  }

  const scoreColor =
    analysis.confluenceScore >= 60
      ? 'text-emerald-400'
      : analysis.confluenceScore <= 42
        ? 'text-rose-400'
        : 'text-amber-300';

  const barColor =
    analysis.confluenceScore >= 60
      ? 'bg-emerald-500'
      : analysis.confluenceScore <= 42
        ? 'bg-rose-500'
        : 'bg-amber-400';

  return (
    <section className="rounded-2xl border border-white/[0.06] bg-[#12161F] p-4 sm:p-5 space-y-5">
      {/* Header + Skor Konfluensi 7 Indikator */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-white/[0.06]">
        <div>
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-emerald-400" />
            <h2 className="text-sm sm:text-base font-bold text-white tracking-tight">
              Analisis Teknikal Mendalam ({symbol})
            </h2>
          </div>
          <p className="text-xs text-zinc-400 mt-0.5">
            Gabungan 7 indikator pro (RSI, EMA 9/21/50, MACD, Bollinger, VWAP, StochRSI, Volume)
            + Strategi Entry Bertahap
          </p>
        </div>

        <div className="flex items-center gap-3.5 shrink-0">
          <div className="text-right">
            <div className="text-[11px] text-zinc-500">Skor Konfluensi</div>
            <div className={`text-sm font-bold ${scoreColor}`}>
              {analysis.confluenceLabel}
            </div>
          </div>
          <div className="w-14 h-14 rounded-2xl bg-[#0C1017] border border-white/[0.08] flex flex-col items-center justify-center">
            <span className={`text-xl font-extrabold font-mono num-tabular ${scoreColor}`}>
              {analysis.confluenceScore}
            </span>
            <span className="text-[9px] text-zinc-500 -mt-0.5">/100</span>
          </div>
        </div>
      </div>

      {/* Meter Konfluensi Visual */}
      <div className="space-y-1.5">
        <div className="h-2 w-full rounded-full bg-[#0C1017] overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-500 ${barColor}`}
            style={{ width: `${analysis.confluenceScore}%` }}
          />
        </div>
        <div className="flex justify-between text-[10px] text-zinc-500">
          <span>Bearish Kuat (0)</span>
          <span>Netral (50)</span>
          <span>Bullish Kuat (100)</span>
        </div>
      </div>

      {/* Bagian 1: Strategi Entry Bertahap (Scaling-In) + Multi-Target TP1 / TP2 / SL */}
      <div className="rounded-xl bg-[#0C1017] border border-white/[0.06] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-white">
            <TrendingUp className="w-4 h-4 text-emerald-400" />
            Rencana Entry Bertahap &amp; Target Real-Time
          </div>
          <span className="text-[11px] font-mono num-tabular text-zinc-400">
            ATR(14): {formatIdrPrice(analysis.atrValue)} ({analysis.atrPct.toFixed(2).replace('.', ',')}%) · R:R 1:{analysis.riskReward.toFixed(1)}
          </span>
        </div>

        {/* Zona Entry 1 & Entry 2 */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {analysis.entryZones.map((zone) => (
            <div
              key={zone.label}
              className="rounded-xl bg-[#12161F] border border-white/[0.06] p-3.5 flex flex-col justify-between gap-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-zinc-200">{zone.label}</span>
                <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-300">
                  Alokasi {zone.allocationPct}% Modal
                </span>
              </div>
              <div className="text-base font-bold font-mono num-tabular text-white">
                {formatIdrPrice(zone.price)}
              </div>
              <p className="text-[11px] text-zinc-400 leading-relaxed">{zone.note}</p>
            </div>
          ))}
        </div>

        {/* TP1, TP2, dan Stop Loss */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs font-mono num-tabular">
          <div className="rounded-xl bg-[#12161F] border border-emerald-500/20 p-3">
            <div className="text-[11px] font-sans text-emerald-400 font-semibold">
              TP 1 — Jual 50% Posisi
            </div>
            <div className="text-sm font-bold text-white mt-0.5">
              {formatIdrPrice(analysis.tp1Price)}
            </div>
            <div className="text-[11px] text-emerald-400">
              +{analysis.tp1Pct.toFixed(1).replace('.', ',')}% (kunci profit &amp; geser SL ke BEP)
            </div>
          </div>

          <div className="rounded-xl bg-[#12161F] border border-emerald-500/30 p-3">
            <div className="text-[11px] font-sans text-emerald-300 font-semibold">
              TP 2 — Target Lanjutan 50%
            </div>
            <div className="text-sm font-bold text-white mt-0.5">
              {formatIdrPrice(analysis.tp2Price)}
            </div>
            <div className="text-[11px] text-emerald-300">
              +{analysis.tp2Pct.toFixed(1).replace('.', ',')}% (ekspansi tren / Resistance atas)
            </div>
          </div>

          <div className="rounded-xl bg-[#12161F] border border-rose-500/25 p-3">
            <div className="text-[11px] font-sans text-rose-400 font-semibold">
              Stop Loss Ketat (Batas Rugi)
            </div>
            <div className="text-sm font-bold text-white mt-0.5">
              {formatIdrPrice(analysis.slPrice)}
            </div>
            <div className="text-[11px] text-rose-400">
              -{analysis.slPct.toFixed(1).replace('.', ',')}% (berbasis volatilitas ATR 14)
            </div>
          </div>
        </div>

        {/* Panduan Langkah Eksekusi */}
        <div className="pt-2 border-t border-white/[0.05] space-y-1.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            Langkah Eksekusi Disarankan
          </div>
          <ol className="space-y-1.5 text-xs text-zinc-300 list-decimal list-inside leading-relaxed">
            {analysis.strategySteps.map((step, i) => (
              <li key={i}>{step}</li>
            ))}
          </ol>
        </div>
      </div>

      {/* Bagian 2: Bedah 7 Indikator Teknikal */}
      <div className="space-y-2.5">
        <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
          Rincian 7 Indikator Teknikal Live
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
          {analysis.checks.map((chk) => {
            const badgeStyle =
              chk.bias === 'bullish'
                ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/25'
                : chk.bias === 'bearish'
                  ? 'bg-rose-500/15 text-rose-400 border-rose-500/25'
                  : 'bg-white/[0.05] text-zinc-300 border-white/[0.08]';

            const biasLabel =
              chk.bias === 'bullish'
                ? 'Bullish'
                : chk.bias === 'bearish'
                  ? 'Bearish'
                  : 'Netral';

            return (
              <div
                key={chk.name}
                className="rounded-xl bg-[#0C1017] border border-white/[0.05] p-3 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white">{chk.name}</span>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${badgeStyle}`}
                  >
                    {biasLabel}
                  </span>
                </div>
                <div className="text-xs font-mono num-tabular font-semibold text-zinc-200">
                  {chk.valueText}
                </div>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  {chk.explanation}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Bagian 3: Peta Support & Resistance (Pivot Points + Bollinger + VWAP + EMA 50) */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-zinc-400">
          <Shield className="w-3.5 h-3.5 text-zinc-400" />
          Peta Level Penting (Pivot Classic &amp; Band)
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs font-mono num-tabular">
          <div className="rounded-xl bg-[#0C1017] border border-emerald-500/20 p-2.5 text-center">
            <div className="text-[10px] font-sans text-emerald-400">Support 2 (S2)</div>
            <div className="font-bold text-white mt-0.5">
              {formatIdrPrice(analysis.pivots.s2, false)}
            </div>
          </div>
          <div className="rounded-xl bg-[#0C1017] border border-emerald-500/25 p-2.5 text-center">
            <div className="text-[10px] font-sans text-emerald-300">Support 1 (S1)</div>
            <div className="font-bold text-white mt-0.5">
              {formatIdrPrice(analysis.pivots.s1, false)}
            </div>
          </div>
          <div className="rounded-xl bg-[#0C1017] border border-white/[0.1] p-2.5 text-center">
            <div className="text-[10px] font-sans text-zinc-400">Pivot Tengah</div>
            <div className="font-bold text-zinc-100 mt-0.5">
              {formatIdrPrice(analysis.pivots.pivot, false)}
            </div>
          </div>
          <div className="rounded-xl bg-[#0C1017] border border-rose-500/25 p-2.5 text-center">
            <div className="text-[10px] font-sans text-rose-300">Resistance 1 (R1)</div>
            <div className="font-bold text-white mt-0.5">
              {formatIdrPrice(analysis.pivots.r1, false)}
            </div>
          </div>
          <div className="rounded-xl bg-[#0C1017] border border-rose-500/20 p-2.5 text-center col-span-2 sm:col-span-1">
            <div className="text-[10px] font-sans text-rose-400">Resistance 2 (R2)</div>
            <div className="font-bold text-white mt-0.5">
              {formatIdrPrice(analysis.pivots.r2, false)}
            </div>
          </div>
        </div>

        {/* Ringkasan Bollinger & VWAP & EMA 50 */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[11px] font-mono num-tabular text-zinc-400 pt-1">
          {analysis.ema50Value !== null && (
            <span>
              EMA 50: <strong className="text-zinc-200">{formatIdrPrice(analysis.ema50Value)}</strong>
            </span>
          )}
          {analysis.vwap && (
            <span>
              VWAP: <strong className="text-zinc-200">{formatIdrPrice(analysis.vwap.value)}</strong>
            </span>
          )}
          {analysis.bollinger && (
            <span>
              BB Lower / Upper:{' '}
              <strong className="text-zinc-200">
                {formatIdrPrice(analysis.bollinger.lower, false)} –{' '}
                {formatIdrPrice(analysis.bollinger.upper, false)}
              </strong>
            </span>
          )}
        </div>
      </div>
    </section>
  );
};
