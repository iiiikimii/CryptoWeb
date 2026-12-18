/**
 * Custom hook Multi-Pengguna Notifikasi WhatsApp (Zero-Database / Client-Only Storage).
 *
 * Keamanan & Privasi:
 * - Nomor WA & API Key CallMeBot setiap pengguna HANYA disimpan di perangkat mereka sendiri
 *   (pilihan `localStorage` atau `sessionStorage` sementara), TIDAK PERNAH disimpan di database server.
 * - Saat ada koin baru lolos ketat 6/6 Gerbang Anti-Minus, hook otomatis memanggil `POST /api/alert`
 *   via HTTPS body terenkripsi (bukan URL query) dengan cooldown 30 menit per koin.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ForecastResponse } from '../types/market';

export interface WhatsAppUserConfig {
  phone: string;
  apikey: string;
  enabled: boolean;
  rememberOnDevice: boolean;
}

const LOCAL_KEY = 'indodax_wa_alert_cfg_v1';
const SESSION_KEY = 'indodax_wa_alert_sess_v1';
const CLIENT_COOLDOWN_MS = 30 * 60 * 1000; // 30 menit anti-spam

const EMPTY_CONFIG: WhatsAppUserConfig = {
  phone: '',
  apikey: '',
  enabled: false,
  rememberOnDevice: true,
};

function sanitizePhoneClient(raw: string): string {
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('0') && digits.length >= 9) {
    digits = `62${digits.slice(1)}`;
  }
  return digits.slice(0, 16);
}

function sanitizeApiKeyClient(raw: string): string {
  return raw.trim().replace(/[^a-zA-Z0-9]/g, '').slice(0, 32);
}

export function maskPhoneNumber(phone: string): string {
  const clean = sanitizePhoneClient(phone);
  if (clean.length < 8) return clean;
  return `${clean.slice(0, 5)}****${clean.slice(-3)}`;
}

function loadConfig(): WhatsAppUserConfig {
  try {
    const rawSess = window.sessionStorage.getItem(SESSION_KEY);
    const rawLocal = window.localStorage.getItem(LOCAL_KEY);
    const raw = rawSess || rawLocal;
    if (!raw) return EMPTY_CONFIG;
    const parsed = JSON.parse(raw) as Partial<WhatsAppUserConfig>;
    const phone = typeof parsed.phone === 'string' ? sanitizePhoneClient(parsed.phone) : '';
    const apikey = typeof parsed.apikey === 'string' ? sanitizeApiKeyClient(parsed.apikey) : '';
    if (phone.length < 8 || apikey.length < 4) return EMPTY_CONFIG;
    return {
      phone,
      apikey,
      enabled: Boolean(parsed.enabled),
      rememberOnDevice: Boolean(rawLocal && !rawSess),
    };
  } catch {
    return EMPTY_CONFIG;
  }
}

export function useWhatsAppAlerts(forecast: ForecastResponse | null) {
  const [config, setConfig] = useState<WhatsAppUserConfig>(loadConfig);
  const [lastAlertStatus, setLastAlertStatus] = useState<string | null>(null);
  const sentMapRef = useRef<Map<string, number>>(new Map());

  const persistConfig = useCallback((next: WhatsAppUserConfig) => {
    setConfig(next);
    try {
      window.localStorage.removeItem(LOCAL_KEY);
      window.sessionStorage.removeItem(SESSION_KEY);
      if (next.phone && next.apikey) {
        const serialized = JSON.stringify(next);
        if (next.rememberOnDevice) {
          window.localStorage.setItem(LOCAL_KEY, serialized);
        } else {
          window.sessionStorage.setItem(SESSION_KEY, serialized);
        }
      }
    } catch {
      // Abaikan jika browser memblokir storage
    }
  }, []);

  const saveAndEnable = useCallback(
    (rawPhone: string, rawApikey: string, rememberOnDevice: boolean): { ok: boolean; error?: string } => {
      const phone = sanitizePhoneClient(rawPhone);
      const apikey = sanitizeApiKeyClient(rawApikey);
      if (phone.length < 8 || phone.length > 16) {
        return { ok: false, error: 'Nomor WhatsApp harus 8–16 digit (contoh: 081234567890 atau 6281234567890).' };
      }
      if (apikey.length < 4 || apikey.length > 32) {
        return { ok: false, error: 'API Key CallMeBot harus 4–32 huruf/angka (dari balasan bot WA).' };
      }
      persistConfig({ phone, apikey, enabled: true, rememberOnDevice });
      return { ok: true };
    },
    [persistConfig]
  );

  const toggleEnabled = useCallback(() => {
    if (!config.phone || !config.apikey) return;
    persistConfig({ ...config, enabled: !config.enabled });
  }, [config, persistConfig]);

  const clearConfig = useCallback(() => {
    sentMapRef.current.clear();
    setLastAlertStatus(null);
    persistConfig(EMPTY_CONFIG);
  }, [persistConfig]);

  const sendTestAlert = useCallback(
    async (rawPhone: string, rawApikey: string): Promise<{ ok: boolean; message: string }> => {
      const phone = sanitizePhoneClient(rawPhone);
      const apikey = sanitizeApiKeyClient(rawApikey);
      if (phone.length < 8 || phone.length > 16) {
        return { ok: false, message: 'Nomor WhatsApp harus 8–16 digit (contoh: 081234567890).' };
      }
      if (apikey.length < 4 || apikey.length > 32) {
        return { ok: false, message: 'API Key CallMeBot harus 4–32 huruf/angka.' };
      }

      try {
        const res = await fetch('/api/alert', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phone, apikey, mode: 'test' }),
        });
        const json = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
        if (!res.ok) {
          return { ok: false, message: json.error || `Gagal mengirim pesan uji (HTTP ${res.status})` };
        }
        return { ok: true, message: json.message || 'Pesan uji berhasil dikirim ke WhatsApp Anda!' };
      } catch {
        return { ok: false, message: 'Gagal terhubung ke server notifikasi.' };
      }
    },
    []
  );

  // Auto-kirim pengingat WA setiap kali muncul koin baru lulus ketat 6/6 Gerbang Anti-Minus
  useEffect(() => {
    if (!config.enabled || !config.phone || !config.apikey) return;
    const buys = forecast?.actionableBuys ?? [];
    if (buys.length === 0) return;

    const nowMs = Date.now();
    const hasFreshBuy = buys.some((coin) => {
      const prev = sentMapRef.current.get(coin.pair) ?? 0;
      return nowMs - prev >= CLIENT_COOLDOWN_MS;
    });
    if (!hasFreshBuy) return;

    // Tandai dulu agar tidak mengirim ganda saat polling cepat
    for (const coin of buys) {
      sentMapRef.current.set(coin.pair, nowMs);
    }

    (async () => {
      try {
        const res = await fetch('/api/alert', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            phone: config.phone,
            apikey: config.apikey,
            mode: 'signal',
          }),
        });
        const json = (await res.json().catch(() => ({}))) as {
          sent?: boolean;
          alertedPairs?: string[];
          message?: string;
        };
        if (res.ok && json.sent) {
          setLastAlertStatus(
            `Terkirim ke WA (${(json.alertedPairs ?? []).join(', ')})`
          );
        }
      } catch {
        // Abaikan error jaringan sementara; akan dicoba ulang setelah cooldown
      }
    })();
  }, [config.enabled, config.phone, config.apikey, forecast]);

  const isConfigured = config.phone.length >= 8 && config.apikey.length >= 4;

  return {
    config,
    isConfigured,
    lastAlertStatus,
    saveAndEnable,
    toggleEnabled,
    clearConfig,
    sendTestAlert,
  };
}
