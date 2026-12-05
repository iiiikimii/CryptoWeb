/**
 * Custom hook untuk mengelola daftar Koin Favorit pengguna di `localStorage`.
 * Koin favorit otomatis tampil di Watchlist Bar paling atas (halaman awal)
 * sehingga pengguna bisa memantau & berpindah antar koin andalan dengan 1 klik.
 */

import { useCallback, useEffect, useState } from 'react';

const FAVORITES_STORAGE_KEY = 'indodax_favorite_coins_v1';

const DEFAULT_FAVORITES: string[] = [
  'solidr',
  'btcidr',
  'ethidr',
  'xrpidr',
  'dogeidr',
  'pepeidr',
];

const VALID_PAIR_REGEX = /^[a-z0-9]{4,20}$/;
const MAX_FAVORITES = 30;

function isValidIndodaxPair(pair: unknown): pair is string {
  return typeof pair === 'string' && VALID_PAIR_REGEX.test(pair) && pair.endsWith('idr');
}

function loadFavorites(): string[] {
  try {
    const raw = window.localStorage.getItem(FAVORITES_STORAGE_KEY);
    if (!raw) return DEFAULT_FAVORITES;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const sanitized = Array.from(new Set(parsed.filter(isValidIndodaxPair))).slice(
        0,
        MAX_FAVORITES
      );
      return sanitized.length > 0 ? sanitized : DEFAULT_FAVORITES;
    }
    return DEFAULT_FAVORITES;
  } catch {
    return DEFAULT_FAVORITES;
  }
}

export function useFavorites() {
  const [favorites, setFavorites] = useState<string[]>(loadFavorites);

  useEffect(() => {
    try {
      window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(favorites));
    } catch {
      // Abaikan jika browser memblokir localStorage
    }
  }, [favorites]);

  const toggleFavorite = useCallback((pair: string) => {
    const normalized = pair.trim().toLowerCase();
    if (!isValidIndodaxPair(normalized)) return;
    setFavorites((prev) =>
      prev.includes(normalized)
        ? prev.filter((p) => p !== normalized)
        : [normalized, ...prev].slice(0, MAX_FAVORITES)
    );
  }, []);

  const isFavorite = useCallback(
    (pair: string) => favorites.includes(pair),
    [favorites]
  );

  return { favorites, toggleFavorite, isFavorite };
}
