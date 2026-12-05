/**
 * Halaman / Tab "Semua Koin Indodax" (400+ Pasar IDR).
 * Setiap baris koin menampilkan:
 * - Tombol Bintang Favorit (langsung tampil di halaman awal)
 * - Token Avatar + Simbol + Nama
 * - Harga Live Rupiah & Perubahan 24j
 * - Mini Grafik Tren (Sparkline SVG) untuk setiap koin
 * - Volume 24j & Spread %
 * Klik baris mana saja untuk langsung membuka Grafik Candlestick lengkap.
 */

import React, { useMemo, useState } from 'react';
import { ArrowUpRight, Search, Star, X } from 'lucide-react';
import type { ScreenerCoin } from '../../types/market';
import {
  formatCompactIdr,
  formatIdrPrice,
  formatPercent,
} from '../../utils/formatters';
import { Sparkline } from '../common/Sparkline';
import { TokenAvatar } from '../common/TokenAvatar';

interface CoinRadarProps {
  coins: ScreenerCoin[];
  selectedPair: string;
  favorites: string[];
  isFavorite: (pair: string) => boolean;
  onSelectPair: (pair: string) => void;
  onToggleFavorite: (pair: string) => void;
  isLoading: boolean;
}

type FilterTab = 'all' | 'favorites' | 'gainers' | 'losers' | 'volume';

const PAGE_SIZE = 30;

