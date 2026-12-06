/**
 * Radar Proyeksi Multi-Timeframe Mendalam (Menit · Jam · Esok Hari H+1).
 * 100% dihitung di Backend Rust menggunakan candlestick resmi Indodax (`15m`, `1H`, & `4H`)
 * + penyelarasan tren pemimpin pasar BTC/IDR + estimasi waktu realistis berbasis ATR riil.
 */

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Newspaper,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  TrendingUp,
} from 'lucide-react';
import type {
  ForecastCoin,
  ForecastHorizonId,
  ForecastResponse,
  NewsCoinCall,
  TimeframeOption,
} from '../../types/market';
import {
  formatCompactIdr,
  formatIdrAmount,
  formatIdrPrice,
  formatPercent,
  formatWibTime,
} from '../../utils/formatters';
import { Sparkline } from '../common/Sparkline';
import { TokenAvatar } from '../common/TokenAvatar';

interface ForecastRadarProps {
  forecast: ForecastResponse | null;
  newsCalls?: NewsCoinCall[];
  selectedPair: string;
  isFavorite: (pair: string) => boolean;
  onSelectCoinWithTf: (pair: string, tf: TimeframeOption) => void;
  onToggleFavorite: (pair: string) => void;
  isLoading: boolean;
  error: string | null;
  onRefresh: () => void;
}

const SAMPLE_CAPITAL_IDR = 400_000;

type HorizonFilter = 'all' | ForecastHorizonId;

const HORIZON_FILTERS: { id: HorizonFilter; label: string; desc: string }[] = [
  { id: 'all', label: 'Semua Horizon', desc: 'Semua kandidat multi-timeframe' },
  { id: 'tomorrow', label: 'Esok Hari (12–24 Jam)', desc: 'Struktur 4H & ruang 10 hari' },
  { id: 'intraday', label: 'Intraday (2–8 Jam)', desc: 'Squeeze & momentum 1 Jam' },
  { id: 'short', label: 'Cepat (30–90 Menit)', desc: 'Pantulan & breakout 15 Menit' },
];

