/**
 * Custom hook untuk polling real-time ke Backend Rust Vercel (`/api/market` dan `/api/screener`).
 *
 * Fitur ketahanan error & efisiensi:
 * - Interval polling 2 detik pada `/api/market` & 5 detik pada `/api/screener` (seluruh koin IDR + Saran Buy Harian)
 * - Menyimpan cache data terakhir di memori & `sessionStorage` sehingga bila API Indodax lambat
 *   atau gagal, layar tetap menampilkan data terakhir dengan status `"Menyambungkan ulang..."` tanpa crash.
 * - Timeout otomatis (9 detik) + `AbortController` agar request lama segera dibatalkan.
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

const MARKET_POLL_INTERVAL_MS = 2000;
const RETRY_POLL_INTERVAL_MS = 2500;
const SCREENER_POLL_INTERVAL_MS = 5000;
const FETCH_TIMEOUT_MS = 9000;

const MARKET_CACHE_PREFIX = 'indodax_last_market_';
const SCREENER_CACHE_KEY = 'indodax_last_screener_v2';

function readCachedMarket(key: string): MarketResponse | null {
  try {
    const raw = window.sessionStorage.getItem(`${MARKET_CACHE_PREFIX}${key}`);
    return raw ? (JSON.parse(raw) as MarketResponse) : null;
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
    return {
      coins: Array.isArray(parsed.coins) ? parsed.coins : [],
      dailyPicks: Array.isArray(parsed.dailyPicks) ? parsed.dailyPicks : [],
    };
  } catch {
    return { coins: [], dailyPicks: [] };
  }
}

function writeCachedScreener(data: ScreenerResponse): void {
  try {
    window.sessionStorage.setItem(SCREENER_CACHE_KEY, JSON.stringify(data));
  } catch {
    // Abaikan jika sessionStorage penuh (400+ koin cukup kecil ~60KB, tapi tetap aman di try/catch)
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

  // 1. Polling endpoint `/api/market?pair={pair}&tf={tf}` setiap 2 detik
  useEffect(() => {
    const requestKey = `${pair}:${timeframe}`;
    activeKeyRef.current = requestKey;

    let isCancelled = false;
    let timerId: number | undefined;
    let controller = new AbortController();

    const cachedForKey =
      memoryCacheRef.current.get(requestKey) ?? readCachedMarket(requestKey);
    if (cachedForKey) {
      latestMarketRef.current = cachedForKey;
      setMarket(cachedForKey);
      setIsLoadingMarket(false);
    } else {
      setIsLoadingMarket(latestMarketRef.current === null);
    }

    setConnectionState(latestMarketRef.current ? 'reconnecting' : 'connecting');

    const fetchMarket = async () => {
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
            // Abaikan body non-JSON
          }
          throw new Error(detail);
        }

        const data = (await res.json()) as MarketResponse;

        if (!isCancelled && activeKeyRef.current === requestKey) {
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

        const isAbortTimeout = err instanceof DOMException && err.name === 'AbortError';
        const msg = isAbortTimeout
          ? 'Respon API Indodax sedang lambat (timeout)'
          : err instanceof Error
            ? err.message
            : 'Koneksi ke Rust Engine terganggu';

        if (latestMarketRef.current !== null) {
          setConnectionState('reconnecting');
        } else {
          setConnectionState('error');
        }
        setErrorMessage(msg);
        setIsLoadingMarket(false);
        nextDelay = RETRY_POLL_INTERVAL_MS;
      } finally {
        window.clearTimeout(timeoutId);
        if (!isCancelled && activeKeyRef.current === requestKey) {
          timerId = window.setTimeout(fetchMarket, nextDelay);
        }
      }
    };

    fetchMarket();

    return () => {
      isCancelled = true;
      controller.abort();
      if (timerId !== undefined) {
        window.clearTimeout(timerId);
      }
    };
  }, [pair, timeframe, manualTrigger]);

  // 2. Polling endpoint `/api/screener` setiap 5 detik untuk seluruh koin IDR + Saran Buy Harian
  useEffect(() => {
    let isCancelled = false;
    let timerId: number | undefined;
    let controller = new AbortController();

    const fetchScreener = async () => {
      controller.abort();
      controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

      try {
        const res = await fetch('/api/screener', { signal: controller.signal });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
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
        if (!isCancelled) {
          setIsLoadingScreener(false);
        }
      } finally {
        window.clearTimeout(timeoutId);
        if (!isCancelled) {
          timerId = window.setTimeout(fetchScreener, SCREENER_POLL_INTERVAL_MS);
        }
      }
    };

    fetchScreener();

    return () => {
      isCancelled = true;
      controller.abort();
      if (timerId !== undefined) {
        window.clearTimeout(timerId);
      }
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
