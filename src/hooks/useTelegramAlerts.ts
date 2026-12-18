/**
 * Custom hook Multi-Pengguna Telegram Bot Instan (< 1 Detik) + Alarm Suara 0 Detik.
 *
 * Fitur Realtime & Selalu On:
 * 1. Otomatis mengirim notifikasi Telegram (< 1 detik) & alarm suara (0 detik) saat:
 *    - Ada koin Indodax baru lulus ketat 6/6 Gerbang Anti-Minus (cooldown 30 menit/koin), ATAU
 *    - Ada Sesi Pasar Dunia yang baru saja OPEN (Asia 07:00, Eropa 14:00, AS & Overlap 20:30 WIB).
 * 2. Menyediakan tombol on-demand `sendSessionSnapshotNow()` untuk mengirim daftar pasar yang sedang OPEN
 *    + Top 3 koin penguat Buy live Indodax ke Telegram kapan saja (< 1 detik).
 *
 * Keamanan & Privasi Zero-Database:
 * - TIDAK PERNAH meminta nomor telepon pengguna — cukup Chat ID Telegram.
 * - Data hanya disimpan di perangkat/browser pengguna masing-masing (`localStorage` / `sessionStorage`).
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ForecastResponse } from '../types/market';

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
const CLIENT_COOLDOWN_MS = 30 * 60 * 1000; // 30 menit anti-spam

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

/** Menghitung sesi pasar dunia yang baru saja OPEN (0–9 menit setelah jam buka WIB). */
function getNewlyOpenedWibSessionKeys(): { dayKey: string; openedIds: string[] } {
  const wibMs = Date.now() + 7 * 3600 * 1000;
  const wibDate = new Date(wibMs);
  const dayKey = `${wibDate.getUTCFullYear()}-${wibDate.getUTCMonth() + 1}-${wibDate.getUTCDate()}`;
  const mins = wibDate.getUTCHours() * 60 + wibDate.getUTCMinutes();

  const windows: Array<{ id: string; start: number }> = [
    { id: 'asia', start: 7 * 60 },
    { id: 'london', start: 14 * 60 },
    { id: 'ny', start: 20 * 60 + 30 },
  ];
  const openedIds = windows
    .filter((w) => mins >= w.start && mins <= w.start + 9)
    .map((w) => `${dayKey}:${w.id}`);
  return { dayKey, openedIds };
}

