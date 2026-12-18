/**
 * Modal Pengaturan Notifikasi Buy Real-Time:
 * 1. Notifikasi Browser HP + Bel Suara (langsung aktif 1-klik saat web terbuka, 100% gratis)
 * 2. Notifikasi WhatsApp via CallMeBot 24 Jam (100% Server-Side Vercel Environment Variables —
 *    nomor WA & API Key TIDAK pernah disimpan di browser/GitHub & dilindungi token constant-time).
 */

import React, { useState } from 'react';
import {
  Bell,
  BellRing,
  CheckCircle2,
  MessageCircle,
  Send,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';

interface WhatsAppAlertModalProps {
  isOpen: boolean;
  onClose: () => void;
  browserAlertsEnabled: boolean;
  onToggleBrowserAlerts: () => void;
}

export const WhatsAppAlertModal: React.FC<WhatsAppAlertModalProps> = ({
  isOpen,
  onClose,
  browserAlertsEnabled,
  onToggleBrowserAlerts,
}) => {
  const [testSecret, setTestSecret] = useState<string>('');
  const [testStatus, setTestStatus] = useState<'idle' | 'sending' | 'ok' | 'err'>('idle');
  const [testMessage, setTestMessage] = useState<string>('');

  if (!isOpen) return null;

  const handleSendTestWhatsApp = async () => {
    const trimmed = testSecret.trim();
    if (trimmed.length < 12) {
      setTestStatus('err');
      setTestMessage('Masukkan ALERT_CRON_SECRET (minimal 12 karakter) yang sudah Anda pasang di Vercel.');
      return;
    }

    setTestStatus('sending');
    setTestMessage('');
    try {
      const res = await fetch('/api/alert?test=1', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${trimmed}`,
          'Content-Type': 'application/json',
        },
      });
      const json = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
      if (!res.ok) {
        setTestStatus('err');
        setTestMessage(json.error || `Gagal (HTTP ${res.status})`);
      } else {
        setTestStatus('ok');
        setTestMessage(json.message || 'Pesan uji terkirim ke WhatsApp Anda!');
        setTestSecret(''); // Kosongkan segera dari memori input
      }
    } catch {
      setTestStatus('err');
      setTestMessage('Gagal menghubungi endpoint /api/alert.');
    }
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
                Pengingat Buy WhatsApp (CallMeBot) &amp; Notifikasi HP
              </h2>
              <p className="text-[11px] text-zinc-400">
                Hanya mengirim sinyal yang LULUS ketat 6/6 Gerbang Anti-Minus · Cooldown 30 mnt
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

        <div className="p-5 space-y-5 max-h-[78dvh] overflow-y-auto text-xs">
          {/* 1. Notifikasi HP / Browser Instan */}
          <div className="rounded-xl border border-sky-500/25 bg-[#0C121D] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1 max-w-md">
              <div className="flex items-center gap-1.5 text-sm font-bold text-white">
                <BellRing className="w-4 h-4 text-sky-400" />
                <span>1. Notifikasi HP / Browser + Bel Suara (1-Klik)</span>
              </div>
              <p className="text-[11px] text-zinc-400 leading-relaxed">
                Langsung memunculkan notifikasi pop-up &amp; bunyi bel di HP/Laptop saat ada koin
                baru lulus 6/6 Gerbang (aktif selama tab web terbuka, 100% lokal di perangkat Anda).
              </p>
            </div>

            <button
              type="button"
              onClick={onToggleBrowserAlerts}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl font-bold text-xs transition-colors ${
                browserAlertsEnabled
                  ? 'bg-emerald-500 text-zinc-950 hover:bg-emerald-400'
                  : 'bg-white/[0.08] text-white hover:bg-white/[0.15]'
              }`}
            >
              <Bell className="w-3.5 h-3.5" />
              <span>{browserAlertsEnabled ? 'Aktif (Matikan)' : 'Aktifkan Sekarang'}</span>
            </button>
          </div>

          {/* 2. Audit Keamanan Jujur WhatsApp CallMeBot */}
          <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.05] p-4 space-y-2">
            <div className="flex items-center gap-1.5 text-sm font-bold text-emerald-300">
              <ShieldCheck className="w-4 h-4" />
              <span>Audit Keamanan WhatsApp CallMeBot (Jujur &amp; Transparan)</span>
            </div>
            <ul className="space-y-1.5 text-[11px] text-zinc-300 leading-relaxed">
              <li>
                • <strong>Tidak bisa membajak WA / Indodax Anda:</strong> CallMeBot hanya bot pengirim
                pesan 1-arah — tidak punya akses ke chat pribadi, kontak, OTP, maupun akun Indodax Anda.
              </li>
              <li>
                • <strong>Nomor WA Anda 100% tersembunyi dari publik &amp; GitHub:</strong> Nomor WA &amp;
                API Key disimpan khusus di <strong>Vercel Environment Variables (Server-Side)</strong>,
                tidak pernah ditulis di kode GitHub dan tidak pernah dikirim ke browser.
              </li>
              <li>
                • <strong>Dilindungi Kunci Rahasia Server:</strong> Endpoint{' '}
                <code className="text-emerald-300">/api/alert</code> menolak semua akses tanpa header{' '}
                <code className="text-emerald-300">Authorization: Bearer</code> yang cocok (anti-spam &amp;
                anti-hacker).
              </li>
            </ul>
            <div className="pt-1 flex items-start gap-1.5 text-[11px] text-amber-200/90">
              <ShieldAlert className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
              <span>
                <strong>Catatan jujur:</strong> CallMeBot adalah layanan pihak ketiga gratis (bukan API
                resmi berbayar Meta), jadi nomor Anda melewati server CallMeBot. Jangan pernah mengirim
                data rahasia/PIN/saldo ke bot — IndodaxPulse hanya mengirim info harga &amp; sinyal koin publik.
              </span>
            </div>
          </div>

          {/* 3. Langkah Aktivasi WhatsApp CallMeBot 24 Jam */}
          <div className="rounded-xl border border-white/[0.08] bg-[#0B0F17] p-4 space-y-3">
            <div className="text-sm font-bold text-white">
              2. Cara Menyalakan Notifikasi WhatsApp 24 Jam (Gratis)
            </div>
            <ol className="space-y-2 text-[11px] text-zinc-300 list-decimal list-inside leading-relaxed">
              <li>
                <strong>Aktifkan CallMeBot di WhatsApp Anda:</strong> Simpan nomor resmi CallMeBot{' '}
                <code className="px-1.5 py-0.5 rounded bg-white/[0.07] text-emerald-300">
                  +34 644 71 81 99
                </code>
                , lalu kirim pesan WA:{' '}
                <code className="px-1.5 py-0.5 rounded bg-white/[0.07] text-white">
                  I allow callmebot to send me messages
                </code>
                . Tunggu 1 menit sampai bot membalas dengan <strong>apikey</strong> pribadi Anda.
              </li>
              <li>
                <strong>Pasang 3 Environment Variables di Vercel Dashboard</strong> (Project Settings →
                Environment Variables → lalu klik <strong>Redeploy</strong>):
                <div className="mt-1.5 grid grid-cols-1 sm:grid-cols-3 gap-1.5 font-mono text-[10px]">
                  <div className="rounded-lg bg-[#121824] border border-white/[0.07] p-2">
                    <div className="text-emerald-300 font-bold">CALLMEBOT_PHONE</div>
                    <div className="text-zinc-400">62812xxxxxxxx</div>
                  </div>
                  <div className="rounded-lg bg-[#121824] border border-white/[0.07] p-2">
                    <div className="text-emerald-300 font-bold">CALLMEBOT_APIKEY</div>
                    <div className="text-zinc-400">API key dr bot WA</div>
                  </div>
                  <div className="rounded-lg bg-[#121824] border border-white/[0.07] p-2">
                    <div className="text-emerald-300 font-bold">ALERT_CRON_SECRET</div>
                    <div className="text-zinc-400">Kata sandi acak 16+ char</div>
                  </div>
                </div>
              </li>
              <li>
                <strong>Aktifkan Pemantau Otomatis 24 Jam (Gratis tiap 10 menit):</strong> Buka repo
                GitHub Anda → <strong>Settings → Secrets and variables → Actions</strong> → tambahkan 2
                secret: <code className="text-sky-300">VERCEL_APP_URL</code> (URL web Vercel Anda) &amp;{' '}
                <code className="text-sky-300">ALERT_CRON_SECRET</code> (sama persis dengan di Vercel).
              </li>
            </ol>

            {/* Form Uji Kirim WA Langsung */}
            <div className="pt-3 border-t border-white/[0.07] space-y-2">
              <div className="text-[11px] font-semibold text-zinc-200">
                Uji Koneksi WhatsApp (setelah langkah 1 &amp; 2 di Vercel selesai):
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="password"
                  value={testSecret}
                  onChange={(e) => setTestSecret(e.target.value)}
                  placeholder="Masukkan ALERT_CRON_SECRET Anda..."
                  className="flex-1 min-w-[200px] rounded-xl border border-white/[0.1] bg-[#121824] px-3 py-2 text-[16px] sm:text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500/50"
                />
                <button
                  type="button"
                  onClick={handleSendTestWhatsApp}
                  disabled={testStatus === 'sending'}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold text-xs transition-colors disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{testStatus === 'sending' ? 'Mengirim...' : 'Kirim Pesan Uji WA'}</span>
                </button>
              </div>
              {testMessage && (
                <div
                  className={`rounded-lg px-3 py-2 text-[11px] flex items-center gap-1.5 ${
                    testStatus === 'ok'
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                      : 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                  }`}
                >
                  {testStatus === 'ok' && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                  <span>{testMessage}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
