/**
 * Custom hook pemindai Radar Order Signifikan (Whale Order Flow & Calon Top Gainer Indodax).
 * Menarik `GET /api/screener?mode=gainers` setiap 25 detik (100% data transaksi & orderbook resmi Indodax).
 */

import { useCallback, useEffect, useState } from 'react';
import type { TopGainersResponse } from '../types/market';

const GAINERS_CACHE_KEY = 'indodax_top_gainers_cache_v2';
const GAINERS_POLL_MS = 25_000;

function isValidGainersCache(data: unknown): data is TopGainersResponse {
  if (!data || typeof data !== 'object') return false;
  const g = data as Partial<TopGainersResponse>;
  return (
    typeof g.scannedPairs === 'number' &&
    Array.isArray(g.buyBreakouts) &&
    Array.isArray(g.earlyRadar) &&
    Array.isArray(g.liveTopGainers) &&
    typeof g.updatedAt === 'number'
  );
}

function readCachedGainers(): TopGainersResponse | null {
  try {
    const raw = window.sessionStorage.getItem(GAINERS_CACHE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isValidGainersCache(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function useTopGainers() {
  const [gainers, setGainers] = useState<TopGainersResponse | null>(readCachedGainers);
  const [isLoading, setIsLoading] = useState<boolean>(() => readCachedGainers() === null);
  const [error, setError] = useState<string | null>(null);
  const [trigger, setTrigger] = useState(0);

  const refetchGainers = useCallback(() => {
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
        timerId = window.setTimeout(load, GAINERS_POLL_MS);
      }
    };

    const load = async () => {
      if (document.hidden) {
        scheduleNext();
        return;
      }

      controller.abort();
      controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 12_000);

      try {
        const res = await fetch('/api/screener?mode=gainers', {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data: unknown = await res.json();
        if (!isValidGainersCache(data)) {
          throw new Error('Format data Radar Order Flow tidak valid');
        }
        if (!cancelled) {
          setGainers(data);
          setError(null);
          setIsLoading(false);
          try {
            window.sessionStorage.setItem(GAINERS_CACHE_KEY, JSON.stringify(data));
          } catch {
            // Abaikan bila kuota penuh
          }
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Gagal memuat Radar Top Gainer');
          setIsLoading(false);
        }
      } finally {
        window.clearTimeout(timeoutId);
        scheduleNext();
      }
    };

    load();
    return () => {
      cancelled = true;
      controller.abort();
      if (timerId !== undefined) window.clearTimeout(timerId);
    };
  }, [trigger]);

  return { gainers, isLoading, error, refetchGainers };
}
