/**
 * Custom hook polling ultra-responsif ke Backend Rust Vercel (`/api/market` dan `/api/screener`).
 *
 * Fitur real-time & ketahanan:
 * - Harga & grafik aktif di-update setiap 1,5 detik (`1500ms`), seluruh 430+ koin setiap 3 detik (`3000ms`)
 * - Otomatis menjeda polling saat tab browser tidak aktif (hemat baterai iOS/Android & kuota Vercel)
 *   dan LANGSUNG mengambil data baru begitu pengguna membuka kembali tab / koneksi internet kembali
 * - Menyimpan cache data terakhir di memori & `sessionStorage` agar tidak pernah blank saat jaringan lambat
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  DailyBuyPick,
  MarketResponse,
  ScreenerCoin,
  ScreenerResponse,
  TimeframeOption,
} from '../types/market';

export type ConnectionState = 'connecting' | 'live' | 'reconnecting' | 'error';

interface UseMarketDataResult {
  market: MarketResponse | null;
  screener: ScreenerCoin[];
  dailyPicks: DailyBuyPick[];
  totalCoins: number;
  connectionState: ConnectionState;
  errorMessage: string | null;
  isLoadingMarket: boolean;
  isLoadingScreener: boolean;
  refetchNow: () => void;
}

const MARKET_POLL_INTERVAL_MS = 2500;
const RETRY_POLL_INTERVAL_MS = 3500;
const SCREENER_POLL_INTERVAL_MS = 5000;
const FETCH_TIMEOUT_MS = 12000;

const MARKET_CACHE_PREFIX = 'indodax_last_market_';
const SCREENER_CACHE_KEY = 'indodax_last_screener_v2';

function isValidMarketCache(data: unknown): data is MarketResponse {
  if (!data || typeof data !== 'object') return false;
  const m = data as Partial<MarketResponse>;
  return (
    typeof m.pair === 'string' &&
    typeof m.symbol === 'string' &&
    typeof m.lastPrice === 'number' &&
    Number.isFinite(m.lastPrice) &&
    m.lastPrice > 0 &&
    Array.isArray(m.candles) &&
    Array.isArray(m.ema9) &&
    Array.isArray(m.ema21) &&
    typeof m.orderbook === 'object' &&
    m.orderbook !== null &&
    typeof m.tradePlan === 'object' &&
    m.tradePlan !== null
  );
}

function readCachedMarket(key: string): MarketResponse | null {
  try {
    const raw = window.sessionStorage.getItem(`${MARKET_CACHE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isValidMarketCache(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function writeCachedMarket(key: string, data: MarketResponse): void {
  try {
    window.sessionStorage.setItem(`${MARKET_CACHE_PREFIX}${key}`, JSON.stringify(data));
  } catch {
    // Abaikan jika kuota sessionStorage penuh
  }
}

function readCachedScreener(): { coins: ScreenerCoin[]; dailyPicks: DailyBuyPick[] } {
  try {
    const raw = window.sessionStorage.getItem(SCREENER_CACHE_KEY);
    if (!raw) return { coins: [], dailyPicks: [] };
    const parsed = JSON.parse(raw) as Partial<ScreenerResponse>;
    const validCoins = Array.isArray(parsed.coins)
      ? parsed.coins.filter(
          (c): c is ScreenerCoin =>
            Boolean(c) &&
            typeof c.pair === 'string' &&
            typeof c.symbol === 'string' &&
            typeof c.lastPrice === 'number' &&
            Number.isFinite(c.lastPrice) &&
            typeof c.volume24hIdr === 'number' &&
            Number.isFinite(c.volume24hIdr)
        )
      : [];
    const validPicks = Array.isArray(parsed.dailyPicks)
      ? parsed.dailyPicks.filter(
          (p): p is DailyBuyPick =>
            Boolean(p) &&
            typeof p.pair === 'string' &&
            typeof p.lastPrice === 'number' &&
            Number.isFinite(p.lastPrice)
        )
      : [];
    return {
      coins: validCoins,
      dailyPicks: validPicks,
    };
  } catch {
    return { coins: [], dailyPicks: [] };
  }
}

function writeCachedScreener(data: ScreenerResponse): void {
  try {
    window.sessionStorage.setItem(SCREENER_CACHE_KEY, JSON.stringify(data));
  } catch {
    // Abaikan jika sessionStorage penuh
  }
}

export function useMarketData(
  pair: string,
  timeframe: TimeframeOption
): UseMarketDataResult {
  const initialKey = `${pair}:${timeframe}`;
  const memoryCacheRef = useRef<Map<string, MarketResponse>>(new Map());
  const latestMarketRef = useRef<MarketResponse | null>(readCachedMarket(initialKey));
  const initialScreener = useRef(readCachedScreener()).current;

  const [market, setMarket] = useState<MarketResponse | null>(
    () => latestMarketRef.current
  );
  const [screener, setScreener] = useState<ScreenerCoin[]>(initialScreener.coins);
  const [dailyPicks, setDailyPicks] = useState<DailyBuyPick[]>(
    initialScreener.dailyPicks
  );
  const [connectionState, setConnectionState] = useState<ConnectionState>('connecting');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoadingMarket, setIsLoadingMarket] = useState<boolean>(
    () => latestMarketRef.current === null
  );
  const [isLoadingScreener, setIsLoadingScreener] = useState<boolean>(
    () => initialScreener.coins.length === 0
  );
  const [manualTrigger, setManualTrigger] = useState<number>(0);

  const activeKeyRef = useRef<string>(initialKey);

  const refetchNow = useCallback(() => {
    setManualTrigger((prev) => prev + 1);
  }, []);

  // 1. Polling endpoint `/api/market?pair={pair}&tf={tf}` setiap 1,5 detik
  useEffect(() => {
    const requestKey = `${pair}:${timeframe}`;
    activeKeyRef.current = requestKey;

    let isCancelled = false;
    let timerId: number | undefined;
    let controller = new AbortController();
    let consecutiveFailures = 0;

    const cachedForKey =
      memoryCacheRef.current.get(requestKey) ?? readCachedMarket(requestKey);
    if (cachedForKey) {
      latestMarketRef.current = cachedForKey;
      setMarket(cachedForKey);
      setIsLoadingMarket(false);
    } else {
      setIsLoadingMarket(latestMarketRef.current === null);
    }

    if (latestMarketRef.current === null) {
      setConnectionState('connecting');
    }

    const scheduleNext = (delay: number) => {
      if (timerId !== undefined) window.clearTimeout(timerId);
      if (!isCancelled && activeKeyRef.current === requestKey) {
        timerId = window.setTimeout(fetchMarket, delay);
      }
    };

    const fetchMarket = async () => {
      if (document.hidden) {
        scheduleNext(MARKET_POLL_INTERVAL_MS);
        return;
      }

      controller.abort();
      controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
      let nextDelay = MARKET_POLL_INTERVAL_MS;

      try {
        const res = await fetch(
          `/api/market?pair=${encodeURIComponent(pair)}&tf=${encodeURIComponent(timeframe)}`,
          { signal: controller.signal }
        );

        if (!res.ok) {
          let detail = `HTTP ${res.status}`;
          try {
            const errJson = (await res.json()) as { error?: string; detail?: string };
            detail = errJson.detail || errJson.error || detail;
          } catch {
            // Abaikan non-JSON
          }
          throw new Error(detail);
        }

        const data = (await res.json()) as MarketResponse;

        if (!isCancelled && activeKeyRef.current === requestKey) {
          consecutiveFailures = 0;
          memoryCacheRef.current.set(requestKey, data);
          writeCachedMarket(requestKey, data);
          latestMarketRef.current = data;

          setMarket(data);
          setConnectionState('live');
          setErrorMessage(null);
          setIsLoadingMarket(false);
        }
      } catch (err) {
        if (isCancelled || activeKeyRef.current !== requestKey) {
          return;
        }

        consecutiveFailures += 1;
        const isAbortTimeout = err instanceof DOMException && err.name === 'AbortError';
        const msg = isAbortTimeout
          ? 'Respon Indodax sedang lambat'
          : err instanceof Error
            ? err.message
            : 'Koneksi ke server terganggu';

        // Toleransi 1x kedipan singkat agar tidak langsung berkedip "Menyambungkan ulang..."
        if (consecutiveFailures >= 2 || latestMarketRef.current === null) {
          setConnectionState(latestMarketRef.current !== null ? 'reconnecting' : 'error');
          setErrorMessage(msg);
        }
        setIsLoadingMarket(false);
        nextDelay = RETRY_POLL_INTERVAL_MS;
      } finally {
        window.clearTimeout(timeoutId);
        scheduleNext(nextDelay);
      }
    };

    const handleWake = () => {
      if (!document.hidden && !isCancelled) {
        if (timerId !== undefined) window.clearTimeout(timerId);
        fetchMarket();
      }
    };

    document.addEventListener('visibilitychange', handleWake);
    window.addEventListener('online', handleWake);
    fetchMarket();

    return () => {
      isCancelled = true;
      document.removeEventListener('visibilitychange', handleWake);
      window.removeEventListener('online', handleWake);
      controller.abort();
      if (timerId !== undefined) window.clearTimeout(timerId);
    };
  }, [pair, timeframe, manualTrigger]);

  // 2. Polling endpoint `/api/screener` setiap 3 detik untuk seluruh 430+ koin + Saran Buy Harian
  useEffect(() => {
    let isCancelled = false;
    let timerId: number | undefined;
    let controller = new AbortController();

    const scheduleNext = (delay: number) => {
      if (timerId !== undefined) window.clearTimeout(timerId);
      if (!isCancelled) {
        timerId = window.setTimeout(fetchScreener, delay);
      }
    };

    const fetchScreener = async () => {
      if (document.hidden) {
        scheduleNext(SCREENER_POLL_INTERVAL_MS);
        return;
      }

      controller.abort();
      controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

      try {
        const res = await fetch('/api/screener', {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as ScreenerResponse;
        if (!isCancelled && Array.isArray(data.coins) && data.coins.length > 0) {
          writeCachedScreener(data);
          setScreener(data.coins);
          if (Array.isArray(data.dailyPicks)) {
            setDailyPicks(data.dailyPicks);
          }
          setIsLoadingScreener(false);
        }
      } catch {
        if (!isCancelled) setIsLoadingScreener(false);
      } finally {
        window.clearTimeout(timeoutId);
        scheduleNext(SCREENER_POLL_INTERVAL_MS);
      }
    };

    const handleWake = () => {
      if (!document.hidden && !isCancelled) {
        if (timerId !== undefined) window.clearTimeout(timerId);
        fetchScreener();
      }
    };

    document.addEventListener('visibilitychange', handleWake);
    window.addEventListener('online', handleWake);
    fetchScreener();

    return () => {
      isCancelled = true;
      document.removeEventListener('visibilitychange', handleWake);
      window.removeEventListener('online', handleWake);
      controller.abort();
      if (timerId !== undefined) window.clearTimeout(timerId);
    };
  }, [manualTrigger]);

  return {
    market,
    screener,
    dailyPicks,
    totalCoins: screener.length,
    connectionState,
    errorMessage,
    isLoadingMarket,
    isLoadingScreener,
    refetchNow,
  };
}
