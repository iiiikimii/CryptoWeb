/**
 * Modal Pengaturan Notifikasi Buy Multi-Pengguna (WhatsApp CallMeBot & Notifikasi HP).
 *
 * Arsitektur Privasi Zero-Database:
 * - Setiap pengunjung memasukkan nomor WA & API Key CallMeBot pribadinya sendiri langsung di web.
 * - Nomor WA & API Key HANYA disimpan di perangkat pengguna masing-masing (tidak ada database server),
 *   sehingga 100% mustahil bocor ke pengguna lain maupun ke GitHub.
 * - Pengiriman ke CallMeBot melalui relay Rust Same-Origin tanpa log, tanpa penyimpanan plaintext,
 *   dan teks pesan 100% dibangkitkan dari data resmi Indodax (anti-phishing / anti-spam).
 */

import React, { useEffect, useState } from 'react';
import {
  Bell,
  BellRing,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Lock,
  MessageCircle,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  maskPhoneNumber,
  type WhatsAppUserConfig,
} from '../../hooks/useWhatsAppAlerts';

interface WhatsAppAlertModalProps {
  isOpen: boolean;
  onClose: () => void;
  browserAlertsEnabled: boolean;
  onToggleBrowserAlerts: () => void;
  waConfig: WhatsAppUserConfig;
  isWaConfigured: boolean;
  lastWaStatus: string | null;
  onSaveWaConfig: (
    phone: string,
    apikey: string,
    rememberOnDevice: boolean
  ) => { ok: boolean; error?: string };
  onToggleWaEnabled: () => void;
  onClearWaConfig: () => void;
  onSendTestWa: (phone: string, apikey: string) => Promise<{ ok: boolean; message: string }>;
}

const CALLMEBOT_ACTIVATION_LINK =
  'https://wa.me/34644718199?text=I%20allow%20callmebot%20to%20send%20me%20messages';

