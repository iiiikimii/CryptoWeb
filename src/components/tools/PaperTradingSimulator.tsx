/**
 * Simulator Scalping (Paper Trading Mode) berbasis `localStorage`.
 * Memungkinkan trader pemula berlatih beli & jual menggunakan harga live Indodax
 * tanpa risiko kehilangan uang sungguhan:
 * - Saldo virtual awal: Rp 400.000 (dengan tombol Reset Saldo)
 * - Simulasi Beli & Jual otomatis memotong fee beli/jual + pajak Indodax (0,255% per sisi = 0,51% total)
 * - Kartu Posisi Berjalan dengan estimasi Profit/Rugi bersih real-time
 * - Riwayat Latihan lengkap dengan perhitungan Win Rate
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Award,
  History,
  RotateCcw,
  Wallet,
} from 'lucide-react';
import type { ScreenerCoin } from '../../types/market';
import {
  formatCoinVolume,
  formatIdrAmount,
  formatIdrPrice,
  formatPercent,
  formatWibTime,
} from '../../utils/formatters';

interface PaperTradingSimulatorProps {
  activePair: string;
  activeSymbol: string;
  activeBaseAsset: string;
  livePrice: number;
  screener: ScreenerCoin[];
  onSelectPair: (pair: string) => void;
}

interface ActivePosition {
  pair: string;
  symbol: string;
  baseAsset: string;
  entryPrice: number;
  quantity: number;
  investedIdr: number;
  buyFeeIdr: number;
  openedAt: number; // UNIX secs
}

interface TradeHistoryItem {
  id: string;
  pair: string;
  symbol: string;
  entryPrice: number;
  exitPrice: number;
  profitIdr: number;
  profitPct: number;
  closedAt: number; // UNIX secs
}

interface PaperTradingState {
  balanceIdr: number;
  position: ActivePosition | null;
  history: TradeHistoryItem[];
}

const STORAGE_KEY = 'indodax_paper_trading_v1';
const INITIAL_BALANCE_IDR = 400_000;
// Total fee Indodax beli+jual+pajak = 0,51% -> dibagi dua per sisi = 0,255%
const PER_SIDE_FEE_RATE = 0.0051 / 2;

const DEFAULT_STATE: PaperTradingState = {
  balanceIdr: INITIAL_BALANCE_IDR,
  position: null,
  history: [],
};

/**
 * Membaca state paper trading dari localStorage secara aman (anti-crash jika JSON rusak).
 */
function loadInitialState(): PaperTradingState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw) as Partial<PaperTradingState>;
    return {
      balanceIdr:
        typeof parsed.balanceIdr === 'number' && Number.isFinite(parsed.balanceIdr)
          ? parsed.balanceIdr
          : INITIAL_BALANCE_IDR,
      position: parsed.position ?? null,
      history: Array.isArray(parsed.history) ? parsed.history : [],
    };
  } catch {
    return DEFAULT_STATE;
  }
}

