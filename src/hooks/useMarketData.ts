/**
 * Custom hook untuk polling real-time ke Backend Rust Vercel (`/api/market` dan `/api/screener`).
 *
 * Fitur keamanan & efisiensi:
 * - Interval polling 2 detik pada `/api/market` (cocok dengan CDN header `s-maxage=1, stale-while-revalidate=1`)
 * - Menggunakan `AbortController` agar request lama otomatis dibatalkan saat pengguna mengganti koin/timeframe
 * - Mencegah overlap request jika jaringan sedang melambat (recursive `setTimeout`, bukan `setInterval` buta)
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { MarketResponse, ScreenerCoin, ScreenerResponse, TimeframeOption } from '../types/market';

export type ConnectionState = 'connecting' | 'live' | 'error';

interface UseMarketDataResult {
  market: MarketResponse | null;
  screener: ScreenerCoin[];
  connectionState: ConnectionState;
  errorMessage: string | null;
  isLoadingMarket: boolean;
  isLoadingScreener: boolean;
  refetchNow: () => void;
}

const MARKET_POLL_INTERVAL_MS = 2000;
const SCREENER_POLL_INTERVAL_MS = 4000;

export function useMarketData(
  pair: string,
  timeframe: TimeframeOption
): UseMarketDataResult {
  const [market, setMarket] = useState<MarketResponse | null>(null);
  const [screener, setScreener] = useState<ScreenerCoin[]>([]);
  const [connectionState, setConnectionState] = useState<ConnectionState>('connecting');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoadingMarket, setIsLoadingMarket] = useState<boolean>(true);
  const [isLoadingScreener, setIsLoadingScreener] = useState<boolean>(true);
  const [manualTrigger, setManualTrigger] = useState<number>(0);

  // Melacak pasangan aktif terbaru untuk mencegah race condition
  const activeKeyRef = useRef<string>(`${pair}:${timeframe}`);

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

    setIsLoadingMarket(true);
    setConnectionState('connecting');

    const fetchMarket = async () => {
      controller.abort();
      controller = new AbortController();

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
            // Abaikan error parse body non-JSON
          }
          throw new Error(detail);
        }

        const data = (await res.json()) as MarketResponse;

        if (!isCancelled && activeKeyRef.current === requestKey) {
          setMarket(data);
          setConnectionState('live');
          setErrorMessage(null);
          setIsLoadingMarket(false);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        if (!isCancelled && activeKeyRef.current === requestKey) {
          const msg = err instanceof Error ? err.message : 'Koneksi ke Rust Engine terputus';
          setConnectionState('error');
          setErrorMessage(msg);
          setIsLoadingMarket(false);
        }
      } finally {
        if (!isCancelled && activeKeyRef.current === requestKey) {
          timerId = window.setTimeout(fetchMarket, MARKET_POLL_INTERVAL_MS);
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

  // 2. Polling endpoint `/api/screener` setiap 4 detik untuk tabel 12 koin likuid
  useEffect(() => {
    let isCancelled = false;
    let timerId: number | undefined;
    let controller = new AbortController();

    const fetchScreener = async () => {
      controller.abort();
      controller = new AbortController();

      try {
        const res = await fetch('/api/screener', { signal: controller.signal });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = (await res.json()) as ScreenerResponse;
        if (!isCancelled && Array.isArray(data.coins)) {
          setScreener(data.coins);
          setIsLoadingScreener(false);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        if (!isCancelled) {
          setIsLoadingScreener(false);
        }
      } finally {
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
    connectionState,
    errorMessage,
    isLoadingMarket,
    isLoadingScreener,
    refetchNow,
  };
}
