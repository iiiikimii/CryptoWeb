/**
 * Panel RSI Pintar (Relative Strength Index 14 — Wilder's Smoothing dari Backend Rust).
 * Mengubah warna latar dan pesan panduan secara otomatis:
 * - < 30 : Hijau ("OVERSOLD — Potensi Pantulan Naik")
 * - > 70 : Merah ("OVERBOUGHT — Rawan Turun / Waktunya Jual")
 * - 30-70: Netral ("NETRAL — Tunggu Momentum")
 */

import React from 'react';
import { Gauge } from 'lucide-react';
import type { RsiSnapshot } from '../../types/market';
import { InfoTooltip } from '../common/InfoTooltip';

interface RsiPanelProps {
  rsi: RsiSnapshot | null;
}

export const RsiPanel: React.FC<RsiPanelProps> = ({ rsi }) => {
  const value = rsi?.value ?? null;
  const zone = rsi?.zone ?? 'neutral';
  const signal = rsi?.signal ?? 'Menghitung indikator RSI(14)...';

  // Gaya warna dinamis berdasarkan zona RSI
  const theme =
    zone === 'oversold'
      ? {
          card: 'bg-emerald-950/45 border-emerald-500/45',
          badge: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
          number: 'text-emerald-400',
          pointer: 'bg-emerald-400 ring-emerald-400/30',
          tip: 'Harga sudah turun cukup dalam secara jangka pendek. Pantau konfirmasi candle hijau atau Tembok Beli sebelum masuk.',
        }
      : zone === 'overbought'
        ? {
            card: 'bg-rose-950/45 border-rose-500/45',
            badge: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
            number: 'text-rose-400',
            pointer: 'bg-rose-400 ring-rose-400/30',
            tip: 'Harga naik terlalu cepat dan rawan koreksi (ambil untung). Hindari mengejar harga (FOMO); pertimbangkan amankan profit.',
          }
        : {
            card: 'bg-[#121722] border-[#232C3F]',
            badge: 'bg-slate-800/90 text-slate-200 border-slate-700',
            number: 'text-slate-100',
            pointer: 'bg-sky-400 ring-sky-400/30',
            tip: 'Momentum masih seimbang di zona 30–70. Kombinasikan arah EMA 9/21 dan tekanan Orderbook sebelum ambil keputusan.',
          };

  const clampedPct = value !== null ? Math.min(100, Math.max(0, value)) : 50;

  return (
    <section
      className={`rounded-xl border p-4 transition-colors duration-300 ${theme.card}`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        {/* Kiri: Angka RSI Besar + Badge Sinyal */}
        <div className="flex items-center gap-4">
          <div className="flex flex-col items-center justify-center min-w-[96px] px-3 py-2 rounded-xl bg-[#0B0E14]/70 border border-white/10">
            <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold flex items-center gap-1">
              <Gauge className="w-3 h-3" />
              RSI (14)
              <InfoTooltip
                title="RSI (14)"
                description="Indikator pengukur kejenuhan harga (skala 0–100). Di bawah 30 berarti terlalu murah (jenuh jual), sedangkan di atas 70 berarti terlalu mahal dan rawan turun."
                align="left"
              />
            </span>
            <span
              className={`text-3xl font-bold font-mono num-tabular leading-tight mt-0.5 ${theme.number}`}
            >
              {value !== null ? value.toFixed(1) : '--'}
            </span>
          </div>

          <div className="space-y-1.5">
            <div
              className={`inline-flex items-center px-2.5 py-1 rounded-md text-xs font-bold border ${theme.badge}`}
            >
              {signal}
            </div>
            <p className="text-xs text-slate-300 leading-relaxed max-w-xl">
              {theme.tip}
            </p>
          </div>
        </div>

        {/* Kanan: Pengukur Visual Zona 0 - 30 - 70 - 100 */}
        <div className="w-full sm:w-64 shrink-0">
          <div className="flex justify-between text-[10px] font-mono text-slate-400 mb-1.5">
            <span className="text-emerald-400">0 (Jenuh Jual)</span>
            <span>30</span>
            <span>70</span>
            <span className="text-rose-400">100 (Jenuh Beli)</span>
          </div>

          <div className="relative h-3 rounded-full bg-[#0B0E14] border border-[#232C3F] overflow-visible">
            {/* Zona Oversold (0 - 30%) */}
            <div
              className="absolute inset-y-0 left-0 rounded-l-full bg-emerald-500/35"
              style={{ width: '30%' }}
            />
            {/* Zona Netral (30 - 70%) */}
            <div
              className="absolute inset-y-0 bg-slate-600/25"
              style={{ left: '30%', width: '40%' }}
            />
            {/* Zona Overbought (70 - 100%) */}
            <div
              className="absolute inset-y-0 right-0 rounded-r-full bg-rose-500/35"
              style={{ width: '30%' }}
            />

            {/* Garis batas 30 dan 70 */}
            <div
              className="absolute top-0 bottom-0 w-px bg-emerald-400/70"
              style={{ left: '30%' }}
            />
            <div
              className="absolute top-0 bottom-0 w-px bg-rose-400/70"
              style={{ left: '70%' }}
            />

            {/* Jarum posisi RSI saat ini */}
            {value !== null && (
              <div
                className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full ring-4 transition-all duration-300 ${theme.pointer}`}
                style={{ left: `${clampedPct}%` }}
              />
            )}
          </div>

          <div className="mt-1.5 text-[10px] text-slate-500 text-right">
            Dihitung di Rust (Wilder&apos;s Smoothing, presisi f64)
          </div>
        </div>
      </div>
    </section>
  );
};
