/**
 * Modal "Panduan Pemula" — Desain Bersih & Ringkas.
 * Menampilkan langkah scalping 1-2-3 langsung di dalam aplikasi.
 */

import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface BeginnerGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const BeginnerGuideModal: React.FC<BeginnerGuideModalProps> = ({
  isOpen,
  onClose,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-5"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="beginner-guide-title"
    >
      <div
        className="w-full max-w-xl max-h-[88vh] overflow-y-auto rounded-2xl border border-[#262F40] bg-[#10141C] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 bg-[#10141C]/95 backdrop-blur border-b border-[#1E2430] px-5 py-3.5 flex items-center justify-between gap-3">
          <div>
            <h2 id="beginner-guide-title" className="text-sm sm:text-base font-bold text-white">
              Panduan Cepat Scalping 1-2-3
            </h2>
            <p className="text-xs text-zinc-500">
              Cara cepat membaca sinyal, TP/SL, dan latihan tanpa risiko
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="w-8 h-8 rounded-lg bg-[#171D28] hover:bg-[#222B3B] text-zinc-300 hover:text-white flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3 text-xs text-zinc-300 leading-relaxed">
          <div className="rounded-xl border border-[#1E2430] bg-[#0C1017] p-3.5 space-y-1">
            <div className="font-semibold text-white">
              1. Mulai dari &quot;Saran Buy Hari Ini&quot; atau Watchlist Favorit
            </div>
            <p className="text-zinc-400">
              Kartu <strong>Saran Buy Hari Ini</strong> menyaring 400+ koin IDR Indodax untuk
              mencari koin likuid dengan spread tipis beserta harga <strong>Entry</strong>,{' '}
              <strong>Take Profit (TP)</strong>, dan <strong>Stop Loss (SL)</strong> real-time.
              Klik ikon bintang untuk menyematkan koin favorit Anda di baris paling atas.
            </p>
          </div>

          <div className="rounded-xl border border-[#1E2430] bg-[#0C1017] p-3.5 space-y-1">
            <div className="font-semibold text-white">
              2. Konfirmasi Sinyal, Grafik EMA 9/21, RSI(14) &amp; Orderbook
            </div>
            <p className="text-zinc-400">
              Pastikan kartu status di atas grafik mendukung (<strong>PELUANG BELI</strong> atau
              pasar sedang ramai), RSI(14) tidak di atas 70, dan <strong>Tembok Beli (Support)</strong>{' '}
              lebih tebal. Arahkan kursor atau sentuh ikon <strong>?</strong> kapan saja jika lupa arti
              istilah teknikal.
            </p>
          </div>

          <div className="rounded-xl border border-[#1E2430] bg-[#0C1017] p-3.5 space-y-1">
            <div className="font-semibold text-white">
              3. Latihan Dulu di Tab &quot;Paper Trading&quot; &amp; Cek &quot;Kalkulator&quot;
            </div>
            <p className="text-zinc-400">
              Gunakan saldo virtual <strong>Rp 400.000</strong> di tab{' '}
              <strong>Paper Trading</strong> untuk latihan beli-jual memakai harga live Indodax
              tanpa risiko. Sebelum transaksi nyata, cek <strong>Harga BEP</strong> di tab{' '}
              <strong>Kalkulator</strong> agar target profit Anda menutup biaya transaksi Indodax
              (~0,51%).
            </p>
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 font-semibold text-xs transition-colors"
            >
              Mengerti
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
