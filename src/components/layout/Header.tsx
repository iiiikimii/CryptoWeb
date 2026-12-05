/**
 * Top Navigation Bar yang bersih, lega, dan modern.
 * Dilengkapi Search Bar utama di tengah untuk mencari seluruh 400+ koin Indodax
 * secara instan (dengan mini grafik + tombol bintang Favorit langsung di hasil pencarian).
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, RefreshCw, Search, Star, X } from 'lucide-react';
import type { ConnectionState } from '../../hooks/useMarketData';
import { SUPPORTED_COINS, type ScreenerCoin } from '../../types/market';
import {
  formatIdrPrice,
  formatPercent,
  formatWibTime,
} from '../../utils/formatters';
import { Sparkline } from '../common/Sparkline';
import { TokenAvatar } from '../common/TokenAvatar';

interface HeaderProps {
  selectedPair: string;
  onSelectPair: (pair: string) => void;
  screener: ScreenerCoin[];
  updatedAt: number | null;
  isFavorite: (pair: string) => boolean;
  onToggleFavorite: (pair: string) => void;
  connectionState: ConnectionState;
  errorMessage: string | null;
  onRefresh: () => void;
  onOpenGuide: () => void;
  searchInputRef?: React.RefObject<HTMLInputElement>;
}

export const Header: React.FC<HeaderProps> = ({
  selectedPair,
  onSelectPair,
  screener,
  updatedAt,
  isFavorite,
  onToggleFavorite,
  connectionState,
  errorMessage,
  onRefresh,
  onOpenGuide,
  searchInputRef,
}) => {
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const internalInputRef = useRef<HTMLInputElement | null>(null);
  const inputRef = searchInputRef ?? internalInputRef;

  const allCoins: ScreenerCoin[] = useMemo(() => {
    if (screener.length > 0) return screener;
    return SUPPORTED_COINS.map((c) => ({
      ...c,
      lastPrice: 0,
      change24hPercent: 0,
      volume24hIdr: 0,
      high24h: 0,
      low24h: 0,
    }));
  }, [screener]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? allCoins.filter(
          (c) =>
            c.baseAsset.toLowerCase().includes(q) ||
            c.name.toLowerCase().includes(q) ||
            c.symbol.toLowerCase().includes(q)
        )
      : allCoins;

    if (!q) {
      const favs = list.filter((c) => isFavorite(c.pair));
      const rest = list.filter((c) => !isFavorite(c.pair));
      return [...favs, ...rest].slice(0, 40);
    }
    return list.slice(0, 40);
  }, [allCoins, query, isFavorite]);

  // Shortcut keyboard `/` untuk langsung fokus ke kotak pencarian koin
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        inputRef.current?.focus();
        setSearchOpen(true);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
        inputRef.current?.blur();
      }
    };
    const handleClickOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };

    document.addEventListener('keydown', handleKey);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [inputRef]);

  const statusMeta =
    connectionState === 'live'
      ? { dot: 'bg-emerald-400', label: 'Live', text: 'text-emerald-400' }
      : connectionState === 'reconnecting'
        ? {
            dot: 'bg-amber-400 animate-pulse',
            label: 'Menyambungkan ulang...',
            text: 'text-amber-300',
          }
        : connectionState === 'connecting'
          ? { dot: 'bg-zinc-400 animate-pulse', label: 'Memuat...', text: 'text-zinc-400' }
          : { dot: 'bg-rose-500', label: 'Terputus', text: 'text-rose-400' };

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-[#0B0E14]/90 backdrop-blur-xl">
      <div className="max-w-[1480px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3 sm:gap-5">
        {/* Kiri: Logo Pengguna (public/images/logo.jpg) + Brand */}
        <div className="flex items-center gap-2.5 shrink-0">
          <img
            src="/images/logo.jpg"
            alt="Logo IndodaxPulse"
            className="w-9 h-9 rounded-xl object-cover ring-1 ring-white/15 shadow-md shrink-0"
          />
          <div className="leading-tight hidden sm:block">
            <div className="text-sm font-extrabold tracking-tight text-white">
              Indodax<span className="text-emerald-400">Pulse</span>
            </div>
            <div className="text-[11px] text-zinc-500">
              {allCoins.length > 12 ? `${allCoins.length} Koin IDR` : 'Pasar IDR'}
            </div>
          </div>
        </div>

        {/* Tengah: Pill Search Bar Utama (Semua 400+ Koin + Favorit Instan) */}
        <div ref={wrapperRef} className="relative flex-1 max-w-xl">
          <div
            className={`flex items-center gap-2.5 rounded-full border px-3.5 py-2 transition-all ${
              searchOpen
                ? 'bg-[#141923] border-emerald-500/50 ring-2 ring-emerald-500/15'
                : 'bg-[#12161F] border-white/[0.08] hover:border-white/[0.16]'
            }`}
          >
            <Search className="w-4 h-4 text-zinc-400 shrink-0" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onFocus={() => setSearchOpen(true)}
              onChange={(e) => {
                setQuery(e.target.value);
                setSearchOpen(true);
              }}
              placeholder={`Cari dari ${allCoins.length} koin Indodax (BTC, PEPE, TON, HYPE...)`}
              className="w-full bg-transparent text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="text-zinc-500 hover:text-zinc-200 p-0.5"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            ) : (
              <kbd className="hidden md:inline-flex items-center px-1.5 py-0.5 rounded bg-white/[0.06] text-[10px] font-mono text-zinc-400">
                /
              </kbd>
            )}
          </div>

          {/* Dropdown Hasil Pencarian Lengkap dengan Mini Grafik & Tombol Bintang */}
          {searchOpen && (
            <div className="absolute left-0 right-0 mt-2 rounded-2xl border border-white/[0.1] bg-[#12161F] shadow-2xl shadow-black/80 overflow-hidden z-50">
              <div className="px-4 py-2 border-b border-white/[0.06] flex items-center justify-between text-[11px] text-zinc-500 bg-[#0E121A]">
                <span>
                  {query.trim()
                    ? `Hasil pencarian "${query}" (${results.length})`
                    : 'Koin Favorit & Terpopuler di Indodax'}
                </span>
                <span>Klik bintang untuk sematkan ke halaman awal</span>
              </div>

              <div className="max-h-80 overflow-y-auto divide-y divide-white/[0.04]">
                {results.length === 0 ? (
                  <div className="py-8 text-center text-xs text-zinc-500">
                    Koin &quot;{query}&quot; tidak ditemukan.
                  </div>
                ) : (
                  results.map((coin) => {
                    const fav = isFavorite(coin.pair);
                    const up = coin.change24hPercent >= 0;
                    const active = coin.pair === selectedPair;

                    return (
                      <div
                        key={coin.pair}
                        className={`px-3.5 py-2.5 flex items-center justify-between gap-3 transition-colors ${
                          active ? 'bg-white/[0.06]' : 'hover:bg-white/[0.04]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleFavorite(coin.pair);
                          }}
                          title={fav ? 'Hapus Favorit' : 'Tambahkan ke Favorit'}
                          className="p-1.5 rounded-lg hover:bg-white/[0.06] transition-colors shrink-0"
                        >
                          <Star
                            className={`w-4 h-4 ${
                              fav
                                ? 'text-amber-400 fill-amber-400'
                                : 'text-zinc-600 hover:text-zinc-300'
                            }`}
                          />
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            onSelectPair(coin.pair);
                            setSearchOpen(false);
                            setQuery('');
                          }}
                          className="flex-1 min-w-0 flex items-center justify-between gap-3 text-left"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <TokenAvatar symbol={coin.baseAsset} size="sm" />
                            <div className="min-w-0">
                              <div className="text-xs sm:text-sm font-semibold text-white">
                                {coin.symbol}
                              </div>
                              <div className="text-[11px] text-zinc-500 truncate">
                                {coin.name}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-3 shrink-0">
                            {coin.sparkline && coin.sparkline.length >= 2 && (
                              <Sparkline
                                data={coin.sparkline}
                                isPositive={up}
                                width={64}
                                height={24}
                                className="hidden sm:block"
                              />
                            )}
                            {coin.lastPrice > 0 && (
                              <div className="text-right font-mono num-tabular">
                                <div className="text-xs font-semibold text-zinc-100">
                                  {formatIdrPrice(coin.lastPrice)}
                                </div>
                                <div
                                  className={`text-[11px] font-medium ${
                                    up ? 'text-emerald-400' : 'text-rose-400'
                                  }`}
                                >
                                  {formatPercent(coin.change24hPercent)}
                                </div>
                              </div>
                            )}
                          </div>
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        {/* Kanan: Panduan + Status Live */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenGuide}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full text-xs font-semibold bg-[#12161F] hover:bg-[#1A202D] text-zinc-200 border border-white/[0.08] transition-colors"
          >
            <BookOpen className="w-3.5 h-3.5 text-zinc-400" />
            <span className="hidden md:inline">Panduan</span>
          </button>

          <div
            title={errorMessage ?? 'Live via Rust Serverless Engine'}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-full bg-[#12161F] border border-white/[0.08] text-xs"
          >
            <span className={`w-2 h-2 rounded-full shrink-0 ${statusMeta.dot}`} />
            <span className={`font-semibold hidden sm:inline ${statusMeta.text}`}>
              {statusMeta.label}
            </span>
            <span className="hidden lg:inline font-mono num-tabular text-[11px] text-zinc-500">
              {formatWibTime(updatedAt)}
            </span>
            <button
              type="button"
              onClick={onRefresh}
              title="Muat ulang data sekarang"
              className="text-zinc-500 hover:text-white transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};
