/**
 * Custom hook untuk mengambil berita pasar crypto real-time, Fear & Greed Index,
 * serta "Calling Koin dari Berita Hari Ini" dari endpoint Rust `/api/news` (polling tiap 60 detik).
 */

import { useCallback, useEffect, useState } from 'react';
import type { NewsResponse } from '../types/market';

const NEWS_CACHE_KEY = 'indodax_news_cache_v1';
const NEWS_POLL_MS = 60_000;

function readCachedNews(): NewsResponse | null {
  try {
    const raw = window.sessionStorage.getItem(NEWS_CACHE_KEY);
    return raw ? (JSON.parse(raw) as NewsResponse) : null;
  } catch {
    return null;
  }
}

export function useMarketNews() {
  const [news, setNews] = useState<NewsResponse | null>(readCachedNews);
  const [isLoading, setIsLoading] = useState<boolean>(() => readCachedNews() === null);
  const [error, setError] = useState<string | null>(null);
  const [trigger, setTrigger] = useState(0);

  const refetchNews = useCallback(() => {
    setTrigger((prev) => prev + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let timerId: number | undefined;
    let controller = new AbortController();

    const load = async () => {
      controller.abort();
      controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 10_000);

      try {
        const res = await fetch('/api/news', { signal: controller.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as NewsResponse;
        if (!cancelled) {
          setNews(data);
          setError(null);
          setIsLoading(false);
          try {
            window.sessionStorage.setItem(NEWS_CACHE_KEY, JSON.stringify(data));
          } catch {
            // Abaikan bila storage penuh
          }
        }
      } catch (err) {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : 'Gagal memuat berita';
          setError(msg);
          setIsLoading(false);
        }
      } finally {
        window.clearTimeout(timeoutId);
        if (!cancelled) {
          timerId = window.setTimeout(load, NEWS_POLL_MS);
        }
      }
    };

    load();

    return () => {
      cancelled = true;
      controller.abort();
      if (timerId !== undefined) window.clearTimeout(timerId);
    };
  }, [trigger]);

  return { news, isLoading, error, refetchNews };
}
