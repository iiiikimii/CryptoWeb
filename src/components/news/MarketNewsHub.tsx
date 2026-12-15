/**
 * Hub Berita Pasar Crypto Real-Time, Jam Sesi Pasar Dunia (WIB), Fear & Greed Index,
 * dan "Calling Koin dari Berita Hari Ini".
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Clock,
  ExternalLink,
  Flame,
  Gauge,
  Newspaper,
  RefreshCw,
} from 'lucide-react';
import type { NewsResponse, ScreenerCoin } from '../../types/market';
import { formatIdrPrice, formatPercent, formatWibTime } from '../../utils/formatters';
import { TokenAvatar } from '../common/TokenAvatar';

interface MarketNewsHubProps {
  news: NewsResponse | null;
  screener: ScreenerCoin[];
  isLoading: boolean;
  onRefresh: () => void;
  onSelectPair: (pair: string) => void;
}

interface SessionInfo {
  id: string;
  name: string;
  region: string;
  hoursLabel: string;
  startMinuteWib: number; // menit sejak 00:00 WIB
  endMinuteWib: number; // boleh > 1440 bila melewati tengah malam (misal 03:00 WIB = 1620)
  note: string;
}

const MARKET_SESSIONS: SessionInfo[] = [
  {
    id: 'asia',
    name: 'Sesi Asia',
    region: 'Tokyo · Singapura · Jakarta',
    hoursLabel: '07:00 – 15:00 WIB',
    startMinuteWib: 7 * 60,
    endMinuteWib: 15 * 60,
    note: 'Reset candle harian global pukul 07:00 WIB. Cocok untuk akumulasi awal & koin populer Asia.',
  },
  {
    id: 'london',
    name: 'Sesi Eropa (London)',
    region: 'London · Frankfurt',
    hoursLabel: '14:00 – 22:00 WIB',
    startMinuteWib: 14 * 60,
    endMinuteWib: 22 * 60,
    note: 'Likuiditas meningkat signifikan; sering muncul breakout arah tren harian.',
  },
  {
    id: 'ny',
    name: 'Sesi Amerika (Wall Street)',
    region: 'New York · ETF BTC/ETH',
    hoursLabel: '20:30 – 03:00 WIB',
    startMinuteWib: 20 * 60 + 30,
    endMinuteWib: 27 * 60, // 03:00 WIB hari berikutnya
    note: 'Paling volatil! Arus dana ETF Bitcoin/ETH dan data ekonomi AS (CPI/FOMC) menggerakkan pasar.',
  },
  {
    id: 'overlap',
    name: 'Jam Emas Overlap',
    region: 'London + New York Bersamaan',
    hoursLabel: '20:30 – 22:00 WIB',
    startMinuteWib: 20 * 60 + 30,
    endMinuteWib: 22 * 60,
    note: 'Volume tertinggi dalam sehari — spread paling tipis dan paling cocok untuk scalping cepat.',
  },
];

function getWibClockNow() {
  const now = new Date();
  const wibFormatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const formatted = wibFormatter.format(now);
  const [hStr, mStr] = formatted.split(':');
  const h = Number(hStr) || 0;
  const m = Number(mStr) || 0;
  return { formatted, minutesOfDay: h * 60 + m };
}

function isSessionOpen(session: SessionInfo, minutesOfDay: number): boolean {
  if (session.endMinuteWib <= 1440) {
    return minutesOfDay >= session.startMinuteWib && minutesOfDay < session.endMinuteWib;
  }
  const wrappedEnd = session.endMinuteWib - 1440;
  return minutesOfDay >= session.startMinuteWib || minutesOfDay < wrappedEnd;
}

function formatCountdownMinutes(diffMinutes: number): string {
  const total = ((diffMinutes % 1440) + 1440) % 1440;
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} menit`;
  return `${h} jam ${m} mnt`;
}

/** Validasi ketat tautan eksternal agar 100% hanya mengarah ke domain resmi Indodax HTTPS (anti-XSS & anti-open-redirect). */
function getSafeHref(url: string): string {
  const trimmed = url.trim();
  if (/^https:\/\/(www\.|blog\.)?indodax\.com\//i.test(trimmed)) return trimmed;
  return 'https://blog.indodax.com/';
}

/** Format waktu relatif Bahasa Indonesia ("Baru saja", "5 mnt lalu", "2 jam lalu"). */
function formatRelativeTimeId(tsSecs?: number): string {
  if (!tsSecs || tsSecs <= 0) return 'Terbaru';
  const diff = Math.max(0, Math.floor(Date.now() / 1000) - tsSecs);
  if (diff < 60) return 'Baru saja';
  if (diff < 3600) return `${Math.floor(diff / 60)} mnt lalu`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} jam lalu`;
  return `${Math.floor(diff / 86400)} hari lalu`;
}

export const MarketNewsHub: React.FC<MarketNewsHubProps> = ({
  news,
  screener,
  isLoading,
  onRefresh,
  onSelectPair,
}) => {
  const [clock, setClock] = useState(getWibClockNow);
  const [sentimentFilter, setSentimentFilter] = useState<'all' | 'bullish' | 'bearish'>('all');

  useEffect(() => {
    const id = window.setInterval(() => setClock(getWibClockNow()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const coinMap = useMemo(() => {
    const map = new Map<string, ScreenerCoin>();
    for (const c of screener) {
      map.set(c.pair, c);
    }
    return map;
  }, [screener]);

  const filteredArticles = useMemo(() => {
    const list = news?.articles ?? [];
    if (sentimentFilter === 'all') return list;
    return list.filter((a) => a.sentiment === sentimentFilter);
  }, [news, sentimentFilter]);

  // Hitung countdown menuju pembukaan Wall Street (20:30 WIB) & Daily Close (07:00 WIB)
  const minsToWallStreet = 20 * 60 + 30 - clock.minutesOfDay;
  const minsToDailyClose = 7 * 60 - clock.minutesOfDay;
  const nyIsOpen = isSessionOpen(MARKET_SESSIONS[2], clock.minutesOfDay);

  const fng = news?.fearGreed ?? null;
  const fngColor =
    !fng
      ? 'text-zinc-300'
      : fng.value <= 25
        ? 'text-rose-400'
        : fng.value <= 45
          ? 'text-amber-400'
          : fng.value <= 55
            ? 'text-zinc-200'
            : 'text-emerald-400';

  return (
    <div className="space-y-6">
      {/* 1. Jam Sesi Pasar Dunia (WIB) & Indeks Fear & Greed */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Jadwal Sesi Pasar Dunia (8 kol) */}
        <section className="lg:col-span-8 rounded-2xl border border-white/[0.06] bg-[#12161F] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <Clock className="w-4 h-4 text-emerald-400" />
                Jadwal Buka &amp; Tutup Sesi Pasar Crypto (WIB)
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Pasar Crypto buka <strong>24 Jam / 7 Hari nonstop</strong>, namun lonjakan volume
                terjadi mengikuti jam bursa utama dunia:
              </p>
            </div>

            <div className="rounded-xl bg-[#0C1017] border border-white/[0.08] px-3.5 py-2 text-right">
              <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                Waktu Jakarta Saat Ini
              </div>
              <div className="text-base font-extrabold font-mono num-tabular text-white">
                {clock.formatted} WIB
              </div>
            </div>
          </div>

          {/* 4 Kartu Sesi Global */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {MARKET_SESSIONS.map((session) => {
              const open = isSessionOpen(session, clock.minutesOfDay);
              return (
                <div
                  key={session.id}
                  className={`rounded-xl border p-3.5 space-y-1.5 transition-colors ${
                    open
                      ? 'bg-emerald-500/[0.07] border-emerald-500/35'
                      : 'bg-[#0C1017] border-white/[0.05]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-white">{session.name}</span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        open
                          ? 'bg-emerald-500 text-zinc-950'
                          : 'bg-white/[0.06] text-zinc-400'
                      }`}
                    >
                      {open ? 'BUKA SEKARANG' : 'TUTUP'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-zinc-400">{session.region}</span>
                    <span className="font-mono num-tabular font-semibold text-zinc-200">
                      {session.hoursLabel}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-400 leading-relaxed">{session.note}</p>
                </div>
              );
            })}
          </div>

          {/* Info Countdown Penting */}
          <div className="rounded-xl bg-[#0C1017] border border-white/[0.06] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-zinc-300">
              {nyIsOpen ? (
                <>
                  <strong className="text-emerald-400">Wall Street sedang BUKA</strong> — waspadai
                  volatilitas tinggi hingga pukul 03:00 WIB.
                </>
              ) : (
                <>
                  Pembukaan Wall Street (20:30 WIB) dalam{' '}
                  <strong className="text-white font-mono">
                    {formatCountdownMinutes(minsToWallStreet)}
                  </strong>
                </>
              )}
            </span>
            <span className="text-zinc-400">
              Reset Candle Harian (07:00 WIB):{' '}
              <strong className="text-zinc-200 font-mono">
                {formatCountdownMinutes(minsToDailyClose)} lagi
              </strong>
            </span>
          </div>
        </section>

        {/* Sentimen Global Fear & Greed Index (4 kol) */}
        <section className="lg:col-span-4 rounded-2xl border border-white/[0.06] bg-[#12161F] p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Gauge className="w-4 h-4 text-amber-400" />
              Sentimen Pasar Indodax
            </h2>
            <button
              type="button"
              onClick={onRefresh}
              className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] text-zinc-400 hover:text-white transition-colors"
              title="Muat ulang berita & indeks"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>

          {fng ? (
            <div className="space-y-4 my-auto">
              <div className="text-center py-2">
                <div className={`text-5xl font-extrabold font-mono num-tabular ${fngColor}`}>
                  {fng.value}
                </div>
                <div className="text-sm font-bold text-white mt-1">{fng.classification}</div>
                <p className="text-xs text-zinc-400 mt-1">{fng.labelId}</p>
              </div>

              <div className="space-y-1.5">
                <div className="h-2.5 w-full rounded-full bg-gradient-to-r from-rose-500 via-amber-400 to-emerald-500 relative">
                  <div
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-4 h-4 rounded-full bg-white border-2 border-zinc-950 shadow"
                    style={{ left: `${fng.value}%` }}
                  />
                </div>
                <div className="flex justify-between text-[10px] text-zinc-500">
                  <span>0 Extreme Fear</span>
                  <span>50 Netral</span>
                  <span>100 Extreme Greed</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="py-10 text-center text-xs text-zinc-500">
              Memuat indeks Fear &amp; Greed global...
            </div>
          )}

          <p className="text-[11px] text-zinc-500 leading-relaxed border-t border-white/[0.06] pt-3">
            Dihitung real-time 100% dari pergerakan seluruh 430+ koin IDR aktif di Indodax
            (rasio koin hijau vs merah + bobot volume).
          </p>
        </section>
      </div>

      {/* 2. Calling Koin dari Berita Hari Ini */}
      <section className="rounded-2xl border border-white/[0.06] bg-[#12161F] p-5 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Flame className="w-4 h-4 text-amber-400" />
              Calling Koin dari Berita Hari Ini
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Koin IDR Indodax yang sedang paling banyak disorot oleh Indodax Berita &amp; Indodax
              Market Signal beserta arah sentimennya.
            </p>
          </div>
          <span className="text-xs text-zinc-500">
            Klik kartu untuk langsung buka chart Indodax
          </span>
        </div>

        {isLoading && !news ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-36 rounded-xl bg-[#0C1017] border border-white/[0.05] animate-pulse"
              />
            ))}
          </div>
        ) : !news || news.coinCalls.length === 0 ? (
          <div className="py-8 text-center text-xs text-zinc-500">
            Belum ada koin yang terdeteksi pada berita terbaru saat ini.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
            {news.coinCalls.map((call) => {
              const liveCoin = coinMap.get(call.pair);
              const isUp = (liveCoin?.change24hPercent ?? 0) >= 0;

              const callBadge =
                call.callType === 'POTENSI NAIK'
                  ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                  : call.callType === 'WASPADA'
                    ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                    : 'bg-amber-400/15 text-amber-300 border-amber-400/30';

              return (
                <div
                  key={call.pair}
                  onClick={() => onSelectPair(call.pair)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectPair(call.pair);
                    }
                  }}
                  className="group rounded-xl border border-white/[0.06] hover:border-white/[0.16] bg-[#0C1017] hover:bg-[#101520] p-4 flex flex-col justify-between gap-3 cursor-pointer transition-all"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <TokenAvatar symbol={call.baseAsset} size="sm" />
                      <div>
                        <div className="text-sm font-bold text-white">{call.symbol}</div>
                        <div className="text-[11px] text-zinc-500">
                          {call.mentions} berita · {call.bullishCount} positif
                        </div>
                      </div>
                    </div>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${callBadge}`}
                    >
                      {call.callType}
                    </span>
                  </div>

                  {liveCoin && (
                    <div className="flex items-baseline justify-between font-mono num-tabular text-xs">
                      <span className="font-bold text-zinc-100">
                        {formatIdrPrice(liveCoin.lastPrice)}
                      </span>
                      <span className={isUp ? 'text-emerald-400' : 'text-rose-400'}>
                        {formatPercent(liveCoin.change24hPercent)}
                      </span>
                    </div>
                  )}

                  <p className="text-xs text-zinc-300 line-clamp-2 leading-relaxed">
                    &ldquo;{call.headline}&rdquo;
                  </p>

                  <div className="flex items-center justify-between text-[11px] pt-1 border-t border-white/[0.05]">
                    <span className="text-zinc-500">{call.source}</span>
                    <span className="inline-flex items-center gap-1 text-emerald-400 group-hover:text-emerald-300 font-semibold">
                      Buka Chart
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. Feed Berita Pasar Crypto Real-Time */}
      <section className="rounded-2xl border border-white/[0.06] bg-[#12161F] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Newspaper className="w-4 h-4 text-sky-400" />
            <h2 className="text-base font-bold text-white">
              Berita Resmi Indodax (Real-Time)
            </h2>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-400">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              100% Indodax · Auto-update 30 dtk · {formatWibTime(news?.updatedAt ?? null)} WIB
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'Semua' },
                { id: 'bullish', label: 'Katalis Positif' },
                { id: 'bearish', label: 'Hati-hati' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setSentimentFilter(f.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                  sentimentFilter === f.id
                    ? 'bg-white text-zinc-950'
                    : 'bg-white/[0.04] text-zinc-400 hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {filteredArticles.length === 0 ? (
          <div className="py-10 text-center text-xs text-zinc-500">
            {isLoading
              ? 'Menarik berita terbaru resmi dari Indodax Berita, Market Signal, & Academy...'
              : 'Belum ada berita untuk filter ini.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {filteredArticles.map((art) => {
              const sentStyle =
                art.sentiment === 'bullish'
                  ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/25'
                  : art.sentiment === 'bearish'
                    ? 'bg-rose-500/15 text-rose-400 border-rose-500/25'
                    : 'bg-white/[0.05] text-zinc-300 border-white/[0.08]';

              return (
                <article
                  key={art.id}
                  className="rounded-xl border border-white/[0.06] bg-[#0C1017] p-4 flex flex-col justify-between gap-3 hover:border-white/[0.14] transition-colors"
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <div className="flex items-center gap-2">
                        <span
                          className={`font-semibold ${
                            art.source === 'Indodax Market Signal'
                              ? 'text-amber-400'
                              : 'text-emerald-400'
                          }`}
                        >
                          {art.source}
                        </span>
                        <span className="text-zinc-600">·</span>
                        <span className="text-zinc-500">
                          {formatRelativeTimeId(art.publishedTs)}
                        </span>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold border ${sentStyle}`}
                      >
                        {art.sentimentLabel}
                      </span>
                    </div>

                    <a
                      href={getSafeHref(art.link)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block text-sm font-bold text-white hover:text-emerald-300 transition-colors leading-snug"
                    >
                      {art.title}
                    </a>

                    {art.summary && (
                      <p className="text-xs text-zinc-400 leading-relaxed line-clamp-2">
                        {art.summary}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.05]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {art.mentionedCoins.slice(0, 4).map((coinCode) => {
                        const targetPair = `${coinCode.toLowerCase()}idr`;
                        return (
                          <button
                            key={coinCode}
                            type="button"
                            onClick={() => onSelectPair(targetPair)}
                            className="px-2 py-0.5 rounded-md bg-white/[0.06] hover:bg-emerald-500/20 text-[11px] font-mono font-semibold text-zinc-200 hover:text-emerald-300 transition-colors"
                            title={`Buka chart ${coinCode}/IDR`}
                          >
                            ${coinCode}
                          </button>
                        );
                      })}
                    </div>

                    <a
                      href={getSafeHref(art.link)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-400 hover:text-white"
                    >
                      Baca
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
