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

function loadFavorites(): string[] {
  try {
    const raw = window.localStorage.getItem(FAVORITES_STORAGE_KEY);
    if (!raw) return DEFAULT_FAVORITES;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.every((item) => typeof item === 'string')) {
      return parsed;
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
    setFavorites((prev) =>
      prev.includes(pair) ? prev.filter((p) => p !== pair) : [pair, ...prev]
    );
  }, []);

  const isFavorite = useCallback(
    (pair: string) => favorites.includes(pair),
    [favorites]
  );

  return { favorites, toggleFavorite, isFavorite };
}
