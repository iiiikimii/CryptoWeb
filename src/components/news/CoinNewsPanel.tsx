/**
 * Panel Berita & Pengumuman Resmi Indodax KHUSUS UNTUK SETIAP KOIN AKTIF.
 * Ditampilkan langsung di halaman Chart & Analisis sehingga sebelum membeli koin apa pun
 * (EDEN, BTC, SOL, PEPE, dll.), pengguna langsung melihat pengumuman resmi listing/delisting/
 * migrasi/berita negatif atau positif dari `blog.indodax.com` & `indodax.com`.
 */

import React from 'react';
import {
  AlertOctagon,
  ExternalLink,
  Newspaper,
  RefreshCw,
} from 'lucide-react';
import type { CoinNewsResponse } from '../../types/market';

interface CoinNewsPanelProps {
  symbol: string;
  coinNews: CoinNewsResponse | null;
  isLoading: boolean;
  onRefresh: () => void;
  onOpenAllNews: () => void;
}

function getSafeIndodaxHref(url: string): string {
  const trimmed = url.trim();
  if (/^https:\/\/(www\.|blog\.)?indodax\.com\//i.test(trimmed)) return trimmed;
  return 'https://blog.indodax.com/';
}

function formatRelativeDateId(tsSecs?: number, fallback?: string): string {
  if (!tsSecs || tsSecs <= 0) return fallback || 'Resmi Indodax';
  const diff = Math.max(0, Math.floor(Date.now() / 1000) - tsSecs);
  if (diff < 3600) return `${Math.max(1, Math.floor(diff / 60))} mnt lalu`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} jam lalu`;
  const days = Math.floor(diff / 86400);
  if (days <= 30) return `${days} hari lalu`;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).format(new Date(tsSecs * 1000));
}

export const CoinNewsPanel: React.FC<CoinNewsPanelProps> = ({
  symbol,
  coinNews,
  isLoading,
  onRefresh,
  onOpenAllNews,
}) => {
  const sentimentBadge =
    coinNews?.sentiment === 'bullish'
      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
      : coinNews?.sentiment === 'bearish'
        ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
        : 'bg-white/[0.05] text-zinc-300 border-white/[0.1]';

  return (
    <section className="rounded-2xl border border-white/[0.06] bg-[#12161F] p-4 sm:p-5 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Newspaper className="w-4 h-4 text-sky-400 shrink-0" />
          <h2 className="text-sm sm:text-base font-bold text-white tracking-tight">
            Berita &amp; Pengumuman Resmi Indodax: {symbol}
          </h2>
          {coinNews && (
            <span
              className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${sentimentBadge}`}
            >
              {coinNews.sentimentLabel}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] text-[11px] font-semibold text-zinc-300 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Cek Ulang</span>
          </button>
          <button
            type="button"
            onClick={onOpenAllNews}
            className="px-2.5 py-1 rounded-lg bg-sky-500/10 hover:bg-sky-500/20 text-[11px] font-semibold text-sky-300 border border-sky-500/25 transition-colors"
          >
            Semua Berita
          </button>
        </div>
      </div>

      {/* Peringatan Keras dari Pengumuman Resmi Indodax (Listing Volatil / Delisting / Migrasi) */}
      {coinNews?.riskAlert && (
        <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200 flex items-start gap-2.5">
          <AlertOctagon className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <span className="leading-relaxed">{coinNews.riskAlert}</span>
        </div>
      )}

      {isLoading && !coinNews ? (
        <div className="space-y-2 animate-pulse">
          <div className="h-14 rounded-xl bg-zinc-800/60" />
          <div className="h-14 rounded-xl bg-zinc-800/40" />
        </div>
      ) : !coinNews || coinNews.articles.length === 0 ? (
        <div className="rounded-xl border border-white/[0.05] bg-[#0C1017] px-4 py-3.5 text-xs text-zinc-400 flex flex-wrap items-center justify-between gap-2">
          <span>
            Belum ditemukan artikel/pengumuman khusus untuk <strong>{symbol}</strong> di arsip
            berita resmi Indodax saat ini. Tetap periksa arus volume Beli vs Jual dan tren BTC
            sebelum entry.
          </span>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {coinNews.articles.slice(0, 4).map((art) => {
            const artSentClass =
              art.sentiment === 'bullish'
                ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/25'
                : art.sentiment === 'bearish'
                  ? 'text-rose-400 bg-rose-500/10 border-rose-500/25'
                  : 'text-zinc-300 bg-white/[0.05] border-white/[0.08]';

            return (
              <a
                key={art.id + art.link}
                href={getSafeIndodaxHref(art.link)}
                target="_blank"
                rel="noopener noreferrer"
                className="group rounded-xl border border-white/[0.06] hover:border-sky-400/40 bg-[#0C1017] p-3.5 flex flex-col justify-between gap-2 transition-colors"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="font-semibold text-emerald-400 truncate">
                      {art.source} · {formatRelativeDateId(art.publishedTs, art.publishedAt)}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full font-semibold border shrink-0 ${artSentClass}`}>
                      {art.sentimentLabel}
                    </span>
                  </div>
                  <div className="text-xs sm:text-[13px] font-bold text-white group-hover:text-sky-300 transition-colors leading-snug line-clamp-2">
                    {art.title}
                  </div>
                  {art.summary && (
                    <p className="text-[11px] text-zinc-400 leading-relaxed line-clamp-2">
                      {art.summary}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-end gap-1 text-[11px] font-semibold text-sky-400 group-hover:text-sky-300 pt-1">
                  <span>Baca di Blog Resmi Indodax</span>
                  <ExternalLink className="w-3 h-3" />
                </div>
              </a>
            );
          })}
        </div>
      )}
    </section>
  );
};
