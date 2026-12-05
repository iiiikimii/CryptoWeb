/**
 * Komponen utama (Root Layout) — Single-Screen Dark Mode Crypto Scalping Dashboard.
 *
 * Struktur tata letak responsif (Desktop & Mobile):
 * - Header: Pilihan koin IDR (default SOL/IDR), harga live, tombol "Panduan Pemula", status Rust Engine
 * - Panel Kiri (~65% / 8 kolom):
 *     1. Kartu "Kesimpulan Sinyal Otomatis" (SignalSummary)
 *     2. Grafik Candlestick TradingView + EMA 9/21 (PriceChart)
 *     3. Panel RSI Pintar (RsiPanel)
 * - Panel Kanan (~35% / 4 kolom):
 *     1. Orderbook Translator
 *     2. Simulator Scalping / Paper Trading Mode (localStorage)
 *     3. Kalkulator Scalping Indodax
 * - Panel Bawah (100%): Tabel Radar Koin Aktif (12 koin likuid Indodax)
 */

import React, { useState } from 'react';
import { AlertTriangle, Wifi } from 'lucide-react';
import { OrderbookTranslator } from './components/analysis/OrderbookTranslator';
import { SignalSummary } from './components/analysis/SignalSummary';
import { PriceChart } from './components/chart/PriceChart';
import { RsiPanel } from './components/chart/RsiPanel';
import { BeginnerGuideModal } from './components/layout/BeginnerGuideModal';
import { Header } from './components/layout/Header';
import { CoinRadar } from './components/screener/CoinRadar';
import { PaperTradingSimulator } from './components/tools/PaperTradingSimulator';
import { ScalpingCalculator } from './components/tools/ScalpingCalculator';
import { useMarketData } from './hooks/useMarketData';
import { SUPPORTED_COINS, type TimeframeOption } from './types/market';

export const App: React.FC = () => {
  // Default koin: SOL/IDR pada timeframe 1 menit
  const [selectedPair, setSelectedPair] = useState<string>('solidr');
  const [timeframe, setTimeframe] = useState<TimeframeOption>('1');
  const [isGuideOpen, setIsGuideOpen] = useState<boolean>(false);

  const {
    market,
    screener,
    connectionState,
    errorMessage,
    isLoadingMarket,
    isLoadingScreener,
    refetchNow,
  } = useMarketData(selectedPair, timeframe);

  const activeCoin =
    SUPPORTED_COINS.find((c) => c.pair === selectedPair) ?? SUPPORTED_COINS[1];

  const handleSelectCoin = (pair: string) => {
    setSelectedPair(pair);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-[#0B0E14] text-slate-100 flex flex-col overflow-x-clip">
      {/* Header Real-Time + Tombol Panduan Pemula */}
      <Header
        selectedPair={selectedPair}
        onSelectPair={handleSelectCoin}
        market={market}
        connectionState={connectionState}
        errorMessage={errorMessage}
        onRefresh={refetchNow}
        onOpenGuide={() => setIsGuideOpen(true)}
      />

      {/* Konten Utama Single-Screen (Responsif Desktop & HP) */}
      <main className="flex-1 max-w-[1600px] w-full mx-auto px-3 sm:px-5 py-3.5 sm:py-4 space-y-4">
        {/* Peringatan halus saat reconnecting (data terakhir tetap ditampilkan agar tidak kosong/crash) */}
        {connectionState === 'reconnecting' && errorMessage && (
          <div className="rounded-xl border border-amber-500/35 bg-amber-950/25 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-200">
            <div className="flex items-center gap-2">
              <Wifi className="w-4 h-4 text-amber-400 shrink-0 animate-pulse" />
              <span>
                <strong>Menyambungkan ulang...</strong> API Indodax sedang lambat (
                {errorMessage}). Menampilkan data terakhir yang tersimpan.
              </span>
            </div>
            <button
              type="button"
              onClick={refetchNow}
              className="px-2.5 py-1 rounded-md bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-100 font-semibold"
            >
              Muat Ulang
            </button>
          </div>
        )}

        {/* Banner Error hanya jika belum ada data tersimpan sama sekali */}
        {connectionState === 'error' && errorMessage && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-950/35 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-200">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>
                <strong>Gagal terhubung ke Backend Rust:</strong> {errorMessage}. Pastikan Anda
                menjalankan proyek dengan{' '}
                <code className="px-1 py-0.5 rounded bg-black/40">vercel dev</code> (lokal) atau
                sudah di-deploy ke Vercel.
              </span>
            </div>
            <button
              type="button"
              onClick={refetchNow}
              className="px-3 py-1 rounded-md bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-100 font-semibold"
            >
              Coba Lagi
            </button>
          </div>
        )}

        {/* Grid Utama: Kiri 65% (8 kolom) + Kanan 35% (4 kolom) — otomatis bertumpuk rapi di HP */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* PANEL KIRI (~65%): Kesimpulan Sinyal + Grafik Candlestick + Panel RSI Pintar */}
          <div className="lg:col-span-8 flex flex-col gap-4">
            <SignalSummary market={market} />

            <PriceChart
              pair={selectedPair}
              symbol={market?.symbol ?? activeCoin.symbol}
              timeframe={timeframe}
              onChangeTimeframe={setTimeframe}
              candles={market?.candles ?? []}
              ema9={market?.ema9 ?? []}
              ema21={market?.ema21 ?? []}
              lastPrice={market?.lastPrice ?? 0}
              isLoading={isLoadingMarket}
            />

            <RsiPanel rsi={market?.rsi ?? null} />
          </div>

          {/* PANEL KANAN (~35%): Orderbook Translator + Simulator Paper Trading + Kalkulator */}
          <div className="lg:col-span-4 flex flex-col gap-4">
            <OrderbookTranslator
              orderbook={market?.orderbook ?? null}
              activity={market?.activity ?? null}
              baseAsset={activeCoin.baseAsset}
            />

            <PaperTradingSimulator
              activePair={selectedPair}
              activeSymbol={market?.symbol ?? activeCoin.symbol}
              activeBaseAsset={activeCoin.baseAsset}
              livePrice={market?.lastPrice ?? 0}
              screener={screener}
              onSelectPair={handleSelectCoin}
            />

            <ScalpingCalculator
              livePrice={market?.lastPrice ?? 0}
              baseAsset={activeCoin.baseAsset}
            />
          </div>
        </div>

        {/* PANEL BAWAH: Radar Koin Aktif (12 Koin IDR Likuid Indodax) */}
        <CoinRadar
          coins={screener}
          selectedPair={selectedPair}
          onSelectPair={handleSelectCoin}
          isLoading={isLoadingScreener}
        />
      </main>

      {/* Modal Panduan Cepat Pemula 1-2-3 */}
      <BeginnerGuideModal
        isOpen={isGuideOpen}
        onClose={() => setIsGuideOpen(false)}
      />

      {/* Footer Ringkas Disclaimer Edukasi */}
      <footer className="border-t border-[#232C3F]/70 py-3 px-4 text-center text-[11px] text-slate-500">
        Data pasar bersumber langsung dari API publik Indodax melalui Rust Serverless Engine (tanpa
        data dummy). Dashboard ini adalah alat bantu analisis teknikal — keputusan transaksi
        sepenuhnya tanggung jawab trader.
      </footer>
    </div>
  );
};

export default App;
