/**
 * Bagian Pertama Halaman Awal — "Koin Favorit Anda".
 * Setiap koin favorit tampil sebagai kartu bersih dan nyaman dipandang lengkap dengan
 * Token Avatar, Harga Live Rupiah, Perubahan 24j, dan Mini Grafik tren real-time.
 */

import React, { useMemo } from 'react';
import { Plus, Star } from 'lucide-react';
import { SUPPORTED_COINS, type ScreenerCoin } from '../../types/market';
import { formatIdrPrice, formatPercent } from '../../utils/formatters';
import { Sparkline } from '../common/Sparkline';
import { TokenAvatar } from '../common/TokenAvatar';

interface FavoritesBarProps {
  favorites: string[];
  screener: ScreenerCoin[];
  selectedPair: string;
  onSelectPair: (pair: string) => void;
  onToggleFavorite: (pair: string) => void;
  onAddFavoriteClick: () => void;
}

export const FavoritesBar: React.FC<FavoritesBarProps> = ({
  favorites,
  screener,
  selectedPair,
  onSelectPair,
  onToggleFavorite,
  onAddFavoriteClick,
}) => {
  const coinMap = useMemo(() => {
    const map = new Map<string, ScreenerCoin>();
    for (const c of screener) {
      map.set(c.pair, c);
    }
    return map;
  }, [screener]);

  return (
    <section className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Star className="w-4 h-4 text-amber-400 fill-amber-400" />
          <h2 className="text-xs sm:text-sm font-bold text-zinc-200 tracking-tight">
            Koin Favorit Anda
          </h2>
          <span className="text-xs text-zinc-500">({favorites.length})</span>
        </div>

        <button
          type="button"
          onClick={onAddFavoriteClick}
          className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400 hover:text-emerald-300 transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          Tambah Favorit
        </button>
      </div>

      {/* Deretan Kartu Koin Favorit dengan Grafik Mini */}
      <div className="flex items-stretch gap-3 overflow-x-auto pb-1 no-scrollbar">
        {favorites.map((pair) => {
          const live = coinMap.get(pair);
          const fallback = SUPPORTED_COINS.find((c) => c.pair === pair);
          const baseAsset =
            live?.baseAsset ??
            fallback?.baseAsset ??
            pair.replace(/idr$/i, '').toUpperCase();
          const name = live?.name ?? fallback?.name ?? baseAsset;
          const isSelected = pair === selectedPair;
          const change = live?.change24hPercent ?? 0;
          const isUp = change >= 0;

          return (
            <div
              key={pair}
              onClick={() => onSelectPair(pair)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectPair(pair);
                }
              }}
              className={`group relative w-[205px] sm:w-[220px] shrink-0 rounded-2xl border p-3.5 transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                isSelected
                  ? 'bg-[#161C28] border-emerald-500/50 shadow-lg shadow-emerald-950/20'
                  : 'bg-[#12161F] border-white/[0.06] hover:border-white/[0.15] hover:bg-[#151A25]'
              }`}
            >
              {/* Baris Atas: Avatar + Nama + Bintang */}
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <TokenAvatar symbol={baseAsset} size="sm" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white flex items-center gap-1.5">
                      <span>{baseAsset}</span>
                      <span className="text-[10px] font-normal text-zinc-500">/IDR</span>
                    </div>
                    <div className="text-[11px] text-zinc-500 truncate">{name}</div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleFavorite(pair);
                  }}
                  title={`Hapus ${baseAsset} dari Favorit`}
                  className="p-1 rounded-lg text-amber-400/80 hover:text-amber-300 hover:bg-white/[0.05] transition-colors"
                >
                  <Star className="w-3.5 h-3.5 fill-amber-400" />
                </button>
              </div>

              {/* Baris Bawah: Harga + Persen + Mini Grafik */}
              <div className="flex items-end justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-bold font-mono num-tabular text-white truncate">
                    {live ? formatIdrPrice(live.lastPrice) : 'Memuat...'}
                  </div>
                  <div
                    className={`text-[11px] font-mono num-tabular font-semibold mt-0.5 ${
                      isUp ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {live ? formatPercent(change) : '--'}
                  </div>
                </div>

                <Sparkline
                  data={live?.sparkline}
                  isPositive={isUp}
                  width={76}
                  height={30}
                />
              </div>
            </div>
          );
        })}

        {/* Kartu Tambah Favorit */}
        <button
          type="button"
          onClick={onAddFavoriteClick}
          className="w-[140px] shrink-0 rounded-2xl border border-dashed border-white/[0.12] hover:border-emerald-500/40 bg-[#10141C]/60 hover:bg-[#141923] p-3.5 flex flex-col items-center justify-center gap-1.5 text-zinc-400 hover:text-emerald-300 transition-colors"
        >
          <div className="w-8 h-8 rounded-full bg-white/[0.04] flex items-center justify-center">
            <Plus className="w-4 h-4" />
          </div>
          <span className="text-xs font-semibold">Tambah Koin</span>
          <span className="text-[10px] text-zinc-500">400+ koin IDR</span>
        </button>
      </div>
    </section>
  );
};
