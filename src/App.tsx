/**
 * Root Layout — IndodaxPulse Pro Crypto Analysis, Scalping & Real-Time News Platform.
 *
 * 5 Tab Utama yang Rapi & Nyaman:
 * 1. `Chart & Analisis`: Hero koin + Sinyal + Candlestick (EMA 9/21/50) + RSI + Analisis 7 Indikator & Entry Bertahap + Orderbook + Kalkulator/Paper Trading
 * 2. `Proyeksi & Saran Buy`: Proyeksi 6/6 Gerbang Anti-Minus, Perisai Modal & Target Harian, + Kandidat Buy Harian
 * 3. `Top Gainers (+20%)`: Deteksi Dini Calon Top Gainer (+20%+) menit/jam sebelum spike + Papan Live Top Gainers Resmi Indodax
 * 4. `Berita & Sesi Pasar`: Jam buka/tutup sesi pasar dunia (WIB), Fear & Greed Index, Calling Koin dari Berita, & Feed Berita Crypto real-time
 * 5. `Volume & Semua Koin`: Seluruh 430+ pasar IDR dengan pencarian, filter, bintang favorit, & grafik mini di setiap koin
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Flame,
  Globe2,
  Newspaper,
  Send,
  Target,
  Wifi,
} from 'lucide-react';
import { DailyBuyPicks } from './components/analysis/DailyBuyPicks';
import { DeepAnalysisPanel } from './components/analysis/DeepAnalysisPanel';
import { ForecastRadar } from './components/analysis/ForecastRadar';
import { LockedBuyPositionsBar } from './components/analysis/LockedBuyPositionsBar';
import { OrderbookTranslator } from './components/analysis/OrderbookTranslator';
import { SignalSummary } from './components/analysis/SignalSummary';
import { TopGainersRadar } from './components/analysis/TopGainersRadar';
import { TradeAdvisorCard } from './components/analysis/TradeAdvisorCard';
import { PriceChart } from './components/chart/PriceChart';
import { RsiPanel } from './components/chart/RsiPanel';
import { BeginnerGuideModal } from './components/layout/BeginnerGuideModal';
import { Header } from './components/layout/Header';
import { CoinNewsPanel } from './components/news/CoinNewsPanel';
import { MarketNewsHub } from './components/news/MarketNewsHub';
import { CoinRadar } from './components/screener/CoinRadar';
import { FavoritesBar } from './components/screener/FavoritesBar';
import { PaperTradingSimulator } from './components/tools/PaperTradingSimulator';
import { RiskShieldPanel } from './components/tools/RiskShieldPanel';
import { ScalpingCalculator } from './components/tools/ScalpingCalculator';
import { TelegramAlertModal } from './components/tools/TelegramAlertModal';
import { useCoinNews } from './hooks/useCoinNews';
import { useFavorites } from './hooks/useFavorites';
import { useLockedPositions } from './hooks/useLockedPositions';
import { useMarketData } from './hooks/useMarketData';
import { useMarketForecast } from './hooks/useMarketForecast';
import { useMarketNews } from './hooks/useMarketNews';
import { useTelegramAlerts } from './hooks/useTelegramAlerts';
import { useTopGainers } from './hooks/useTopGainers';
import { SUPPORTED_COINS, type TimeframeOption } from './types/market';

type MainView = 'studio' | 'picks' | 'gainers' | 'news' | 'markets';
type ExecutionTab = 'calculator' | 'paper';

const USER_CAPITAL_KEY = 'indodax_user_capital_idr_v1';
const DEFAULT_USER_CAPITAL_IDR = 500_000;

function loadUserCapital(): number {
  try {
    const raw = window.localStorage.getItem(USER_CAPITAL_KEY);
    if (!raw) return DEFAULT_USER_CAPITAL_IDR;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed >= 10_000 && parsed <= 1_000_000_000
      ? Math.round(parsed)
      : DEFAULT_USER_CAPITAL_IDR;
  } catch {
    return DEFAULT_USER_CAPITAL_IDR;
  }
}

export const App: React.FC = () => {
  const [selectedPair, setSelectedPair] = useState<string>('solidr');
  const [timeframe, setTimeframe] = useState<TimeframeOption>('15');
  const [mainView, setMainView] = useState<MainView>('studio');
  const [execTab, setExecTab] = useState<ExecutionTab>('calculator');
  const [isGuideOpen, setIsGuideOpen] = useState<boolean>(false);
  const [isAlertModalOpen, setIsAlertModalOpen] = useState<boolean>(false);
  const [browserAlertsEnabled, setBrowserAlertsEnabled] = useState<boolean>(false);
  const [hasOpenPaperPosition, setHasOpenPaperPosition] = useState<boolean>(false);
  const [userCapitalIdr, setUserCapitalIdr] = useState<number>(loadUserCapital);
  const notifiedPairsRef = useRef<Set<string>>(new Set());

  const {
    positions: lockedPositions,
    lockPosition,
    unlockPosition,
    isPositionLocked,
  } = useLockedPositions();

  const handleToggleBrowserAlerts = async () => {
    if (browserAlertsEnabled) {
      setBrowserAlertsEnabled(false);
      return;
    }
    if (typeof window !== 'undefined' && 'Notification' in window) {
      try {
        const perm =
          Notification.permission === 'granted'
            ? 'granted'
            : await Notification.requestPermission();
        if (perm === 'granted') {
          setBrowserAlertsEnabled(true);
          new Notification('IndodaxPulse Notifikasi Aktif', {
            body: 'Anda akan langsung diberi tahu saat ada koin lulus 6/6 Gerbang Anti-Minus.',
          });
          return;
        }
      } catch {
        // Fallback ke mode in-app
      }
    }
    setBrowserAlertsEnabled(true);
  };

  const handleChangeUserCapital = (next: number) => {
    setUserCapitalIdr(next);
    try {
      window.localStorage.setItem(USER_CAPITAL_KEY, String(next));
    } catch {
      // Abaikan error storage
    }
  };

  const searchInputRef = useRef<HTMLInputElement>(null);
  const { favorites, toggleFavorite, isFavorite } = useFavorites();

  const {
    market,
    screener,
    dailyPicks,
    totalCoins,
    connectionState,
    errorMessage,
    isLoadingMarket,
    isLoadingScreener,
    refetchNow,
  } = useMarketData(selectedPair, timeframe);

  const {
    news,
    isLoading: isLoadingNews,
    refetchNews,
  } = useMarketNews();

  const {
    forecast,
    isLoading: isLoadingForecast,
    error: forecastError,
    refetchForecast,
  } = useMarketForecast(screener);

  const {
    gainers,
    isLoading: isLoadingGainers,
    error: gainersError,
    refetchGainers,
  } = useTopGainers(screener);

  const {
    config: tgConfig,
    serverBotStatus,
    isConfigured: isTgConfigured,
    lastAlertStatus: lastTgStatus,
    refreshServerBotStatus,
    saveAndEnable: saveTgConfig,
    toggleEnabled: toggleTgEnabled,
    toggleSoundEnabled: toggleTgSoundEnabled,
    clearConfig: clearTgConfig,
    sendTestAlert: sendTestTg,
  } = useTelegramAlerts(forecast, gainers);

  const activeCoin = useMemo(() => {
    const fromScreener = screener.find((c) => c.pair === selectedPair);
    if (fromScreener) return fromScreener;
    const fromFallback = SUPPORTED_COINS.find((c) => c.pair === selectedPair);
    if (fromFallback) return fromFallback;
    const base = selectedPair.replace(/idr$/i, '').toUpperCase();
    return { pair: selectedPair, symbol: `${base}/IDR`, baseAsset: base, name: base };
  }, [screener, selectedPair]);

  const {
    coinNews,
    isLoading: isLoadingCoinNews,
    refetchCoinNews,
  } = useCoinNews(selectedPair, activeCoin.name);

  const handleSelectCoin = (pair: string) => {
    setSelectedPair(pair);
    setMainView('studio');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectCoinWithTf = (pair: string, tf: TimeframeOption) => {
    setSelectedPair(pair);
    setTimeframe(tf);
    setMainView('studio');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleFocusSearch = () => {
    searchInputRef.current?.focus();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const activeCoinNewsCall = useMemo(() => {
    return news?.coinCalls?.find((c) => c.pair === selectedPair) ?? null;
  }, [news, selectedPair]);

  const enrichedAdvisor = useMemo(() => {
    if (!market?.advisor) return market?.advisor;
    if (coinNews && (coinNews.articles.length > 0 || coinNews.riskAlert)) {
      const topHeadline = coinNews.articles[0]?.title ?? null;
      return {
        ...market.advisor,
        newsSentiment: coinNews.riskAlert ? 'bearish' : coinNews.sentiment,
        newsHeadline: topHeadline,
        newsNote:
          coinNews.riskAlert ??
          (topHeadline
            ? `Berita Resmi Indodax: "${topHeadline}"`
            : market.advisor.newsNote),
      };
    }
    if (!activeCoinNewsCall) return market.advisor;
    const sentiment: 'bullish' | 'bearish' | 'neutral' =
      activeCoinNewsCall.callType === 'POTENSI NAIK'
        ? 'bullish'
        : activeCoinNewsCall.callType === 'WASPADA'
          ? 'bearish'
          : 'neutral';
    return {
      ...market.advisor,
      newsSentiment: sentiment,
      newsHeadline: activeCoinNewsCall.headline,
      newsNote: `${activeCoinNewsCall.source}: "${activeCoinNewsCall.headline}"`,
    };
  }, [market?.advisor, coinNews, activeCoinNewsCall]);

  const newsCallsCount = news?.coinCalls?.length ?? 0;

  // Kirim Notifikasi Browser HP otomatis HANYA saat ada Saran Buy Resmi 6/6 (100% sinkron website & Telegram)
  useEffect(() => {
    if (!browserAlertsEnabled) return;
    if (
      typeof window === 'undefined' ||
      !('Notification' in window) ||
      Notification.permission !== 'granted'
    ) {
      return;
    }

    for (const coin of forecast?.actionableBuys ?? []) {
      const key = `g6:${coin.pair}`;
      if (notifiedPairsRef.current.has(key)) continue;
      notifiedPairsRef.current.add(key);
      try {
        new Notification(`🚀 SARAN BUY RESMI 6/6: ${coin.symbol}`, {
          body: `Limit Rp ${Math.round(coin.limitEntryPrice).toLocaleString('id-ID')} · TP1 +${coin.tp1Pct.toFixed(1)}% · SL -${coin.slPct.toFixed(1)}%`,
        });
      } catch {
        // Abaikan jika OS memblokir notifikasi
      }
    }
  }, [browserAlertsEnabled, forecast]);

  return (
    <div
      className="min-h-[100dvh] bg-[#0B0E14] text-zinc-100 flex flex-col overflow-x-clip"
      style={{
        backgroundImage:
          'radial-gradient(ellipse 75% 32% at 50% -8%, rgba(16, 185, 129, 0.08), transparent)',
      }}
    >
      {/* 1. Top Navigation Bar + Logo + Search 400+ Koin */}
      <Header
        selectedPair={selectedPair}
        onSelectPair={handleSelectCoin}
        screener={screener}
        updatedAt={market?.updatedAt ?? null}
        isFavorite={isFavorite}
        onToggleFavorite={toggleFavorite}
        connectionState={connectionState}
        errorMessage={errorMessage}
        onRefresh={refetchNow}
        onOpenGuide={() => setIsGuideOpen(true)}
        searchInputRef={searchInputRef}
      />

      <main className="flex-1 max-w-[1480px] w-full mx-auto px-4 sm:px-6 py-5 sm:py-6 space-y-6">
        {/* Status Halus Reconnecting */}
        {connectionState === 'reconnecting' && errorMessage && (
          <div className="rounded-2xl border border-amber-500/25 bg-[#151820] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-200">
            <div className="flex items-center gap-2">
              <Wifi className="w-4 h-4 text-amber-400 shrink-0 animate-pulse" />
              <span>
                <strong>Menyambungkan ulang...</strong> ({errorMessage}). Menampilkan data
                terakhir yang tersimpan.
              </span>
            </div>
            <button
              type="button"
              onClick={refetchNow}
              className="px-3 py-1 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-amber-200 font-semibold"
            >
              Muat Ulang
            </button>
          </div>
        )}

        {connectionState === 'error' && errorMessage && (
          <div className="rounded-2xl border border-rose-500/30 bg-[#1A1318] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-200">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>
                <strong>Gagal terhubung ke Backend Rust:</strong> {errorMessage}.
              </span>
            </div>
            <button
              type="button"
              onClick={refetchNow}
              className="px-3 py-1 rounded-full bg-rose-500/20 hover:bg-rose-500/30 text-rose-100 font-semibold"
            >
              Coba Lagi
            </button>
          </div>
        )}

        {/* 2. Koin Favorit Anda — Tampil Pertama di Halaman Awal dengan Grafik Mini */}
        <FavoritesBar
          favorites={favorites}
          screener={screener}
          selectedPair={selectedPair}
          onSelectPair={handleSelectCoin}
          onToggleFavorite={toggleFavorite}
          onAddFavoriteClick={handleFocusSearch}
        />

        {/* 3. Navigasi 4 Tab Utama (Desktop & Tablet — di HP diganti Bottom Nav Bar native) */}
        <div className="hidden md:flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-3">
          <div className="inline-flex flex-wrap items-center gap-1.5 bg-[#12161F] p-1 rounded-2xl border border-white/[0.06]">
            <button
              type="button"
              onClick={() => setMainView('studio')}
              className={`inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all ${mainView === 'studio'
                  ? 'bg-white text-zinc-950 shadow-sm'
                  : 'text-zinc-400 hover:text-white'
                }`}
            >
              <BarChart3 className="w-4 h-4" />
              <span>Chart &amp; Analisis</span>
              <span
                className={`text-[11px] font-mono px-1.5 py-0.5 rounded-md ${mainView === 'studio'
                    ? 'bg-zinc-900/10 text-zinc-900'
                    : 'bg-white/[0.06] text-zinc-300'
                  }`}
              >
                {activeCoin.baseAsset}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setMainView('picks')}
              className={`inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all ${mainView === 'picks'
                  ? 'bg-white text-zinc-950 shadow-sm'
                  : 'text-zinc-400 hover:text-white'
                }`}
            >
              <Target className="w-4 h-4" />
              <span>Proyeksi &amp; Saran Buy</span>
              {(forecast?.actionableBuys.length ?? 0) > 0 && (
                <span
                  className={`text-[11px] font-mono px-1.5 py-0.5 rounded-md ${mainView === 'picks'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-emerald-500/15 text-emerald-400'
                    }`}
                >
                  {forecast?.actionableBuys.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setMainView('gainers')}
              className={`inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all ${mainView === 'gainers'
                  ? 'bg-white text-zinc-950 shadow-sm'
                  : 'text-zinc-400 hover:text-white'
                }`}
            >
              <Flame className={`w-4 h-4 ${mainView === 'gainers' ? 'text-amber-600' : 'text-amber-400'}`} />
              <span>Top Gainers (+20%)</span>
              {(gainers?.buyBreakouts.length ?? 0) > 0 ? (
                <span
                  className={`text-[11px] font-mono px-1.5 py-0.5 rounded-md ${mainView === 'gainers'
                      ? 'bg-fuchsia-600 text-white'
                      : 'bg-fuchsia-500/20 text-fuchsia-300'
                    }`}
                >
                  {gainers?.buyBreakouts.length} Pre
                </span>
              ) : (gainers?.over20pctTodayCount ?? 0) > 0 ? (
                <span
                  className={`text-[11px] font-mono px-1.5 py-0.5 rounded-md ${mainView === 'gainers'
                      ? 'bg-amber-600 text-white'
                      : 'bg-amber-500/15 text-amber-300'
                    }`}
                >
                  {gainers?.over20pctTodayCount}
                </span>
              ) : null}
            </button>

            <button
              type="button"
              onClick={() => setMainView('news')}
              className={`inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all ${mainView === 'news'
                  ? 'bg-white text-zinc-950 shadow-sm'
                  : 'text-zinc-400 hover:text-white'
                }`}
            >
              <Newspaper className="w-4 h-4" />
              <span>Berita &amp; Sesi Pasar</span>
              {newsCallsCount > 0 && (
                <span
                  className={`text-[11px] font-mono px-1.5 py-0.5 rounded-md ${mainView === 'news'
                      ? 'bg-sky-600 text-white'
                      : 'bg-sky-500/15 text-sky-300'
                    }`}
                >
                  {newsCallsCount} Call
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setMainView('markets')}
              className={`inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all ${mainView === 'markets'
                  ? 'bg-white text-zinc-950 shadow-sm'
                  : 'text-zinc-400 hover:text-white'
                }`}
            >
              <Globe2 className="w-4 h-4" />
              <span>Volume &amp; Semua Koin</span>
              {totalCoins > 0 && (
                <span
                  className={`text-[11px] font-mono px-1.5 py-0.5 rounded-md ${mainView === 'markets'
                      ? 'bg-zinc-900/10 text-zinc-900'
                      : 'bg-white/[0.06] text-zinc-300'
                    }`}
                >
                  {totalCoins}
                </span>
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={() => setIsAlertModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-sky-500/35 bg-sky-500/10 hover:bg-sky-500/20 text-xs font-bold text-sky-300 transition-colors"
          >
            <Send className="w-4 h-4" />
            <span>Bot Telegram &amp; Alarm</span>
            {((isTgConfigured && tgConfig.enabled) || browserAlertsEnabled) && (
              <span className="w-2 h-2 rounded-full bg-sky-400 animate-pulse" />
            )}
          </button>
        </div>

        {/* Tombol Cepat Bot Telegram Instan khusus Mobile */}
        <div className="md:hidden flex items-center justify-between gap-2 rounded-xl border border-sky-500/25 bg-sky-500/[0.06] px-3 py-2">
          <div className="flex items-center gap-2 text-xs text-sky-200 font-semibold">
            <Send className="w-4 h-4 text-sky-400 shrink-0" />
            <span>
              {isTgConfigured && tgConfig.enabled
                ? 'Bot Telegram Buy Aktif (< 1 dtk)'
                : 'Aktifkan Bot Telegram Instan (< 1 dtk)'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setIsAlertModalOpen(true)}
            className="px-3 py-1 rounded-lg bg-sky-400 hover:bg-sky-300 text-zinc-950 font-bold text-[11px] shrink-0"
          >
            {isTgConfigured && tgConfig.enabled ? 'Atur Bot' : 'Pasang Bot'}
          </button>
        </div>

        {/* Banner Global Sinkron 100% dengan Telegram bila ada Saran Buy Resmi 6/6 Aktif */}
        {(forecast?.actionableBuys.length ?? 0) > 0 && mainView !== 'picks' && (
          <div className="rounded-2xl border border-emerald-500/40 bg-gradient-to-r from-emerald-500/15 via-emerald-500/10 to-sky-500/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-emerald-100">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500 text-zinc-950 font-extrabold text-[11px]">
                SARAN BUY RESMI 6/6 ({forecast?.actionableBuys.length})
              </span>
              <span className="font-semibold">
                {(forecast?.actionableBuys ?? []).map((c) => c.symbol).join(' · ')}
              </span>
              <span className="text-emerald-200/80 hidden sm:inline">
                (100% sinkron dengan notifikasi Telegram)
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setMainView('picks');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold text-xs shrink-0"
            >
              Lihat Harga Entry &amp; TP/SL →
            </button>
          </div>
        )}

        {/* Banner Cepat Radar Scalping Cuan Harian (15m + Order Flow Live) saat belum ada 6/6 Swing Buy */}
        {(forecast?.actionableBuys.length ?? 0) === 0 &&
          dailyPicks.length > 0 &&
          mainView !== 'picks' && (
            <div className="rounded-2xl border border-sky-500/35 bg-gradient-to-r from-sky-500/15 via-emerald-500/10 to-transparent px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-sky-100">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-sky-400 text-zinc-950 font-extrabold text-[11px]">
                  ⚡ SCALPING CUAN HARIAN 15M ({dailyPicks.length})
                </span>
                <span className="font-semibold">
                  {dailyPicks
                    .slice(0, 4)
                    .map((p) => `${p.symbol} (Net +${p.netProfitPct.toFixed(1)}%)`)
                    .join(' · ')}
                </span>
                <span className="text-sky-200/80 hidden sm:inline">
                  — Terverifikasi Chart 15m + Order Flow Beli Live Indodax
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMainView('picks');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="px-3.5 py-1.5 rounded-xl bg-sky-400 hover:bg-sky-300 text-zinc-950 font-bold text-xs shrink-0"
              >
                Lihat Entry &amp; Cuan Rupiah →
              </button>
            </div>
          )}

        {/* Banner Cepat Deteksi Dini Calon Top Gainer (+20%+) bila ada koin Siap Breakout */}
        {(gainers?.buyBreakouts.length ?? 0) > 0 &&
          mainView !== 'gainers' &&
          mainView !== 'picks' && (
            <div className="rounded-2xl border border-fuchsia-500/35 bg-gradient-to-r from-fuchsia-500/15 via-amber-500/10 to-emerald-500/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-fuchsia-100">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-fuchsia-500 text-zinc-950 font-extrabold text-[11px]">
                  🚀 PRE-SURGE +20% ({gainers?.buyBreakouts.length})
                </span>
                <span className="font-semibold">
                  {(gainers?.buyBreakouts ?? [])
                    .map((c) => `${c.symbol} (${c.surge20pctReadiness}/100)`)
                    .join(' · ')}
                </span>
                <span className="text-fuchsia-200/80 hidden sm:inline">
                  — Terdeteksi di fase awal sebelum lonjakan besar
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMainView('gainers');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="px-3.5 py-1.5 rounded-xl bg-fuchsia-400 hover:bg-fuchsia-300 text-zinc-950 font-bold text-xs shrink-0"
              >
                Buka Radar Top Gainers (+20%) →
              </button>
            </div>
          )}

        {/* Posisi Buy Terkunci Permanen (tampil di semua tab sampai user tutup sendiri) */}
        <LockedBuyPositionsBar
          positions={lockedPositions}
          screener={screener}
          onSelectPair={handleSelectCoin}
          onUnlockPosition={unlockPosition}
        />

        {/* 4. Konten Tab Aktif */}
        {mainView === 'studio' && (
          <div className="space-y-5">
            {/* Alarm Darurat Merah: Detektor Jebakan Volume Jual / Distribusi Paus (seperti EDEN) */}
            {market?.isVolumeTrap && market.volumeTrapWarning && (
              <div className="rounded-2xl border-2 border-rose-500/60 bg-gradient-to-r from-[#2A111A] via-[#211018] to-[#1A1016] p-4 flex items-start gap-3 shadow-lg shadow-rose-950/30">
                <AlertTriangle className="w-6 h-6 text-rose-400 shrink-0 mt-0.5 animate-pulse" />
                <div className="space-y-1">
                  <div className="text-sm sm:text-base font-extrabold text-rose-300 tracking-tight">
                    ALARM BAHAYA: JEBAKAN VOLUME JUAL / DUMPING TERDETEKSI!
                  </div>
                  <p className="text-xs sm:text-sm text-rose-100/90 leading-relaxed">
                    {market.volumeTrapWarning}
                  </p>
                  <p className="text-[11px] text-rose-200/75">
                    Jangan tergiur volume besar saat harga sedang merah/jatuh dari puncak 24j. Jika
                    sudah terlanjur punya, patuhi batas Cut Loss maksimal 1–2% — jangan ditahan!
                  </p>
                </div>
              </div>
            )}

            <SignalSummary
              market={market}
              coinName={activeCoin.name}
              baseAsset={activeCoin.baseAsset}
              isFavorite={isFavorite(selectedPair)}
              onToggleFavorite={() => toggleFavorite(selectedPair)}
            />

            <TradeAdvisorCard
              advisor={enrichedAdvisor}
              pair={selectedPair}
              symbol={market?.symbol ?? activeCoin.symbol}
              livePrice={market?.lastPrice ?? 0}
              userCapitalIdr={userCapitalIdr}
              onOpenNewsTab={() => {
                setMainView('news');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Kiri (8 kol): Candlestick (EMA 9/21/50) -> RSI -> Analisis 7 Indikator & Entry Bertahap */}
              <div className="lg:col-span-8 flex flex-col gap-5">
                <PriceChart
                  pair={selectedPair}
                  symbol={market?.symbol ?? activeCoin.symbol}
                  timeframe={timeframe}
                  onChangeTimeframe={setTimeframe}
                  candles={market?.candles ?? []}
                  ema9={market?.ema9 ?? []}
                  ema21={market?.ema21 ?? []}
                  ema50={market?.ema50 ?? []}
                  rsiSeries={market?.rsi.series ?? []}
                  rsiValue={market?.rsi.value ?? null}
                  lastPrice={market?.lastPrice ?? 0}
                  tradePlan={market?.tradePlan}
                  isLoading={isLoadingMarket}
                />

                <RsiPanel rsi={market?.rsi ?? null} />

                <CoinNewsPanel
                  symbol={market?.symbol ?? activeCoin.symbol}
                  coinNews={coinNews}
                  isLoading={isLoadingCoinNews}
                  onRefresh={refetchCoinNews}
                  onOpenAllNews={() => {
                    setMainView('news');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                />

                <DeepAnalysisPanel
                  analysis={market?.deepAnalysis}
                  symbol={market?.symbol ?? activeCoin.symbol}
                />
              </div>

              {/* Kanan (4 kol): Orderbook + Tab Dock (Kalkulator | Paper Trading) */}
              <div className="lg:col-span-4 flex flex-col gap-5 lg:sticky lg:top-20">
                <OrderbookTranslator
                  orderbook={market?.orderbook ?? null}
                  activity={market?.activity ?? null}
                  baseAsset={activeCoin.baseAsset}
                />

                <section className="rounded-2xl border border-white/[0.06] bg-[#12161F] overflow-hidden">
                  <div className="grid grid-cols-2 p-1.5 gap-1 border-b border-white/[0.06] bg-[#0E121A]">
                    <button
                      type="button"
                      onClick={() => setExecTab('calculator')}
                      className={`py-2 px-3 rounded-xl text-xs font-semibold transition-colors ${execTab === 'calculator'
                          ? 'bg-white text-zinc-950'
                          : 'text-zinc-400 hover:text-white'
                        }`}
                    >
                      Kalkulator Scalping
                    </button>
                    <button
                      type="button"
                      onClick={() => setExecTab('paper')}
                      className={`py-2 px-3 rounded-xl text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5 ${execTab === 'paper'
                          ? 'bg-white text-zinc-950'
                          : 'text-zinc-400 hover:text-white'
                        }`}
                    >
                      <span>Paper Trading</span>
                      {hasOpenPaperPosition && (
                        <span
                          className="w-2 h-2 rounded-full bg-emerald-500"
                          title="Ada posisi simulasi yang sedang berjalan"
                        />
                      )}
                    </button>
                  </div>

                  <div className={execTab === 'calculator' ? 'block' : 'hidden'}>
                    <ScalpingCalculator
                      livePrice={market?.lastPrice ?? 0}
                      baseAsset={activeCoin.baseAsset}
                      embedded
                    />
                  </div>

                  <div className={execTab === 'paper' ? 'block' : 'hidden'}>
                    <PaperTradingSimulator
                      activePair={selectedPair}
                      activeSymbol={market?.symbol ?? activeCoin.symbol}
                      activeBaseAsset={activeCoin.baseAsset}
                      livePrice={market?.lastPrice ?? 0}
                      screener={screener}
                      onSelectPair={handleSelectCoin}
                      onHasOpenPositionChange={setHasOpenPaperPosition}
                      embedded
                    />
                  </div>
                </section>
              </div>
            </div>
          </div>
        )}

        {mainView === 'picks' && (
          <div className="space-y-6">
            <RiskShieldPanel
              capitalIdr={userCapitalIdr}
              onChangeCapitalIdr={handleChangeUserCapital}
            />

            {/* Kompas Peluang Cuan Harian Real-Time (3 Jalur Terverifikasi Data Resmi Indodax) */}
            <div className="rounded-2xl border border-emerald-500/25 bg-gradient-to-r from-[#0F1A1C] via-[#111722] to-[#141320] p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs font-extrabold text-white">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[10px]">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    REAL-TIME SYNC 2–3,5 DETIK · 100% DATA RESMI INDODAX
                  </span>
                  <span>Kompas 3 Jalur Cuan Harian Anda Saat Ini:</span>
                </div>
                <p className="text-[11px] sm:text-xs text-zinc-300">
                  <strong>1)</strong> Swing 6/6 Gerbang:{' '}
                  <strong className="text-emerald-300">
                    {forecast?.actionableBuys.length ?? 0} koin
                  </strong>{' '}
                  · <strong>2)</strong> Scalping Cepat 15m + Order Flow:{' '}
                  <strong className="text-sky-300">{dailyPicks.length} koin</strong> ·{' '}
                  <strong>3)</strong> Pre-Surge Top Gainer (+20%+):{' '}
                  <strong className="text-fuchsia-300">
                    {(gainers?.buyBreakouts.length ?? 0) + (gainers?.earlyRadar.length ?? 0)} koin
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  refetchNow();
                  refetchForecast();
                  refetchGainers();
                }}
                className="px-3.5 py-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.13] border border-white/[0.1] text-xs font-bold text-white transition-colors"
              >
                Segarkan Semua Radar Sekarang
              </button>
            </div>

            {/* Tampilkan Radar Scalping Cuan Harian 15m langsung di atas bila 6/6 Swing sedang 0 koin agar user langsung melihat peluang harian valid */}
            {(forecast?.actionableBuys.length ?? 0) === 0 && dailyPicks.length > 0 && (
              <DailyBuyPicks
                picks={dailyPicks}
                userCapitalIdr={userCapitalIdr}
                selectedPair={selectedPair}
                isFavorite={isFavorite}
                isPositionLocked={isPositionLocked}
                onLockPick={(pick) =>
                  lockPosition({
                    pair: pick.pair,
                    symbol: pick.symbol,
                    baseAsset: pick.baseAsset,
                    entryPrice: pick.entryPrice,
                    tp1Price: pick.takeProfitPrice,
                    tp2Price: pick.takeProfitPrice * 1.015,
                    slPrice: pick.stopLossPrice,
                    horizonLabel: 'Scalping Harian 15m',
                  })
                }
                onSelectPair={handleSelectCoin}
                onSelectCoinWithTf={handleSelectCoinWithTf}
                onToggleFavorite={toggleFavorite}
                isLoading={isLoadingScreener}
              />
            )}

            <ForecastRadar
              forecast={forecast}
              newsCalls={news?.coinCalls ?? []}
              userCapitalIdr={userCapitalIdr}
              selectedPair={selectedPair}
              isFavorite={isFavorite}
              isPositionLocked={isPositionLocked}
              onLockPosition={(coin) =>
                lockPosition({
                  pair: coin.pair,
                  symbol: coin.symbol,
                  baseAsset: coin.baseAsset,
                  entryPrice: coin.limitEntryPrice,
                  tp1Price: coin.tp1Price,
                  tp2Price: coin.tp2Price,
                  slPrice: coin.slPrice,
                  horizonLabel: coin.etaLabel,
                })
              }
              onSelectCoinWithTf={handleSelectCoinWithTf}
              onToggleFavorite={toggleFavorite}
              isLoading={isLoadingForecast}
              error={forecastError}
              onRefresh={refetchForecast}
            />

            <TopGainersRadar
              gainers={gainers}
              selectedPair={selectedPair}
              isFavorite={isFavorite}
              isPositionLocked={isPositionLocked}
              onLockGainer={(coin) =>
                lockPosition({
                  pair: coin.pair,
                  symbol: coin.symbol,
                  baseAsset: coin.baseAsset,
                  entryPrice: coin.entryLimitPrice,
                  tp1Price: coin.tp1Price,
                  tp2Price: coin.tp2Price,
                  slPrice: coin.slPrice,
                  horizonLabel: coin.horizonLabel,
                })
              }
              onSelectCoinWithTf={handleSelectCoinWithTf}
              onToggleFavorite={toggleFavorite}
              isLoading={isLoadingGainers}
              error={gainersError}
              onRefresh={refetchGainers}
            />

            {(forecast?.actionableBuys.length ?? 0) > 0 || dailyPicks.length === 0 ? (
              <DailyBuyPicks
                picks={dailyPicks}
                userCapitalIdr={userCapitalIdr}
                selectedPair={selectedPair}
                isFavorite={isFavorite}
                isPositionLocked={isPositionLocked}
                onLockPick={(pick) =>
                  lockPosition({
                    pair: pick.pair,
                    symbol: pick.symbol,
                    baseAsset: pick.baseAsset,
                    entryPrice: pick.entryPrice,
                    tp1Price: pick.takeProfitPrice,
                    tp2Price: pick.takeProfitPrice * 1.015,
                    slPrice: pick.stopLossPrice,
                    horizonLabel: 'Scalping Harian 15m',
                  })
                }
                onSelectPair={handleSelectCoin}
                onSelectCoinWithTf={handleSelectCoinWithTf}
                onToggleFavorite={toggleFavorite}
                isLoading={isLoadingScreener}
              />
            ) : null}
          </div>
        )}

        {mainView === 'gainers' && (
          <div className="space-y-6">
            <TopGainersRadar
              gainers={gainers}
              selectedPair={selectedPair}
              isFavorite={isFavorite}
              isPositionLocked={isPositionLocked}
              onLockGainer={(coin) =>
                lockPosition({
                  pair: coin.pair,
                  symbol: coin.symbol,
                  baseAsset: coin.baseAsset,
                  entryPrice: coin.entryLimitPrice,
                  tp1Price: coin.tp1Price,
                  tp2Price: coin.tp2Price,
                  slPrice: coin.slPrice,
                  horizonLabel: coin.horizonLabel,
                })
              }
              onSelectCoinWithTf={handleSelectCoinWithTf}
              onToggleFavorite={toggleFavorite}
              isLoading={isLoadingGainers}
              error={gainersError}
              onRefresh={refetchGainers}
            />
          </div>
        )}

        {mainView === 'news' && (
          <MarketNewsHub
            news={news}
            screener={screener}
            isLoading={isLoadingNews}
            onRefresh={refetchNews}
            onSelectPair={handleSelectCoin}
          />
        )}

        {mainView === 'markets' && (
          <CoinRadar
            coins={screener}
            newsCalls={news?.coinCalls ?? []}
            selectedPair={selectedPair}
            favorites={favorites}
            isFavorite={isFavorite}
            onSelectPair={handleSelectCoin}
            onToggleFavorite={toggleFavorite}
            isLoading={isLoadingScreener}
          />
        )}
      </main>

      <BeginnerGuideModal
        isOpen={isGuideOpen}
        onClose={() => setIsGuideOpen(false)}
      />

      <TelegramAlertModal
        isOpen={isAlertModalOpen}
        onClose={() => setIsAlertModalOpen(false)}
        browserAlertsEnabled={browserAlertsEnabled}
        onToggleBrowserAlerts={handleToggleBrowserAlerts}
        tgConfig={tgConfig}
        serverBotStatus={serverBotStatus}
        isTgConfigured={isTgConfigured}
        lastTgStatus={lastTgStatus}
        onRefreshBotStatus={refreshServerBotStatus}
        onSaveTgConfig={saveTgConfig}
        onToggleTgEnabled={toggleTgEnabled}
        onToggleSoundEnabled={toggleTgSoundEnabled}
        onClearTgConfig={clearTgConfig}
        onSendTestTg={sendTestTg}
      />

      <footer className="border-t border-white/[0.05] py-4 pb-24 md:pb-4 px-4">
        <div className="max-w-[1480px] mx-auto flex flex-wrap items-center justify-center gap-2 text-xs text-zinc-500">
          <img
            src="/images/logo.jpg"
            alt="Logo"
            className="w-5 h-5 rounded-md object-cover opacity-80"
          />
          <span>
            IndodaxPulse · 100% Data Pasar, Harga, Grafik &amp; Berita Resmi Real-Time dari
            Indodax · Alat bantu analisis teknikal, bukan saran finansial mutlak.
          </span>
        </div>
      </footer>

      {/* Navigasi Bawah Khusus Mobile (iOS & Android — Ramah Jempol & Safe Area Notch) */}
      <nav
        aria-label="Navigasi Mobile"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-white/[0.08] bg-[#0D1119]/95 backdrop-blur-xl safe-bottom"
      >
        <div className="grid grid-cols-5 px-1.5 pt-1.5">
          <button
            type="button"
            onClick={() => {
              setMainView('studio');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl text-[10px] font-semibold transition-colors ${mainView === 'studio' ? 'text-emerald-400' : 'text-zinc-400'
              }`}
          >
            <BarChart3 className="w-5 h-5" />
            <span>Chart</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMainView('picks');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`relative flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl text-[10px] font-semibold transition-colors ${mainView === 'picks' ? 'text-emerald-400' : 'text-zinc-400'
              }`}
          >
            <Target className="w-5 h-5" />
            <span>Proyeksi</span>
            {(forecast?.actionableBuys.length ?? 0) > 0 && (
              <span className="absolute top-1 right-3 w-2 h-2 rounded-full bg-emerald-400" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setMainView('gainers');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`relative flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl text-[10px] font-semibold transition-colors ${mainView === 'gainers' ? 'text-fuchsia-400' : 'text-zinc-400'
              }`}
          >
            <Flame className="w-5 h-5" />
            <span>Gainers</span>
            {(gainers?.buyBreakouts.length ?? 0) > 0 && (
              <span className="absolute top-1 right-3 w-2 h-2 rounded-full bg-fuchsia-400" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setMainView('news');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`relative flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl text-[10px] font-semibold transition-colors ${mainView === 'news' ? 'text-emerald-400' : 'text-zinc-400'
              }`}
          >
            <Newspaper className="w-5 h-5" />
            <span>Berita</span>
            {newsCallsCount > 0 && (
              <span className="absolute top-1 right-3 w-2 h-2 rounded-full bg-sky-400" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setMainView('markets');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl text-[10px] font-semibold transition-colors ${mainView === 'markets' ? 'text-emerald-400' : 'text-zinc-400'
              }`}
          >
            <Globe2 className="w-5 h-5" />
            <span>Volume</span>
          </button>
        </div>
      </nav>
    </div>
  );
};

export default App;