export const WhatsAppAlertModal: React.FC<WhatsAppAlertModalProps> = ({
  isOpen,
  onClose,
  browserAlertsEnabled,
  onToggleBrowserAlerts,
  waConfig,
  isWaConfigured,
  lastWaStatus,
  onSaveWaConfig,
  onToggleWaEnabled,
  onClearWaConfig,
  onSendTestWa,
}) => {
  const [phoneInput, setPhoneInput] = useState<string>(waConfig.phone);
  const [apikeyInput, setApikeyInput] = useState<string>(waConfig.apikey);
  const [rememberOnDevice, setRememberOnDevice] = useState<boolean>(waConfig.rememberOnDevice);
  const [showKey, setShowKey] = useState<boolean>(false);
  const [statusKind, setStatusKind] = useState<'idle' | 'sending' | 'ok' | 'err'>('idle');
  const [statusMsg, setStatusMsg] = useState<string>('');
  const [showOwnerAdvanced, setShowOwnerAdvanced] = useState<boolean>(false);

  useEffect(() => {
    if (isOpen) {
      setPhoneInput(waConfig.phone);
      setApikeyInput(waConfig.apikey);
      setRememberOnDevice(waConfig.rememberOnDevice);
    }
  }, [isOpen, waConfig]);

  if (!isOpen) return null;

  const handleSaveAndTest = async () => {
    setStatusKind('sending');
    setStatusMsg('Memverifikasi & mengirim pesan uji ke WhatsApp Anda...');
    const res = await onSendTestWa(phoneInput, apikeyInput);
    if (!res.ok) {
      setStatusKind('err');
      setStatusMsg(res.message);
      return;
    }

    const saved = onSaveWaConfig(phoneInput, apikeyInput, rememberOnDevice);
    if (!saved.ok) {
      setStatusKind('err');
      setStatusMsg(saved.error || 'Periksa format nomor WA dan API Key Anda.');
      return;
    }

    setStatusKind('ok');
    setStatusMsg(
      `${res.message} Pengingat otomatis aktif & tersimpan privat hanya di perangkat ini.`
    );
  };

  const handleClear = () => {
    onClearWaConfig();
    setPhoneInput('');
    setApikeyInput('');
    setStatusKind('idle');
    setStatusMsg('Nomor WhatsApp & API Key berhasil dihapus permanen dari perangkat ini.');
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
            <MessageCircle className="w-5 h-5 text-emerald-400" />
            <div>
              <h2 className="text-base font-bold text-white">
                Pengingat Buy WhatsApp &amp; Notifikasi HP (Multi-Pengguna)
              </h2>
              <p className="text-[11px] text-zinc-400">
                Gratis · Tanpa Database Nomor di Server · Hanya Sinyal Lulus 6/6 Gerbang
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
          {/* Status Aktif Jika Sudah Terpasang */}
          {isWaConfigured && (
            <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 text-emerald-300 font-bold">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    WhatsApp Terhubung: {maskPhoneNumber(waConfig.phone)} (
                    {waConfig.enabled ? 'AKTIF' : 'DIJEDA'})
                  </span>
                </div>
                <div className="text-[11px] text-emerald-200/80">
                  {lastWaStatus ||
                    'Otomatis mengirim pesan saat ada koin Indodax lolos ketat 6/6 Gerbang Anti-Minus.'}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onToggleWaEnabled}
                  className={`px-3 py-1.5 rounded-lg font-bold text-[11px] transition-colors ${
                    waConfig.enabled
                      ? 'bg-emerald-500 text-zinc-950 hover:bg-emerald-400'
                      : 'bg-white/10 text-white hover:bg-white/20'
                  }`}
                >
                  {waConfig.enabled ? 'Aktif (Jeda)' : 'Nyalakan Lagi'}
                </button>
                <button
                  type="button"
                  onClick={handleClear}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 font-semibold text-[11px]"
                  title="Hapus nomor & API key dari perangkat ini"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Hapus</span>
                </button>
              </div>
            </div>
          )}

          {/* FORM OTOMATIS MULTI-PENGGUNA DI WEBSITE */}
          <div className="rounded-xl border border-white/[0.09] bg-[#0B0F17] p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-bold text-white flex items-center gap-1.5">
                <Lock className="w-4 h-4 text-emerald-400" />
                <span>Hubungkan Nomor WhatsApp Anda (Gratis &amp; Privat)</span>
              </div>
              <a
                href={CALLMEBOT_ACTIVATION_LINK}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 font-bold text-[11px] transition-colors"
              >
                <span>1. Dapatkan API Key di WA</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            <p className="text-[11px] text-zinc-400 leading-relaxed">
              Klik tombol <strong>&quot;1. Dapatkan API Key di WA&quot;</strong> (atau kirim{' '}
              <code className="px-1 py-0.5 rounded bg-white/[0.07] text-zinc-200">
                I allow callmebot to send me messages
              </code>{' '}
              ke <code className="text-emerald-300">+34 644 71 81 99</code>), lalu masukkan nomor WA
              &amp; API Key balasan Anda di bawah ini:
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="wa-phone-input" className="block text-[11px] text-zinc-300 font-semibold">
                  Nomor WhatsApp Anda
                </label>
                <input
                  id="wa-phone-input"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="off"
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  placeholder="081234567890 atau 62812..."
                  className="w-full rounded-xl border border-white/[0.1] bg-[#121824] px-3 py-2 text-[16px] sm:text-xs font-mono text-white placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500/50"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="wa-apikey-input" className="block text-[11px] text-zinc-300 font-semibold">
                  API Key CallMeBot Pribadi
                </label>
                <div className="relative">
                  <input
                    id="wa-apikey-input"
                    type={showKey ? 'text' : 'password'}
                    autoComplete="off"
                    value={apikeyInput}
                    onChange={(e) => setApikeyInput(e.target.value)}
                    placeholder="Contoh: 1234567"
                    className="w-full rounded-xl border border-white/[0.1] bg-[#121824] pl-3 pr-9 py-2 text-[16px] sm:text-xs font-mono text-white placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500/50"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
                    aria-label="Tampilkan atau sembunyikan API Key"
                  >
                    {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="inline-flex items-center gap-2 cursor-pointer text-[11px] text-zinc-300 select-none">
                <input
                  type="checkbox"
                  checked={rememberOnDevice}
                  onChange={(e) => setRememberOnDevice(e.target.checked)}
                  className="rounded border-white/20 bg-[#121824] text-emerald-500"
                />
                <span>
                  Ingat di HP/browser ini saja (matikan bila memakai perangkat pinjaman)
                </span>
              </label>

              <button
                type="button"
                onClick={handleSaveAndTest}
                disabled={statusKind === 'sending'}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold text-xs transition-colors disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>
                  {statusKind === 'sending' ? 'Mengirim Uji...' : 'Simpan & Tes Kirim WA'}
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

          {/* 2. Notifikasi Browser HP 1-Klik */}
          <div className="rounded-xl border border-sky-500/25 bg-[#0C121D] p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5 max-w-md">
              <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                <BellRing className="w-4 h-4 text-sky-400" />
                <span>Notifikasi Pop-Up HP / Browser (Tanpa Nomor WA)</span>
              </div>
              <p className="text-[11px] text-zinc-400">
                100% lokal di perangkat Anda — langsung berbunyi saat ada koin lulus 6/6 Gerbang.
              </p>
            </div>

            <button
              type="button"
              onClick={onToggleBrowserAlerts}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl font-bold text-xs transition-colors ${
                browserAlertsEnabled
                  ? 'bg-emerald-500 text-zinc-950 hover:bg-emerald-400'
                  : 'bg-white/[0.08] text-white hover:bg-white/[0.15]'
              }`}
            >
              <Bell className="w-3.5 h-3.5" />
              <span>{browserAlertsEnabled ? 'Aktif (Matikan)' : 'Aktifkan'}</span>
            </button>
          </div>

          {/* 3. Jaminan Arsitektur Privasi & Anti-Hack Multi-Pengguna */}
          <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.04] p-4 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-300">
              <ShieldCheck className="w-4 h-4" />
              <span>Kenapa Nomor Semua Pengguna Aman dari Kebocoran &amp; Hacker?</span>
            </div>
            <ul className="space-y-1 text-[11px] text-zinc-300 leading-relaxed">
              <li>
                • <strong>Zero-Database (Tidak Ada Server Penyimpan Nomor):</strong> Nomor WA &amp; API Key
                tiap pengunjung hanya tersimpan di HP/browser masing-masing. Tidak ada database yang bisa
                dibobol untuk mencuri daftar nomor pengguna!
              </li>
              <li>
                • <strong>Anti-Spam ke Nomor Orang Lain:</strong> CallMeBot mewajibkan API Key pribadi dari
                WA pemilik nomor itu sendiri — hacker tidak bisa mendaftarkan nomor orang lain.
              </li>
              <li>
                • <strong>Anti-Phishing &amp; Same-Origin:</strong> Endpoint{' '}
                <code className="text-emerald-300">POST /api/alert</code> menolak pesan teks kustom (100% isi
                pesan dibangkitkan server dari data resmi Indodax), menolak situs luar, dan membatasi laju
                pengiriman dengan hash satu-arah (tanpa menyimpan nomor di RAM/log).
              </li>
            </ul>
            <div className="pt-1 flex items-start gap-1.5 text-[11px] text-amber-200/90">
              <ShieldAlert className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
              <span>
                <strong>Catatan jujur:</strong> Mode multi-pengguna ini mengirim otomatis selama tab web
                dibuka di HP/laptop (karena nomor tidak disimpan di server). Untuk mematikan kapan saja,
                klik <strong>Hapus</strong> di atas atau balas <code>STOP</code> ke bot CallMeBot.
              </span>
            </div>
          </div>

          {/* 4. Opsi Lanjutan Khusus Pemilik Situs (Mode 24 Jam Server) */}
          <div className="rounded-xl border border-white/[0.07] bg-[#0B0F17] p-3">
            <button
              type="button"
              onClick={() => setShowOwnerAdvanced((prev) => !prev)}
              className="w-full flex items-center justify-between text-[11px] font-semibold text-zinc-400 hover:text-white"
            >
              <span>Khusus Pemilik Web: Mode Otomatis 24 Jam (Vercel Env + GitHub Actions)</span>
              <span>{showOwnerAdvanced ? 'Tutup ▲' : 'Lihat ▼'}</span>
            </button>
            {showOwnerAdvanced && (
              <p className="mt-2 pt-2 border-t border-white/[0.06] text-[11px] text-zinc-400 leading-relaxed">
                Jika Anda pemilik website dan ingin WA tetap terkirim 24 jam walau browser ditutup, pasang{' '}
                <code className="text-emerald-300">CALLMEBOT_PHONE</code>,{' '}
                <code className="text-emerald-300">CALLMEBOT_APIKEY</code>, dan{' '}
                <code className="text-emerald-300">ALERT_CRON_SECRET</code> di Vercel Environment Variables,
                lalu aktifkan workflow GitHub Actions dengan secret{' '}
                <code className="text-sky-300">VERCEL_APP_URL</code> &amp;{' '}
                <code className="text-sky-300">ALERT_CRON_SECRET</code>.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
