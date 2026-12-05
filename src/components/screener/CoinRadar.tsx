/**
 * Panel Bawah — Radar Koin Aktif:
 * Tabel ringkas 12 koin IDR paling likuid di Indodax dari `/api/screener`.
 * Klik baris mana saja untuk langsung mengganti koin yang sedang dianalisis di grafik utama.
 */

import React from 'react';
import { Radar } from 'lucide-react';
import type { ScreenerCoin } from '../../types/market';
import {
  formatCompactIdr,
  formatIdrPrice,
  formatPercent,
} from '../../utils/formatters';

interface CoinRadarProps {
  coins: ScreenerCoin[];
  selectedPair: string;
  onSelectPair: (pair: string) => void;
  isLoading: boolean;
}

export const CoinRadar: React.FC<CoinRadarProps> = ({
  coins,
  selectedPair,
  onSelectPair,
  isLoading,
}) => {
  return (
    <section className="rounded-xl border border-[#232C3F] bg-[#121722] overflow-hidden">
      <div className="px-4 py-3 border-b border-[#232C3F] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Radar className="w-4 h-4 text-emerald-400" />
          <h2 className="text-sm font-bold text-white">
            Radar Koin Aktif (12 Koin IDR Likuid Indodax)
          </h2>
        </div>
        <span className="text-[11px] text-slate-400">
          Klik baris koin untuk langsung berpindah grafik & analisis
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[#232C3F] bg-[#0F141F] text-[11px] uppercase tracking-wider text-slate-400">
              <th className="py-2.5 px-3 sm:px-4 font-semibold">Koin</th>
              <th className="py-2.5 px-3 sm:px-4 font-semibold text-right">Harga Live</th>
              <th className="py-2.5 px-3 sm:px-4 font-semibold text-right">24j</th>
              <th className="py-2.5 px-3 sm:px-4 font-semibold text-right hidden sm:table-cell">
                Volume 24j (IDR)
              </th>
              <th className="py-2.5 px-4 font-semibold text-right hidden md:table-cell">
                Terendah 24j
              </th>
              <th className="py-2.5 px-4 font-semibold text-right hidden md:table-cell">
                Tertinggi 24j
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-[#1C2436] text-xs sm:text-sm">
            {isLoading && coins.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-8 text-center text-slate-400">
                  Memuat daftar 12 koin likuid dari Indodax...
                </td>
              </tr>
            ) : coins.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-8 text-center text-slate-400">
                  Belum ada data screener. Pastikan endpoint <code>/api/screener</code> aktif.
                </td>
              </tr>
            ) : (
              coins.map((coin) => {
                const isSelected = coin.pair === selectedPair;
                const isUp = coin.change24hPercent >= 0;

                return (
                  <tr
                    key={coin.pair}
                    onClick={() => onSelectPair(coin.pair)}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-sky-500/12 hover:bg-sky-500/15'
                        : 'hover:bg-[#181F2E]'
                    }`}
                  >
                    <td className="py-2.5 px-3 sm:px-4">
                      <div className="flex items-center gap-2">
                        <span
                          className={`w-1.5 h-6 rounded-full ${
                            isSelected ? 'bg-sky-400' : 'bg-transparent'
                          }`}
                        />
                        <div>
                          <div className="flex items-center gap-1.5 sm:gap-2">
                            <span className="font-bold text-white">
                              {coin.symbol}
                            </span>
                            {isSelected && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 border border-sky-500/30 font-semibold">
                                Aktif
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {coin.name}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="py-2.5 px-3 sm:px-4 text-right font-mono num-tabular font-semibold text-slate-100 whitespace-nowrap">
                      {formatIdrPrice(coin.lastPrice)}
                    </td>

                    <td className="py-2.5 px-3 sm:px-4 text-right font-mono num-tabular whitespace-nowrap">
                      <span
                        className={`inline-block px-2 py-0.5 rounded font-semibold text-xs ${
                          isUp
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : 'bg-rose-500/15 text-rose-400'
                        }`}
                      >
                        {formatPercent(coin.change24hPercent)}
                      </span>
                    </td>

                    <td className="py-2.5 px-3 sm:px-4 text-right font-mono num-tabular text-slate-300 hidden sm:table-cell whitespace-nowrap">
                      {formatCompactIdr(coin.volume24hIdr)}
                    </td>

                    <td className="py-2.5 px-4 text-right font-mono num-tabular text-slate-400 hidden md:table-cell">
                      {formatIdrPrice(coin.low24h)}
                    </td>

                    <td className="py-2.5 px-4 text-right font-mono num-tabular text-slate-400 hidden md:table-cell">
                      {formatIdrPrice(coin.high24h)}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
};
