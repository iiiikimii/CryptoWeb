/**
 * Modal "Panduan Pemula" (diakses dari tombol di Header).
 * Menampilkan ringkasan langkah scalping 1-2-3 secara ringkas langsung di dalam aplikasi
 * agar trader pemula tidak perlu membuka file dokumentasi terpisah saat sedang trading.
 */

import React, { useEffect } from 'react';
import { BookOpen, CheckCircle2, ShieldAlert, X } from 'lucide-react';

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
        className="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-2xl border border-[#2B364D] bg-[#121722] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Modal */}
        <div className="sticky top-0 z-10 bg-[#121722]/95 backdrop-blur border-b border-[#232C3F] px-5 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-500/35 flex items-center justify-center">
              <BookOpen className="w-4 h-4 text-sky-400" />
            </div>
            <div>
              <h2 id="beginner-guide-title" className="text-sm sm:text-base font-bold text-white">
                Panduan Cepat Scalping 1-2-3 (Khusus Pemula)
              </h2>
              <p className="text-[11px] text-slate-400">
                Alur praktis membaca dashboard sebelum klik beli atau jual di Indodax
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Panduan Pemula"
            className="w-8 h-8 rounded-lg bg-[#181F2E] hover:bg-[#232C3F] text-slate-300 hover:text-white flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Isi Langkah 1-2-3 */}
        <div className="p-5 space-y-4 text-xs sm:text-sm text-slate-300 leading-relaxed">
          {/* Langkah 1 */}
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-4 space-y-1.5">
            <div className="flex items-center gap-2 font-bold text-emerald-300">
              <span className="w-6 h-6 rounded-full bg-emerald-500 text-slate-950 text-xs font-extrabold flex items-center justify-center">
                1
              </span>
              Pilih Koin Ramai &amp; Cek Kartu &quot;Kesimpulan Sinyal Otomatis&quot;
            </div>
            <p className="text-xs text-slate-300 pl-8">
              Klik koin dengan volume 24j besar di tabel <strong>Radar Koin Aktif</strong> (bawah).
              Pastikan kartu sinyal menunjukkan <strong>PELUANG BELI (BUY)</strong> atau minimal
              3 checklist di bawahnya banyak yang centang hijau — terutama{' '}
              <strong>Pasar Cukup Ramai</strong> (hindari koin yang berstatus <em>Sepi</em>).
            </p>
          </div>

          {/* Langkah 2 */}
          <div className="rounded-xl border border-sky-500/30 bg-sky-950/20 p-4 space-y-1.5">
            <div className="flex items-center gap-2 font-bold text-sky-300">
              <span className="w-6 h-6 rounded-full bg-sky-400 text-slate-950 text-xs font-extrabold flex items-center justify-center">
                2
              </span>
              Konfirmasi Grafik EMA 9/21, RSI(14), &amp; Orderbook Translator
            </div>
            <ul className="text-xs text-slate-300 pl-8 space-y-1 list-disc list-inside">
              <li>
                <strong>RSI(14):</strong> Di bawah <strong>30</strong> artinya harga jenuh jual
                (potensi mantul naik). Di atas <strong>70</strong> artinya terlalu mahal — jangan FOMO!
              </li>
              <li>
                <strong>EMA 9 (Biru) &amp; EMA 21 (Oranye):</strong> Jika biru di atas oranye, tren
                pendek sedang naik. Gunakan timeframe <strong>3m</strong> jika 1m terasa terlalu cepat.
              </li>
              <li>
                <strong>Orderbook Translator:</strong> Cari <strong>Tekanan Beli (Hijau) &gt; 55%</strong>{' '}
                dan pastikan <strong>Tembok Jual (Resistance)</strong> tidak terlalu dekat dengan harga sekarang.
              </li>
            </ul>
          </div>

          {/* Langkah 3 */}
          <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-4 space-y-1.5">
            <div className="flex items-center gap-2 font-bold text-amber-300">
              <span className="w-6 h-6 rounded-full bg-amber-400 text-slate-950 text-xs font-extrabold flex items-center justify-center">
                3
              </span>
              Catat Harga BEP, Target Profit &amp; Cut Loss — Latihan Dulu di Simulator!
            </div>
            <p className="text-xs text-slate-300 pl-8">
              Sebelum memakai uang sungguhan, gunakan <strong>Simulator Scalping (Paper Trading)</strong>{' '}
              dengan saldo virtual Rp 400.000 untuk melatih ketepatan entry dan keluar Anda. Saat
              sudah siap, cek <strong>Kalkulator Scalping</strong> agar Anda tahu persis{' '}
              <strong>Harga BEP (Impas)</strong> setelah potongan fee Indodax (~0,51%), target cuan{' '}
              <strong>+1,5%</strong>, dan batas aman <strong>Cut Loss -1,0%</strong>.
            </p>
          </div>

          {/* Aturan Emas Anti Nyangkut */}
          <div className="rounded-xl border border-rose-500/30 bg-rose-950/20 p-3.5 flex items-start gap-2.5 text-xs">
            <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <div>
              <strong className="text-rose-300">Aturan Emas Pemula:</strong> Jangan pernah
              membeli saat RSI &gt; 70, selalu arahkan kursor atau klik ikon tanda tanya{' '}
              <span className="inline-block px-1.5 py-0.5 rounded bg-slate-800 text-sky-300 font-bold">
                ?
              </span>{' '}
              di samping istilah teknikal jika lupa artinya, dan patuhi batas Cut Loss.
            </div>
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs transition-colors"
            >
              <CheckCircle2 className="w-4 h-4" />
              Siap, Mengerti!
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
