/**
 * Hub Deteksi Dini Calon Top Gainer (+20%+) & Papan Live Top Gainers Resmi Indodax.
 *
 * Dua Fungsi Utama (Mirip Tab Top Gainers Aplikasi Indodax + Radar Pre-Surge Mendahului Lonjakan):
 * 1. **Pre-Surge Radar (+20%+ Potential — Menit / Jam Sebelum Meledak):**
 *    Mendeteksi koin yang MASIH di fase awal (`-1%` s/d `+14%`) sebelum masuk daftar +20% menggunakan:
 *    - Kompresi Bollinger Band Squeeze (`15m`/`1H`) & Volume Ignition (`RVOL 15m`)
 *    - Elastisitas historis 10 hari nyata Indodax (`historicalMax24hSurgePct`)
 *    - Arus Order Beli Paus (`/api/trades`) & Ask Vacuum s/d `+20%` (`/api/depth`)
 * 2. **Live Top Gainers Indodax Hari Ini (`>= +20%` / Top 10 Movers):**
 *    Papan peringkat real-time persis Indodax lengkap dengan label Anti-FOMO agar tidak terjebak beli di pucuk.
 */

import React from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Clock,
  Flame,
  Gauge,
  Lock,
  RefreshCw,
  Rocket,
  ShieldAlert,
  Star,
  Trophy,
  Zap,
} from 'lucide-react';
import type {
  TimeframeOption,
  TopGainerCandidate,
  TopGainersResponse,
} from '../../types/market';
import {
  formatCompactIdr,
  formatIdrPrice,
  formatPercent,
  formatWibTime,
} from '../../utils/formatters';
import { Sparkline } from '../common/Sparkline';
import { TokenAvatar } from '../common/TokenAvatar';

interface TopGainersRadarProps {
  gainers: TopGainersResponse | null;
  selectedPair: string;
  isFavorite: (pair: string) => boolean;
  isPositionLocked: (pair: string) => boolean;
  onLockGainer: (coin: TopGainerCandidate) => void;
  onSelectCoinWithTf: (pair: string, tf: TimeframeOption) => void;
  onToggleFavorite: (pair: string) => void;
  isLoading: boolean;
  error: string | null;
  onRefresh: () => void;
}

