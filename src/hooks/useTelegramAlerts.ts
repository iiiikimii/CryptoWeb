/**
 * Custom hook Multi-Pengguna Telegram Bot 100% OTOMATIS (< 1 Detik) + Alarm Suara 0 Detik.
 *
 * Prinsip 1 Sumber Kebenaran Tunggal (Single Source of Truth):
 * 1. HANYA mengirim Bubble Saran Buy jika koin benar-benar lulus ketat **6/6 Gerbang Anti-Minus**
 *    (`forecast.actionableBuys`) — 100% identik dengan Radar Saran Buy Resmi di website!
 * 2. Otomatis mengirim Bubble Pasar Open tepat saat jam buka pasar dunia (07:00 Asia · 14:00 Eropa · 20:30 AS/Overlap WIB).
 *
 * Keamanan & Privasi Zero-Database:
 * - TIDAK PERNAH meminta nomor telepon pengguna — cukup Chat ID Telegram.
 * - Data hanya disimpan di perangkat/browser pengguna masing-masing (`localStorage` / `sessionStorage`).
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ForecastResponse, TopGainersResponse } from '../types/market';

export interface TelegramUserConfig {
  chatId: string;
  botToken: string;
  enabled: boolean;
  rememberOnDevice: boolean;
  soundEnabled: boolean;
}

export interface ServerTelegramStatus {
  serverBotConfigured: boolean;
  botUsername: string | null;
}

const LOCAL_KEY = 'indodax_tg_alert_cfg_v1';
const SESSION_KEY = 'indodax_tg_alert_sess_v1';
const SESSION_SENT_KEY = 'indodax_tg_sess_sent_v1';
const GATE6_COOLDOWN_MS = 30 * 60 * 1000; // 30 menit anti-spam
const WHALE_COOLDOWN_MS = 45 * 60 * 1000; // 45 menit anti-spam Whale Buy/Sell

const EMPTY_CONFIG: TelegramUserConfig = {
  chatId: '',
  botToken: '',
  enabled: false,
  rememberOnDevice: true,
  soundEnabled: true,
};

function sanitizeChatIdClient(raw: string): string {
  const trimmed = raw.trim();
  const neg = trimmed.startsWith('-') ? '-' : '';
  const digits = trimmed.replace(/\D/g, '').slice(0, 20);
  return digits ? `${neg}${digits}` : '';
}

function sanitizeBotTokenClient(raw: string): string {
  return raw.trim().replace(/[^a-zA-Z0-9:_-]/g, '').slice(0, 82);
}

export function maskChatId(chatId: string): string {
  const clean = sanitizeChatIdClient(chatId);
  if (clean.length < 6) return clean;
  return `${clean.slice(0, 3)}***${clean.slice(-3)}`;
}

/** Menghitung sesi pasar dunia yang baru saja OPEN (07:00, 14:00, 20:30) atau TUTUP (15:00, 22:00, 03:00 WIB). */
function getNewlyChangedWibSessionKeys(): { dayKey: string; eventKeys: string[] } {
  const wibMs = Date.now() + 7 * 3600 * 1000;
  const wibDate = new Date(wibMs);
  const dayKey = `${wibDate.getUTCFullYear()}-${wibDate.getUTCMonth() + 1}-${wibDate.getUTCDate()}`;
  const mins = wibDate.getUTCHours() * 60 + wibDate.getUTCMinutes();

  const events: Array<{ key: string; minute: number }> = [
    { key: 'open:asia', minute: 7 * 60 },
    { key: 'open:london', minute: 14 * 60 },
    { key: 'open:ny', minute: 20 * 60 + 30 },
    { key: 'close:asia', minute: 15 * 60 },
    { key: 'close:london', minute: 22 * 60 },
    { key: 'close:ny', minute: 3 * 60 },
  ];
  const eventKeys = events
    .filter((ev) => mins >= ev.minute && mins <= ev.minute + 25)
    .map((ev) => `${dayKey}:${ev.key}`);
  return { dayKey, eventKeys };
}

