/**
 * Custom hook untuk menyimpan Posisi Buy Aktif pengguna secara permanen di `localStorage`.
 * Begitu pengguna menekan "Saya Sudah Beli — Kunci TP/SL" pada koin mana pun,
 * Entry, TP 1, TP 2, dan SL koin tersebut TIDAK AKAN PERNAH MENGHILANG meski koin
 * keluar dari daftar screener, hingga pengguna sendiri yang menutup posisinya.
 */

import { useCallback, useEffect, useState } from 'react';

export interface LockedBuyPosition {
  pair: string;
  symbol: string;
  baseAsset: string;
  entryPrice: number;
  tp1Price: number;
  tp2Price: number;
  slPrice: number;
  horizonLabel: string;
  lockedAt: number;
}

const STORAGE_KEY = 'indodax_locked_buy_positions_v1';
const MAX_LOCKED = 5;

function isValidLockedPosition(item: unknown): item is LockedBuyPosition {
  if (!item || typeof item !== 'object') return false;
  const p = item as Partial<LockedBuyPosition>;
  return (
    typeof p.pair === 'string' &&
    /^[a-z0-9]{4,20}$/.test(p.pair) &&
    typeof p.symbol === 'string' &&
    p.symbol.length > 0 &&
    typeof p.baseAsset === 'string' &&
    p.baseAsset.length > 0 &&
    typeof p.entryPrice === 'number' &&
    Number.isFinite(p.entryPrice) &&
    p.entryPrice > 0 &&
    typeof p.tp1Price === 'number' &&
    Number.isFinite(p.tp1Price) &&
    p.tp1Price > 0 &&
    typeof p.tp2Price === 'number' &&
    Number.isFinite(p.tp2Price) &&
    p.tp2Price > 0 &&
    typeof p.slPrice === 'number' &&
    Number.isFinite(p.slPrice) &&
    p.slPrice > 0 &&
    typeof p.horizonLabel === 'string' &&
    typeof p.lockedAt === 'number' &&
    Number.isFinite(p.lockedAt)
  );
}

function loadLockedPositions(): LockedBuyPosition[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidLockedPosition).slice(0, MAX_LOCKED);
  } catch {
    return [];
  }
}

export function useLockedPositions() {
  const [positions, setPositions] = useState<LockedBuyPosition[]>(loadLockedPositions);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(positions));
    } catch {
      // Abaikan jika browser memblokir storage
    }
  }, [positions]);

  const lockPosition = useCallback((pos: Omit<LockedBuyPosition, 'lockedAt'>) => {
    if (
      !Number.isFinite(pos.entryPrice) ||
      pos.entryPrice <= 0 ||
      !Number.isFinite(pos.tp1Price) ||
      !Number.isFinite(pos.slPrice)
    ) {
      return;
    }
    // Pastikan urutan matematis ketat: SL < Entry < TP1 < TP2
    const safeTp1 = pos.tp1Price > pos.entryPrice * 1.005 ? pos.tp1Price : pos.entryPrice * 1.015;
    const safeTp2 = pos.tp2Price > safeTp1 * 1.003 ? pos.tp2Price : safeTp1 * 1.015;
    const safeSl =
      pos.slPrice > 0 && pos.slPrice < pos.entryPrice * 0.995
        ? pos.slPrice
        : pos.entryPrice * 0.985;

    const item: LockedBuyPosition = {
      ...pos,
      tp1Price: safeTp1,
      tp2Price: safeTp2,
      slPrice: safeSl,
      lockedAt: Math.floor(Date.now() / 1000),
    };

    setPositions((prev) => {
      const filtered = prev.filter((p) => p.pair !== item.pair);
      return [item, ...filtered].slice(0, MAX_LOCKED);
    });
  }, []);

  const unlockPosition = useCallback((pair: string) => {
    setPositions((prev) => prev.filter((p) => p.pair !== pair));
  }, []);

  const isPositionLocked = useCallback(
    (pair: string) => positions.some((p) => p.pair === pair),
    [positions]
  );

  return { positions, lockPosition, unlockPosition, isPositionLocked };
}
