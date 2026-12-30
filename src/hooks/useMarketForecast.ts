/**
 * Custom hook pemindai proyeksi multi-timeframe mendalam (`/api/forecast`):
 * - Menarik hasil analisis candlestick resmi Indodax 15m + 1H + 4H untuk koin terlikuid
 * - Auto-refresh realtime tiap 20 detik (aktif) / 45 detik (latar belakang)
 * - **Penahan Sinyal Buy Persisten 60 Menit (`localStorage`)**:
 *   Kebal terhadap cold-start Vercel Serverless maupun fluktuasi RSI setelah koin mulai naik!
 *   Koin yang sudah lulus 6/6 Gerbang tetap tampil stabil dengan Entry/TP/SL terkunci selama 60 menit
 *   (dengan status live: Sedang Profit / TP 1 Tercapai / Masih di Atas SL) — HANYA dihapus bila
 *   harga live benar-benar menyentuh Stop Loss (`slPrice`).
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ForecastCoin, ForecastResponse, ScreenerCoin } from '../types/market';

const FORECAST_CACHE_KEY = 'indodax_forecast_cache_v2';
const ACTIVE_HOLD_KEY = 'indodax_active_buy_hold_v1';
const HOLD_TTL_MS = 60 * 60 * 1000; // 60 menit siklus sinyal aktif anti-hilang
const FORECAST_POLL_ACTIVE_MS = 12_000;
const FORECAST_POLL_BACKGROUND_MS = 40_000;

interface HeldBuyEntry {
  firstSeenAt: number;
  coin: ForecastCoin;
}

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

function readHeldBuys(): HeldBuyEntry[] {
  try {
    const raw = window.localStorage.getItem(ACTIVE_HOLD_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const now = Date.now();
    return parsed.filter((item): item is HeldBuyEntry => {
      if (!item || typeof item !== 'object') return false;
      const e = item as Partial<HeldBuyEntry>;
      return (
        typeof e.firstSeenAt === 'number' &&
        now - e.firstSeenAt < HOLD_TTL_MS &&
        typeof e.coin === 'object' &&
        e.coin !== null &&
        typeof e.coin.pair === 'string' &&
        typeof e.coin.slPrice === 'number' &&
        e.coin.slPrice > 0
      );
    });
  } catch {
    return [];
  }
}

function saveHeldBuys(entries: HeldBuyEntry[]): void {
  try {
    if (entries.length === 0) {
      window.localStorage.removeItem(ACTIVE_HOLD_KEY);
    } else {
      window.localStorage.setItem(ACTIVE_HOLD_KEY, JSON.stringify(entries.slice(0, 6)));
    }
  } catch {
    // Abaikan bila storage diblokir browser
  }
}

function syncHeldBuysWithServer(serverBuys: ForecastCoin[]): HeldBuyEntry[] {
  const now = Date.now();
  const existing = readHeldBuys();
  const map = new Map<string, HeldBuyEntry>();
  for (const e of existing) {
    map.set(e.coin.pair, e);
  }

  for (const fresh of serverBuys) {
    const prev = map.get(fresh.pair);
    if (prev && fresh.lastPrice > prev.coin.slPrice) {
      // Kunci Entry/TP/SL awal agar tidak berubah-ubah saat user sudah entry
      map.set(fresh.pair, {
        firstSeenAt: prev.firstSeenAt,
        coin: {
          ...fresh,
          limitEntryPrice: prev.coin.limitEntryPrice,
          tp1Price: prev.coin.tp1Price,
          tp1Pct: prev.coin.tp1Pct,
          tp1NetPct: prev.coin.tp1NetPct,
          tp2Price: prev.coin.tp2Price,
          tp2Pct: prev.coin.tp2Pct,
          tp2NetPct: prev.coin.tp2NetPct,
          slPrice: prev.coin.slPrice,
          slPct: prev.coin.slPct,
        },
      });
    } else {
      map.set(fresh.pair, { firstSeenAt: now, coin: fresh });
    }
  }

  const next = Array.from(map.values()).filter((e) => now - e.firstSeenAt < HOLD_TTL_MS);
  saveHeldBuys(next);
  return next;
}

export function useMarketForecast(screener: ScreenerCoin[] = []) {
  const [rawForecast, setRawForecast] = useState<ForecastResponse | null>(readCachedForecast);
  const [heldBuys, setHeldBuys] = useState<HeldBuyEntry[]>(readHeldBuys);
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
          setRawForecast(data);
          setHeldBuys(syncHeldBuysWithServer(data.actionableBuys));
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

  // Gabungkan hasil server dengan siklus penahan 60 menit (anti-hilang saat cold-start atau saat harga mulai naik!)
  const forecast = useMemo<ForecastResponse | null>(() => {
    if (!rawForecast) return null;

    const screenerMap = new Map<string, ScreenerCoin>();
    for (const s of screener) {
      screenerMap.set(s.pair, s);
    }
    const waitMap = new Map<string, ForecastCoin>();
    for (const w of rawForecast.watchlistWait) {
      waitMap.set(w.pair, w);
    }

    const mergedBuys: ForecastCoin[] = rawForecast.actionableBuys.map((coin) => {
      const live = screenerMap.get(coin.pair);
      if (!live) return coin;
      return {
        ...coin,
        lastPrice: live.lastPrice,
        change24hPercent: live.change24hPercent,
        volume24hIdr: live.volume24hIdr,
        spreadPct: live.spreadPct ?? coin.spreadPct,
      };
    });
    const presentPairs = new Set(mergedBuys.map((c) => c.pair));
    const now = Date.now();

    for (const entry of heldBuys) {
      if (now - entry.firstSeenAt >= HOLD_TTL_MS) {
        continue;
      }

      const liveScreener = screenerMap.get(entry.coin.pair);
      const liveWait = waitMap.get(entry.coin.pair);
      const livePrice =
        liveScreener?.lastPrice || liveWait?.lastPrice || entry.coin.lastPrice;
      const liveChange24h =
        liveScreener?.change24hPercent ??
        liveWait?.change24hPercent ??
        entry.coin.change24hPercent;

      // HANYA gugurkan dari daftar jika harga live benar-benar jebol Stop Loss!
      if (livePrice > 0 && livePrice <= entry.coin.slPrice) {
        continue;
      }

      if (presentPairs.has(entry.coin.pair)) continue;

      const pnlFromEntryPct =
        entry.coin.limitEntryPrice > 0
          ? ((livePrice - entry.coin.limitEntryPrice) / entry.coin.limitEntryPrice) * 100
          : 0;

      let statusLabel: string;
      if (livePrice >= entry.coin.tp2Price) {
        statusLabel = `🎉 TP 2 TERCAPAI (+${pnlFromEntryPct.toFixed(1)}%) — AMANKAN PROFIT!`;
      } else if (livePrice >= entry.coin.tp1Price) {
        statusLabel = `🎉 TP 1 TERCAPAI (+${pnlFromEntryPct.toFixed(1)}%) — GESER SL KE BEP!`;
      } else if (livePrice >= entry.coin.limitEntryPrice) {
        statusLabel = `🟢 SIKLUS AKTIF (+${pnlFromEntryPct.toFixed(1)}%) — HOLD MENUJU TP 1`;
      } else {
        statusLabel = '🔒 SIKLUS TERKUNCI 60M — MASIH AMAN DI ATAS SL';
      }

      mergedBuys.push({
        ...entry.coin,
        lastPrice: livePrice,
        change24hPercent: liveChange24h,
        verdictLabel: statusLabel,
      });
      presentPairs.add(entry.coin.pair);
    }

    // Pastikan koin yang sedang aktif di Saran Buy tidak dobel muncul di daftar Ditolak/Pantauan
    // sekaligus sinkronkan harga live 3,5 detik pada seluruh kartu pantauan & BTC
    const filteredWait = rawForecast.watchlistWait
      .filter((w) => !presentPairs.has(w.pair))
      .map((w) => {
        const live = screenerMap.get(w.pair);
        if (!live) return w;
        return {
          ...w,
          lastPrice: live.lastPrice,
          change24hPercent: live.change24hPercent,
          volume24hIdr: live.volume24hIdr,
          spreadPct: live.spreadPct ?? w.spreadPct,
        };
      });

    const liveBtc = screenerMap.get('btcidr');
    const syncedHealth = liveBtc
      ? {
          ...rawForecast.marketHealth,
          btcPriceIdr: liveBtc.lastPrice,
          btcChange24h: liveBtc.change24hPercent,
        }
      : rawForecast.marketHealth;

    return {
      ...rawForecast,
      marketHealth: syncedHealth,
      actionableBuys: mergedBuys,
      watchlistWait: filteredWait,
      candidates: [...mergedBuys, ...filteredWait],
    };
  }, [rawForecast, heldBuys, screener]);

  // Sinkronkan penghapusan koin yang sudah kadaluwarsa 60m atau benar-benar menyentuh SL ke localStorage
  useEffect(() => {
    if (heldBuys.length === 0) return;
    const now = Date.now();
    const priceMap = new Map<string, number>();
    for (const s of screener) priceMap.set(s.pair, s.lastPrice);
    for (const w of rawForecast?.watchlistWait ?? []) {
      if (!priceMap.has(w.pair)) priceMap.set(w.pair, w.lastPrice);
    }

    const valid = heldBuys.filter((e) => {
      if (now - e.firstSeenAt >= HOLD_TTL_MS) return false;
      const p = priceMap.get(e.coin.pair);
      if (p && p > 0 && p <= e.coin.slPrice) return false;
      return true;
    });
    if (valid.length !== heldBuys.length) {
      saveHeldBuys(valid);
      setHeldBuys(valid);
    }
  }, [heldBuys, screener, rawForecast]);

  return { forecast, isLoading, error, refetchForecast };
}
