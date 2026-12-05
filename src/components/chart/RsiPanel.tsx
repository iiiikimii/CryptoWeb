/**
 * Panel RSI(14) Wilder's Smoothing — Dilengkapi:
 * - Angka RSI besar & status otomatis (Hijau < 30, Putih/Abu 30–70, Merah > 70)
 * - Grafik Garis RSI(14) live (skala 0–100) dengan garis batas putus-putus 70 (merah) & 30 (hijau)
 * - Keterangan warna garis yang eksplisit agar trader pemula langsung paham arti setiap warna
 */

import React, { useMemo } from 'react';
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
          lineColor: '#10B981', // Hijau (Oversold < 30)
          lineName: 'Hijau (Oversold < 30)',
        }
      : zone === 'overbought'
        ? {
            number: 'text-rose-400',
            badge: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
            pointer: 'bg-rose-400 ring-rose-400/25',
            lineColor: '#F43F5E', // Merah (Overbought > 70)
            lineName: 'Merah (Overbought > 70)',
          }
        : {
            number: 'text-zinc-100',
            badge: 'bg-[#171D28] text-zinc-300 border-[#252E3F]',
            pointer: 'bg-sky-400 ring-sky-400/25',
            lineColor: '#38BDF8', // Biru Langit (Netral 30–70)
            lineName: 'Biru Langit (Netral 30–70)',
          };

  const clampedPct = value !== null ? Math.min(100, Math.max(0, value)) : 50;

  // Bangun path SVG grafik garis RSI(14) dari 60 titik terakhir hasil Rust
  const rsiWave = useMemo(() => {
    const raw = rsi?.series ?? [];
    if (raw.length < 2) return null;
    const slice = raw.slice(-60);
    const width = 320;
    const height = 64;
    const padX = 2;
    const padY = 4;
    const innerW = width - padX * 2;
    const innerH = height - padY * 2;

    const coords = slice.map((pt, i) => {
      const x = padX + (i / (slice.length - 1)) * innerW;
      const clamped = Math.min(100, Math.max(0, pt.value));
      const y = padY + (1 - clamped / 100) * innerH;
      return { x, y };
    });

    const d = coords
      .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(' ');
    const last = coords[coords.length - 1];
    const y70 = padY + (1 - 70 / 100) * innerH;
    const y30 = padY + (1 - 30 / 100) * innerH;

    return { width, height, d, last, y70, y30 };
  }, [rsi?.series]);

  return (
    <section className="rounded-2xl border border-white/[0.06] bg-[#12161F] px-4 sm:px-5 py-4 space-y-3.5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        {/* Kiri: Angka RSI & Status */}
        <div className="flex items-center gap-4">
          <div className="min-w-[82px]">
            <div className="text-[11px] font-medium text-zinc-400 flex items-center gap-1">
              <span>RSI (14)</span>
              <InfoTooltip
                title="RSI (14) Wilder's Smoothing"
                description="Indikator pengukur kejenuhan harga (skala 0–100) yang ditampilkan terpisah di panel ini. Garis Hijau (< 30) berarti jenuh jual, Biru (30–70) netral, dan Merah (> 70) jenuh beli."
                align="left"
              />
            </div>
            <div
              className={`text-2xl sm:text-3xl font-bold font-mono num-tabular leading-tight mt-0.5 ${style.number}`}
            >
              {value !== null ? value.toFixed(1) : '--'}
            </div>
          </div>

          <div className="h-10 w-px bg-white/[0.08] hidden sm:block" />

          <div className="space-y-1">
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold border ${style.badge}`}
            >
              {signal}
            </span>
            <p className="text-[11px] text-zinc-400">
              Garis RSI saat ini: <strong className="text-zinc-200">{style.lineName}</strong>
            </p>
          </div>
        </div>

        {/* Kanan: Pengukur Skala 0–100 */}
        <div className="w-full md:w-64 shrink-0">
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

      {/* Grafik Garis RSI(14) Live (60 Candle Terakhir) */}
      {rsiWave && (
        <div className="rounded-xl bg-[#0C1017] border border-white/[0.05] px-3 py-2.5">
          <div className="flex items-center justify-between text-[10px] text-zinc-500 mb-1">
            <span>Grafik Garis RSI(14) — 60 Candle Terakhir</span>
            <span className="font-mono">Batas Atas 70 · Batas Bawah 30</span>
          </div>
          <svg
            viewBox={`0 0 ${rsiWave.width} ${rsiWave.height}`}
            className="w-full h-16 overflow-visible"
            preserveAspectRatio="none"
            aria-label="Grafik garis RSI 14"
          >
            {/* Zona Overbought (70–100) */}
            <rect
              x="0"
              y="0"
              width={rsiWave.width}
              height={rsiWave.y70}
              fill="rgba(244, 63, 94, 0.08)"
            />
            {/* Zona Oversold (0–30) */}
            <rect
              x="0"
              y={rsiWave.y30}
              width={rsiWave.width}
              height={rsiWave.height - rsiWave.y30}
              fill="rgba(16, 185, 129, 0.08)"
            />
            {/* Garis putus-putus batas 70 (Merah) */}
            <line
              x1="0"
              y1={rsiWave.y70}
              x2={rsiWave.width}
              y2={rsiWave.y70}
              stroke="rgba(244, 63, 94, 0.55)"
              strokeWidth="1"
              strokeDasharray="4 4"
            />
            {/* Garis putus-putus batas 30 (Hijau) */}
            <line
              x1="0"
              y1={rsiWave.y30}
              x2={rsiWave.width}
              y2={rsiWave.y30}
              stroke="rgba(16, 185, 129, 0.55)"
              strokeWidth="1"
              strokeDasharray="4 4"
            />
            {/* Garis utama RSI(14) */}
            <path
              d={rsiWave.d}
              fill="none"
              stroke={style.lineColor}
              strokeWidth="1.8"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            <circle cx={rsiWave.last.x} cy={rsiWave.last.y} r="2.8" fill={style.lineColor} />
          </svg>
        </div>
      )}

      {/* Legenda Warna Eksplisit: Garis RSI vs Garis EMA di Grafik Atas */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/[0.05] text-[11px] text-zinc-400">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-0.5 rounded-full bg-emerald-400" />
            <strong className="text-emerald-400">Hijau</strong> (&lt; 30 Oversold)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-0.5 rounded-full bg-sky-400" />
            <strong className="text-sky-400">Biru</strong> (30–70 Netral)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-0.5 rounded-full bg-rose-400" />
            <strong className="text-rose-400">Merah</strong> (&gt; 70 Overbought)
          </span>
        </div>
        <span className="text-[10px] text-zinc-500">
          Di dalam chart utama: garis Pink = RSI(14) · Biru = EMA 9 · Oranye = EMA 21 · Ungu = EMA 50
        </span>
      </div>
    </section>
  );
};