export const ForecastRadar: React.FC<ForecastRadarProps> = ({
  forecast,
  newsCalls = [],
  selectedPair,
  isFavorite,
  onSelectCoinWithTf,
  onToggleFavorite,
  isLoading,
  error,
  onRefresh,
}) => {
  const [filter, setFilter] = useState<HorizonFilter>('all');

  const newsMap = useMemo(() => {
    const map = new Map<string, NewsCoinCall>();
    for (const call of newsCalls) {
      map.set(call.pair, call);
    }
    return map;
  }, [newsCalls]);

  const counts = useMemo(() => {
    const list = forecast?.candidates ?? [];
    return {
      all: list.length,
      tomorrow: list.filter((c) => c.horizonId === 'tomorrow').length,
      intraday: list.filter((c) => c.horizonId === 'intraday').length,
      short: list.filter((c) => c.horizonId === 'short').length,
    };
  }, [forecast]);

  const visibleCandidates = useMemo(() => {
    const list = forecast?.candidates ?? [];
    if (filter === 'all') return list;
    return list.filter((c) => c.horizonId === filter);
  }, [forecast, filter]);

  const health = forecast?.marketHealth;

  const regimeBadgeClass =
    health?.regimeTone === 'bullish'
      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
      : health?.regimeTone === 'bearish'
        ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
        : 'bg-amber-500/15 text-amber-300 border-amber-500/30';

  const biasChipClass = (bias: string) =>
    bias === 'bullish'
      ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
      : bias === 'bearish'
        ? 'bg-rose-500/10 border-rose-500/25 text-rose-300'
        : 'bg-white/[0.04] border-white/[0.08] text-zinc-300';

  const renderCard = (coin: ForecastCoin) => {
    const active = coin.pair === selectedPair;
    const starred = isFavorite(coin.pair);
    const isUp = coin.change24hPercent >= 0;
    const matchedNews = newsMap.get(coin.pair);

    const estNetTp1Idr = Math.round((SAMPLE_CAPITAL_IDR * coin.tp1NetPct) / 100);
    const estNetTp2Idr = Math.round((SAMPLE_CAPITAL_IDR * coin.tp2NetPct) / 100);
    const estSlIdr = Math.round((SAMPLE_CAPITAL_IDR * coin.slPct) / 100);

    const horizonTheme =
      coin.horizonId === 'tomorrow'
        ? 'bg-violet-500/15 text-violet-300 border-violet-500/30'
        : coin.horizonId === 'intraday'
          ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
          : 'bg-amber-500/15 text-amber-300 border-amber-500/30';

    const scoreTheme =
      coin.confidenceScore >= 76
        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
        : coin.confidenceScore >= 64
          ? 'bg-sky-500/15 text-sky-300 border-sky-500/35'
          : 'bg-amber-500/15 text-amber-300 border-amber-500/35';

    return (
      <article
        key={coin.pair}
        className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 transition-all ${
          active
            ? 'bg-[#161C28] border-emerald-500/50 shadow-xl shadow-emerald-950/20'
            : 'bg-[#12161F] border-white/[0.07] hover:border-white/[0.16]'
        }`}
      >
        {/* 1. Header Koin + Skor + Horizon */}
        <div className="space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <TokenAvatar symbol={coin.baseAsset} size="md" />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-bold text-white">{coin.symbol}</span>
                  <span
                    className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${horizonTheme}`}
                  >
                    {coin.horizonBadge}
                  </span>
                </div>
                <div className="text-xs text-zinc-400 truncate mt-0.5">
                  {coin.setupType} · Vol {formatCompactIdr(coin.volume24hIdr)} · Spread{' '}
                  {coin.spreadPct.toFixed(2)}%
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <div
                className={`px-2.5 py-1 rounded-xl border text-center leading-tight ${scoreTheme}`}
              >
                <div className="text-xs font-mono num-tabular font-bold">
                  {coin.confidenceScore}/100
                </div>
                <div className="text-[9px] uppercase tracking-wider opacity-85">Skor MTF</div>
              </div>
              <button
                type="button"
                onClick={() => onToggleFavorite(coin.pair)}
                title={starred ? 'Hapus dari Favorit' : 'Tambahkan ke Favorit'}
                className="p-2 rounded-lg hover:bg-white/[0.06] transition-colors"
              >
                <Star
                  className={`w-4 h-4 ${
                    starred
                      ? 'text-amber-400 fill-amber-400'
                      : 'text-zinc-500 hover:text-zinc-200'
                  }`}
                />
              </button>
            </div>
          </div>

          {/* 2. Kotak Estimasi Waktu Realistis (Berapa Menit / Jam / Esok Hari) */}
          <div className="rounded-xl border border-white/[0.07] bg-[#0C1017] p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5 min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                <Clock className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>{coin.etaLabel}</span>
                <span className="text-[11px] font-medium text-emerald-400">
                  · {coin.verdictLabel}
                </span>
              </div>
              <p className="text-[11px] text-zinc-400 leading-relaxed">{coin.etaBasis}</p>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <div className="text-right">
                <div className="text-[10px] text-zinc-500">Harga Live Indodax</div>
                <div className="text-sm font-mono num-tabular font-bold text-white">
                  {formatIdrPrice(coin.lastPrice)}
                </div>
                <div
                  className={`text-[11px] font-mono num-tabular font-semibold ${
                    isUp ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {formatPercent(coin.change24hPercent)} (24j)
                </div>
              </div>
              <Sparkline data={coin.sparkline} isPositive={isUp} width={86} height={34} />
            </div>
          </div>

          {/* 3. Matriks Konfirmasi 3 Timeframe Asli Indodax (15m · 1H · 4H) */}
          <div className="grid grid-cols-3 gap-2">
            {coin.tfSignals.map((sig) => (
              <div
                key={sig.label}
                className={`rounded-xl border px-2.5 py-2 text-[11px] ${biasChipClass(sig.bias)}`}
              >
                <div className="font-bold text-[10px] uppercase tracking-wider opacity-80">
                  {sig.label}
                </div>
                <div className="font-mono mt-0.5 leading-snug">{sig.summary}</div>
              </div>
            ))}
          </div>

          {/* 4. Rencana Eksekusi Anti-Rugi (Limit Entry · TP 1 · TP 2 · Cut Loss) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono num-tabular">
            <div className="rounded-xl bg-[#0C1017] border border-sky-500/25 px-3 py-2.5">
              <div className="text-[10px] font-sans font-semibold text-sky-300">
                1. Antre Limit Beli
              </div>
              <div className="text-sm font-bold text-white mt-0.5 truncate">
                {formatIdrPrice(coin.limitEntryPrice)}
              </div>
              <div className="text-[10px] text-sky-300/90 mt-0.5">
                {coin.entryDiscountPct.toFixed(2)}% dr live
              </div>
            </div>

            <div className="rounded-xl bg-[#0C1017] border border-emerald-500/25 px-3 py-2.5">
              <div className="text-[10px] font-sans font-semibold text-emerald-400">
                2. TP 1 (Amankan)
              </div>
              <div className="text-sm font-bold text-white mt-0.5 truncate">
                {formatIdrPrice(coin.tp1Price)}
              </div>
              <div className="text-[10px] text-emerald-400 mt-0.5">
                +{coin.tp1Pct.toFixed(1)}% · Net +{formatIdrAmount(Math.max(0, estNetTp1Idr))}
              </div>
            </div>

            <div className="rounded-xl bg-[#0C1017] border border-violet-500/25 px-3 py-2.5">
              <div className="text-[10px] font-sans font-semibold text-violet-300">
                3. TP 2 (Esok/Swing)
              </div>
              <div className="text-sm font-bold text-white mt-0.5 truncate">
                {formatIdrPrice(coin.tp2Price)}
              </div>
              <div className="text-[10px] text-violet-300 mt-0.5">
                +{coin.tp2Pct.toFixed(1)}% · Net +{formatIdrAmount(Math.max(0, estNetTp2Idr))}
              </div>
            </div>

            <div className="rounded-xl bg-[#0C1017] border border-rose-500/25 px-3 py-2.5">
              <div className="text-[10px] font-sans font-semibold text-rose-400">
                4. Cut Loss Wajib
              </div>
              <div className="text-sm font-bold text-white mt-0.5 truncate">
                {formatIdrPrice(coin.slPrice)}
              </div>
              <div className="text-[10px] text-rose-400 mt-0.5">
                -{coin.slPct.toFixed(1)}% · -{formatIdrAmount(estSlIdr)} (R:R 1:
                {coin.riskReward.toFixed(1)})
              </div>
            </div>
          </div>

          {/* 5. Bukti Teknis Nyata + Syarat Batal + Risiko */}
          <div className="space-y-2 text-xs">
            <div className="rounded-xl bg-[#0C1017] border border-white/[0.05] p-3 space-y-1.5">
              <div className="text-[11px] font-semibold text-zinc-300 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                <span>Kenapa Koin Ini Berpotensi Naik? (Data Resmi Indodax)</span>
              </div>
              <ul className="space-y-1 text-[11px] text-zinc-400 leading-relaxed">
                {coin.reasons.map((r, idx) => (
                  <li key={idx} className="flex items-start gap-1.5">
                    <span className="text-emerald-400 font-bold">•</span>
                    <span>{r}</span>
                  </li>
                ))}
              </ul>
            </div>

            {matchedNews && (
              <div className="rounded-xl bg-sky-500/10 border border-sky-500/25 px-3 py-2 text-[11px] text-sky-200 flex items-start gap-2">
                <Newspaper className="w-3.5 h-3.5 text-sky-400 shrink-0 mt-0.5" />
                <span>
                  <strong>Berita Resmi Indodax ({matchedNews.callType}):</strong>{' '}
                  {matchedNews.headline}
                </span>
              </div>
            )}

            <div className="rounded-xl bg-rose-500/[0.07] border border-rose-500/20 px-3 py-2 text-[11px] text-rose-200 flex items-start gap-2">
              <ShieldAlert className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <div>
                  <strong>Syarat Batal:</strong> {coin.invalidationRule}
                </div>
                <div className="text-rose-200/80">
                  <strong>Waspada:</strong> {coin.riskWarning}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 6. Footer Aksi */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.06] text-xs">
          <span className="text-[11px] text-zinc-500">
            Simulasi Rp 400 rb · Sudah potong fee Indodax 0,51%
          </span>
          <button
            type="button"
            onClick={() => onSelectCoinWithTf(coin.pair, coin.recommendedChartTf)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold text-xs transition-colors"
          >
            <span>Buka Chart {coin.recommendedChartTf}m Live</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </article>
    );
  };

  return (
    <section className="space-y-4">
      {/* Header Utama Fitur */}
      <div className="rounded-2xl border border-emerald-500/20 bg-gradient-to-br from-[#121926] via-[#12161F] to-[#11151E] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                <Sparkles className="w-3 h-3" />
                Analisis Multi-Timeframe 15m · 1H · 4H (100% Indodax)
              </span>
              {forecast && (
                <span className="text-[11px] text-zinc-400 font-mono">
                  {forecast.scannedPairs} pasar disaring → {forecast.deepAnalyzedPairs} koin
                  dianalisis mendalam · {formatWibTime(forecast.updatedAt)} WIB
                </span>
              )}
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-emerald-400 shrink-0" />
              <span>Radar Koin Potensi Naik (Menit · Jam · Esok Hari H+1)</span>
            </h2>
            <p className="text-xs sm:text-sm text-zinc-400 max-w-3xl leading-relaxed">
              Memindai candlestick resmi Indodax <strong>15 Menit, 1 Jam (240 candle / 10 hari), dan 4 Jam</strong>{' '}
              untuk mendeteksi akumulasi Higher-Low, Bollinger Squeeze, MACD, dan jarak volatilitas ATR riil —
              lengkap dengan <strong>Antre Limit Beli, TP 1, TP 2 Esok Hari, &amp; Syarat Cut Loss</strong> agar Anda
              tidak asal masuk dan tidak lagi membeli di pucuk.
            </p>
          </div>

          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-white/[0.1] bg-white/[0.04] hover:bg-white/[0.09] text-xs font-semibold text-zinc-200 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Pindai Ulang</span>
          </button>
        </div>

        {/* Barometer Kesehatan Pasar Indodax & Porsi Modal Anti-Rugi */}
        {health && (
          <div className="rounded-xl border border-white/[0.07] bg-[#0B0F17] p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
            <div className="lg:col-span-5 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border ${regimeBadgeClass}`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {health.regimeLabel}
                </span>
                <span className="text-xs font-mono text-zinc-300">
                  {health.indodaxGreenPct}% Koin IDR Hijau
                </span>
              </div>
              <div className="text-xs text-zinc-300 font-semibold">
                {health.capitalAdvice}
              </div>
              <p className="text-[11px] text-zinc-400 leading-relaxed">
                {health.antiLossNote}
              </p>
            </div>

            <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono num-tabular">
              <div className="rounded-xl bg-[#12161F] border border-white/[0.05] px-3 py-2">
                <div className="text-[10px] font-sans text-zinc-500">Pemimpin BTC/IDR</div>
                <div className="font-bold text-white mt-0.5 truncate">
                  {formatIdrPrice(health.btcPriceIdr)}
                </div>
                <div
                  className={`text-[11px] ${
                    health.btcChange24h >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {formatPercent(health.btcChange24h)} (24j)
                </div>
              </div>

              <div className="rounded-xl bg-[#12161F] border border-white/[0.05] px-3 py-2">
                <div className="text-[10px] font-sans text-zinc-500">Tren BTC 1 Jam</div>
                <div
                  className={`font-bold uppercase mt-1 ${
                    health.btcTrend1h === 'bullish'
                      ? 'text-emerald-400'
                      : health.btcTrend1h === 'bearish'
                        ? 'text-rose-400'
                        : 'text-amber-300'
                  }`}
                >
                  {health.btcTrend1h === 'bullish'
                    ? 'NAIK'
                    : health.btcTrend1h === 'bearish'
                      ? 'TURUN'
                      : 'NETRAL'}
                </div>
                <div className="text-[10px] text-zinc-500">RSI 1H: {health.btcRsi1h}</div>
              </div>

              <div className="rounded-xl bg-[#12161F] border border-white/[0.05] px-3 py-2">
                <div className="text-[10px] font-sans text-zinc-500">Tren BTC 4 Jam (H+1)</div>
                <div
                  className={`font-bold uppercase mt-1 ${
                    health.btcTrend4h === 'bullish'
                      ? 'text-emerald-400'
                      : health.btcTrend4h === 'bearish'
                        ? 'text-rose-400'
                        : 'text-amber-300'
                  }`}
                >
                  {health.btcTrend4h === 'bullish'
                    ? 'NAIK'
                    : health.btcTrend4h === 'bearish'
                      ? 'TURUN'
                      : 'NETRAL'}
                </div>
                <div className="text-[10px] text-zinc-500">Acuan Esok Hari</div>
              </div>

              <div className="rounded-xl bg-[#12161F] border border-white/[0.05] px-3 py-2">
                <div className="text-[10px] font-sans text-zinc-500">Aturan Emas</div>
                <div className="font-sans font-bold text-amber-300 mt-1 text-[11px]">
                  Wajib Limit + SL
                </div>
                <div className="text-[10px] font-sans text-zinc-500">
                  Jangan All-In / FOMO
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Filter Horizon Waktu */}
        <div className="flex flex-wrap items-center gap-2">
          {HORIZON_FILTERS.map((item) => {
            const active = filter === item.id;
            const count = counts[item.id];
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setFilter(item.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-all ${
                  active
                    ? 'bg-white text-zinc-950 border-white shadow-sm'
                    : 'bg-[#0C1017] text-zinc-300 border-white/[0.08] hover:border-white/[0.2] hover:text-white'
                }`}
              >
                <span>{item.label}</span>
                <span
                  className={`text-[11px] font-mono px-1.5 py-0.5 rounded-md ${
                    active ? 'bg-zinc-900/15 text-zinc-900' : 'bg-white/[0.06] text-zinc-400'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Catatan Transparansi Anti-Rugi */}
        <div className="rounded-xl bg-amber-500/[0.06] border border-amber-500/20 px-3.5 py-2.5 text-[11px] text-amber-200/90 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <span>
            <strong>Transparansi Penting:</strong> Tidak ada sistem di dunia yang bisa menjamin
            harga crypto pasti naik 100%. Estimasi menit/jam/esok hari di atas adalah{' '}
            <strong>probabilitas kuantitatif dari candlestick resmi &amp; ATR riil Indodax</strong>.
            Kunci agar tidak rugi terus: <strong>(1) Selalu antre di Harga Limit</strong>,{' '}
            <strong>(2) Jual 50–70% di TP 1</strong>, dan{' '}
            <strong>(3) Wajib Cut Loss jika Syarat Batal tembus</strong>.
          </span>
        </div>
      </div>

      {/* Error State */}
      {error && !forecast && (
        <div className="rounded-2xl border border-rose-500/25 bg-[#1A1318] p-4 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-200">
          <span>Gagal memuat analisis multi-timeframe Indodax ({error}).</span>
          <button
            type="button"
            onClick={onRefresh}
            className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 font-semibold"
          >
            Coba Lagi
          </button>
        </div>
      )}

      {/* Loading Skeleton */}
      {isLoading && !forecast ? (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-80 rounded-2xl border border-white/[0.06] bg-[#12161F] animate-pulse p-5 space-y-3"
            >
              <div className="h-5 w-48 bg-zinc-800 rounded" />
              <div className="h-14 bg-zinc-800/70 rounded-xl" />
              <div className="grid grid-cols-4 gap-2">
                <div className="h-16 bg-zinc-800/60 rounded-xl" />
                <div className="h-16 bg-zinc-800/60 rounded-xl" />
                <div className="h-16 bg-zinc-800/60 rounded-xl" />
                <div className="h-16 bg-zinc-800/60 rounded-xl" />
              </div>
              <div className="h-24 bg-zinc-800/50 rounded-xl" />
            </div>
          ))}
        </div>
      ) : visibleCandidates.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.06] bg-[#12161F] py-10 px-4 text-center space-y-2">
          <div className="text-sm font-semibold text-zinc-200">
            Belum ada koin yang cocok di filter horizon ini saat ini.
          </div>
          <p className="text-xs text-zinc-400">
            Pilih filter <strong>&quot;Semua Horizon&quot;</strong> untuk melihat seluruh hasil
            analisis 15m · 1H · 4H atau tekan <strong>Pindai Ulang</strong>.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {visibleCandidates.map(renderCard)}
        </div>
      )}
    </section>
  );
};
