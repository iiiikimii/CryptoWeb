/**
 * Halaman / Tab "Semua Koin & Volume Indodax" (400+ Pasar IDR Resmi).
 * Fitur lengkap Peringkat Volume Terbanyak sampai Terkecil:
 * - 4 Kartu Ringkasan Volume 24j Resmi Indodax (Total Pasar, #1 Terbanyak, Terkecil Aktif, Koin Likuid >= Rp 1M)
 * - Mode Urut Cepat: Volume Terbanyak → Terkecil, Volume Terkecil → Terbanyak, Top Gainers, Top Losers, & Favorit
 * - Header kolom interaktif yang bisa diklik untuk membalik urutan (↑ / ↓)
 * - Toggle pintar: Sembunyikan Stablecoin & Sembunyikan Volume Rp 0
 * - Menampilkan Volume Rupiah (IDR), Volume Unit Koin Asli (`vol_{base}`), Bar Proporsi %, & Label Likuiditas
 *   secara responsif di Desktop maupun HP (iOS/Android).
 */

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowDownWideNarrow,
  ArrowUp,
  ArrowUpDown,
  ArrowUpNarrowWide,
  ArrowUpRight,
  BarChart2,
  Newspaper,
  Search,
  ShieldCheck,
  Star,
  X,
} from 'lucide-react';
import type { NewsCoinCall, ScreenerCoin } from '../../types/market';
import {
  formatCoinVolume,
  formatCompactIdr,
  formatIdrPrice,
  formatPercent,
} from '../../utils/formatters';
import { Sparkline } from '../common/Sparkline';
import { TokenAvatar } from '../common/TokenAvatar';

interface CoinRadarProps {
  coins: ScreenerCoin[];
  newsCalls?: NewsCoinCall[];
  selectedPair: string;
  favorites: string[];
  isFavorite: (pair: string) => boolean;
  onSelectPair: (pair: string) => void;
  onToggleFavorite: (pair: string) => void;
  isLoading: boolean;
}

type FilterTab =
  | 'volume_desc'
  | 'volume_healthy'
  | 'volume_asc'
  | 'gainers'
  | 'losers'
  | 'favorites';

type SortField = 'volume' | 'price' | 'change' | 'spread';
type SortDir = 'desc' | 'asc';

const PAGE_SIZE = 30;

const STABLE_BASES = new Set([
  'usdt',
  'usdc',
  'idrt',
  'dai',
  'busd',
  'fdusd',
  'pyusd',
  'usde',
  'tusd',
  'usdd',
  'usdp',
  'rlusd',
  'eur',
  'eurs',
  'xaut',
  'paxg',
  'gusd',
]);

function getVolumeStatusBadge(coin: ScreenerCoin): { label: string; className: string } {
  const volIdr = Number.isFinite(coin.volume24hIdr) ? coin.volume24hIdr : 0;
  const dropFromHigh =
    typeof coin.dropFromHighPct === 'number' && Number.isFinite(coin.dropFromHighPct)
      ? coin.dropFromHighPct
      : coin.high24h > 0 && coin.lastPrice < coin.high24h
        ? ((coin.lastPrice - coin.high24h) / coin.high24h) * 100
        : 0;

  if (
    coin.volumeQuality === 'dump_trap' ||
    (volIdr >= 300_000_000 && (coin.change24hPercent <= -4 || dropFromHigh <= -18))
  ) {
    return {
      label: '⚠️ VOLUME JUAL (DUMP)',
      className: 'bg-rose-500/20 text-rose-300 border-rose-500/45',
    };
  }
  if (coin.volumeQuality === 'pump_risk' || coin.change24hPercent >= 18) {
    return {
      label: '⚠️ RAWAN PUCUK',
      className: 'bg-amber-500/20 text-amber-200 border-amber-500/40',
    };
  }
  if (
    coin.volumeQuality === 'healthy_buy' ||
    (volIdr >= 500_000_000 && coin.change24hPercent >= 0 && dropFromHigh > -12)
  ) {
    return {
      label: '✅ VOLUME SEHAT',
      className: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    };
  }
  if (volIdr >= 1_000_000_000) {
    return {
      label: 'Ramai',
      className: 'bg-sky-500/15 text-sky-300 border-sky-500/25',
    };
  }
  if (volIdr >= 100_000_000) {
    return {
      label: 'Sedang',
      className: 'bg-white/[0.06] text-zinc-300 border-white/[0.1]',
    };
  }
  if (volIdr > 0) {
    return {
      label: 'Tipis',
      className: 'bg-zinc-800/80 text-zinc-400 border-white/[0.08]',
    };
  }
  return {
    label: 'Rp 0',
    className: 'bg-zinc-900 text-zinc-500 border-white/[0.06]',
  };
}

