/**
 * Custom hook pemindai proyeksi multi-timeframe mendalam (`/api/forecast`):
 * - Menarik hasil analisis candlestick resmi Indodax 15m + 1H + 4H untuk koin terlikuid
 * - Auto-refresh setiap 60 detik (sinkron dengan CDN cache `s-maxage=60`)
 * - Validasi skema ketat di `sessionStorage` agar tidak pernah crash / blank
 */

import { useCallback, useEffect, useState } from 'react';
import type { ForecastResponse } from '../types/market';

const FORECAST_CACHE_KEY = 'indodax_forecast_cache_v2';
const FORECAST_POLL_ACTIVE_MS = 20_000;
const FORECAST_POLL_BACKGROUND_MS = 45_000;

function isValidForecastCache(data: unknown): data is ForecastResponse {
  if (!data || typeof data !== 'object') return false;
  const f = data as Partial<ForecastResponse>;
  return (
    typeof f.marketHealth === 'object' &&
    f.marketHealth !== null &&
    Array.isArray(f.actionableBuys) &&
    Array.isArray(f.watchlistWait) &&
    Array.isArray(f.candidates) &&
    typeof f.updatedAt === 'number' &&
    Number.isFinite(f.updatedAt)
  );
}

function readCachedForecast(): ForecastResponse | null {
  try {
    const raw = window.sessionStorage.getItem(FORECAST_CACHE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isValidForecastCache(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function useMarketForecast() {
  const [forecast, setForecast] = useState<ForecastResponse | null>(readCachedForecast);
  const [isLoading, setIsLoading] = useState<boolean>(() => readCachedForecast() === null);
  const [error, setError] = useState<string | null>(null);
  const [trigger, setTrigger] = useState(0);

  const refetchForecast = useCallback(() => {
    setIsLoading(true);
    setTrigger((prev) => prev + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let timerId: number | undefined;
    let controller = new AbortController();

    const scheduleNext = () => {
      if (timerId !== undefined) window.clearTimeout(timerId);
      if (!cancelled) {
        const delay = document.hidden
          ? FORECAST_POLL_BACKGROUND_MS
          : FORECAST_POLL_ACTIVE_MS;
        timerId = window.setTimeout(load, delay);
      }
    };

    const load = async () => {
      controller.abort();
      controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 14_000);

      try {
        const res = await fetch('/api/forecast', {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data: unknown = await res.json();
        if (!isValidForecastCache(data)) {
          throw new Error('Format data proyeksi tidak valid');
        }
        if (!cancelled) {
          setForecast(data);
          setError(null);
          setIsLoading(false);
          try {
            window.sessionStorage.setItem(FORECAST_CACHE_KEY, JSON.stringify(data));
          } catch {
            // Abaikan bila kuota storage penuh
          }
        }
      } catch (err) {
        if (!cancelled) {
          const isAbort = err instanceof DOMException && err.name === 'AbortError';
          setError(
            isAbort
              ? 'Pemindaian multi-timeframe sedang sibuk, coba muat ulang'
              : err instanceof Error
                ? err.message
                : 'Gagal memuat proyeksi'
          );
          setIsLoading(false);
        }
      } finally {
        window.clearTimeout(timeoutId);
        scheduleNext();
      }
    };

    const handleWake = () => {
      if (!document.hidden && !cancelled) {
        if (timerId !== undefined) window.clearTimeout(timerId);
        load();
      }
    };

    document.addEventListener('visibilitychange', handleWake);
    window.addEventListener('online', handleWake);
    load();

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleWake);
      window.removeEventListener('online', handleWake);
      controller.abort();
      if (timerId !== undefined) window.clearTimeout(timerId);
    };
  }, [trigger]);

  return { forecast, isLoading, error, refetchForecast };
}
