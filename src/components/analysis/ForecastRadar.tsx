/**
 * Radar Proyeksi Multi-Timeframe Anti-Minus (Menit · Jam · Esok Hari H+1).
 * 100% data resmi Indodax (`15m`, `1H`, `4H`, `1D` + Orderbook Live + Mini-Backtest 10 Hari).
 *
 * Pemisahan TEGAS agar pengguna tidak tertipu koin tren turun:
 * 1. `Koin LAYAK BELI Terkonfirmasi (6/6 Gerbang)` — HANYA koin yang benar-benar lolos seluruh 6 gerbang
 *    (tidak sedang turun, tren 1H+4H+1D naik, kuat vs BTC, orderbook sehat, backtest 10 hari >= 55%).
 *    Jika 0 koin lolos saat pasar jatuh (misal BTC -6%), tampilkan MODE AMAN: TAHAN RUPIAH!
 * 2. `Daftar Pantauan / DITOLAK (BELUM LAYAK BELI)` — menampilkan koin populer/terlikuid yang GAGAL gerbang
 *    lengkap dengan alasan tegas kenapa ditolak & syarat harga breakout yang wajib ditunggu.
 */

import React, { useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowUpRight,
  Ban,
  CheckCircle2,
  Clock,
  FlaskConical,
  Lock,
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
  userCapitalIdr?: number;
  selectedPair: string;
  isFavorite: (pair: string) => boolean;
  isPositionLocked?: (pair: string) => boolean;
  onLockPosition?: (coin: ForecastCoin) => void;
  onSelectCoinWithTf: (pair: string, tf: TimeframeOption) => void;
  onToggleFavorite: (pair: string) => void;
  isLoading: boolean;
  error: string | null;
  onRefresh: () => void;
}

const DEFAULT_CAPITAL_IDR = 500_000;
type HorizonFilter = 'all' | ForecastHorizonId;

const HORIZON_FILTERS: { id: HorizonFilter; label: string }[] = [
  { id: 'all', label: 'Semua Horizon' },
  { id: 'tomorrow', label: 'Esok Hari (12–24 Jam)' },
  { id: 'intraday', label: 'Intraday (2–8 Jam)' },
  { id: 'short', label: 'Cepat (30–90 Menit)' },
];