/** Mengembalikan nama Sesi Pasar Dunia yang sedang OPEN saat ini (WIB) untuk badge UI. */
export function getCurrentlyOpenWibSessions(): string[] {
  const wibMs = Date.now() + 7 * 3600 * 1000;
  const wibDate = new Date(wibMs);
  const mins = wibDate.getUTCHours() * 60 + wibDate.getUTCMinutes();
  const open: string[] = [];
  if (mins >= 7 * 60 && mins < 15 * 60) open.push('🌏 Asia (07:00–15:00 WIB)');
  if (mins >= 14 * 60 && mins < 22 * 60) open.push('🇪🇺 Eropa/London (14:00–22:00 WIB)');
  if (mins >= 20 * 60 + 30 || mins < 3 * 60) open.push('🇺🇸 Amerika/NY (20:30–03:00 WIB)');
  if (mins >= 20 * 60 + 30 && mins < 22 * 60) open.push('⚡ Overlap Emas London–NY');
  return open;
}

/** Memutar nada dering lonceng ganda (0 detik, murni Web Audio API tanpa file eksternal). */
export function playInstantAlertChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = [880, 1174.66, 1318.51]; // A5 -> D6 -> E6
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.12);
      gain.gain.setValueAtTime(0.001, now + idx * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.18, now + idx * 0.12 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.12 + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.12);
      osc.stop(now + idx * 0.12 + 0.3);
    });

    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 900);
  } catch {
    // Abaikan jika browser memblokir autoplay audio sebelum interaksi pengguna
  }
}

function loadConfig(): TelegramUserConfig {
  try {
    const rawSess = window.sessionStorage.getItem(SESSION_KEY);
    const rawLocal = window.localStorage.getItem(LOCAL_KEY);
    const raw = rawSess || rawLocal;
    if (!raw) return EMPTY_CONFIG;
    const parsed = JSON.parse(raw) as Partial<TelegramUserConfig>;
    const chatId = typeof parsed.chatId === 'string' ? sanitizeChatIdClient(parsed.chatId) : '';
    const botToken =
      typeof parsed.botToken === 'string' ? sanitizeBotTokenClient(parsed.botToken) : '';
    if (chatId.replace('-', '').length < 5) return EMPTY_CONFIG;
    return {
      chatId,
      botToken,
      enabled: Boolean(parsed.enabled),
      rememberOnDevice: Boolean(rawLocal && !rawSess),
      soundEnabled: parsed.soundEnabled !== false,
    };
  } catch {
    return EMPTY_CONFIG;
  }
}

