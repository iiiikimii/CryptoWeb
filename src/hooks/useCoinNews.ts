/**
 * Custom hook Berita & Pengumuman Resmi Indodax khusus untuk 1 koin aktif
 * (`GET /api/news?pair={pair}&name={name}` — 100% dari `blog.indodax.com` & `indodax.com`).
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { CoinNewsResponse } from '../types/market';

export function useCoinNews(pair: string, coinName?: string) {
  const cacheRef = useRef<Map<string, CoinNewsResponse>>(new Map());
  const [coinNews, setCoinNews] = useState<CoinNewsResponse | null>(
    () => cacheRef.current.get(pair) ?? null
  );
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [trigger, setTrigger] = useState<number>(0);

  const refetchCoinNews = useCallback(() => {
    cacheRef.current.delete(pair);
    setTrigger((prev) => prev + 1);
  }, [pair]);

  useEffect(() => {
    let cancelled = false;
    const cached = cacheRef.current.get(pair);
    if (cached) {
      setCoinNews(cached);
      setIsLoading(false);
      return;
    }

    setCoinNews(null);
    setIsLoading(true);

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 10_000);

    const safeName = (coinName ?? '').trim().slice(0, 32);
    const url = `/api/news?pair=${encodeURIComponent(pair)}${
      safeName ? `&name=${encodeURIComponent(safeName)}` : ''
    }`;

    (async () => {
      try {
        const res = await fetch(url, { signal: controller.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as CoinNewsResponse;
        if (!cancelled && data && Array.isArray(data.articles)) {
          cacheRef.current.set(pair, data);
          setCoinNews(data);
        }
      } catch {
        if (!cancelled) {
          setCoinNews(null);
        }
      } finally {
        window.clearTimeout(timeoutId);
        if (!cancelled) setIsLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, [pair, coinName, trigger]);

  return { coinNews, isLoading, refetchCoinNews };
}
