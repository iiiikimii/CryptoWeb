/**
 * Simulator Scalping (Paper Trading Mode) berbasis `localStorage`.
 * Tersimpan lokal dengan saldo virtual awal Rp 400.000, simulasi beli/jual harga live
 * otomatis potong fee Indodax (0,255% per sisi), Posisi Berjalan real-time, & Riwayat + Win Rate.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { RotateCcw } from 'lucide-react';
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
  onHasOpenPositionChange?: (hasPosition: boolean) => void;
  embedded?: boolean;
}

interface ActivePosition {
  pair: string;
  symbol: string;
  baseAsset: string;
  entryPrice: number;
  quantity: number;
  investedIdr: number;
  buyFeeIdr: number;
  openedAt: number;
}

interface TradeHistoryItem {
  id: string;
  pair: string;
  symbol: string;
  entryPrice: number;
  exitPrice: number;
  profitIdr: number;
  profitPct: number;
  closedAt: number;
}

interface PaperTradingState {
  balanceIdr: number;
  position: ActivePosition | null;
  history: TradeHistoryItem[];
}

const STORAGE_KEY = 'indodax_paper_trading_v1';
const INITIAL_BALANCE_IDR = 400_000;
const PER_SIDE_FEE_RATE = 0.0051 / 2;

const DEFAULT_STATE: PaperTradingState = {
  balanceIdr: INITIAL_BALANCE_IDR,
  position: null,
  history: [],
};

function isValidPosition(pos: unknown): pos is ActivePosition {
  if (!pos || typeof pos !== 'object') return false;
  const p = pos as Partial<ActivePosition>;
  return (
    typeof p.pair === 'string' &&
    /^[a-z0-9]{4,20}$/.test(p.pair) &&
    typeof p.symbol === 'string' &&
    p.symbol.length > 0 &&
    typeof p.baseAsset === 'string' &&
    p.baseAsset.length > 0 &&
    typeof p.entryPrice === 'number' &&
    Number.isFinite(p.entryPrice) &&
    p.entryPrice > 0 &&
    typeof p.quantity === 'number' &&
    Number.isFinite(p.quantity) &&
    p.quantity > 0 &&
    typeof p.investedIdr === 'number' &&
    Number.isFinite(p.investedIdr) &&
    p.investedIdr > 0 &&
    typeof p.buyFeeIdr === 'number' &&
    Number.isFinite(p.buyFeeIdr) &&
    p.buyFeeIdr >= 0 &&
    typeof p.openedAt === 'number' &&
    Number.isFinite(p.openedAt)
  );
}

function isValidHistoryItem(item: unknown): item is TradeHistoryItem {
  if (!item || typeof item !== 'object') return false;
  const h = item as Partial<TradeHistoryItem>;
  return (
    typeof h.id === 'string' &&
    h.id.length > 0 &&
    typeof h.pair === 'string' &&
    h.pair.length > 0 &&
    typeof h.symbol === 'string' &&
    h.symbol.length > 0 &&
    typeof h.entryPrice === 'number' &&
    Number.isFinite(h.entryPrice) &&
    h.entryPrice > 0 &&
    typeof h.exitPrice === 'number' &&
    Number.isFinite(h.exitPrice) &&
    h.exitPrice > 0 &&
    typeof h.profitIdr === 'number' &&
    Number.isFinite(h.profitIdr) &&
    typeof h.profitPct === 'number' &&
    Number.isFinite(h.profitPct) &&
    typeof h.closedAt === 'number' &&
    Number.isFinite(h.closedAt)
  );
}

function loadInitialState(): PaperTradingState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw) as Partial<PaperTradingState>;
    const validBalance =
      typeof parsed.balanceIdr === 'number' &&
      Number.isFinite(parsed.balanceIdr) &&
      parsed.balanceIdr >= 0
        ? parsed.balanceIdr
        : INITIAL_BALANCE_IDR;
    return {
      balanceIdr: validBalance,
      position: isValidPosition(parsed.position) ? parsed.position : null,
      history: Array.isArray(parsed.history)
        ? parsed.history.filter(isValidHistoryItem).slice(0, 20)
        : [],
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
  onHasOpenPositionChange,
  embedded = false,
}) => {
  const [state, setState] = useState<PaperTradingState>(loadInitialState);
  const [confirmReset, setConfirmReset] = useState<boolean>(false);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Abaikan jika browser memblokir storage
    }
    onHasOpenPositionChange?.(state.position !== null);
  }, [state, onHasOpenPositionChange]);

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
      netProfitIdr,
      netProfitPct,
    };
  }, [state.position, positionLivePrice]);

  const stats = useMemo(() => {
    const total = state.history.length;
    const wins = state.history.filter((item) => item.profitIdr > 0).length;
    const winRate = total > 0 ? (wins / total) * 100 : 0;
    return { total, winRate };
  }, [state.history]);

  const handleSimulateBuy = () => {
    if (
      state.position ||
      !Number.isFinite(livePrice) ||
      livePrice <= 0 ||
      !Number.isFinite(state.balanceIdr) ||
      state.balanceIdr < 10_000
    ) {
      return;
    }

    const investedIdr = state.balanceIdr;
    const buyFeeIdr = investedIdr * PER_SIDE_FEE_RATE;
    const netBuyIdr = investedIdr - buyFeeIdr;
    const quantity = netBuyIdr / livePrice;
    if (!Number.isFinite(quantity) || quantity <= 0) return;

    setState((prev) => ({
      ...prev,
      balanceIdr: 0,
      position: {
        pair: activePair,
        symbol: activeSymbol,
        baseAsset: activeBaseAsset,
        entryPrice: livePrice,
        quantity,
        investedIdr,
        buyFeeIdr,
        openedAt: Math.floor(Date.now() / 1000),
      },
    }));
    setConfirmReset(false);
  };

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

  const handleReset = () => {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    setState(DEFAULT_STATE);
    setConfirmReset(false);
  };

  const totalEquityIdr =
    state.balanceIdr + (positionPnl ? positionPnl.netProceeds : 0);

  return (
    <div
      className={
        embedded
          ? 'p-4 flex flex-col gap-3.5'
          : 'rounded-xl border border-[#1E2430] bg-[#10141C] p-4 flex flex-col gap-3.5'
      }
    >
      {/* Baris Atas: Keterangan + Reset Saldo */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-zinc-400">
          Latihan tanpa risiko · Fee 0,51% otomatis
        </span>
        <button
          type="button"
          onClick={handleReset}
          onBlur={() => setConfirmReset(false)}
          className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors ${
            confirmReset
              ? 'bg-rose-500/15 text-rose-300 border-rose-500/40'
              : 'bg-[#0C1017] text-zinc-400 border-[#232B3A] hover:text-white'
          }`}
        >
          <RotateCcw className="w-3 h-3" />
          {confirmReset ? 'Konfirmasi Reset' : 'Reset Saldo'}
        </button>
      </div>

      {/* Saldo Virtual & Ekuitas */}
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-lg bg-[#0C1017] border border-[#1B2230] px-3 py-2">
          <div className="text-[10px] text-zinc-500">Saldo Virtual</div>
          <div className="text-sm sm:text-base font-bold font-mono num-tabular text-white">
            {formatIdrAmount(state.balanceIdr)}
          </div>
        </div>
        <div className="rounded-lg bg-[#0C1017] border border-[#1B2230] px-3 py-2">
          <div className="text-[10px] text-zinc-500">Total Ekuitas</div>
          <div
            className={`text-sm sm:text-base font-bold font-mono num-tabular ${
              totalEquityIdr >= INITIAL_BALANCE_IDR
                ? 'text-emerald-400'
                : 'text-rose-400'
            }`}
          >
            {formatIdrAmount(totalEquityIdr)}
          </div>
        </div>
      </div>

      {/* Mode Beli vs Posisi Berjalan */}
      {!state.position ? (
        <div className="rounded-lg bg-[#0C1017] border border-[#1B2230] p-3 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-zinc-500">Harga Live {activeSymbol}</span>
            <span className="font-mono num-tabular font-semibold text-zinc-100">
              {livePrice > 0 ? formatIdrPrice(livePrice) : '-'}
            </span>
          </div>
          <button
            type="button"
            disabled={livePrice <= 0 || state.balanceIdr < 10_000}
            onClick={handleSimulateBuy}
            className="w-full rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:bg-zinc-800 disabled:text-zinc-500 text-zinc-950 font-bold text-xs py-2.5 px-4 transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            Simulasi Beli Sekarang ({activeSymbol})
          </button>
        </div>
      ) : (
        <div className="rounded-lg bg-[#0C1017] border border-[#263144] p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => onSelectPair(state.position!.pair)}
              className="text-xs font-bold text-white hover:text-emerald-400 transition-colors"
            >
              Posisi Aktif · {state.position.symbol}
            </button>
            <span className="text-[11px] font-mono num-tabular text-zinc-400">
              {formatCoinVolume(state.position.quantity)} {state.position.baseAsset}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs font-mono num-tabular">
            <div className="rounded bg-[#111621] px-2.5 py-1.5 border border-[#1E2534]">
              <div className="text-[10px] font-sans text-zinc-500">Harga Beli</div>
              <div className="text-zinc-200 font-semibold">
                {formatIdrPrice(state.position.entryPrice)}
              </div>
            </div>
            <div className="rounded bg-[#111621] px-2.5 py-1.5 border border-[#1E2534]">
              <div className="text-[10px] font-sans text-zinc-500">Harga Live</div>
              <div className="text-white font-semibold">
                {formatIdrPrice(positionLivePrice)}
              </div>
            </div>
          </div>

          {positionPnl && (
            <div className="flex items-center justify-between text-xs pt-0.5">
              <span className="text-zinc-400">PnL Bersih (potong fee)</span>
              <span
                className={`font-mono num-tabular font-bold ${
                  positionPnl.netProfitIdr >= 0 ? 'text-emerald-400' : 'text-rose-400'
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
            className="w-full rounded-lg bg-rose-500 hover:bg-rose-400 text-white font-bold text-xs py-2.5 px-4 transition-colors cursor-pointer"
          >
            Simulasi Jual Sekarang ({state.position.symbol})
          </button>
        </div>
      )}

      {/* Riwayat Latihan & Win Rate */}
      <div className="space-y-2 pt-2 border-t border-[#1A202C]">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-zinc-300">
            Riwayat Latihan ({stats.total})
          </span>
          <span className="font-mono num-tabular text-[11px] text-zinc-400">
            Win Rate:{' '}
            <strong
              className={
                stats.total === 0
                  ? 'text-zinc-400'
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
          <div className="rounded-lg bg-[#0C1017] border border-[#181E2B] px-3 py-2.5 text-[11px] text-zinc-500 text-center">
            Belum ada riwayat transaksi simulasi.
          </div>
        ) : (
          <div className="max-h-36 overflow-y-auto rounded-lg border border-[#181E2B] bg-[#0C1017] divide-y divide-[#151B27]">
            {state.history.map((item) => {
              const isWin = item.profitIdr >= 0;
              return (
                <div
                  key={item.id}
                  className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]"
                >
                  <div>
                    <div className="font-semibold text-zinc-200">{item.symbol}</div>
                    <div className="text-[10px] text-zinc-500 font-mono num-tabular">
                      WIB {formatWibTime(item.closedAt)}
                    </div>
                  </div>
                  <div
                    className={`text-right font-mono num-tabular font-semibold ${
                      isWin ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    <div>{formatIdrAmount(item.profitIdr, true)}</div>
                    <div className="text-[10px] opacity-80">
                      {formatPercent(item.profitPct)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