function readSentSessions(): string[] {
  try {
    const raw = window.localStorage.getItem(SESSION_SENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function saveSentSessions(keys: string[]): void {
  try {
    window.localStorage.setItem(SESSION_SENT_KEY, JSON.stringify(keys.slice(-12)));
  } catch {
    // Abaikan jika storage diblokir
  }
}

export function useTelegramAlerts(
  forecast: ForecastResponse | null,
  gainers: TopGainersResponse | null = null
) {
  const [config, setConfig] = useState<TelegramUserConfig>(loadConfig);
  const [serverBotStatus, setServerBotStatus] = useState<ServerTelegramStatus>({
    serverBotConfigured: false,
    botUsername: null,
  });
  const [lastAlertStatus, setLastAlertStatus] = useState<string | null>(null);
  const sentMapRef = useRef<Map<string, number>>(new Map());
  const inFlightRef = useRef<boolean>(false);
  const pendingLabelRef = useRef<string | null>(null);

  const refreshServerBotStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/alert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'status' }),
      });
      if (!res.ok) return;
      const json = (await res.json()) as Partial<ServerTelegramStatus>;
      setServerBotStatus({
        serverBotConfigured: Boolean(json.serverBotConfigured),
        botUsername: typeof json.botUsername === 'string' ? json.botUsername : null,
      });
    } catch {
      // Abaikan jika offline sementara
    }
  }, []);

  useEffect(() => {
    refreshServerBotStatus();
  }, [refreshServerBotStatus]);

  const persistConfig = useCallback((next: TelegramUserConfig) => {
    setConfig(next);
    try {
      window.localStorage.removeItem(LOCAL_KEY);
      window.sessionStorage.removeItem(SESSION_KEY);
      if (next.chatId) {
        const serialized = JSON.stringify(next);
        if (next.rememberOnDevice) {
          window.localStorage.setItem(LOCAL_KEY, serialized);
        } else {
          window.sessionStorage.setItem(SESSION_KEY, serialized);
        }
      }
    } catch {
      // Abaikan jika storage diblokir browser
    }
  }, []);

  const saveAndEnable = useCallback(
    (
      rawChatId: string,
      rawBotToken: string,
      rememberOnDevice: boolean,
      soundEnabled: boolean
    ): { ok: boolean; error?: string } => {
      const chatId = sanitizeChatIdClient(rawChatId);
      const botToken = sanitizeBotTokenClient(rawBotToken);
      const digitsOnly = chatId.replace('-', '');
      if (digitsOnly.length < 5 || digitsOnly.length > 20) {
        return {
          ok: false,
          error: 'Chat ID Telegram harus angka 5–20 digit (contoh: 123456789 dari @userinfobot).',
        };
      }
      if (!serverBotStatus.serverBotConfigured && botToken.length < 28) {
        return {
          ok: false,
          error: 'Masukkan Bot Token dari @BotFather (contoh: 123456789:AAHxxx).',
        };
      }
      if (botToken && !/^\d{6,15}:[a-zA-Z0-9_-]{20,64}$/.test(botToken)) {
        return {
          ok: false,
          error: 'Format Bot Token Telegram tidak valid (harus format angka:kode dari @BotFather).',
        };
      }
      persistConfig({
        chatId,
        botToken,
        enabled: true,
        rememberOnDevice,
        soundEnabled,
      });
      return { ok: true };
    },
    [persistConfig, serverBotStatus.serverBotConfigured]
  );

  const toggleEnabled = useCallback(() => {
    if (!config.chatId) return;
    persistConfig({ ...config, enabled: !config.enabled });
  }, [config, persistConfig]);

  const toggleSoundEnabled = useCallback(() => {
    const nextSound = !config.soundEnabled;
    if (nextSound) {
      playInstantAlertChime();
    }
    if (config.chatId) {
      persistConfig({ ...config, soundEnabled: nextSound });
    } else {
      setConfig((prev) => ({ ...prev, soundEnabled: nextSound }));
    }
  }, [config, persistConfig]);

  const clearConfig = useCallback(() => {
    sentMapRef.current.clear();
    setLastAlertStatus(null);
    persistConfig(EMPTY_CONFIG);
  }, [persistConfig]);

  const sendTestAlert = useCallback(
    async (
      rawChatId: string,
      rawBotToken: string
    ): Promise<{ ok: boolean; message: string; latencyMs?: number }> => {
      const chatId = sanitizeChatIdClient(rawChatId);
      const botToken = sanitizeBotTokenClient(rawBotToken);
      const digitsOnly = chatId.replace('-', '');
      if (digitsOnly.length < 5 || digitsOnly.length > 20) {
        return {
          ok: false,
          message: 'Chat ID Telegram harus angka 5–20 digit (cek di @userinfobot).',
        };
      }
      if (botToken && !/^\d{6,15}:[a-zA-Z0-9_-]{20,64}$/.test(botToken)) {
        return {
          ok: false,
          message: 'Format Bot Token Telegram tidak valid (contoh: 123456789:AAHxxx).',
        };
      }

      const startedAt = performance.now();
      try {
        const res = await fetch('/api/alert', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chatId,
            botToken,
            mode: 'test',
          }),
        });
        const latencyMs = Math.round(performance.now() - startedAt);
        const json = (await res.json().catch(() => ({}))) as {
          message?: string;
          error?: string;
        };
        if (!res.ok) {
          return {
            ok: false,
            message: json.error || `Gagal mengirim pesan uji (HTTP ${res.status})`,
          };
        }
        return {
          ok: true,
          message: json.message || 'Bot Telegram berhasil aktif secara otomatis!',
          latencyMs,
        };
      } catch {
        return { ok: false, message: 'Gagal terhubung ke server notifikasi.' };
      }
    },
    []
  );

  // Pengirim otomatis terpusat dengan antrean (tidak pernah menjatuhkan sinyal bila 2 pemicu datang bersamaan)
  const triggerAutoSignalPush = useCallback(
    (label: string) => {
      const canSendTelegram =
        config.enabled &&
        config.chatId.replace('-', '').length >= 5 &&
        (Boolean(config.botToken) || serverBotStatus.serverBotConfigured);

      if (config.soundEnabled) {
        playInstantAlertChime();
      }
      if (!canSendTelegram) return;
      if (inFlightRef.current) {
        pendingLabelRef.current = label;
        return;
      }

      const dispatchOne = (currentLabel: string) => {
        inFlightRef.current = true;
        fetch('/api/alert', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chatId: config.chatId,
            botToken: config.botToken,
            mode: 'signal',
          }),
        })
          .then((res) => res.json().catch(() => ({})))
          .then((json: { sent?: boolean; alertedPairs?: string[] }) => {
            if (json.sent) {
              const list = (json.alertedPairs ?? []).join(', ');
              setLastAlertStatus(
                list
                  ? `Otomatis terkirim ke Telegram (${list})`
                  : `Otomatis terkirim (${currentLabel})`
              );
            }
          })
          .catch(() => {})
          .finally(() => {
            inFlightRef.current = false;
            const queued = pendingLabelRef.current;
            if (queued) {
              pendingLabelRef.current = null;
              dispatchOne(queued);
            }
          });
      };

      dispatchOne(label);
    },
    [
      config.enabled,
      config.chatId,
      config.botToken,
      config.soundEnabled,
      serverBotStatus.serverBotConfigured,
    ]
  );

  // 1. OTOMATIS kirim Bubble Saran Buy HANYA bila ada koin baru lulus 6/6 Gerbang di website (100% sinkron!)
  useEffect(() => {
    const buys6 = forecast?.actionableBuys ?? [];
    if (buys6.length === 0) return;

    const nowMs = Date.now();
    let hasFresh = false;

    for (const coin of buys6) {
      const key = `g6:${coin.pair}`;
      const prev = sentMapRef.current.get(key) ?? 0;
      if (nowMs - prev >= GATE6_COOLDOWN_MS) {
        hasFresh = true;
      }
    }

    if (!hasFresh) return;

    for (const coin of buys6) {
      sentMapRef.current.set(`g6:${coin.pair}`, nowMs);
    }

    triggerAutoSignalPush('Saran Buy Resmi 6/6');
  }, [forecast, triggerAutoSignalPush]);

  // 1b. OTOMATIS kirim Bubble Order Paus BELI / JUAL BESAR begitu terdeteksi di Radar Order Flow
  useEffect(() => {
    const whaleBuys = (gainers?.buyBreakouts ?? []).filter((b) => b.buyFlowPct >= 62);
    const whaleSells = (gainers?.whaleSellAlerts ?? []).filter((s) => s.sellFlowPct >= 66);
    if (whaleBuys.length === 0 && whaleSells.length === 0) return;

    const nowMs = Date.now();
    let hasFresh = false;
    for (const b of whaleBuys) {
      const prev = sentMapRef.current.get(`wbuy:${b.pair}`) ?? 0;
      if (nowMs - prev >= WHALE_COOLDOWN_MS) hasFresh = true;
    }
    for (const s of whaleSells) {
      const prev = sentMapRef.current.get(`wsell:${s.pair}`) ?? 0;
      if (nowMs - prev >= WHALE_COOLDOWN_MS) hasFresh = true;
    }
    if (!hasFresh) return;

    for (const b of whaleBuys) sentMapRef.current.set(`wbuy:${b.pair}`, nowMs);
    for (const s of whaleSells) sentMapRef.current.set(`wsell:${s.pair}`, nowMs);

    triggerAutoSignalPush('Order Paus Beli/Jual');
  }, [gainers, triggerAutoSignalPush]);

  // 2. OTOMATIS kirim saat Sesi Pasar Dunia baru OPEN (07:00, 14:00, 20:30) atau TUTUP (15:00, 22:00, 03:00 WIB)
  useEffect(() => {
    const canSendTelegram =
      config.enabled &&
      config.chatId.replace('-', '').length >= 5 &&
      (Boolean(config.botToken) || serverBotStatus.serverBotConfigured);
    if (!canSendTelegram && !config.soundEnabled) return;

    const checkSessionEvents = () => {
      const { eventKeys } = getNewlyChangedWibSessionKeys();
      if (eventKeys.length === 0) return;

      const sentList = readSentSessions();
      const freshEvents = eventKeys.filter((k) => !sentList.includes(k));
      if (freshEvents.length === 0) return;

      saveSentSessions([...sentList, ...freshEvents]);
      triggerAutoSignalPush('Pasar Dunia Buka/Tutup');
    };

    checkSessionEvents();
    const id = window.setInterval(checkSessionEvents, 20_000);
    return () => window.clearInterval(id);
  }, [
    config.enabled,
    config.chatId,
    config.botToken,
    config.soundEnabled,
    serverBotStatus.serverBotConfigured,
    triggerAutoSignalPush,
  ]);

  const isConfigured =
    config.chatId.replace('-', '').length >= 5 &&
    (Boolean(config.botToken) || serverBotStatus.serverBotConfigured);

  return {
    config,
    serverBotStatus,
    isConfigured,
    lastAlertStatus,
    refreshServerBotStatus,
    saveAndEnable,
    toggleEnabled,
    toggleSoundEnabled,
    clearConfig,
    sendTestAlert,
  };
}