/** Mengembalikan nama Sesi Pasar Dunia yang sedang OPEN saat ini (WIB) untuk badge UI. */
export function getCurrentlyOpenWibSessions(): string[] {
  const wibMs = Date.now() + 7 * 3600 * 1000;
  const wibDate = new Date(wibMs);
  const mins = wibDate.getUTCHours() * 60 + wibDate.getUTCMinutes();
  const open: string[] = [];
  if (mins >= 7 * 60 && mins < 15 * 60) open.push('Asia (07:00–15:00 WIB)');
  if (mins >= 14 * 60 && mins < 22 * 60) open.push('Eropa/London (14:00–22:00 WIB)');
  if (mins >= 20 * 60 + 30 || mins < 3 * 60) open.push('Amerika/NY (20:30–03:00 WIB)');
  if (mins >= 20 * 60 + 30 && mins < 22 * 60) open.push('Overlap Emas London–NY');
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

export function useTelegramAlerts(forecast: ForecastResponse | null) {
  const [config, setConfig] = useState<TelegramUserConfig>(loadConfig);
  const [serverBotStatus, setServerBotStatus] = useState<ServerTelegramStatus>({
    serverBotConfigured: false,
    botUsername: null,
  });
  const [lastAlertStatus, setLastAlertStatus] = useState<string | null>(null);
  const sentMapRef = useRef<Map<string, number>>(new Map());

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

  const postTelegramMode = useCallback(
    async (
      rawChatId: string,
      rawBotToken: string,
      mode: 'test' | 'session'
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
            mode,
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
            message: json.error || `Gagal mengirim pesan (HTTP ${res.status})`,
          };
        }
        return {
          ok: true,
          message: json.message || 'Pesan instan berhasil dikirim ke Telegram Anda!',
          latencyMs,
        };
      } catch {
        return { ok: false, message: 'Gagal terhubung ke server notifikasi.' };
      }
    },
    []
  );

  const sendTestAlert = useCallback(
    (rawChatId: string, rawBotToken: string) =>
      postTelegramMode(rawChatId, rawBotToken, 'test'),
    [postTelegramMode]
  );

  const sendSessionSnapshotNow = useCallback(
    async (): Promise<{ ok: boolean; message: string; latencyMs?: number }> => {
      if (!config.chatId) {
        return { ok: false, message: 'Hubungkan Chat ID Telegram terlebih dahulu.' };
      }
      const res = await postTelegramMode(config.chatId, config.botToken, 'session');
      if (res.ok) {
        setLastAlertStatus('Info Pasar Open & Penguat Buy baru saja dikirim ke Telegram');
      }
      return res;
    },
    [config.chatId, config.botToken, postTelegramMode]
  );

  // 1. Auto-kirim ke Telegram Bot (< 1 detik) & alarm 0 detik saat muncul koin baru lulus 6/6 Gerbang
  useEffect(() => {
    const buys = forecast?.actionableBuys ?? [];
    if (buys.length === 0) return;

    const nowMs = Date.now();
    const hasFreshBuy = buys.some((coin) => {
      const prev = sentMapRef.current.get(coin.pair) ?? 0;
      return nowMs - prev >= CLIENT_COOLDOWN_MS;
    });
    if (!hasFreshBuy) return;

    const canSendTelegram =
      config.enabled &&
      config.chatId.replace('-', '').length >= 5 &&
      (Boolean(config.botToken) || serverBotStatus.serverBotConfigured);

    if (!canSendTelegram && !config.soundEnabled) return;

    for (const coin of buys) {
      sentMapRef.current.set(coin.pair, nowMs);
    }

    if (config.soundEnabled) {
      playInstantAlertChime();
    }

    if (!canSendTelegram) return;

    (async () => {
      try {
        const res = await fetch('/api/alert', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chatId: config.chatId,
            botToken: config.botToken,
            mode: 'signal',
          }),
        });
        const json = (await res.json().catch(() => ({}))) as {
          sent?: boolean;
          alertedPairs?: string[];
        };
        if (res.ok && json.sent) {
          setLastAlertStatus(
            `Terkirim instan ke Telegram (${(json.alertedPairs ?? []).join(', ')})`
          );
        }
      } catch {
        // Abaikan error jaringan sementara
      }
    })();
  }, [
    config.enabled,
    config.chatId,
    config.botToken,
    config.soundEnabled,
    serverBotStatus.serverBotConfigured,
    forecast,
  ]);

  // 2. Pemantau Pembukaan Sesi Pasar Dunia (Asia 07:00, Eropa 14:00, AS/Overlap 20:30 WIB) — selalu ON
  useEffect(() => {
    const canSendTelegram =
      config.enabled &&
      config.chatId.replace('-', '').length >= 5 &&
      (Boolean(config.botToken) || serverBotStatus.serverBotConfigured);
    if (!canSendTelegram && !config.soundEnabled) return;

    const checkSessionOpen = () => {
      const { openedIds } = getNewlyOpenedWibSessionKeys();
      if (openedIds.length === 0) return;

      const sentList = readSentSessions();
      const freshSessions = openedIds.filter((k) => !sentList.includes(k));
      if (freshSessions.length === 0) return;

      saveSentSessions([...sentList, ...freshSessions]);

      if (config.soundEnabled) {
        playInstantAlertChime();
      }
      if (!canSendTelegram) return;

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
        .then((json: { sent?: boolean; openSessions?: string[] }) => {
          if (json.sent) {
            setLastAlertStatus(
              `Alarm Pasar Open terkirim (${(json.openSessions ?? []).join(', ')})`
            );
          }
        })
        .catch(() => {});
    };

    checkSessionOpen();
    const id = window.setInterval(checkSessionOpen, 30_000);
    return () => window.clearInterval(id);
  }, [
    config.enabled,
    config.chatId,
    config.botToken,
    config.soundEnabled,
    serverBotStatus.serverBotConfigured,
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
    sendSessionSnapshotNow,
  };
}