export const CoinRadar: React.FC<CoinRadarProps> = ({
  coins,
  newsCalls = [],
  selectedPair,
  favorites,
  isFavorite,
  onSelectPair,
  onToggleFavorite,
  isLoading,
}) => {
  const [activeTab, setActiveTab] = useState<FilterTab>('volume_desc');
  const [sortField, setSortField] = useState<SortField>('volume');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [hideStablecoins, setHideStablecoins] = useState<boolean>(false);
  const [hideZeroVolume, setHideZeroVolume] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [visibleCount, setVisibleCount] = useState<number>(PAGE_SIZE);

  // Statistik Volume Resmi Indodax (dihitung langsung dari data live `/api/screener`)
  const volumeStats = useMemo(() => {
    const scope = hideStablecoins
      ? coins.filter((c) => !STABLE_BASES.has(c.baseAsset.toLowerCase()))
      : coins;

    let totalMarketVol = 0;
    let activeCount = 0;
    let liquidCount = 0;
    let highest: ScreenerCoin | null = null;
    let lowestActive: ScreenerCoin | null = null;

    for (const c of scope) {
      const vol = Number.isFinite(c.volume24hIdr) && c.volume24hIdr > 0 ? c.volume24hIdr : 0;
      totalMarketVol += vol;
      if (vol > 0) {
        activeCount += 1;
        if (!lowestActive || vol < lowestActive.volume24hIdr) {
          lowestActive = c;
        }
      }
      if (vol >= 1_000_000_000) {
        liquidCount += 1;
      }
      if (!highest || vol > highest.volume24hIdr) {
        highest = c;
      }
    }

    const maxVol = highest?.volume24hIdr ?? 0;
    return {
      totalCoins: scope.length,
      totalMarketVol,
      activeCount,
      liquidCount,
      highest,
      lowestActive,
      maxVol,
    };
  }, [coins, hideStablecoins]);

  const newsCallMap = useMemo(() => {
    const map = new Map<string, NewsCoinCall>();
    for (const c of newsCalls) {
      map.set(c.pair, c);
    }
    return map;
  }, [newsCalls]);

  const handleSelectTab = (tab: FilterTab) => {
    setActiveTab(tab);
    setVisibleCount(PAGE_SIZE);
    if (tab === 'volume_desc' || tab === 'volume_healthy') {
      setSortField('volume');
      setSortDir('desc');
    } else if (tab === 'volume_asc') {
      setSortField('volume');
      setSortDir('asc');
    } else if (tab === 'gainers') {
      setSortField('change');
      setSortDir('desc');
    } else if (tab === 'losers') {
      setSortField('change');
      setSortDir('asc');
    }
  };

  const handleHeaderSort = (field: SortField) => {
    setVisibleCount(PAGE_SIZE);
    if (sortField === field) {
      const nextDir: SortDir = sortDir === 'desc' ? 'asc' : 'desc';
      setSortDir(nextDir);
      if (field === 'volume') {
        setActiveTab(nextDir === 'desc' ? 'volume_desc' : 'volume_asc');
      }
    } else {
      setSortField(field);
      setSortDir('desc');
      if (field === 'volume') {
        setActiveTab('volume_desc');
      }
    }
  };

  const filteredCoins = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = coins;

    if (hideStablecoins) {
      list = list.filter((c) => !STABLE_BASES.has(c.baseAsset.toLowerCase()));
    }
    if (hideZeroVolume) {
      list = list.filter((c) => Number.isFinite(c.volume24hIdr) && c.volume24hIdr > 0);
    }

    if (activeTab === 'favorites') {
      list = list.filter((c) => isFavorite(c.pair));
    } else if (activeTab === 'volume_healthy') {
      list = list.filter((c) => {
        const dropFromHigh =
          typeof c.dropFromHighPct === 'number'
            ? c.dropFromHighPct
            : c.high24h > 0 && c.lastPrice < c.high24h
              ? ((c.lastPrice - c.high24h) / c.high24h) * 100
              : 0;
        return (
          !STABLE_BASES.has(c.baseAsset.toLowerCase()) &&
          c.volume24hIdr >= 500_000_000 &&
          c.change24hPercent >= 0 &&
          c.change24hPercent < 18 &&
          dropFromHigh > -12 &&
          (c.spreadPct ?? 0) <= 0.45
        );
      });
    } else if (activeTab === 'gainers' || activeTab === 'losers') {
      list = list.filter((c) => c.volume24hIdr >= 50_000_000);
    }

    if (q) {
      list = list.filter(
        (c) =>
          c.baseAsset.toLowerCase().includes(q) ||
          c.name.toLowerCase().includes(q) ||
          c.symbol.toLowerCase().includes(q)
      );
    }

    const sorted = [...list].sort((a, b) => {
      const dir = sortDir === 'desc' ? -1 : 1;
      let cmp = 0;
      if (sortField === 'volume') {
        const va = Number.isFinite(a.volume24hIdr) ? a.volume24hIdr : 0;
        const vb = Number.isFinite(b.volume24hIdr) ? b.volume24hIdr : 0;
        cmp = va - vb;
      } else if (sortField === 'price') {
        cmp = a.lastPrice - b.lastPrice;
      } else if (sortField === 'change') {
        cmp = a.change24hPercent - b.change24hPercent;
      } else if (sortField === 'spread') {
        cmp = (a.spreadPct ?? 0) - (b.spreadPct ?? 0);
      }
      if (cmp !== 0) return cmp * dir;
      return a.pair.localeCompare(b.pair);
    });

    return sorted;
  }, [
    coins,
    activeTab,
    sortField,
    sortDir,
    hideStablecoins,
    hideZeroVolume,
    searchQuery,
    isFavorite,
  ]);

  const healthyVolumeCount = useMemo(() => {
    return coins.filter((c) => {
      const dropFromHigh =
        typeof c.dropFromHighPct === 'number'
          ? c.dropFromHighPct
          : c.high24h > 0 && c.lastPrice < c.high24h
            ? ((c.lastPrice - c.high24h) / c.high24h) * 100
            : 0;
      return (
        !STABLE_BASES.has(c.baseAsset.toLowerCase()) &&
        c.volume24hIdr >= 500_000_000 &&
        c.change24hPercent >= 0 &&
        c.change24hPercent < 18 &&
        dropFromHigh > -12 &&
        (c.spreadPct ?? 0) <= 0.45
      );
    }).length;
  }, [coins]);

  const displayedCoins = filteredCoins.slice(0, visibleCount);
  const remainingCount = Math.max(0, filteredCoins.length - displayedCoins.length);

  const tabs: { id: FilterTab; label: string; icon?: React.ReactNode }[] = [
    {
      id: 'volume_desc',
      label: 'Volume Terbanyak → Terkecil',
      icon: <ArrowDownWideNarrow className="w-3.5 h-3.5" />,
    },
    {
      id: 'volume_healthy',
      label: `Volume Sehat (Anti-Dump) (${healthyVolumeCount})`,
      icon: <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />,
    },
    {
      id: 'volume_asc',
      label: 'Volume Terkecil → Terbanyak',
      icon: <ArrowUpNarrowWide className="w-3.5 h-3.5" />,
    },
    { id: 'gainers', label: 'Top Gainers' },
    { id: 'losers', label: 'Top Losers' },
    { id: 'favorites', label: `Favorit (${favorites.length})` },
  ];

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) {
      return <ArrowUpDown className="w-3 h-3 opacity-45" />;
    }
    return sortDir === 'desc' ? (
      <ArrowDown className="w-3 h-3 text-emerald-400" />
    ) : (
      <ArrowUp className="w-3 h-3 text-emerald-400" />
    );
  };

  return (
    <section id="market-explorer" className="space-y-4">
      {/* 1. Ringkasan Volume Pasar 24 Jam Resmi Indodax */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-white/[0.06] bg-[#12161F] p-4 space-y-1">
          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <span>Total Volume 24j Indodax</span>
            <BarChart2 className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-lg font-bold font-mono num-tabular text-white">
            {formatCompactIdr(volumeStats.totalMarketVol)}
          </div>
          <div className="text-[11px] text-zinc-500">
            {volumeStats.activeCount} dari {volumeStats.totalCoins} koin aktif (100% resmi Indodax)
          </div>
        </div>

        <button
          type="button"
          onClick={() => volumeStats.highest && onSelectPair(volumeStats.highest.pair)}
          disabled={!volumeStats.highest}
          className="text-left rounded-2xl border border-emerald-500/20 bg-[#121822] hover:border-emerald-400/45 p-4 space-y-1 transition-colors disabled:opacity-60"
        >
          <div className="flex items-center justify-between text-[11px] text-emerald-400 font-semibold">
            <span>Volume Terbanyak (#1)</span>
            <ArrowDownWideNarrow className="w-4 h-4" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-base font-bold text-white truncate">
              {volumeStats.highest ? volumeStats.highest.symbol : '-'}
            </span>
            <span className="text-sm font-mono num-tabular font-bold text-emerald-300 shrink-0">
              {volumeStats.highest ? formatCompactIdr(volumeStats.highest.volume24hIdr) : '-'}
            </span>
          </div>
          <div className="text-[11px] text-zinc-400 font-mono truncate">
            {volumeStats.highest && (volumeStats.highest.volume24hBase ?? 0) > 0
              ? `${formatCoinVolume(volumeStats.highest.volume24hBase ?? 0)} ${volumeStats.highest.baseAsset}`
              : 'Klik untuk buka chart'}
          </div>
        </button>

        <button
          type="button"
          onClick={() => volumeStats.lowestActive && onSelectPair(volumeStats.lowestActive.pair)}
          disabled={!volumeStats.lowestActive}
          className="text-left rounded-2xl border border-amber-500/20 bg-[#161520] hover:border-amber-400/45 p-4 space-y-1 transition-colors disabled:opacity-60"
        >
          <div className="flex items-center justify-between text-[11px] text-amber-300 font-semibold">
            <span>Volume Terkecil (Aktif &gt; Rp 0)</span>
            <ArrowUpNarrowWide className="w-4 h-4" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-base font-bold text-white truncate">
              {volumeStats.lowestActive ? volumeStats.lowestActive.symbol : '-'}
            </span>
            <span className="text-sm font-mono num-tabular font-bold text-amber-200 shrink-0">
              {volumeStats.lowestActive
                ? formatCompactIdr(volumeStats.lowestActive.volume24hIdr)
                : '-'}
            </span>
          </div>
          <div className="text-[11px] text-zinc-400 truncate">
            Waspada likuiditas tipis &amp; spread lebar pada koin volume kecil
          </div>
        </button>

        <div className="rounded-2xl border border-white/[0.06] bg-[#12161F] p-4 space-y-1">
          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <span>Koin Likuid (≥ Rp 1 Miliar)</span>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/25">
              Aman Scalp
            </span>
          </div>
          <div className="text-lg font-bold font-mono num-tabular text-white">
            {volumeStats.liquidCount}{' '}
            <span className="text-xs font-normal text-zinc-400">koin IDR</span>
          </div>
          <div className="text-[11px] text-zinc-500">
            Prioritaskan koin bervolume tinggi agar mudah beli &amp; jual cepat
          </div>
        </div>
      </div>

      {/* Peringatan Anti-Jebakan Volume (Pelajaran Penting agar Tidak Tertipu Volume Dump) */}
      <div className="rounded-2xl border border-rose-500/25 bg-[#181219] px-4 py-3 text-xs text-rose-200/90 flex items-start gap-2.5">
        <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong>Peringatan Anti-Rugi:</strong> Volume 24j di Indodax adalah gabungan{' '}
          <strong>BELI + JUAL</strong>. Jika koin bervolume miliaran tapi bertanda merah{' '}
          <span className="font-bold text-rose-300">⚠️ VOLUME JUAL (DUMP)</span> (harga minus atau
          rontok jauh dari High 24j), itu berarti paus sedang <strong>buang barang</strong> — JANGAN
          MASUK! Gunakan filter <strong>Volume Sehat (Anti-Dump)</strong> dan cek berita + arus
          Beli/Jual di chart sebelum membeli.
        </p>
      </div>

      {/* 2. Kontainer Tabel Peringkat Volume & Semua Koin */}
      <div className="rounded-2xl border border-white/[0.06] bg-[#12161F] overflow-hidden">
        {/* Baris Filter, Toggle, & Pencarian */}
        <div className="p-4 sm:p-5 border-b border-white/[0.06] space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {tabs.map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleSelectTab(tab.id)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-white text-zinc-950'
                        : 'bg-white/[0.04] text-zinc-400 hover:text-white hover:bg-white/[0.08]'
                    }`}
                  >
                    {tab.icon}
                    <span>{tab.label}</span>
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
                placeholder="Cari koin Indodax (BTC, PEPE, TON...)"
                className="w-full rounded-full border border-white/[0.08] bg-[#0C1017] focus:border-emerald-500/50 pl-10 pr-9 py-2 text-[16px] sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none"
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

          {/* Toggle Filter Tambahan */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 cursor-pointer text-zinc-300 select-none">
                <input
                  type="checkbox"
                  checked={hideStablecoins}
                  onChange={(e) => {
                    setHideStablecoins(e.target.checked);
                    setVisibleCount(PAGE_SIZE);
                  }}
                  className="rounded border-white/20 bg-[#0C1017] text-emerald-500 focus:ring-emerald-500/40"
                />
                <span>Sembunyikan Stablecoin (USDT/USDC/IDRT)</span>
              </label>

              <label className="inline-flex items-center gap-2 cursor-pointer text-zinc-300 select-none">
                <input
                  type="checkbox"
                  checked={hideZeroVolume}
                  onChange={(e) => {
                    setHideZeroVolume(e.target.checked);
                    setVisibleCount(PAGE_SIZE);
                  }}
                  className="rounded border-white/20 bg-[#0C1017] text-emerald-500 focus:ring-emerald-500/40"
                />
                <span>Sembunyikan Volume Rp 0</span>
              </label>
            </div>

            <span className="text-[11px] text-zinc-500 font-mono">
              Menampilkan {filteredCoins.length} koin · Urut:{' '}
              <strong className="text-zinc-300">
                {sortField === 'volume'
                  ? sortDir === 'desc'
                    ? 'Volume Terbanyak → Terkecil'
                    : 'Volume Terkecil → Terbanyak'
                  : sortField === 'change'
                    ? sortDir === 'desc'
                      ? 'Kenaikan Tertinggi'
                      : 'Penurunan Terdalam'
                    : sortField === 'price'
                      ? sortDir === 'desc'
                        ? 'Harga Tertinggi'
                        : 'Harga Terendah'
                      : sortDir === 'desc'
                        ? 'Spread Terlebar'
                        : 'Spread Tertipis'}
              </strong>
            </span>
          </div>
        </div>

        {/* Tabel Peringkat Volume & Semua Koin */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/[0.06] bg-[#0E121A] text-[11px] uppercase tracking-wider text-zinc-500">
                <th className="py-3 pl-4 pr-1 w-10" aria-label="Favorit" />
                <th className="py-3 px-2 font-semibold w-10 text-center">#</th>
                <th className="py-3 px-2 sm:px-3 font-semibold">Koin</th>
                <th className="py-3 px-3 font-semibold text-right">
                  <button
                    type="button"
                    onClick={() => handleHeaderSort('price')}
                    className="inline-flex items-center gap-1 hover:text-white transition-colors ml-auto"
                  >
                    <span>Harga Live</span>
                    {renderSortIcon('price')}
                  </button>
                </th>
                <th className="py-3 px-3 font-semibold text-right">
                  <button
                    type="button"
                    onClick={() => handleHeaderSort('change')}
                    className="inline-flex items-center gap-1 hover:text-white transition-colors ml-auto"
                  >
                    <span>24 Jam</span>
                    {renderSortIcon('change')}
                  </button>
                </th>
                <th className="py-3 px-3 font-semibold text-right">
                  <button
                    type="button"
                    onClick={() => handleHeaderSort('volume')}
                    className="inline-flex items-center gap-1 text-emerald-300 hover:text-emerald-200 transition-colors ml-auto"
                  >
                    <span>Volume 24j</span>
                    {renderSortIcon('volume')}
                  </button>
                </th>
                <th className="py-3 px-3 font-semibold text-center hidden md:table-cell">
                  Grafik Tren
                </th>
                <th className="py-3 px-3 font-semibold text-right hidden lg:table-cell">
                  <button
                    type="button"
                    onClick={() => handleHeaderSort('spread')}
                    className="inline-flex items-center gap-1 hover:text-white transition-colors ml-auto"
                  >
                    <span>Spread</span>
                    {renderSortIcon('spread')}
                  </button>
                </th>
                <th className="py-3 pr-4 pl-2 font-semibold text-right hidden sm:table-cell">
                  Aksi
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-white/[0.04] text-xs sm:text-sm">
              {isLoading && coins.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-zinc-500 text-sm">
                    Memuat seluruh koin &amp; volume resmi dari Indodax...
                  </td>
                </tr>
              ) : displayedCoins.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 px-6 text-center">
                    {activeTab === 'volume_healthy' && !searchQuery.trim() ? (
                      <div className="max-w-xl mx-auto space-y-2.5">
                        <div className="text-sm font-bold text-amber-300">
                          🛡️ 0 Koin Lolos Filter Volume Sehat (Anti-Dump) Saat Ini
                        </div>
                        <p className="text-xs text-zinc-400 leading-relaxed">
                          Artinya mayoritas pasar Indodax sedang <strong>merah/turun</strong>, atau
                          koin yang sedang hijau memiliki <strong>spread terlalu lebar (&gt; 0,45%)</strong>{' '}
                          maupun sudah terbang ekstrem (&ge; +18%). Filter ini sengaja menyaring ketat
                          (non-stablecoin, Vol &ge; Rp 500 Jt, hijau 0%–18%, tidak rontok dari High 24j,
                          spread &le; 0,45%) agar Anda <strong>menahan Rupiah</strong> dan tidak
                          terjebak koin dump.
                        </p>
                        <button
                          type="button"
                          onClick={() => handleSelectTab('volume_desc')}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/[0.07] hover:bg-white/[0.14] text-xs font-semibold text-white transition-colors"
                        >
                          <ArrowDownWideNarrow className="w-3.5 h-3.5" />
                          <span>Lihat Semua Koin (Volume Terbanyak → Terkecil)</span>
                        </button>
                      </div>
                    ) : activeTab === 'favorites' ? (
                      <span className="text-zinc-500 text-sm">
                        Belum ada koin favorit. Klik ikon bintang pada koin yang Anda sukai.
                      </span>
                    ) : searchQuery.trim() ? (
                      <span className="text-zinc-500 text-sm">
                        Tidak ditemukan koin yang cocok dengan &quot;{searchQuery}&quot;.
                      </span>
                    ) : (
                      <span className="text-zinc-500 text-sm">
                        Belum ada koin yang memenuhi filter ini saat ini.
                      </span>
                    )}
                  </td>
                </tr>
              ) : (
                displayedCoins.map((coin, index) => {
                  const rank = index + 1;
                  const isSelected = coin.pair === selectedPair;
                  const starred = isFavorite(coin.pair);
                  const isUp = coin.change24hPercent >= 0;
                  const volIdr =
                    Number.isFinite(coin.volume24hIdr) && coin.volume24hIdr > 0
                      ? coin.volume24hIdr
                      : 0;
                  const volBase =
                    typeof coin.volume24hBase === 'number' &&
                    Number.isFinite(coin.volume24hBase) &&
                    coin.volume24hBase > 0
                      ? coin.volume24hBase
                      : 0;
                  const sharePct =
                    typeof coin.volumeSharePct === 'number' &&
                    Number.isFinite(coin.volumeSharePct)
                      ? coin.volumeSharePct
                      : volumeStats.totalMarketVol > 0
                        ? (volIdr / volumeStats.totalMarketVol) * 100
                        : 0;
                  const barWidthPct =
                    volumeStats.maxVol > 0
                      ? Math.min(100, Math.max(volIdr > 0 ? 3 : 0, (volIdr / volumeStats.maxVol) * 100))
                      : 0;
                  const liq = getVolumeStatusBadge(coin);
                  const coinNewsCall = newsCallMap.get(coin.pair);
                  const dropFromHigh =
                    typeof coin.dropFromHighPct === 'number' && Number.isFinite(coin.dropFromHighPct)
                      ? coin.dropFromHighPct
                      : 0;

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

                      {/* Peringkat */}
                      <td className="py-3 px-2 text-center font-mono num-tabular text-[11px] text-zinc-500">
                        {rank}
                      </td>

                      <td className="py-3 px-2 sm:px-3">
                        <div className="flex items-center gap-2.5 sm:gap-3">
                          <TokenAvatar symbol={coin.baseAsset} size="sm" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-white">{coin.baseAsset}</span>
                              <span className="text-[11px] text-zinc-500">/IDR</span>
                              {isSelected && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 font-semibold">
                                  Aktif
                                </span>
                              )}
                              {coinNewsCall && (
                                <span
                                  title={`Berita Indodax: ${coinNewsCall.headline}`}
                                  className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/25 font-semibold"
                                >
                                  <Newspaper className="w-2.5 h-2.5" />
                                  Berita
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-zinc-500 truncate max-w-[110px] sm:max-w-[180px]">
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

                      {/* Kolom Volume 24j Lengkap (Tampil di Desktop & Mobile!) */}
                      <td className="py-3 px-3 text-right font-mono num-tabular whitespace-nowrap">
                        <div className="flex flex-col items-end gap-1">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`text-[10px] font-sans font-bold px-1.5 py-0.5 rounded border ${liq.className}`}
                            >
                              {liq.label}
                            </span>
                            <span className="font-bold text-white">
                              {formatCompactIdr(volIdr)}
                            </span>
                          </div>

                          <div className="w-24 sm:w-28 h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                coin.volumeQuality === 'dump_trap'
                                  ? 'bg-rose-500'
                                  : 'bg-gradient-to-r from-emerald-500 to-sky-400'
                              }`}
                              style={{ width: `${barWidthPct}%` }}
                            />
                          </div>

                          <div className="text-[10px] text-zinc-400">
                            {volBase > 0
                              ? `${formatCoinVolume(volBase)} ${coin.baseAsset}`
                              : '0 unit'}{' '}
                            {sharePct >= 0.01 ? `· ${sharePct.toFixed(2)}%` : ''}
                            {dropFromHigh <= -15 ? (
                              <span className="text-rose-400 font-semibold">
                                {' '}
                                · {dropFromHigh.toFixed(0)}% dr High
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </td>

                      {/* Mini Grafik Setiap Koin */}
                      <td className="py-3 px-3 hidden md:table-cell">
                        <div className="flex justify-center">
                          <Sparkline
                            data={coin.sparkline}
                            isPositive={isUp}
                            width={92}
                            height={28}
                          />
                        </div>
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

        {/* Paginasi Ringan + Tampilkan Semua */}
        {remainingCount > 0 && (
          <div className="px-4 sm:px-5 py-3.5 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-xs bg-[#0E121A]">
            <span className="text-zinc-500">
              Menampilkan {displayedCoins.length} dari {filteredCoins.length} koin IDR Indodax
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                className="px-4 py-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-white font-semibold transition-colors"
              >
                Muat {Math.min(PAGE_SIZE, remainingCount)} lagi
              </button>
              <button
                type="button"
                onClick={() => setVisibleCount(filteredCoins.length)}
                className="px-4 py-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 font-semibold transition-colors"
              >
                Tampilkan Semua ({filteredCoins.length})
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
