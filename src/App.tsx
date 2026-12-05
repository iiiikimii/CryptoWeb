/**
 * Komponen utama (Root Layout) — Single-Screen Dark Mode Crypto Scalping Dashboard.
 *
 * Struktur tata letak:
 * - Header: Pilihan koin IDR (default SOL/IDR), harga live, perubahan 24j, status Rust Engine
 * - Panel Kiri (~65% / 8 kolom): Grafik Candlestick TradingView + EMA 9/21 & Panel RSI Pintar
 * - Panel Kanan (~35% / 4 kolom): Orderbook Translator (atas) & Kalkulator Scalping Indodax (bawah)
 * - Panel Bawah (100%): Tabel Radar Koin Aktif (12 koin likuid Indodax)
 */

import React, { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { OrderbookTranslator } from './components/analysis/OrderbookTranslator';
import { PriceChart } from './components/chart/PriceChart';
import { RsiPanel } from './components/chart/RsiPanel';
import { Header } from './components/layout/Header';
import { CoinRadar } from './components/screener/CoinRadar';
import { ScalpingCalculator } from './components/tools/ScalpingCalculator';
import { useMarketData } from './hooks/useMarketData';
import { SUPPORTED_COINS, type TimeframeOption } from './types/market';

export const App: React.FC = () => {
  // Default koin: SOL/IDR pada timeframe 1 menit
  const [selectedPair, setSelectedPair] = useState<string>('solidr');
  const [timeframe, setTimeframe] = useState<TimeframeOption>('1');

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
    <div className="min-h-screen bg-[#0B0E14] text-slate-100 flex flex-col">
      {/* Header Real-Time */}
      <Header
        selectedPair={selectedPair}
        onSelectPair={handleSelectCoin}
        market={market}
        connectionState={connectionState}
        errorMessage={errorMessage}
        onRefresh={refetchNow}
      />

      {/* Konten Utama Single-Screen */}
      <main className="flex-1 max-w-[1600px] w-full mx-auto px-3 sm:px-5 py-4 space-y-4">
        {/* Banner Peringatan jika API sedang gagal dihubungi (misal saat run vite tanpa vercel dev) */}
        {connectionState === 'error' && errorMessage && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-950/35 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-200">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>
                <strong>Gagal terhubung ke Backend Rust:</strong> {errorMessage}. Pastikan Anda
                menjalankan proyek dengan <code className="px-1 py-0.5 rounded bg-black/40">vercel dev</code>{' '}
                (lokal) atau sudah di-deploy ke Vercel.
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

        {/* Grid Utama: Kiri 65% (8 kolom) + Kanan 35% (4 kolom) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* PANEL KIRI (~65%): Grafik Candlestick + Panel RSI Pintar */}
          <div className="lg:col-span-8 flex flex-col gap-4">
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

          {/* PANEL KANAN (~35%): Orderbook Translator (Atas) + Kalkulator Scalping (Bawah) */}
          <div className="lg:col-span-4 flex flex-col gap-4">
            <OrderbookTranslator
              orderbook={market?.orderbook ?? null}
              activity={market?.activity ?? null}
              baseAsset={activeCoin.baseAsset}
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

      {/* Footer Ringkas Disclaimer Edukasi */}
      <footer className="border-t border-[#232C3F]/70 py-3 px-5 text-center text-[11px] text-slate-500">
        Data pasar bersumber langsung dari API publik Indodax melalui Rust Serverless Engine (tanpa data dummy).
        Dashboard ini adalah alat bantu analisis teknikal — keputusan transaksi sepenuhnya tanggung jawab trader.
      </footer>
    </div>
  );
};

export default App;
