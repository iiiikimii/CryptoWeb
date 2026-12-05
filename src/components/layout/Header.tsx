/**
 * Header utama aplikasi:
 * - Pemilih koin IDR Indodax (default SOL/IDR)
 * - Harga Rupiah live & perubahan 24 jam
 * - Tombol "Panduan Pemula" untuk membuka panduan langkah 1-2-3 di dalam aplikasi
 * - Indikator status koneksi "Live via Rust Engine" / "Menyambungkan ulang..." + waktu update WIB
 */

import React from 'react';
import {
  Activity,
  BookOpen,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type { ConnectionState } from '../../hooks/useMarketData';
import { SUPPORTED_COINS, type MarketResponse } from '../../types/market';
import {
  formatCompactIdr,
  formatIdrPrice,
  formatPercent,
  formatWibTime,
} from '../../utils/formatters';

interface HeaderProps {
  selectedPair: string;
  onSelectPair: (pair: string) => void;
  market: MarketResponse | null;
  connectionState: ConnectionState;
  errorMessage: string | null;
  onRefresh: () => void;
  onOpenGuide: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  selectedPair,
  onSelectPair,
  market,
  connectionState,
  errorMessage,
  onRefresh,
  onOpenGuide,
}) => {
  const activeCoin =
    SUPPORTED_COINS.find((c) => c.pair === selectedPair) ?? SUPPORTED_COINS[1];

  const change24h = market?.change24hPercent ?? 0;
  const isPositive = change24h >= 0;

  const statusConfig =
    connectionState === 'live'
      ? {
          wrap: 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300',
          dot: 'bg-emerald-400',
          ping: true,
          label: 'Live via Rust Engine',
        }
      : connectionState === 'reconnecting'
        ? {
            wrap: 'bg-amber-500/10 border-amber-500/35 text-amber-300',
            dot: 'bg-amber-400',
            ping: true,
            label: 'Menyambungkan ulang...',
          }
        : connectionState === 'connecting'
          ? {
              wrap: 'bg-sky-500/10 border-sky-500/30 text-sky-300',
              dot: 'bg-sky-400',
              ping: false,
              label: 'Menghubungkan Rust Engine...',
            }
          : {
              wrap: 'bg-rose-500/10 border-rose-500/30 text-rose-300',
              dot: 'bg-rose-400',
              ping: false,
              label: 'Gangguan Koneksi API',
            };

  return (
    <header className="border-b border-[#232C3F] bg-[#121722]/95 backdrop-blur-md sticky top-0 z-30">
      <div className="max-w-[1600px] mx-auto px-3 sm:px-5 py-2.5 flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        {/* Baris 1 (Mobile) / Kiri (Desktop): Brand + Dropdown Koin + Panduan Pemula (mobile) */}
        <div className="flex flex-wrap items-center justify-between lg:justify-start gap-2.5 sm:gap-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-emerald-500/20 to-sky-500/20 border border-emerald-500/40 flex items-center justify-center shrink-0">
              <Activity className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="leading-tight">
              <h1 className="text-sm sm:text-base font-bold tracking-tight text-slate-100">
                Crypto Scalping Dashboard
              </h1>
              <p className="text-[11px] text-slate-400">
                Pasar IDR Indodax • Real-Time
              </p>
            </div>
          </div>

          <div className="h-6 w-px bg-[#232C3F] hidden lg:block" />

          {/* Dropdown Pilih Koin IDR */}
          <div className="relative flex-1 sm:flex-none min-w-[175px]">
            <label htmlFor="coin-selector" className="sr-only">
              Pilih Pasangan Koin IDR
            </label>
            <select
              id="coin-selector"
              value={selectedPair}
              onChange={(e) => onSelectPair(e.target.value)}
              className="w-full appearance-none bg-[#181F2E] hover:bg-[#1E273B] text-slate-100 text-xs sm:text-sm font-semibold rounded-lg border border-[#2B364D] pl-3 pr-8 py-2 sm:py-1.5 cursor-pointer focus:outline-none focus:ring-2 focus:ring-sky-500/50 transition-colors"
            >
              {SUPPORTED_COINS.map((coin) => (
                <option
                  key={coin.pair}
                  value={coin.pair}
                  className="bg-[#121722] text-slate-100"
                >
                  {coin.symbol} — {coin.name}
                </option>
              ))}
            </select>
            <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs">
              ▼
            </span>
          </div>
        </div>

        {/* Baris 2 (Mobile) / Tengah (Desktop): Harga Live + Persentase 24j + High/Low/Vol */}
        <div className="flex flex-wrap items-center justify-between lg:justify-center gap-3 sm:gap-5">
          <div className="flex items-baseline gap-2.5">
            <span className="text-lg sm:text-2xl font-bold font-mono num-tabular text-white tracking-tight">
              {market ? formatIdrPrice(market.lastPrice) : 'Memuat...'}
            </span>
            {market && (
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold font-mono num-tabular ${
                  isPositive
                    ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                    : 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                }`}
              >
                {isPositive ? (
                  <TrendingUp className="w-3.5 h-3.5" />
                ) : (
                  <TrendingDown className="w-3.5 h-3.5" />
                )}
                {formatPercent(change24h)} (24j)
              </span>
            )}
          </div>

          {market && (
            <div className="hidden xl:flex items-center gap-4 text-xs border-l border-[#232C3F] pl-4">
              <div>
                <div className="text-slate-500">Tertinggi 24j</div>
                <div className="font-mono num-tabular text-slate-200 font-medium">
                  {formatIdrPrice(market.high24h)}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Terendah 24j</div>
                <div className="font-mono num-tabular text-slate-200 font-medium">
                  {formatIdrPrice(market.low24h)}
                </div>
              </div>
              <div>
                <div className="text-slate-500">
                  Volume 24j ({activeCoin.baseAsset})
                </div>
                <div className="font-mono num-tabular text-slate-200 font-medium">
                  {formatCompactIdr(market.volume24hIdr)}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Baris 3 (Mobile) / Kanan (Desktop): Tombol Panduan Pemula + Status Rust Engine + Jam WIB */}
        <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2">
          <button
            type="button"
            onClick={onOpenGuide}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/35 transition-colors cursor-pointer"
          >
            <BookOpen className="w-3.5 h-3.5" />
            Panduan Pemula
          </button>

          <div className="flex items-center gap-2">
            <div
              title={
                errorMessage ?? 'Terhubung ke Serverless Rust Engine di Vercel'
              }
              className={`inline-flex items-center gap-2 px-2.5 sm:px-3 py-1.5 rounded-full text-[11px] sm:text-xs font-medium border ${statusConfig.wrap}`}
            >
              <span className="relative flex h-2 w-2 shrink-0">
                {statusConfig.ping && (
                  <span
                    className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${statusConfig.dot}`}
                  />
                )}
                <span
                  className={`relative inline-flex rounded-full h-2 w-2 ${statusConfig.dot}`}
                />
              </span>
              <span>{statusConfig.label}</span>
            </div>

            <div className="hidden sm:flex items-center gap-1.5 text-[11px] font-mono num-tabular text-slate-400 bg-[#181F2E] border border-[#232C3F] rounded-lg px-2.5 py-1.5">
              <span>WIB {formatWibTime(market?.updatedAt ?? null)}</span>
              <button
                type="button"
                onClick={onRefresh}
                title="Muat ulang data sekarang"
                className="text-slate-400 hover:text-white transition-colors ml-1"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
};
