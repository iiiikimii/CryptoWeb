/**
 * Panel RSI(14) Wilder's Smoothing — Desain Bersih & Presisi.
 * Menampilkan angka RSI besar, label zona jelas (Hijau < 30 / Merah > 70 / Netral),
 * dan pengukur visual skala 0–100.
 */

import React from 'react';
import type { RsiSnapshot } from '../../types/market';
import { InfoTooltip } from '../common/InfoTooltip';

interface RsiPanelProps {
  rsi: RsiSnapshot | null;
}

export const RsiPanel: React.FC<RsiPanelProps> = ({ rsi }) => {
  const value = rsi?.value ?? null;
  const zone = rsi?.zone ?? 'neutral';
  const signal = rsi?.signal ?? 'Menghitung RSI(14)...';

  const style =
    zone === 'oversold'
      ? {
          number: 'text-emerald-400',
          badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
          pointer: 'bg-emerald-400 ring-emerald-400/25',
        }
      : zone === 'overbought'
        ? {
            number: 'text-rose-400',
            badge: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
            pointer: 'bg-rose-400 ring-rose-400/25',
          }
        : {
            number: 'text-zinc-100',
            badge: 'bg-[#171D28] text-zinc-300 border-[#252E3F]',
            pointer: 'bg-zinc-200 ring-zinc-200/20',
          };

  const clampedPct = value !== null ? Math.min(100, Math.max(0, value)) : 50;

  return (
    <section className="rounded-2xl border border-white/[0.06] bg-[#12161F] px-4 sm:px-5 py-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        {/* Kiri: Angka RSI & Status */}
        <div className="flex items-center gap-4">
          <div className="min-w-[82px]">
            <div className="text-[11px] font-medium text-zinc-400 flex items-center gap-1">
              <span>RSI (14)</span>
              <InfoTooltip
                title="RSI (14)"
                description="Indikator pengukur kejenuhan harga (skala 0–100). Di bawah 30 berarti terlalu murah (jenuh jual), sedangkan di atas 70 berarti terlalu mahal dan rawan turun."
                align="left"
              />
            </div>
            <div
              className={`text-2xl sm:text-3xl font-bold font-mono num-tabular leading-tight mt-0.5 ${style.number}`}
            >
              {value !== null ? value.toFixed(1) : '--'}
            </div>
          </div>

          <div className="h-10 w-px bg-[#1E2430] hidden sm:block" />

          <div className="space-y-1">
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold border ${style.badge}`}
            >
              {signal}
            </span>
            <p className="text-xs text-zinc-500">
              Wilder&apos;s Smoothing presisi f64 · Oversold &lt; 30 · Overbought &gt; 70
            </p>
          </div>
        </div>

        {/* Kanan: Pengukur Skala 0–100 */}
        <div className="w-full sm:w-64 shrink-0">
          <div className="flex justify-between text-[10px] font-mono text-zinc-500 mb-1.5">
            <span className="text-emerald-400/90">0</span>
            <span>30</span>
            <span>70</span>
            <span className="text-rose-400/90">100</span>
          </div>

          <div className="relative h-2 rounded-full bg-[#181E2B]">
            <div
              className="absolute inset-y-0 left-0 rounded-l-full bg-emerald-500/35"
              style={{ width: '30%' }}
            />
            <div
              className="absolute inset-y-0 right-0 rounded-r-full bg-rose-500/35"
              style={{ width: '30%' }}
            />
            <div
              className="absolute top-0 bottom-0 w-px bg-zinc-600"
              style={{ left: '30%' }}
            />
            <div
              className="absolute top-0 bottom-0 w-px bg-zinc-600"
              style={{ left: '70%' }}
            />
            {value !== null && (
              <div
                className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full ring-4 transition-all duration-300 ${style.pointer}`}
                style={{ left: `${clampedPct}%` }}
              />
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
