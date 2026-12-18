/**
 * Modal Pengaturan Notifikasi Buy Instan via Telegram Bot (< 1 Detik, Gratis, Tanpa Nomor HP)
 * + Alarm Suara & Pop-Up 0 Detik di Browser/HP.
 *
 * Arsitektur Privasi Zero-Database:
 * - Tidak pernah meminta nomor telepon pengguna sama sekali (cukup Chat ID Telegram).
 * - Data hanya disimpan di perangkat pengguna masing-masing — tidak ada database di server.
 * - Mendukung Bot Resmi Server (cukup isi Chat ID!) maupun Bot Token pribadi dari @BotFather.
 */

import React, { useEffect, useState } from 'react';
import {
  Bell,
  BellRing,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Globe2,
  Lock,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import {
  getCurrentlyOpenWibSessions,
  maskChatId,
  playInstantAlertChime,
  type ServerTelegramStatus,
  type TelegramUserConfig,
} from '../../hooks/useTelegramAlerts';

interface TelegramAlertModalProps {
  isOpen: boolean;
  onClose: () => void;
  browserAlertsEnabled: boolean;
  onToggleBrowserAlerts: () => void;
  tgConfig: TelegramUserConfig;
  serverBotStatus: ServerTelegramStatus;
  isTgConfigured: boolean;
  lastTgStatus: string | null;
  onRefreshBotStatus: () => void;
  onSaveTgConfig: (
    chatId: string,
    botToken: string,
    rememberOnDevice: boolean,
    soundEnabled: boolean
  ) => { ok: boolean; error?: string };
  onToggleTgEnabled: () => void;
  onToggleSoundEnabled: () => void;
  onClearTgConfig: () => void;
  onSendTestTg: (
    chatId: string,
    botToken: string
  ) => Promise<{ ok: boolean; message: string; latencyMs?: number }>;
  onSendSessionNow: () => Promise<{ ok: boolean; message: string; latencyMs?: number }>;
}

const BOTFATHER_LINK = 'https://t.me/BotFather';
const USERINFOBOT_LINK = 'https://t.me/userinfobot';

export const TelegramAlertModal: React.FC<TelegramAlertModalProps> = ({
  isOpen,
  onClose,
  browserAlertsEnabled,
  onToggleBrowserAlerts,
  tgConfig,
  serverBotStatus,
  isTgConfigured,
  lastTgStatus,
  onRefreshBotStatus,
  onSaveTgConfig,
  onToggleTgEnabled,
  onToggleSoundEnabled,
  onClearTgConfig,
  onSendTestTg,
  onSendSessionNow,
}) => {
  const [chatIdInput, setChatIdInput] = useState<string>(tgConfig.chatId);
  const [botTokenInput, setBotTokenInput] = useState<string>(tgConfig.botToken);
  const [rememberOnDevice, setRememberOnDevice] = useState<boolean>(tgConfig.rememberOnDevice);
  const [showCustomToken, setShowCustomToken] = useState<boolean>(
    !serverBotStatus.serverBotConfigured || Boolean(tgConfig.botToken)
  );
  const [showTokenText, setShowTokenText] = useState<boolean>(false);
  const [statusKind, setStatusKind] = useState<'idle' | 'sending' | 'ok' | 'err'>('idle');
  const [statusMsg, setStatusMsg] = useState<string>('');
  const [showOwnerAdvanced, setShowOwnerAdvanced] = useState<boolean>(false);

  useEffect(() => {
    if (isOpen) {
      onRefreshBotStatus();
      setChatIdInput(tgConfig.chatId);
      setBotTokenInput(tgConfig.botToken);
      setRememberOnDevice(tgConfig.rememberOnDevice);
      setShowCustomToken(!serverBotStatus.serverBotConfigured || Boolean(tgConfig.botToken));
    }
  }, [isOpen, tgConfig, serverBotStatus.serverBotConfigured, onRefreshBotStatus]);

  if (!isOpen) return null;

  const officialBotUrl = serverBotStatus.botUsername
    ? `https://t.me/${serverBotStatus.botUsername}`
    : null;

  const handleSaveAndTest = async () => {
    const tokenToUse = showCustomToken ? botTokenInput : '';
    setStatusKind('sending');
    setStatusMsg('Mengirim pesan uji instan ke Telegram Bot...');
    const res = await onSendTestTg(chatIdInput, tokenToUse);
    if (!res.ok) {
      setStatusKind('err');
      setStatusMsg(res.message);
      return;
    }

    const saved = onSaveTgConfig(chatIdInput, tokenToUse, rememberOnDevice, tgConfig.soundEnabled);
    if (!saved.ok) {
      setStatusKind('err');
      setStatusMsg(saved.error || 'Periksa format Chat ID & Bot Token Anda.');
      return;
    }

    playInstantAlertChime();
    setStatusKind('ok');
    const speedInfo = res.latencyMs ? ` (${res.latencyMs} ms)` : '';
    setStatusMsg(
      `${res.message}${speedInfo} Pengingat otomatis aktif & tersimpan privat hanya di perangkat ini.`
    );
  };

  const handleSendSessionNow = async () => {
    setStatusKind('sending');
    setStatusMsg('Mengambil data Pasar Dunia OPEN & Penguat Buy live Indodax...');
    const res = await onSendSessionNow();
    setStatusKind(res.ok ? 'ok' : 'err');
    const speedInfo = res.latencyMs ? ` (${res.latencyMs} ms)` : '';
    setStatusMsg(`${res.message}${speedInfo}`);
  };

  const handleClear = () => {
    onClearTgConfig();
    setChatIdInput('');
    setBotTokenInput('');
    setStatusKind('idle');
    setStatusMsg('Chat ID & Bot Token Telegram berhasil dihapus permanen dari perangkat ini.');
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl border border-white/[0.1] bg-[#111620] text-zinc-100 shadow-2xl overflow-hidden my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Modal */}
        <div className="px-5 py-4 border-b border-white/[0.07] flex items-center justify-between gap-3 bg-[#0D1119]">
          <div className="flex items-center gap-2.5">
            <Send className="w-5 h-5 text-sky-400" />
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <span>Bot Telegram Instan &amp; Alarm HP</span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-500/30 text-[10px] font-bold text-sky-300">
                  <Zap className="w-3 h-3" />
                  &lt; 1 Detik
                </span>
              </h2>
              <p className="text-[11px] text-zinc-400">
                100% Gratis · Tanpa Nomor HP · Zero-Database · Hanya Sinyal Buy 6/6 Gerbang
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/[0.08] text-zinc-400 hover:text-white"
            aria-label="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[80dvh] overflow-y-auto text-xs">
          {/* Status Aktif Jika Sudah Terhubung */}
          {isTgConfigured && (
            <div className="rounded-xl border border-sky-500/35 bg-sky-500/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 text-sky-300 font-bold">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    Telegram Terhubung: Chat ID {maskChatId(tgConfig.chatId)} (
                    {tgConfig.enabled ? 'AKTIF' : 'DIJEDA'})
                  </span>
                </div>
                <div className="text-[11px] text-sky-200/80">
                  {lastTgStatus ||
                    'Otomatis mengirim pesan instan (< 1 detik) saat ada koin Indodax lolos 6/6 Gerbang.'}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleSendSessionNow}
                  disabled={statusKind === 'sending'}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/35 text-emerald-300 font-bold text-[11px] disabled:opacity-50"
                >
                  <Globe2 className="w-3.5 h-3.5" />
                  <span>Kirim Pasar Open</span>
                </button>
                <button
                  type="button"
                  onClick={onToggleTgEnabled}
                  className={`px-3 py-1.5 rounded-lg font-bold text-[11px] transition-colors ${
                    tgConfig.enabled
                      ? 'bg-sky-400 text-zinc-950 hover:bg-sky-300'
                      : 'bg-white/10 text-white hover:bg-white/20'
                  }`}
                >
                  {tgConfig.enabled ? 'Aktif (Jeda)' : 'Nyalakan Lagi'}
                </button>
                <button
                  type="button"
                  onClick={handleClear}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 font-semibold text-[11px]"
                  title="Hapus Chat ID & Bot Token dari perangkat ini"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Hapus</span>
                </button>
              </div>
            </div>
          )}

          {/* Ringkasan Pasar Dunia OPEN Realtime (WIB) */}
          <div className="rounded-xl border border-emerald-500/25 bg-[#0C1419] px-4 py-3 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-emerald-300 font-bold text-xs">
                <Globe2 className="w-4 h-4" />
                <span>Pasar Dunia Sedang OPEN Saat Ini (WIB)</span>
              </div>
              <span className="text-[10px] font-semibold text-zinc-400">
                Auto-kirim saat buka: 07:00 · 14:00 · 20:30 WIB
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {getCurrentlyOpenWibSessions().length > 0 ? (
                getCurrentlyOpenWibSessions().map((sess) => (
                  <span
                    key={sess}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[11px] font-semibold text-emerald-200"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    {sess}
                  </span>
                ))
              ) : (
                <span className="text-[11px] text-zinc-400">
                  Sesi Subuh Tenang (03:00–07:00 WIB) — pasar saham global tutup, likuiditas crypto tipis.
                </span>
              )}
            </div>
            <p className="text-[11px] text-zinc-400">
              Setiap notifikasi Telegram otomatis melampirkan <strong>pasar yang sedang OPEN</strong> +{' '}
              <strong>Top 3 koin penguat Buy live Indodax</strong> (hanya hijau sehat &amp; volume besar,
              anti jebakan volume merah).
            </p>
          </div>

          {/* FORM OTOMATIS MULTI-PENGGUNA TELEGRAM BOT */}
          <div className="rounded-xl border border-white/[0.09] bg-[#0B0F17] p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-bold text-white flex items-center gap-1.5">
                <Lock className="w-4 h-4 text-sky-400" />
                <span>Hubungkan Telegram Bot Anda (Instan &amp; Tanpa Nomor HP)</span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {officialBotUrl ? (
                  <a
                    href={officialBotUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-sky-300 font-bold text-[11px] transition-colors"
                  >
                    <span>1. START @{serverBotStatus.botUsername}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                ) : (
                  <a
                    href={BOTFATHER_LINK}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-sky-300 font-bold text-[11px] transition-colors"
                  >
                    <span>1. Buat Bot (@BotFather)</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}

                <a
                  href={USERINFOBOT_LINK}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 font-bold text-[11px] transition-colors"
                >
                  <span>2. Cek Chat ID (@userinfobot)</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>

            {serverBotStatus.serverBotConfigured ? (
              <p className="text-[11px] text-zinc-400 leading-relaxed">
                Bot resmi website sudah siap! Anda cukup: <strong>(1)</strong> buka bot &amp; tekan{' '}
                <code className="px-1 py-0.5 rounded bg-white/[0.07] text-sky-300">START</code>,{' '}
                <strong>(2)</strong> buka <code className="text-emerald-300">@userinfobot</code> untuk
                melihat angka <strong>Id</strong> Anda (&lt; 1 detik), lalu tempel Chat ID di bawah:
              </p>
            ) : (
              <p className="text-[11px] text-zinc-400 leading-relaxed">
                <strong>Cara super cepat (30 detik, balasan &lt; 1 detik):</strong> (1) Buka{' '}
                <code className="text-sky-300">@BotFather</code> → ketik{' '}
                <code className="px-1 py-0.5 rounded bg-white/[0.07] text-zinc-200">/newbot</code> →
                salin <strong>Bot Token</strong> lalu buka link bot baru Anda &amp; tekan{' '}
                <code className="px-1 py-0.5 rounded bg-white/[0.07] text-sky-300">START</code>. (2)
                Buka <code className="text-emerald-300">@userinfobot</code> → salin angka{' '}
                <strong>Id</strong> Anda, lalu tempel di bawah ini:
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className={showCustomToken ? 'space-y-1' : 'space-y-1 sm:col-span-2'}>
                <label htmlFor="tg-chatid-input" className="block text-[11px] text-zinc-300 font-semibold">
                  Chat ID Telegram Anda (Angka saja — Bukan Nomor HP)
                </label>
                <input
                  id="tg-chatid-input"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  value={chatIdInput}
                  onChange={(e) => setChatIdInput(e.target.value)}
                  placeholder="Contoh: 123456789"
                  className="w-full rounded-xl border border-white/[0.1] bg-[#121824] px-3 py-2 text-[16px] sm:text-xs font-mono text-white placeholder:text-zinc-500 focus:outline-none focus:border-sky-500/50"
                />
              </div>

              {showCustomToken && (
                <div className="space-y-1">
                  <label htmlFor="tg-token-input" className="block text-[11px] text-zinc-300 font-semibold">
                    Bot Token dari @BotFather
                  </label>
                  <div className="relative">
                    <input
                      id="tg-token-input"
                      type={showTokenText ? 'text' : 'password'}
                      autoComplete="off"
                      value={botTokenInput}
                      onChange={(e) => setBotTokenInput(e.target.value)}
                      placeholder="123456789:AAHxxx..."
                      className="w-full rounded-xl border border-white/[0.1] bg-[#121824] pl-3 pr-9 py-2 text-[16px] sm:text-xs font-mono text-white placeholder:text-zinc-500 focus:outline-none focus:border-sky-500/50"
                    />
                    <button
                      type="button"
                      onClick={() => setShowTokenText((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
                      aria-label="Tampilkan atau sembunyikan Bot Token"
                    >
                      {showTokenText ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {serverBotStatus.serverBotConfigured && (
              <button
                type="button"
                onClick={() => setShowCustomToken((prev) => !prev)}
                className="text-[11px] text-sky-400 hover:text-sky-300 underline underline-offset-2"
              >
                {showCustomToken
                  ? 'Gunakan Bot Resmi Website (tanpa isi Bot Token)'
                  : 'Opsional: pakai Bot Token pribadi dari @BotFather'}
              </button>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="inline-flex items-center gap-2 cursor-pointer text-[11px] text-zinc-300 select-none">
                <input
                  type="checkbox"
                  checked={rememberOnDevice}
                  onChange={(e) => setRememberOnDevice(e.target.checked)}
                  className="rounded border-white/20 bg-[#121824] text-sky-500"
                />
                <span>
                  Ingat di HP/browser ini saja (matikan bila memakai perangkat pinjaman)
                </span>
              </label>

              <button
                type="button"
                onClick={handleSaveAndTest}
                disabled={statusKind === 'sending'}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-400 hover:bg-sky-300 text-zinc-950 font-bold text-xs transition-colors disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>
                  {statusKind === 'sending' ? 'Mengirim (< 1 dtk)...' : 'Simpan & Tes Kirim Telegram'}
                </span>
              </button>
            </div>

            {statusMsg && (
              <div
                className={`rounded-xl px-3 py-2 text-[11px] flex items-center gap-1.5 ${
                  statusKind === 'ok'
                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                    : statusKind === 'err'
                      ? 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                      : 'bg-sky-500/15 text-sky-200 border border-sky-500/30'
                }`}
              >
                {statusKind === 'ok' && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                <span>{statusMsg}</span>
              </div>
            )}
          </div>

          {/* 2. Alarm Suara 0 Detik & Pop-Up Browser HP */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl border border-emerald-500/25 bg-[#0C121D] p-3.5 flex items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                  {tgConfig.soundEnabled ? (
                    <Volume2 className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <VolumeX className="w-4 h-4 text-zinc-500" />
                  )}
                  <span>Alarm Suara 0 Detik</span>
                </div>
                <p className="text-[11px] text-zinc-400">
                  Lonceng otomatis begitu sinyal Buy 6/6 muncul.
                </p>
              </div>
              <button
                type="button"
                onClick={onToggleSoundEnabled}
                className={`px-3 py-1.5 rounded-xl font-bold text-[11px] shrink-0 transition-colors ${
                  tgConfig.soundEnabled
                    ? 'bg-emerald-500 text-zinc-950 hover:bg-emerald-400'
                    : 'bg-white/[0.08] text-white hover:bg-white/[0.15]'
                }`}
              >
                {tgConfig.soundEnabled ? 'Aktif' : 'Mati'}
              </button>
            </div>

            <div className="rounded-xl border border-sky-500/25 bg-[#0C121D] p-3.5 flex items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                  <BellRing className="w-4 h-4 text-sky-400" />
                  <span>Pop-Up Browser HP</span>
                </div>
                <p className="text-[11px] text-zinc-400">
                  Notifikasi layar 0 detik langsung dari browser.
                </p>
              </div>
              <button
                type="button"
                onClick={onToggleBrowserAlerts}
                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl font-bold text-[11px] shrink-0 transition-colors ${
                  browserAlertsEnabled
                    ? 'bg-sky-400 text-zinc-950 hover:bg-sky-300'
                    : 'bg-white/[0.08] text-white hover:bg-white/[0.15]'
                }`}
              >
                <Bell className="w-3.5 h-3.5" />
                <span>{browserAlertsEnabled ? 'Aktif' : 'Aktifkan'}</span>
              </button>
            </div>
          </div>

          {/* 3. Jaminan Keamanan & Privasi Telegram Bot */}
          <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.04] p-4 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-300">
              <ShieldCheck className="w-4 h-4" />
              <span>Kenapa Telegram Bot Ini Super Cepat, Gratis &amp; Aman?</span>
            </div>
            <ul className="space-y-1 text-[11px] text-zinc-300 leading-relaxed">
              <li>
                • <strong>Kecepatan &lt; 1 Detik (API Resmi Telegram):</strong> Langsung terkirim via
                server resmi Telegram tanpa antrean panjang, dan radar sinyal dipindai tiap 30 detik.
              </li>
              <li>
                • <strong>100% Tanpa Nomor HP &amp; Zero-Database:</strong> Pengguna hanya memasukkan{' '}
                <strong>Chat ID</strong> — nomor telepon Anda tidak pernah diminta maupun disimpan di
                server mana pun.
              </li>
              <li>
                • <strong>Anti-Spam &amp; Anti-Phishing:</strong> Bot Telegram tidak bisa menghubungi
                orang yang belum menekan <code>START</code>. Server menolak teks kustom (100% pesan
                dari data resmi Indodax), cek Same-Origin, dan rate-limit memakai hash satu-arah.
              </li>
            </ul>
            <div className="pt-1 flex items-start gap-1.5 text-[11px] text-amber-200/90">
              <ShieldAlert className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
              <span>
                <strong>Catatan jujur:</strong> Mode multi-pengguna di web aktif selama tab website
                terbuka di HP/laptop (karena Chat ID tidak disimpan di server). Untuk berhenti total,
                klik <strong>Hapus</strong> di atas atau klik <strong>Stop &amp; Block Bot</strong> di
                Telegram.
              </span>
            </div>
          </div>

          {/* 4. Khusus Pemilik Web: Bot Resmi 1-Klik + Mode 24 Jam */}
          <div className="rounded-xl border border-white/[0.07] bg-[#0B0F17] p-3">
            <button
              type="button"
              onClick={() => setShowOwnerAdvanced((prev) => !prev)}
              className="w-full flex items-center justify-between text-[11px] font-semibold text-zinc-400 hover:text-white"
            >
              <span>Khusus Pemilik Web: Pasang 1 Bot Resmi untuk Semua User &amp; Mode 24 Jam</span>
              <span>{showOwnerAdvanced ? 'Tutup ▲' : 'Lihat ▼'}</span>
            </button>
            {showOwnerAdvanced && (
              <div className="mt-2 pt-2 border-t border-white/[0.06] text-[11px] text-zinc-400 space-y-1.5 leading-relaxed">
                <p>
                  1. Buat 1 bot di <code className="text-sky-300">@BotFather</code>, lalu pasang di{' '}
                  <strong>Vercel → Settings → Environment Variables</strong>:
                </p>
                <ul className="pl-3 space-y-0.5 font-mono text-[10px] text-emerald-300">
                  <li>TELEGRAM_BOT_TOKEN = token dari @BotFather (rahasia)</li>
                  <li>TELEGRAM_BOT_USERNAME = username bot tanpa @ (agar user tinggal isi Chat ID!)</li>
                  <li>TELEGRAM_CHAT_ID = Chat ID pemilik (untuk mode otomatis 24 jam)</li>
                  <li>ALERT_CRON_SECRET = password acak &gt;= 16 karakter</li>
                </ul>
                <p>
                  2. Untuk pantau 24 jam walau browser tutup, isi Secrets{' '}
                  <code className="text-sky-300">VERCEL_APP_URL</code> &amp;{' '}
                  <code className="text-sky-300">ALERT_CRON_SECRET</code> di GitHub Actions
                  (workflow <code>telegram-alert.yml</code> berjalan otomatis tiap 5 menit).
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
