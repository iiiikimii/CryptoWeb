/**
 * Header utama aplikasi:
 * - Pemilih koin IDR Indodax (default SOL/IDR)
 * - Harga Rupiah live & perubahan 24 jam
 * - Indikator status koneksi "Live via Rust Engine" + waktu update WIB
 */

import React from 'react';
import { Activity, RefreshCw, TrendingDown, TrendingUp } from 'lucide-react';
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
}

export const Header: React.FC<HeaderProps> = ({
  selectedPair,
  onSelectPair,
  market,
  connectionState,
  errorMessage,
  onRefresh,
}) => {
  const activeCoin =
    SUPPORTED_COINS.find((c) => c.pair === selectedPair) ?? SUPPORTED_COINS[1];

  const change24h = market?.change24hPercent ?? 0;
  const isPositive = change24h >= 0;

  return (
    <header className="border-b border-[#232C3F] bg-[#121722]/95 backdrop-blur-md sticky top-0 z-30">
      <div className="max-w-[1600px] mx-auto px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-3">
        {/* Kiri: Brand + Dropdown Pilih Koin */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-emerald-500/20 to-sky-500/20 border border-emerald-500/40 flex items-center justify-center">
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

          <div className="h-6 w-px bg-[#232C3F] hidden sm:block" />

          {/* Dropdown Pilih Koin IDR */}
          <div className="relative">
            <label htmlFor="coin-selector" className="sr-only">
              Pilih Pasangan Koin IDR
            </label>
            <select
              id="coin-selector"
              value={selectedPair}
              onChange={(e) => onSelectPair(e.target.value)}
              className="appearance-none bg-[#181F2E] hover:bg-[#1E273B] text-slate-100 text-sm font-semibold rounded-lg border border-[#2B364D] pl-3 pr-8 py-1.5 cursor-pointer focus:outline-none focus:ring-2 focus:ring-sky-500/50 transition-colors"
            >
              {SUPPORTED_COINS.map((coin) => (
                <option key={coin.pair} value={coin.pair} className="bg-[#121722] text-slate-100">
                  {coin.symbol} — {coin.name}
                </option>
              ))}
            </select>
            <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs">
              ▼
            </span>
          </div>
        </div>

        {/* Tengah: Harga Live + Persentase 24j + High/Low/Vol */}
        <div className="flex flex-wrap items-center gap-4 sm:gap-6">
          <div className="flex items-baseline gap-2.5">
            <span className="text-xl sm:text-2xl font-bold font-mono num-tabular text-white tracking-tight">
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
                <div className="text-slate-500">Volume 24j ({activeCoin.baseAsset})</div>
                <div className="font-mono num-tabular text-slate-200 font-medium">
                  {formatCompactIdr(market.volume24hIdr)}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Kanan: Status Koneksi "Live via Rust Engine" */}
        <div className="flex items-center gap-2.5">
          <div
            title={errorMessage ?? 'Terhubung ke Serverless Rust Engine di Vercel'}
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium border ${
              connectionState === 'live'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : connectionState === 'connecting'
                  ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
            }`}
          >
            <span className="relative flex h-2 w-2">
              {connectionState === 'live' && (
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              )}
              <span
                className={`relative inline-flex rounded-full h-2 w-2 ${
                  connectionState === 'live'
                    ? 'bg-emerald-400'
                    : connectionState === 'connecting'
                      ? 'bg-amber-400'
                      : 'bg-rose-400'
                }`}
              />
            </span>
            <span>
              {connectionState === 'live'
                ? 'Live via Rust Engine'
                : connectionState === 'connecting'
                  ? 'Menghubungkan Rust Engine...'
                  : 'Gangguan Koneksi API'}
            </span>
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
    </header>
  );
};
