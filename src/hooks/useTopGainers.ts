/**
 * Custom hook pemindai Radar Pre-Surge Calon Top Gainer (+20%+) & Order Paus Live Indodax:
 * - Menarik `GET /api/screener?mode=gainers` setiap 12 detik (100% data transaksi, orderbook & candle 15m/1H resmi Indodax)
 * - Langsung menyegarkan data saat pengguna kembali membuka tab / online (`visibilitychange` & `online`)
 * - Menyinkronkan `lastPrice`, `change24hPercent`, `volume24hIdr`, & `spreadPct` secara LIVE tiap 3,5 detik dari `screener`
 * - Menahan kandidat `buyBreakouts` di `localStorage` selama 45 menit agar tidak hilang mendadak setelah pengguna entry
 *   (kecuali harga live benar-benar menyentuh batas Stop Loss `slPrice`).
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  ScreenerCoin,
  TopGainerCandidate,
  TopGainersResponse,
} from '../types/market';

const GAINERS_CACHE_KEY = 'indodax_top_gainers_cache_v3';
const HELD_GAINERS_KEY = 'indodax_held_pre_surge_v1';
const GAINERS_HOLD_TTL_MS = 45 * 60 * 1000; // 45 menit anti-hilang
const GAINERS_POLL_ACTIVE_MS = 12_000;
const GAINERS_POLL_BACKGROUND_MS = 40_000;

interface HeldGainerEntry {
  firstSeenAt: number;
  coin: TopGainerCandidate;
}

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

function readHeldGainers(): HeldGainerEntry[] {
  try {
    const raw = window.localStorage.getItem(HELD_GAINERS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const now = Date.now();
    return parsed.filter((item): item is HeldGainerEntry => {
      if (!item || typeof item !== 'object') return false;
      const e = item as Partial<HeldGainerEntry>;
      return (
        typeof e.firstSeenAt === 'number' &&
        now - e.firstSeenAt < GAINERS_HOLD_TTL_MS &&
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

function saveHeldGainers(entries: HeldGainerEntry[]): void {
  try {
    if (entries.length === 0) {
      window.localStorage.removeItem(HELD_GAINERS_KEY);
    } else {
      window.localStorage.setItem(HELD_GAINERS_KEY, JSON.stringify(entries.slice(0, 5)));
    }
  } catch {
    // Abaikan jika kuota penuh
  }
}

function syncHeldGainers(serverBreakouts: TopGainerCandidate[]): HeldGainerEntry[] {
  const now = Date.now();
  const existing = readHeldGainers();
  const map = new Map<string, HeldGainerEntry>();
  for (const e of existing) {
    map.set(e.coin.pair, e);
  }

  for (const fresh of serverBreakouts) {
    const prev = map.get(fresh.pair);
    if (prev && fresh.lastPrice > prev.coin.slPrice) {
      map.set(fresh.pair, {
        firstSeenAt: prev.firstSeenAt,
        coin: {
          ...fresh,
          entryLimitPrice: prev.coin.entryLimitPrice,
          tp1Price: prev.coin.tp1Price,
          tp1Pct: prev.coin.tp1Pct,
          tp2Price: prev.coin.tp2Price,
          tp2Pct: prev.coin.tp2Pct,
          runnerPrice: prev.coin.runnerPrice,
          runnerPct: prev.coin.runnerPct,
          slPrice: prev.coin.slPrice,
          slPct: prev.coin.slPct,
        },
      });
    } else {
      map.set(fresh.pair, { firstSeenAt: now, coin: fresh });
    }
  }

  const next = Array.from(map.values()).filter(
    (e) => now - e.firstSeenAt < GAINERS_HOLD_TTL_MS
  );
  saveHeldGainers(next);
  return next;
}

export function useTopGainers(screener: ScreenerCoin[] = []) {
  const [rawGainers, setRawGainers] = useState<TopGainersResponse | null>(readCachedGainers);
  const [heldGainers, setHeldGainers] = useState<HeldGainerEntry[]>(readHeldGainers);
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
        const delay = document.hidden
          ? GAINERS_POLL_BACKGROUND_MS
          : GAINERS_POLL_ACTIVE_MS;
        timerId = window.setTimeout(load, delay);
      }
    };

    const load = async () => {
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
          setRawGainers(data);
          setHeldGainers(syncHeldGainers(data.buyBreakouts));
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

  // Sinkronkan harga LIVE setiap 3,5 detik dari `screener` + gabungkan siklus penahan 45 menit
  const gainers = useMemo<TopGainersResponse | null>(() => {
    if (!rawGainers) return null;

    const screenerMap = new Map<string, ScreenerCoin>();
    for (const s of screener) {
      screenerMap.set(s.pair, s);
    }

    const mergedBreakouts: TopGainerCandidate[] = rawGainers.buyBreakouts.map((c) => {
      const live = screenerMap.get(c.pair);
      if (!live) return c;
      return {
        ...c,
        lastPrice: live.lastPrice,
        change24hPercent: live.change24hPercent,
        volume24hIdr: live.volume24hIdr,
        spreadPct: live.spreadPct ?? c.spreadPct,
      };
    });

    const breakoutSet = new Set(mergedBreakouts.map((c) => c.pair));
    const now = Date.now();

    for (const entry of heldGainers) {
      if (now - entry.firstSeenAt >= GAINERS_HOLD_TTL_MS) continue;
      if (breakoutSet.has(entry.coin.pair)) continue;

      const live = screenerMap.get(entry.coin.pair);
      const livePrice = live?.lastPrice || entry.coin.lastPrice;
      if (livePrice > 0 && livePrice <= entry.coin.slPrice) {
        continue;
      }
      if (live?.volumeQuality === 'dump_trap') {
        continue;
      }

      const pnlPct =
        entry.coin.entryLimitPrice > 0
          ? ((livePrice - entry.coin.entryLimitPrice) / entry.coin.entryLimitPrice) * 100
          : 0;
      const liveBadge =
        livePrice >= entry.coin.runnerPrice
          ? `🏆 TARGET +20%+ TERCAPAI (+${pnlPct.toFixed(1)}%)`
          : livePrice >= entry.coin.tp1Price
            ? `🎉 TP 1 TERCAPAI (+${pnlPct.toFixed(1)}%) · GESER SL KE BEP!`
            : '🔒 PRE-SURGE AKTIF (TERKUNCI 45M)';

      mergedBreakouts.push({
        ...entry.coin,
        lastPrice: livePrice,
        change24hPercent: live?.change24hPercent ?? entry.coin.change24hPercent,
        volume24hIdr: live?.volume24hIdr ?? entry.coin.volume24hIdr,
        spreadPct: live?.spreadPct ?? entry.coin.spreadPct,
        badgeLabel: liveBadge,
      });
      breakoutSet.add(entry.coin.pair);
    }

    const syncedEarly = rawGainers.earlyRadar
      .filter((c) => !breakoutSet.has(c.pair))
      .map((c) => {
        const live = screenerMap.get(c.pair);
        if (!live) return c;
        return {
          ...c,
          lastPrice: live.lastPrice,
          change24hPercent: live.change24hPercent,
          volume24hIdr: live.volume24hIdr,
          spreadPct: live.spreadPct ?? c.spreadPct,
        };
      });

    const syncedLiveTop = rawGainers.liveTopGainers.map((g) => {
      const live = screenerMap.get(g.pair);
      if (!live) return g;
      return {
        ...g,
        lastPrice: live.lastPrice,
        change24hPercent: live.change24hPercent,
        volume24hIdr: live.volume24hIdr,
        spreadPct: live.spreadPct ?? g.spreadPct,
        isOver20pct: live.change24hPercent >= 20,
      };
    });

    const syncedWhaleSells = (rawGainers.whaleSellAlerts ?? []).map((w) => {
      const live = screenerMap.get(w.pair);
      if (!live) return w;
      return {
        ...w,
        lastPrice: live.lastPrice,
        change24hPercent: live.change24hPercent,
        volume24hIdr: live.volume24hIdr,
      };
    });

    return {
      ...rawGainers,
      buyBreakouts: mergedBreakouts,
      earlyRadar: syncedEarly,
      liveTopGainers: syncedLiveTop,
      whaleSellAlerts: syncedWhaleSells,
    };
  }, [rawGainers, heldGainers, screener]);

  return { gainers, isLoading, error, refetchGainers };
}
