/**
 * Custom hook berita pasar crypto real-time (`/api/news`):
 * - Auto-update cepat setiap 15 detik (sinkron dengan CDN cache `s-maxage=15`)
 * - Otomatis refresh instan saat pengguna kembali ke tab browser / koneksi pulih
 * - Menyimpan cache terakhir di `sessionStorage` agar berita tetap tampil meski jaringan melambat
 */

import { useCallback, useEffect, useState } from 'react';
import type { NewsResponse } from '../types/market';

const NEWS_CACHE_KEY = 'indodax_news_cache_v2';
const NEWS_POLL_MS = 15_000;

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

    const scheduleNext = () => {
      if (timerId !== undefined) window.clearTimeout(timerId);
      if (!cancelled) {
        timerId = window.setTimeout(load, NEWS_POLL_MS);
      }
    };

    const load = async () => {
      if (document.hidden) {
        scheduleNext();
        return;
      }

      controller.abort();
      controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 9_000);

      try {
        const res = await fetch('/api/news', {
          signal: controller.signal,
          cache: 'no-store',
        });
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

  return { news, isLoading, error, refetchNews };
}