export const CoinRadar: React.FC<CoinRadarProps> = ({
  coins,
  selectedPair,
  favorites,
  isFavorite,
  onSelectPair,
  onToggleFavorite,
  isLoading,
}) => {
  const [activeTab, setActiveTab] = useState<FilterTab>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [visibleCount, setVisibleCount] = useState<number>(PAGE_SIZE);

  const filteredCoins = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = coins;

    if (activeTab === 'favorites') {
      list = list.filter((c) => isFavorite(c.pair));
    } else if (activeTab === 'gainers') {
      list = [...list]
        .filter((c) => c.volume24hIdr >= 50_000_000)
        .sort((a, b) => b.change24hPercent - a.change24hPercent);
    } else if (activeTab === 'losers') {
      list = [...list]
        .filter((c) => c.volume24hIdr >= 50_000_000)
        .sort((a, b) => a.change24hPercent - b.change24hPercent);
    } else if (activeTab === 'volume') {
      list = [...list].sort((a, b) => b.volume24hIdr - a.volume24hIdr);
    }

    if (q) {
      list = list.filter(
        (c) =>
          c.baseAsset.toLowerCase().includes(q) ||
          c.name.toLowerCase().includes(q) ||
          c.symbol.toLowerCase().includes(q)
      );
    }

    return list;
  }, [coins, activeTab, searchQuery, isFavorite]);

  const displayedCoins = filteredCoins.slice(0, visibleCount);
  const remainingCount = Math.max(0, filteredCoins.length - displayedCoins.length);

  const tabs: { id: FilterTab; label: string }[] = [
    { id: 'all', label: `Semua Koin (${coins.length})` },
    { id: 'favorites', label: `Favorit (${favorites.length})` },
    { id: 'gainers', label: 'Top Gainers' },
    { id: 'losers', label: 'Top Losers' },
    { id: 'volume', label: 'Volume Tertinggi' },
  ];

  return (
    <section
      id="market-explorer"
      className="rounded-2xl border border-white/[0.06] bg-[#12161F] overflow-hidden"
    >
      {/* Baris Filter & Pencarian */}
      <div className="p-4 sm:p-5 border-b border-white/[0.06] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setVisibleCount(PAGE_SIZE);
                }}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-white text-zinc-950'
                    : 'bg-white/[0.04] text-zinc-400 hover:text-white hover:bg-white/[0.08]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="relative w-full lg:w-80">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setVisibleCount(PAGE_SIZE);
            }}
            placeholder="Cari koin Indodax (BTC, PEPE, TON, HYPE...)"
            className="w-full rounded-full border border-white/[0.08] bg-[#0C1017] focus:border-emerald-500/50 pl-10 pr-9 py-2 text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Tabel Seluruh Koin + Grafik Mini di Setiap Baris */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-white/[0.06] bg-[#0E121A] text-[11px] uppercase tracking-wider text-zinc-500">
              <th className="py-3 pl-4 pr-1 w-10" aria-label="Favorit" />
              <th className="py-3 px-2 sm:px-3 font-semibold">Koin</th>
              <th className="py-3 px-3 font-semibold text-right">Harga Live</th>
              <th className="py-3 px-3 font-semibold text-right">24 Jam</th>
              <th className="py-3 px-3 font-semibold text-center">Grafik Tren</th>
              <th className="py-3 px-3 font-semibold text-right hidden md:table-cell">
                Volume 24j
              </th>
              <th className="py-3 px-3 font-semibold text-right hidden lg:table-cell">
                Spread
              </th>
              <th className="py-3 pr-4 pl-2 font-semibold text-right hidden sm:table-cell">
                Aksi
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-white/[0.04] text-xs sm:text-sm">
            {isLoading && coins.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-12 text-center text-zinc-500 text-sm">
                  Memuat seluruh koin IDR dari Indodax...
                </td>
              </tr>
            ) : displayedCoins.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-12 text-center text-zinc-500 text-sm">
                  {activeTab === 'favorites'
                    ? 'Belum ada koin favorit. Klik ikon bintang pada koin yang Anda sukai.'
                    : `Tidak ditemukan koin yang cocok dengan "${searchQuery}".`}
                </td>
              </tr>
            ) : (
              displayedCoins.map((coin) => {
                const isSelected = coin.pair === selectedPair;
                const starred = isFavorite(coin.pair);
                const isUp = coin.change24hPercent >= 0;

                return (
                  <tr
                    key={coin.pair}
                    onClick={() => onSelectPair(coin.pair)}
                    className={`group cursor-pointer transition-colors ${
                      isSelected ? 'bg-emerald-500/[0.07]' : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    <td
                      className="py-3 pl-4 pr-1"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleFavorite(coin.pair);
                      }}
                    >
                      <button
                        type="button"
                        title={
                          starred
                            ? `Hapus ${coin.symbol} dari Favorit`
                            : `Simpan ${coin.symbol} ke Favorit`
                        }
                        className="p-1.5 rounded-lg hover:bg-white/[0.06] transition-colors"
                      >
                        <Star
                          className={`w-4 h-4 ${
                            starred
                              ? 'text-amber-400 fill-amber-400'
                              : 'text-zinc-600 hover:text-zinc-300'
                          }`}
                        />
                      </button>
                    </td>

                    <td className="py-3 px-2 sm:px-3">
                      <div className="flex items-center gap-3">
                        <TokenAvatar symbol={coin.baseAsset} size="sm" />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-white">{coin.baseAsset}</span>
                            <span className="text-[11px] text-zinc-500">/IDR</span>
                            {isSelected && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 font-semibold">
                                Aktif
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-zinc-500 truncate max-w-[130px] sm:max-w-[190px]">
                            {coin.name}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="py-3 px-3 text-right font-mono num-tabular font-semibold text-white whitespace-nowrap">
                      {formatIdrPrice(coin.lastPrice)}
                    </td>

                    <td className="py-3 px-3 text-right font-mono num-tabular whitespace-nowrap">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full font-semibold text-xs ${
                          isUp
                            ? 'bg-emerald-500/12 text-emerald-400'
                            : 'bg-rose-500/12 text-rose-400'
                        }`}
                      >
                        {formatPercent(coin.change24hPercent)}
                      </span>
                    </td>

                    {/* Mini Grafik Setiap Koin */}
                    <td className="py-3 px-3">
                      <div className="flex justify-center">
                        <Sparkline
                          data={coin.sparkline}
                          isPositive={isUp}
                          width={96}
                          height={28}
                        />
                      </div>
                    </td>

                    <td className="py-3 px-3 text-right font-mono num-tabular text-zinc-300 hidden md:table-cell whitespace-nowrap">
                      {formatCompactIdr(coin.volume24hIdr)}
                    </td>

                    <td className="py-3 px-3 text-right font-mono num-tabular text-zinc-400 hidden lg:table-cell whitespace-nowrap">
                      {typeof coin.spreadPct === 'number'
                        ? `${coin.spreadPct.toFixed(2).replace('.', ',')}%`
                        : '-'}
                    </td>

                    <td className="py-3 pr-4 pl-2 text-right hidden sm:table-cell">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.04] group-hover:bg-emerald-500/15 text-zinc-300 group-hover:text-emerald-300 text-xs font-medium transition-colors">
                        Chart
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </span>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Paginasi Ringan */}
      {remainingCount > 0 && (
        <div className="px-5 py-3.5 border-t border-white/[0.06] flex items-center justify-between text-xs bg-[#0E121A]">
          <span className="text-zinc-500">
            Menampilkan {displayedCoins.length} dari {filteredCoins.length} koin IDR Indodax
          </span>
          <button
            type="button"
            onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
            className="px-4 py-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-white font-semibold transition-colors"
          >
            Muat {Math.min(PAGE_SIZE, remainingCount)} koin berikutnya
          </button>
        </div>
      )}
    </section>
  );
};