export const ForecastRadar: React.FC<ForecastRadarProps> = ({
  forecast,
  newsCalls = [],
  userCapitalIdr = DEFAULT_CAPITAL_IDR,
  selectedPair,
  isFavorite,
  isPositionLocked,
  onLockPosition,
  onSelectCoinWithTf,
  onToggleFavorite,
  isLoading,
  error,
  onRefresh,
}) => {
  const [filter, setFilter] = useState<HorizonFilter>('all');

  const safeCapital =
    Number.isFinite(userCapitalIdr) && userCapitalIdr >= 10_000
      ? userCapitalIdr
      : DEFAULT_CAPITAL_IDR;
  // Rekomendasi aman: pecah 50% per posisi (Rp 250 rb dari Rp 500 rb) agar tidak all-in
  const safePerPositionIdr = Math.round(safeCapital * 0.5);

  const newsMap = useMemo(() => {
    const map = new Map<string, NewsCoinCall>();
    for (const call of newsCalls) {
      map.set(call.pair, call);
    }
    return map;
  }, [newsCalls]);

  const actionableBuys = forecast?.actionableBuys ?? [];
  const watchlistWait = forecast?.watchlistWait ?? [];

  const buyCounts = useMemo(
    () => ({
      all: actionableBuys.length,
      tomorrow: actionableBuys.filter((c) => c.horizonId === 'tomorrow').length,
      intraday: actionableBuys.filter((c) => c.horizonId === 'intraday').length,
      short: actionableBuys.filter((c) => c.horizonId === 'short').length,
    }),
    [actionableBuys]
  );

  const visibleBuys = useMemo(() => {
    if (filter === 'all') return actionableBuys;
    return actionableBuys.filter((c) => c.horizonId === filter);
  }, [actionableBuys, filter]);

  const health = forecast?.marketHealth;

  const regimeBadgeClass =
    health?.regimeTone === 'bullish'
      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
      : health?.regimeTone === 'bearish'
        ? 'bg-rose-500/15 text-rose-300 border-rose-500/35'
        : 'bg-amber-500/15 text-amber-300 border-amber-500/30';

  const biasChipClass = (bias: string) =>
    bias === 'bullish'
      ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
      : bias === 'bearish'
        ? 'bg-rose-500/10 border-rose-500/25 text-rose-300'
        : 'bg-white/[0.04] border-white/[0.08] text-zinc-300';

  /** Kartu Koin yang LULUS 6/6 GERBANG KETAT (Benar-Benar Layak Beli) */
  const renderActionableCard = (coin: ForecastCoin) => {
    const active = coin.pair === selectedPair;
    const starred = isFavorite(coin.pair);
    const isUp = coin.change24hPercent >= 0;
    const matchedNews = newsMap.get(coin.pair);

    const estNetTp1Idr = Math.round((safePerPositionIdr * coin.tp1NetPct) / 100);
    const estNetTp2Idr = Math.round((safePerPositionIdr * coin.tp2NetPct) / 100);
    const estSlIdr = Math.round((safePerPositionIdr * coin.slPct) / 100);

    const horizonTheme =
      coin.horizonId === 'tomorrow'
        ? 'bg-violet-500/15 text-violet-300 border-violet-500/30'
        : coin.horizonId === 'intraday'
          ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
          : 'bg-amber-500/15 text-amber-300 border-amber-500/30';

    return (
      <article
        key={coin.pair}
        className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 transition-all ${
          active
            ? 'bg-[#161E2B] border-emerald-400/60 shadow-xl shadow-emerald-950/25'
            : 'bg-[#121822] border-emerald-500/30 hover:border-emerald-400/50'
        }`}
      >
        <div className="space-y-3">
          {/* Header: Status Lulus 6/6 + Horizon + Skor */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <TokenAvatar symbol={coin.baseAsset} size="md" />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-base font-bold text-white">{coin.symbol}</span>
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500 text-zinc-950">
                    <ShieldCheck className="w-3 h-3" />
                    LULUS {coin.gatesPassed}/{coin.gatesTotal}
                  </span>
                  <span
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${horizonTheme}`}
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
              <div className="px-2.5 py-1 rounded-xl border border-emerald-500/35 bg-emerald-500/15 text-emerald-300 text-center leading-tight">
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

          {/* Estimasi Waktu + Harga Live + Bukti Backtest 10 Hari & Orderbook */}
          <div className="rounded-xl border border-emerald-500/20 bg-[#0B1018] p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                  <Clock className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>{coin.etaLabel}</span>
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
                <Sparkline data={coin.sparkline} isPositive={isUp} width={84} height={32} />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/[0.06] text-[11px] font-mono">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                <FlaskConical className="w-3 h-3" />
                Backtest 10H:{' '}
                {coin.backtestTrades > 0
                  ? `${coin.backtestWins}/${coin.backtestTrades} (${coin.backtestWinRate}%)`
                  : 'Baru Breakout'}
              </span>
              <span className="px-2 py-0.5 rounded-md bg-sky-500/10 text-sky-300 border border-sky-500/20">
                RS vs BTC: {coin.relativeStrengthVsBtc >= 0 ? '+' : ''}
                {coin.relativeStrengthVsBtc.toFixed(1)}%
              </span>
              <span className="px-2 py-0.5 rounded-md bg-white/[0.05] text-zinc-300 border border-white/[0.08]">
                Orderbook Bid: {coin.buyerPressurePct.toFixed(0)}%
              </span>
            </div>
          </div>

          {/* Matriks 3 Timeframe Indodax */}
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

          {/* Rencana Eksekusi 4 Kotak */}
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

          {/* Bukti Teknis + Syarat Batal */}
          <div className="space-y-2 text-xs">
            <div className="rounded-xl bg-[#0C1017] border border-white/[0.05] p-3 space-y-1.5">
              <div className="text-[11px] font-semibold text-emerald-300 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                <span>Bukti Lolos 6 Gerbang Ketat Indodax</span>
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
                  <strong>Berita Indodax ({matchedNews.callType}):</strong> {matchedNews.headline}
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
                  <strong>Catatan Risiko:</strong> {coin.riskWarning}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.06] text-xs">
          <span className="text-[11px] text-zinc-500">
            Porsi aman 50% ({formatIdrAmount(safePerPositionIdr)} dr {formatIdrAmount(safeCapital)}) · Sudah potong fee 0,51%
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {onLockPosition && (
              <button
                type="button"
                onClick={() => onLockPosition(coin)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl font-bold text-xs border transition-colors ${
                  isPositionLocked?.(coin.pair)
                    ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                    : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/[0.1] text-white'
                }`}
                title="Kunci Entry, TP 1, TP 2 & SL agar tetap tampil di atas dan tidak menghilang setelah Anda membeli"
              >
                <Lock className="w-3.5 h-3.5 text-sky-400" />
                <span>
                  {isPositionLocked?.(coin.pair)
                    ? 'Terkunci di Posisi Aktif'
                    : 'Saya Sudah Beli (Kunci TP/SL)'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onSelectCoinWithTf(coin.pair, coin.recommendedChartTf)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold text-xs transition-colors"
            >
              <span>Buka Chart {coin.recommendedChartTf}m Live</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </article>
    );
  };

  /** Kartu Koin yang DITOLAK / BELUM LAYAK BELI — Transparan agar pengguna tahu kenapa JANGAN beli */
  const renderWatchlistCard = (coin: ForecastCoin) => {
    const isAvoid = coin.actionStatus === 'avoid';
    const isUp = coin.change24hPercent >= 0;

    return (
      <article
        key={coin.pair}
        className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 ${
          isAvoid
            ? 'bg-[#171219] border-rose-500/25'
            : 'bg-[#131620] border-amber-500/25'
        }`}
      >
        <div className="space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <TokenAvatar symbol={coin.baseAsset} size="sm" />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-sm font-bold text-white">{coin.symbol}</span>
                  <span
                    className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                      isAvoid
                        ? 'bg-rose-500/15 text-rose-300 border-rose-500/35'
                        : 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                    }`}
                  >
                    {isAvoid ? (
                      <>
                        <Ban className="w-3 h-3" />
                        DITOLAK · JANGAN BELI
                      </>
                    ) : (
                      <>
                        <Clock className="w-3 h-3" />
                        TUNGGU KONFIRMASI
                      </>
                    )}
                  </span>
                </div>
                <div className="text-[11px] font-mono text-zinc-400 mt-0.5">
                  {formatIdrPrice(coin.lastPrice)} ·{' '}
                  <span className={isUp ? 'text-emerald-400' : 'text-rose-400'}>
                    {formatPercent(coin.change24hPercent)} (24j)
                  </span>{' '}
                  · Lolos {coin.gatesPassed}/{coin.gatesTotal} Gerbang
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onSelectCoinWithTf(coin.pair, coin.recommendedChartTf)}
              className="px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-[11px] font-semibold text-zinc-300 shrink-0"
            >
              Lihat Chart
            </button>
          </div>

          {/* Matriks 3 Timeframe singkat */}
          <div className="grid grid-cols-3 gap-1.5">
            {coin.tfSignals.map((sig) => (
              <div
                key={sig.label}
                className={`rounded-lg border px-2 py-1.5 text-[10px] ${biasChipClass(sig.bias)}`}
              >
                <div className="font-bold opacity-80">{sig.label}</div>
                <div className="font-mono truncate">{sig.summary}</div>
              </div>
            ))}
          </div>

          {/* Alasan tegas kenapa GAGAL / DILARANG BELI */}
          <div className="rounded-xl bg-black/30 border border-white/[0.06] p-2.5 space-y-1 text-[11px]">
            <div className="font-semibold text-rose-300">Alasan Belum Layak Beli:</div>
            <ul className="space-y-1 text-zinc-400 leading-snug">
              {coin.failedGates.slice(0, 2).map((reason, idx) => (
                <li key={idx} className="flex items-start gap-1.5">
                  <span className="text-rose-400 font-bold">✕</span>
                  <span>{reason}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="text-[11px] text-amber-200/90 leading-snug">
            <strong>Syarat Tunggu:</strong> {coin.triggerCondition}
          </div>
        </div>
      </article>
    );
  };

  return (
    <section className="space-y-5">
      {/* Header Utama & Barometer Kesehatan Pasar Indodax */}
      <div className="rounded-2xl border border-emerald-500/20 bg-gradient-to-br from-[#121926] via-[#12161F] to-[#11151E] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                <Sparkles className="w-3 h-3" />
                Filter Ketat 6 Gerbang + Backtest 10 Hari + Orderbook Live Indodax
              </span>
              {forecast && (
                <span className="text-[11px] text-zinc-400 font-mono">
                  {forecast.scannedPairs} koin dipindai → {forecast.deepAnalyzedPairs} dianalisis
                  mendalam →{' '}
                  <strong className="text-emerald-400">{actionableBuys.length} Layak Beli</strong> ·{' '}
                  {formatWibTime(forecast.updatedAt)} WIB
                </span>
              )}
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-emerald-400 shrink-0" />
              <span>Radar Koin Layak Beli (Menit · Jam · Esok Hari H+1)</span>
            </h2>
            <p className="text-xs sm:text-sm text-zinc-400 max-w-3xl leading-relaxed">
              Setiap koin WAJIB lulus <strong>6 Gerbang Anti-Minus Ketat</strong>: likuiditas besar{' '}
              <strong>≥ Rp 2,5 Miliar</strong> (anti-micin), spread <strong>≤ 0,30%</strong>, hijau
              sehat 0%–9% (RSI ≤ 63), struktur 15m/1H/4H/1D naik, Bid ≥ 52%, &amp;{' '}
              <strong>wajib terbukti Backtest 10 hari ≥ 60%</strong> (nol koin spekulasi).
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-1.5 text-[11px]">
              <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/[0.05] px-2.5 py-1.5 text-emerald-200">
                <strong>1. Wajib Limit Order:</strong> Antre di harga Limit, JANGAN Market Buy
                (hemat fee &amp; spread Indodax 0,51%+).
              </div>
              <div className="rounded-lg border border-sky-500/20 bg-sky-500/[0.05] px-2.5 py-1.5 text-sky-200">
                <strong>2. Pakai Chart 15m:</strong> Hindari noise 1m/3m agar target TP (+2%–4%)
                menang jauh di atas fee 0,51%.
              </div>
              <div className="rounded-lg border border-amber-500/20 bg-amber-500/[0.05] px-2.5 py-1.5 text-amber-200">
                <strong>3. 0 Koin = Tahan Rupiah:</strong> Saat pasar &lt;45% hijau, tidak entry
                berarti Anda menyelamatkan modal!
              </div>
              <div className="rounded-lg border border-rose-500/20 bg-rose-500/[0.05] px-2.5 py-1.5 text-rose-200">
                <strong>4. Disiplin SL &amp; Porsi:</strong> Maks 50% modal/posisi &amp; langsung
                pasang SL setelah order terisi.
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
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
        </div>

        {/* Barometer Pasar Indodax (BTC 1H & 4H + % Hijau) */}
        {health && (
          <div className="rounded-xl border border-white/[0.07] bg-[#0B0F17] p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
            <div className="lg:col-span-5 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border ${regimeBadgeClass}`}
                >
                  {health.regimeTone === 'bearish' ? (
                    <AlertOctagon className="w-3.5 h-3.5" />
                  ) : (
                    <ShieldCheck className="w-3.5 h-3.5" />
                  )}
                  {health.regimeLabel}
                </span>
                <span className="text-xs font-mono text-zinc-300">
                  {health.indodaxGreenPct}% Koin IDR Hijau
                </span>
              </div>
              <div className="text-xs text-white font-semibold">{health.capitalAdvice}</div>
              <p className="text-[11px] text-zinc-400 leading-relaxed">{health.antiLossNote}</p>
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
                <div className="text-[10px] font-sans text-zinc-500">Lolos 6/6 Gerbang</div>
                <div
                  className={`font-bold mt-1 text-sm ${
                    actionableBuys.length > 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {actionableBuys.length} Koin
                </div>
                <div className="text-[10px] font-sans text-zinc-500">
                  {actionableBuys.length > 0 ? 'Siap Antre Limit' : 'Tahan Rupiah'}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Papan Ringkas 3 Horizon Real-Time: Menit · Jam · Harian (Esok Hari) */}
        {forecast && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {(
              [
                {
                  id: 'short' as const,
                  title: '⚡ Horizon Menit (15–90m)',
                  subtitle: 'Scalp cepat 15m · Maks 1–2x/hari',
                  accent: 'border-amber-500/25',
                },
                {
                  id: 'intraday' as const,
                  title: '⏱️ Horizon Jam (2–8 Jam)',
                  subtitle: 'Intraday 1H · MACD & BB Squeeze',
                  accent: 'border-sky-500/25',
                },
                {
                  id: 'tomorrow' as const,
                  title: '🌅 Horizon Harian / Esok Hari',
                  subtitle: 'Swing 4H & 1D · Higher-Low 10 Hari',
                  accent: 'border-violet-500/25',
                },
              ] as const
            ).map((slot) => {
              const bestBuy = actionableBuys.find((c) => c.horizonId === slot.id) ?? null;
              const closestWatch =
                watchlistWait.find((c) => c.horizonId === slot.id) ?? watchlistWait[0] ?? null;

              return (
                <div
                  key={slot.id}
                  className={`rounded-xl border ${
                    bestBuy ? 'border-emerald-500/40 bg-[#0F1B18]' : `${slot.accent} bg-[#0B0F17]`
                  } p-3 space-y-1.5`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-white">{slot.title}</span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        bestBuy
                          ? 'bg-emerald-500 text-zinc-950'
                          : 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                      }`}
                    >
                      {bestBuy ? 'SIAP ANTRE LIMIT' : 'TAHAN RUPIAH'}
                    </span>
                  </div>
                  <div className="text-[10px] text-zinc-500">{slot.subtitle}</div>

                  {bestBuy ? (
                    <div className="pt-1 space-y-1 text-xs">
                      <div className="flex items-center justify-between font-mono">
                        <span className="font-bold text-emerald-300">{bestBuy.symbol}</span>
                        <span className="text-emerald-400 font-bold">
                          TP1 +{bestBuy.tp1Pct.toFixed(1)}%
                        </span>
                      </div>
                      <div className="text-[11px] text-zinc-300 font-mono">
                        Limit {formatIdrPrice(bestBuy.limitEntryPrice)} · SL{' '}
                        {formatIdrPrice(bestBuy.slPrice)}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onSelectCoinWithTf(bestBuy.pair, bestBuy.recommendedChartTf)
                        }
                        className="w-full mt-1 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 text-[11px] font-bold transition-colors"
                      >
                        Buka Chart {bestBuy.symbol} →
                      </button>
                    </div>
                  ) : (
                    <div className="pt-1 text-[11px] text-zinc-400 leading-snug">
                      Belum ada koin lolos 6/6 gerbang.
                      {closestWatch ? (
                        <span className="block text-zinc-500 mt-0.5 truncate">
                          Pantau terdekat: <strong>{closestWatch.symbol}</strong> ({closestWatch.gatesPassed}/6)
                        </span>
                      ) : null}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Filter Horizon untuk Koin Layak Beli */}
        {actionableBuys.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {HORIZON_FILTERS.map((item) => {
              const active = filter === item.id;
              const count = buyCounts[item.id];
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
        )}
      </div>

      {/* Error State */}
      {error && !forecast && (
        <div className="rounded-2xl border border-rose-500/25 bg-[#1A1318] p-4 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-200">
          <span>Gagal memuat analisis 6-gerbang Indodax ({error}).</span>
          <button
            type="button"
            onClick={onRefresh}
            className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 font-semibold"
          >
            Coba Lagi
          </button>
        </div>
      )}

      {/* BAGIAN 1: KOIN LAYAK BELI TERKONFIRMASI (LULUS 6/6 GERBANG) */}
      {isLoading && !forecast ? (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {[0, 1].map((idx) => (
            <div
              key={idx}
              className="h-72 rounded-2xl border border-white/[0.06] bg-[#12161F] animate-pulse p-5 space-y-3"
            >
              <div className="h-5 w-52 bg-zinc-800 rounded" />
              <div className="h-16 bg-zinc-800/70 rounded-xl" />
              <div className="grid grid-cols-4 gap-2">
                <div className="h-16 bg-zinc-800/60 rounded-xl" />
                <div className="h-16 bg-zinc-800/60 rounded-xl" />
                <div className="h-16 bg-zinc-800/60 rounded-xl" />
                <div className="h-16 bg-zinc-800/60 rounded-xl" />
              </div>
            </div>
          ))}
        </div>
      ) : actionableBuys.length === 0 ? (
        <div className="rounded-2xl border border-rose-500/35 bg-gradient-to-br from-[#1C1219] to-[#13141E] p-6 space-y-3">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 shrink-0">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <div className="text-base sm:text-lg font-bold text-white">
                MODE PROTEKSI MODAL: 0 Koin Layak Beli Esok Hari — Tahan Saldo Rupiah Anda!
              </div>
              <p className="text-xs sm:text-sm text-rose-200/90 leading-relaxed">
                Dari <strong>{forecast?.scannedPairs ?? 400}+ koin Indodax</strong> yang dipindai
                secara mendalam, <strong>BELUM ADA SATU PUN</strong> yang lolos 6/6 Gerbang Ketat
                Anti-Minus (tren 1H+4H+1D naik, kuat melawan BTC, orderbook mendukung, dan backtest
                10 hari ≥ 55%).
              </p>
              <p className="text-xs text-zinc-300 leading-relaxed">
                <strong>Kenapa ini menyelamatkan uang Anda?</strong> Memaksa beli saat BTC &amp;
                pasar merah adalah penyebab #1 trader selalu minus keesokan paginya. Tetap simpan
                Rupiah Anda sampai ada koin yang benar-benar lolos 6/6 Gerbang di atas!
              </p>
            </div>
          </div>
        </div>
      ) : visibleBuys.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.06] bg-[#12161F] py-8 px-4 text-center text-xs text-zinc-400">
          Tidak ada koin Layak Beli pada horizon ini. Pilih <strong>&quot;Semua Horizon&quot;</strong>{' '}
          untuk melihat {actionableBuys.length} koin yang lulus 6/6 Gerbang.
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-emerald-400">
            <ShieldCheck className="w-4 h-4" />
            <span>
              Koin LAYAK BELI Terkonfirmasi — Lulus 6/6 Gerbang Ketat ({visibleBuys.length})
            </span>
          </div>
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {visibleBuys.map(renderActionableCard)}
          </div>
        </div>
      )}

      {/* BAGIAN 2: DAFTAR PANTAUAN / DITOLAK (BUKAN SARAN BELI — TRANSPARANSI PENUH) */}
      {watchlistWait.length > 0 && (
        <div className="space-y-3 pt-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-zinc-200">
              <Ban className="w-4 h-4 text-rose-400" />
              <span>
                Daftar Pantauan / DITOLAK Sistem ({watchlistWait.length}) — BUKAN Saran Beli
              </span>
            </div>
            <span className="text-[11px] text-zinc-500">
              Menunjukkan alasan tegas kenapa koin populer/BTC sedang DILARANG masuk
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {watchlistWait.map(renderWatchlistCard)}
          </div>
        </div>
      )}
    </section>
  );
};