export const TopGainersRadar: React.FC<TopGainersRadarProps> = ({
  gainers,
  selectedPair,
  isFavorite,
  isPositionLocked,
  onLockGainer,
  onSelectCoinWithTf,
  onToggleFavorite,
  isLoading,
  error,
  onRefresh,
}) => {
  const buyBreakouts = gainers?.buyBreakouts ?? [];
  const earlyRadar = gainers?.earlyRadar ?? [];
  const liveTopGainers = gainers?.liveTopGainers ?? [];
  const whaleSellAlerts = gainers?.whaleSellAlerts ?? [];
  const over20Count = gainers?.over20pctTodayCount ?? 0;

  const renderPreSurgeCard = (coin: TopGainerCandidate, isBreakoutBuy: boolean) => {
    const active = coin.pair === selectedPair;
    const starred = isFavorite(coin.pair);
    const locked = isPositionLocked(coin.pair);
    const readiness = coin.surge20pctReadiness ?? coin.gainerScore;

    const stageStyle =
      coin.preSurgeStage === 'ignition'
        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
        : coin.preSurgeStage === 'coiling'
          ? 'bg-sky-500/15 border-sky-500/35 text-sky-300'
          : 'bg-amber-500/15 border-amber-500/35 text-amber-300';

    return (
      <div
        key={coin.pair}
        className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 transition-all ${
          isBreakoutBuy
            ? active
              ? 'bg-[#131F1D] border-emerald-400/60 shadow-xl shadow-emerald-950/30'
              : 'bg-[#10181B] border-emerald-500/35 hover:border-emerald-400/60'
            : active
              ? 'bg-[#161B26] border-sky-400/50'
              : 'bg-[#12161F] border-white/[0.08] hover:border-sky-400/35'
        }`}
      >
        <div className="space-y-3">
          {/* Header Koin + Skor Kesiapan +20% */}
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <TokenAvatar symbol={coin.baseAsset} size="md" />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-sm sm:text-base font-extrabold text-white">
                    {coin.symbol}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                      isBreakoutBuy
                        ? 'bg-emerald-500/20 border-emerald-500/45 text-emerald-200'
                        : 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                    }`}
                  >
                    {coin.badgeLabel}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 mt-1">
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold border ${stageStyle}`}
                  >
                    <Clock className="w-3 h-3" />
                    {coin.leadTimeEstimate || coin.horizonLabel}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <div className="text-right px-2.5 py-1 rounded-xl bg-fuchsia-500/15 border border-fuchsia-500/35">
                <div className="text-[9px] uppercase tracking-wider text-fuchsia-300 font-bold">
                  Potensi +20%
                </div>
                <div className="text-xs font-mono font-extrabold text-white">
                  {readiness}/100
                </div>
              </div>
              <button
                type="button"
                onClick={() => onToggleFavorite(coin.pair)}
                className="p-1.5 rounded-lg hover:bg-white/[0.08] text-zinc-400 hover:text-amber-300"
                aria-label={`Favorit ${coin.symbol}`}
              >
                <Star
                  className={`w-4 h-4 ${starred ? 'fill-amber-400 text-amber-400' : ''}`}
                />
              </button>
            </div>
          </div>

          {/* Harga Live + Sparkline 1H 24 Jam + Trigger Breakout */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#0B0F17] border border-white/[0.06] px-3.5 py-2.5">
            <div>
              <div className="text-[10px] text-zinc-400">Harga Live Indodax (Fase Awal)</div>
              <div className="flex items-baseline gap-2">
                <span className="text-lg font-mono font-extrabold text-white num-tabular">
                  {formatIdrPrice(coin.lastPrice)}
                </span>
                <span
                  className={`text-xs font-mono font-bold ${
                    coin.change24hPercent >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {formatPercent(coin.change24hPercent)}
                </span>
              </div>
              <div className="text-[11px] text-zinc-400 mt-0.5 font-mono">
                Trigger Breakout:{' '}
                <strong className="text-sky-300">
                  {formatIdrPrice(coin.breakoutTriggerPrice || coin.lastPrice)}
                </strong>{' '}
                · Vol {formatCompactIdr(coin.volume24hIdr)}
              </div>
            </div>

            {coin.sparkline1h && coin.sparkline1h.length >= 4 && (
              <div className="w-28 h-11 shrink-0">
                <Sparkline
                  data={coin.sparkline1h}
                  isPositive={coin.change24hPercent >= 0}
                  width={112}
                  height={44}
                />
              </div>
            )}
          </div>

          {/* 4 Indikator Deteksi Dini Sebelum Lonjakan +20% */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
            <div className="rounded-lg bg-[#0D131F] border border-white/[0.06] p-2">
              <div className="text-zinc-500">Volume Ignition</div>
              <div
                className={`font-mono font-bold mt-0.5 ${
                  (coin.rvol15m ?? 1) >= 1.5 ? 'text-emerald-300' : 'text-zinc-200'
                }`}
              >
                {(coin.rvol15m ?? 1).toFixed(2)}x RVOL 15m
              </div>
            </div>
            <div className="rounded-lg bg-[#0D131F] border border-white/[0.06] p-2">
              <div className="text-zinc-500">Kompresi Harga</div>
              <div
                className={`font-mono font-bold mt-0.5 ${
                  coin.isBbSqueeze ? 'text-sky-300' : 'text-zinc-200'
                }`}
              >
                {coin.isBbSqueeze
                  ? `Squeeze (${(coin.bbBandwidth15m ?? 0).toFixed(1)}%)`
                  : `Band ${(coin.bbBandwidth15m ?? 0).toFixed(1)}%`}
              </div>
            </div>
            <div className="rounded-lg bg-[#0D131F] border border-white/[0.06] p-2">
              <div className="text-zinc-500">Rekor Lonjakan 10H</div>
              <div className="font-mono font-bold text-amber-300 mt-0.5">
                +{(coin.historicalMax24hSurgePct ?? 20).toFixed(1)}%/24j
              </div>
            </div>
            <div className="rounded-lg bg-[#0D131F] border border-white/[0.06] p-2">
              <div className="text-zinc-500">Tembok Jual s/d +20%</div>
              <div className="font-mono font-bold text-fuchsia-300 mt-0.5">
                {formatCompactIdr(coin.askOverhead20pctIdr ?? coin.askOverhead5pctIdr)}
              </div>
            </div>
          </div>

          {/* Bar Arus Transaksi BELI vs JUAL Live Indodax */}
          <div className="rounded-xl bg-[#0B0F17] border border-white/[0.06] p-3 space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-emerald-300 font-bold">
                Order Flow BELI {coin.buyFlowPct.toFixed(1)}%
              </span>
              <span className="text-rose-300 font-semibold">
                Jual {coin.sellFlowPct.toFixed(1)}%
              </span>
            </div>
            <div className="h-2 rounded-full bg-rose-500/35 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-emerald-500 to-teal-300 rounded-full"
                style={{ width: `${Math.min(100, Math.max(5, coin.buyFlowPct))}%` }}
              />
            </div>

            <div className="grid grid-cols-3 gap-2 pt-0.5 text-[11px]">
              <div>
                <span className="text-zinc-500">Net Inflow: </span>
                <span className="font-mono font-bold text-emerald-300">
                  +{formatCompactIdr(coin.netInflowIdr)}
                </span>
              </div>
              <div>
                <span className="text-zinc-500">Paus Beli: </span>
                <span className="font-mono font-bold text-amber-300">
                  {coin.whaleBuyCount}x ({formatCompactIdr(coin.largestBuyIdr)})
                </span>
              </div>
              <div>
                <span className="text-zinc-500">Bid Depth: </span>
                <span className="font-mono font-bold text-sky-300">
                  {coin.orderbookBidPct.toFixed(0)}% Bid
                </span>
              </div>
            </div>
          </div>

          {/* Rencana Entry & Target Bertahap Menuju Top Gainer +20%+ */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px]">
            <div className="rounded-xl bg-white/[0.03] border border-white/[0.06] p-2">
              <div className="text-zinc-400">Antre Limit</div>
              <div className="font-mono font-bold text-white mt-0.5">
                {formatIdrPrice(coin.entryLimitPrice)}
              </div>
            </div>
            <div className="rounded-xl bg-emerald-500/[0.08] border border-emerald-500/25 p-2">
              <div className="text-emerald-300">TP 1 + BEP</div>
              <div className="font-mono font-bold text-emerald-200 mt-0.5">
                {formatIdrPrice(coin.tp1Price)}
              </div>
              <div className="text-[10px] text-emerald-400">+{coin.tp1Pct.toFixed(1)}%</div>
            </div>
            <div className="rounded-xl bg-sky-500/[0.08] border border-sky-500/25 p-2">
              <div className="text-sky-300">TP 2 (30%)</div>
              <div className="font-mono font-bold text-sky-200 mt-0.5">
                {formatIdrPrice(coin.tp2Price)}
              </div>
              <div className="text-[10px] text-sky-400">+{coin.tp2Pct.toFixed(1)}%</div>
            </div>
            <div className="rounded-xl bg-fuchsia-500/[0.12] border border-fuchsia-500/35 p-2">
              <div className="text-fuchsia-200 font-bold">Target +20%+</div>
              <div className="font-mono font-bold text-white mt-0.5">
                {formatIdrPrice(coin.runnerPrice)}
              </div>
              <div className="text-[10px] text-fuchsia-300 font-bold">
                +{coin.runnerPct.toFixed(0)}%
              </div>
            </div>
            <div className="rounded-xl bg-rose-500/[0.08] border border-rose-500/25 p-2">
              <div className="text-rose-300">SL Wajib</div>
              <div className="font-mono font-bold text-rose-200 mt-0.5">
                {formatIdrPrice(coin.slPrice)}
              </div>
              <div className="text-[10px] text-rose-400">-{coin.slPct.toFixed(1)}%</div>
            </div>
          </div>

          {/* Alasan Kuantitatif Nyata */}
          <div className="space-y-1 pt-0.5">
            <div className="text-[11px] font-bold text-zinc-300 flex items-center gap-1">
              <Activity className="w-3.5 h-3.5 text-emerald-400" />
              <span>Kenapa Berpotensi Jadi Top Gainer +20%+ Berikutnya:</span>
            </div>
            <ul className="space-y-1 text-[11px] text-zinc-300 leading-relaxed">
              {coin.reasons.map((reason, idx) => (
                <li key={idx}>• {reason}</li>
              ))}
            </ul>
          </div>
        </div>

        {/* Tombol Aksi */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
          <button
            type="button"
            onClick={() => onSelectCoinWithTf(coin.pair, '15')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white text-zinc-950 hover:bg-zinc-200 font-bold text-xs transition-colors"
          >
            <span>Buka Chart 15m</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onLockGainer(coin)}
            disabled={locked}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold text-xs transition-colors ${
              locked
                ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 cursor-default'
                : 'bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300'
            }`}
          >
            <Lock className="w-3.5 h-3.5" />
            <span>{locked ? 'Posisi Terkunci' : 'Saya Buy · Kunci Posisi'}</span>
          </button>
        </div>
      </div>
    );
  };

  return (
    <section className="rounded-2xl border border-fuchsia-500/25 bg-[#10141E] p-5 space-y-5">
      {/* Header Utama */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-fuchsia-500/15 border border-fuchsia-500/35 text-[11px] font-bold text-fuchsia-300">
              <Rocket className="w-3.5 h-3.5" />
              PRE-SURGE RADAR (+20%+) &amp; INDODAX TOP GAINERS
            </span>
            {gainers && (
              <span className="text-[11px] text-zinc-400 font-mono">
                {gainers.scannedPairs} koin dipindai → {gainers.orderflowAnalyzed} dianalisis
                mendalam (15m/1H + Orderbook +20%) · {formatWibTime(gainers.updatedAt)} WIB
              </span>
            )}
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight flex items-center gap-2">
            <Flame className="w-5 h-5 text-amber-400 shrink-0" />
            <span>
              Deteksi Dini Calon Top Gainer (+20%+) — Menit &amp; Jam Sebelum Meledak
            </span>
          </h2>
          <p className="text-xs sm:text-sm text-zinc-400 max-w-3xl leading-relaxed">
            Berbeda dari tab Top Gainers biasa yang baru menampilkan koin <em>setelah</em> naik
            +20%+, radar ini mencari koin fase awal (<code className="text-zinc-300">-1% s/d +14%</code>)
            yang sedang mengalami <strong>Bollinger Squeeze</strong>, <strong>Volume Ignition 15m</strong>,{' '}
            <strong>Akumulasi Order Paus</strong>, dan <strong>Ask Vacuum tipis hingga +20%</strong>.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isLoading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-white/[0.1] bg-white/[0.04] hover:bg-white/[0.09] text-xs font-semibold text-zinc-200 transition-colors disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Pindai Pre-Surge</span>
        </button>
      </div>

      {/* 4 Kartu Statistik Ringkas */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
        <div className="rounded-xl bg-[#0B0F17] border border-emerald-500/25 px-3.5 py-2.5">
          <div className="text-[11px] text-emerald-300 font-semibold">
            Siap Breakout (+20% Potential)
          </div>
          <div className="text-lg font-mono font-extrabold text-white mt-0.5">
            {buyBreakouts.length} Koin
          </div>
          <div className="text-[10px] text-zinc-400">Fase Ignition / Squeeze terkonfirmasi</div>
        </div>
        <div className="rounded-xl bg-[#0B0F17] border border-sky-500/25 px-3.5 py-2.5">
          <div className="text-[11px] text-sky-300 font-semibold">
            Akumulasi Dini (1–12 Jam)
          </div>
          <div className="text-lg font-mono font-extrabold text-white mt-0.5">
            {earlyRadar.length} Koin
          </div>
          <div className="text-[10px] text-zinc-400">Mulai diserap order beli paus</div>
        </div>
        <div className="rounded-xl bg-[#0B0F17] border border-amber-500/25 px-3.5 py-2.5">
          <div className="text-[11px] text-amber-300 font-semibold">
            Sudah Naik ≥ +20% Hari Ini
          </div>
          <div className="text-lg font-mono font-extrabold text-amber-300 mt-0.5">
            {over20Count} Koin
          </div>
          <div className="text-[10px] text-zinc-400">Live di papan Top Gainers Indodax</div>
        </div>
        <div className="rounded-xl bg-[#0B0F17] border border-rose-500/25 px-3.5 py-2.5">
          <div className="text-[11px] text-rose-300 font-semibold">
            Alarm Paus Jual / Dump
          </div>
          <div className="text-lg font-mono font-extrabold text-rose-300 mt-0.5">
            {whaleSellAlerts.length} Koin
          </div>
          <div className="text-[10px] text-zinc-400">Wajib dihindari agar tidak minus</div>
        </div>
      </div>

      {/* Panduan Strategi Bebas Risiko (TP 1 + Geser SL ke BEP) */}
      <div className="rounded-xl border border-amber-500/30 bg-amber-500/[0.06] px-4 py-3 flex items-start gap-2.5 text-xs text-amber-200/90">
        <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong>Cara Aman Menangkap Lonjakan +20%+ Tanpa Rugi:</strong> Gunakan maks{' '}
          <strong>15%–25% modal</strong> dengan <strong>Limit Order</strong>. Begitu harga menyentuh{' '}
          <strong>TP 1 (+5%–7%)</strong>, jual 40% posisi lalu <strong>geser Stop Loss ke harga beli (BEP)</strong>{' '}
          sehingga sisa 60% posisi Anda <strong>100% bebas risiko rugi</strong> saat memburu zona Top
          Gainer <strong>+20%+</strong>. <em>(Catatan jujur: sinyal pre-surge berbasis probabilitas data nyata Indodax, bukan jaminan pasti).</em>
        </p>
      </div>

      {error && !gainers && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>Gagal memuat Radar Top Gainer: {error}</span>
        </div>
      )}

      {isLoading && !gainers ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {[0, 1].map((i) => (
            <div
              key={i}
              className="h-72 rounded-2xl border border-white/[0.06] bg-[#141925] animate-pulse"
            />
          ))}
        </div>
      ) : (
        <div className="space-y-6">
          {/* 1. PRE-SURGE +20% SIAP BREAKOUT (Menit / Jam Sebelum Meledak) */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-emerald-300">
              <Zap className="w-4 h-4" />
              <span>
                1. Calon Top Gainer (+20%+) Siap Breakout — Fase Awal Terkonfirmasi ({buyBreakouts.length})
              </span>
            </div>

            {buyBreakouts.length === 0 ? (
              <div className="rounded-xl border border-white/[0.07] bg-[#0B0F17] p-5 text-center space-y-1">
                <div className="text-xs font-bold text-zinc-200">
                  Belum Ada Koin Fase Awal yang Lulus Konfirmasi Penuh Pre-Surge Saat Ini
                </div>
                <p className="text-[11px] text-zinc-400 max-w-xl mx-auto">
                  Sistem hanya meloloskan koin likuid (≥ Rp 1 Miliar, spread ≤ 0,42%) yang punya arus
                  beli ≥ 62%, order paus aktif, &amp; struktur 15m naik. Pantau kandidat akumulasi dini di bawah!
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                {buyBreakouts.map((coin) => renderPreSurgeCard(coin, true))}
              </div>
            )}
          </div>

          {/* 2. RADAR AKUMULASI DINI (1–12 Jam Sebelum Breakout) */}
          {earlyRadar.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-sky-300">
                <Gauge className="w-4 h-4" />
                <span>
                  2. Radar Akumulasi Dini — Coiling Beberapa Jam Sebelum Spike ({earlyRadar.length})
                </span>
              </div>
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                {earlyRadar.map((coin) => renderPreSurgeCard(coin, false))}
              </div>
            </div>
          )}

          {/* 3. PAPAN LIVE TOP GAINERS RESMI INDODAX HARI INI (Mirip Aplikasi Indodax + Filter Anti-Pucuk!) */}
          {liveTopGainers.length > 0 && (
            <div className="space-y-3 pt-3 border-t border-white/[0.07]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-amber-300">
                  <Trophy className="w-4 h-4" />
                  <span>
                    3. Papan Live Top Gainers Resmi Indodax Hari Ini (Top 10 Kenaikan 24 Jam)
                  </span>
                </div>
                <span className="text-[11px] text-zinc-400">
                  Koin yang <strong>sudah</strong> naik tinggi hari ini — cek status sebelum FOMO!
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {liveTopGainers.map((g) => {
                  const isDangerTop = g.statusTag.includes('RAWAN') || g.statusTag.includes('FOMO');
                  return (
                    <div
                      key={g.pair}
                      onClick={() => onSelectCoinWithTf(g.pair, '15')}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectCoinWithTf(g.pair, '15');
                        }
                      }}
                      className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                        g.isOver20pct
                          ? 'bg-[#131B1A] border-emerald-500/35 hover:border-emerald-400/60'
                          : 'bg-[#0D121B] border-white/[0.07] hover:border-white/[0.18]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-6 h-6 rounded-lg bg-white/[0.06] text-[11px] font-mono font-bold text-zinc-300 flex items-center justify-center shrink-0">
                          #{g.rank}
                        </span>
                        <TokenAvatar symbol={g.baseAsset} size="sm" />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs sm:text-sm font-extrabold text-white">
                              {g.symbol}
                            </span>
                            {g.isOver20pct && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-[9px] font-extrabold text-emerald-300">
                                ≥ +20%
                              </span>
                            )}
                          </div>
                          <div
                            className={`text-[10px] truncate ${
                              isDangerTop ? 'text-amber-300' : 'text-zinc-400'
                            }`}
                          >
                            {g.statusTag}
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="text-xs sm:text-sm font-mono font-extrabold text-emerald-400 num-tabular">
                          +{g.change24hPercent.toFixed(2)}%
                        </div>
                        <div className="text-[11px] font-mono text-zinc-300 num-tabular">
                          {formatIdrPrice(g.lastPrice)}
                        </div>
                        <div className="text-[10px] font-mono text-zinc-500">
                          Vol {formatCompactIdr(g.volume24hIdr)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 4. ALARM ORDER PAUS JUAL / DISTRIBUSI */}
          {whaleSellAlerts.length > 0 && (
            <div className="space-y-3 pt-3 border-t border-white/[0.07]">
              <div className="flex items-center gap-2 text-sm font-bold text-rose-300">
                <AlertTriangle className="w-4 h-4 text-rose-400" />
                <span>
                  4. Alarm Paus JUAL Besar / Distribusi — Waspada Potensi Turun ({whaleSellAlerts.length})
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {whaleSellAlerts.map((ws) => (
                  <div
                    key={ws.pair}
                    className="rounded-xl border border-rose-500/40 bg-rose-500/[0.08] p-4 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <TokenAvatar symbol={ws.baseAsset} size="sm" />
                        <div>
                          <div className="text-sm font-extrabold text-white">{ws.symbol}</div>
                          <div className="text-[11px] font-mono text-rose-300">
                            {formatIdrPrice(ws.lastPrice)} ({formatPercent(ws.change24hPercent)})
                          </div>
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-rose-500/25 border border-rose-500/50 text-[10px] font-extrabold text-rose-200">
                        {ws.sellFlowPct.toFixed(0)}% JUAL
                      </span>
                    </div>
                    <p className="text-[11px] text-rose-100/90 leading-relaxed">
                      {ws.warningReason}
                    </p>
                    <button
                      type="button"
                      onClick={() => onSelectCoinWithTf(ws.pair, '15')}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-200 hover:text-white underline underline-offset-2"
                    >
                      <span>Cek Chart 15m (Jangan FOMO)</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