export const PaperTradingSimulator: React.FC<PaperTradingSimulatorProps> = ({
  activePair,
  activeSymbol,
  activeBaseAsset,
  livePrice,
  screener,
  onSelectPair,
}) => {
  const [state, setState] = useState<PaperTradingState>(loadInitialState);
  const [confirmReset, setConfirmReset] = useState<boolean>(false);

  // Simpan setiap perubahan otomatis ke localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Abaikan jika browser memblokir storage (mode private ketat)
    }
  }, [state]);

  // Tentukan harga live posisi yang sedang terbuka (tetap akurat meski user pindah grafik ke koin lain)
  const positionLivePrice = useMemo(() => {
    if (!state.position) return 0;
    if (state.position.pair === activePair && livePrice > 0) {
      return livePrice;
    }
    const matchedCoin = screener.find((c) => c.pair === state.position?.pair);
    if (matchedCoin && matchedCoin.lastPrice > 0) {
      return matchedCoin.lastPrice;
    }
    return state.position.entryPrice;
  }, [state.position, activePair, livePrice, screener]);

  // Hitung estimasi Profit/Rugi bersih posisi berjalan setelah estimasi fee jual Indodax
  const positionPnl = useMemo(() => {
    if (!state.position || positionLivePrice <= 0) return null;
    const grossValue = state.position.quantity * positionLivePrice;
    const estSellFee = grossValue * PER_SIDE_FEE_RATE;
    const netProceeds = grossValue - estSellFee;
    const netProfitIdr = netProceeds - state.position.investedIdr;
    const netProfitPct =
      state.position.investedIdr > 0
        ? (netProfitIdr / state.position.investedIdr) * 100
        : 0;

    return {
      netProceeds,
      estSellFee,
      netProfitIdr,
      netProfitPct,
    };
  }, [state.position, positionLivePrice]);

  // Statistik ringkas Riwayat Latihan (Win Rate & Total PnL)
  const stats = useMemo(() => {
    const total = state.history.length;
    const wins = state.history.filter((item) => item.profitIdr > 0).length;
    const winRate = total > 0 ? (wins / total) * 100 : 0;
    const totalProfitIdr = state.history.reduce(
      (sum, item) => sum + item.profitIdr,
      0
    );
    return { total, wins, winRate, totalProfitIdr };
  }, [state.history]);

  // Aksi: Simulasi Beli Sekarang memakai seluruh saldo virtual tersedia
  const handleSimulateBuy = () => {
    if (state.position || livePrice <= 0 || state.balanceIdr < 10_000) return;

    const investedIdr = state.balanceIdr;
    const buyFeeIdr = investedIdr * PER_SIDE_FEE_RATE;
    const netBuyIdr = investedIdr - buyFeeIdr;
    const quantity = netBuyIdr / livePrice;

    const newPosition: ActivePosition = {
      pair: activePair,
      symbol: activeSymbol,
      baseAsset: activeBaseAsset,
      entryPrice: livePrice,
      quantity,
      investedIdr,
      buyFeeIdr,
      openedAt: Math.floor(Date.now() / 1000),
    };

    setState((prev) => ({
      ...prev,
      balanceIdr: 0,
      position: newPosition,
    }));
    setConfirmReset(false);
  };

  // Aksi: Simulasi Jual Sekarang pada harga live + catat ke Riwayat Latihan
  const handleSimulateSell = () => {
    if (!state.position || !positionPnl || positionLivePrice <= 0) return;

    const closedItem: TradeHistoryItem = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      pair: state.position.pair,
      symbol: state.position.symbol,
      entryPrice: state.position.entryPrice,
      exitPrice: positionLivePrice,
      profitIdr: positionPnl.netProfitIdr,
      profitPct: positionPnl.netProfitPct,
      closedAt: Math.floor(Date.now() / 1000),
    };

    setState((prev) => ({
      balanceIdr: Math.max(0, positionPnl.netProceeds),
      position: null,
      history: [closedItem, ...prev.history].slice(0, 20),
    }));
  };

  // Aksi: Reset Saldo virtual kembali ke Rp 400.000
  const handleReset = () => {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    setState(DEFAULT_STATE);
    setConfirmReset(false);
  };

  // Total ekuitas saat ini (saldo bebas + nilai bersih posisi berjalan)
  const totalEquityIdr =
    state.balanceIdr + (positionPnl ? positionPnl.netProceeds : 0);

  return (
    <section className="rounded-xl border border-[#232C3F] bg-[#121722] p-4 flex flex-col gap-3.5">
      {/* Header + Tombol Reset Saldo */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-white flex items-center gap-1.5">
            <Wallet className="w-4 h-4 text-emerald-400" />
            Simulator Scalping (Paper Trading)
          </h2>
          <p className="text-[11px] text-slate-400">
            Latihan beli-jual harga live Indodax tanpa risiko • Tersimpan otomatis
          </p>
        </div>

        <button
          type="button"
          onClick={handleReset}
          onBlur={() => setConfirmReset(false)}
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
            confirmReset
              ? 'bg-rose-500/20 text-rose-200 border-rose-500/50'
              : 'bg-[#181F2E] text-slate-300 border-[#2B364D] hover:text-white'
          }`}
        >
          <RotateCcw className="w-3 h-3" />
          {confirmReset ? 'Klik Lagi untuk Reset' : 'Reset Saldo'}
        </button>
      </div>

      {/* Ringkasan Saldo Virtual & Total Ekuitas */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="rounded-lg bg-[#0B0E14] border border-[#232C3F] px-3 py-2">
          <div className="text-[11px] text-slate-400">Saldo Virtual Bebas</div>
          <div className="text-base font-bold font-mono num-tabular text-white">
            {formatIdrAmount(state.balanceIdr)}
          </div>
        </div>

        <div className="rounded-lg bg-[#0B0E14] border border-[#232C3F] px-3 py-2">
          <div className="text-[11px] text-slate-400">Total Ekuitas</div>
          <div
            className={`text-base font-bold font-mono num-tabular ${
              totalEquityIdr >= INITIAL_BALANCE_IDR
                ? 'text-emerald-400'
                : 'text-rose-400'
            }`}
          >
            {formatIdrAmount(totalEquityIdr)}
          </div>
        </div>
      </div>

      {/* Area Aksi Utama: Belum Ada Posisi vs Kartu Posisi Berjalan */}
      {!state.position ? (
        <div className="rounded-lg bg-[#0B0E14]/80 border border-dashed border-[#2B364D] p-3 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400">Koin Aktif:</span>
            <span className="font-semibold text-white font-mono num-tabular">
              {activeSymbol} @ {livePrice > 0 ? formatIdrPrice(livePrice) : '-'}
            </span>
          </div>
          <p className="text-[11px] text-slate-400 leading-relaxed">
            Klik tombol di bawah untuk latihan beli memakai saldo virtual{' '}
            <strong className="text-slate-200">
              {formatIdrAmount(state.balanceIdr)}
            </strong>{' '}
            (otomatis dipotong simulasi fee beli Indodax 0,255%).
          </p>
          <button
            type="button"
            disabled={livePrice <= 0 || state.balanceIdr < 10_000}
            onClick={handleSimulateBuy}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 font-bold text-xs sm:text-sm py-2.5 px-4 transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            <ArrowUpRight className="w-4 h-4" />
            Simulasi Beli Sekarang ({activeSymbol})
          </button>
        </div>
      ) : (
        <div
          className={`rounded-lg border p-3 space-y-2.5 ${
            (positionPnl?.netProfitIdr ?? 0) >= 0
              ? 'bg-emerald-950/25 border-emerald-500/40'
              : 'bg-rose-950/25 border-rose-500/40'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-sky-500/20 border border-sky-500/40 text-sky-300 text-[11px] font-bold">
                Posisi Berjalan
              </span>
              <button
                type="button"
                onClick={() => onSelectPair(state.position!.pair)}
                className="text-sm font-bold text-white hover:text-sky-300 transition-colors"
                title="Klik untuk membuka grafik koin ini"
              >
                {state.position.symbol}
              </button>
            </div>
            <span className="text-[11px] font-mono num-tabular text-slate-300">
              {formatCoinVolume(state.position.quantity)} {state.position.baseAsset}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs font-mono num-tabular">
            <div className="rounded bg-[#0B0E14]/70 px-2.5 py-1.5 border border-white/5">
              <div className="text-[10px] text-slate-400 font-sans">Harga Beli</div>
              <div className="text-slate-100 font-semibold">
                {formatIdrPrice(state.position.entryPrice)}
              </div>
            </div>
            <div className="rounded bg-[#0B0E14]/70 px-2.5 py-1.5 border border-white/5">
              <div className="text-[10px] text-slate-400 font-sans">Harga Live</div>
              <div className="text-white font-semibold">
                {formatIdrPrice(positionLivePrice)}
              </div>
            </div>
          </div>

          {positionPnl && (
            <div className="flex items-center justify-between rounded bg-[#0B0E14]/80 px-2.5 py-2 border border-white/5">
              <span className="text-[11px] text-slate-300">
                Profit / Rugi Bersih (est. potong fee jual)
              </span>
              <span
                className={`text-sm font-bold font-mono num-tabular ${
                  positionPnl.netProfitIdr >= 0
                    ? 'text-emerald-400'
                    : 'text-rose-400'
                }`}
              >
                {formatIdrAmount(positionPnl.netProfitIdr, true)} (
                {formatPercent(positionPnl.netProfitPct)})
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={handleSimulateSell}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-rose-500 hover:bg-rose-400 text-white font-bold text-xs sm:text-sm py-2.5 px-4 transition-colors cursor-pointer"
          >
            <ArrowDownLeft className="w-4 h-4" />
            Simulasi Jual Sekarang ({state.position.symbol})
          </button>
        </div>
      )}

      {/* Riwayat Latihan & Win Rate */}
      <div className="space-y-2 pt-1 border-t border-[#232C3F]">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-slate-200 flex items-center gap-1.5">
            <History className="w-3.5 h-3.5 text-slate-400" />
            Riwayat Latihan ({stats.total})
          </span>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-mono num-tabular">
            <Award className="w-3.5 h-3.5 text-amber-400" />
            <span className="text-slate-400">Win Rate:</span>
            <strong
              className={
                stats.total === 0
                  ? 'text-slate-300'
                  : stats.winRate >= 50
                    ? 'text-emerald-400'
                    : 'text-rose-400'
              }
            >
              {stats.total > 0 ? `${stats.winRate.toFixed(0)}%` : '-'}
            </strong>
          </span>
        </div>

        {state.history.length === 0 ? (
          <div className="rounded-lg bg-[#0B0E14]/60 border border-[#1E2638] px-3 py-2.5 text-[11px] text-slate-500 text-center">
            Belum ada riwayat transaksi simulasi. Coba klik &quot;Simulasi Beli
            Sekarang&quot; untuk mulai latihan!
          </div>
        ) : (
          <div className="max-h-40 overflow-y-auto rounded-lg border border-[#1E2638] bg-[#0B0E14]/60 divide-y divide-[#1A2233]">
            {state.history.map((item) => {
              const isWin = item.profitIdr >= 0;
              return (
                <div
                  key={item.id}
                  className="px-2.5 py-2 flex items-center justify-between gap-2 text-[11px]"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-200">
                      {item.symbol}
                    </div>
                    <div className="text-[10px] text-slate-500 font-mono num-tabular">
                      WIB {formatWibTime(item.closedAt)}
                    </div>
                  </div>
                  <div
                    className={`text-right font-mono num-tabular font-semibold ${
                      isWin ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    <div>{formatIdrAmount(item.profitIdr, true)}</div>
                    <div className="text-[10px] opacity-85">
                      {formatPercent(item.profitPct)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
