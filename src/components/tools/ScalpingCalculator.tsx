/**
 * Kalkulator Scalping Indodax — Desain Bersih & Presisi.
 * Menghitung Harga BEP (Impas), Target Profit (+1,5%), dan Batas Cut Loss (-1,0%)
 * bersih setelah potongan fee beli + jual + pajak Indodax (default 0,51%).
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Lock, RefreshCw } from 'lucide-react';
import {
  formatCoinVolume,
  formatIdrAmount,
  formatIdrPrice,
} from '../../utils/formatters';
import { InfoTooltip } from '../common/InfoTooltip';

interface ScalpingCalculatorProps {
  livePrice: number;
  baseAsset: string;
  embedded?: boolean;
}

export const ScalpingCalculator: React.FC<ScalpingCalculatorProps> = ({
  livePrice,
  baseAsset,
  embedded = false,
}) => {
  const [capitalInput, setCapitalInput] = useState<string>('400000');
  const [buyPriceInput, setBuyPriceInput] = useState<string>('');
  const [totalFeeInput, setTotalFeeInput] = useState<string>('0.51');
  const [syncLivePrice, setSyncLivePrice] = useState<boolean>(true);

  useEffect(() => {
    if (syncLivePrice && livePrice > 0) {
      setBuyPriceInput(String(livePrice));
    }
  }, [livePrice, syncLivePrice]);

  useEffect(() => {
    setSyncLivePrice(true);
  }, [baseAsset]);

  const calc = useMemo(() => {
    const rawCapital = Number(capitalInput.replace(/,/g, '.'));
    const rawBuyPrice = Number(buyPriceInput.replace(/,/g, '.'));
    const rawFeePct = Number(totalFeeInput.replace(/,/g, '.'));

    const capital = Number.isFinite(rawCapital)
      ? Math.min(1_000_000_000_000, Math.max(0, rawCapital))
      : 0;
    const buyPrice = Number.isFinite(rawBuyPrice) ? Math.max(0, rawBuyPrice) : 0;
    // Batasi fee maksimal 10% agar rumus BEP tidak pernah meledak ke Infinity/NaN
    const totalFeePct = Number.isFinite(rawFeePct)
      ? Math.min(10, Math.max(0, rawFeePct))
      : 0;

    if (capital <= 0 || buyPrice <= 0) {
      return null;
    }

    const halfFeeRate = totalFeePct / 100 / 2;
    const coinQty = capital / (buyPrice * (1 + halfFeeRate));
    const bepPrice = buyPrice * ((1 + halfFeeRate) / Math.max(0.0001, 1 - halfFeeRate));

    const tpPrice = buyPrice * 1.015;
    const tpNetReceive = coinQty * tpPrice * (1 - halfFeeRate);
    const tpNetProfit = tpNetReceive - capital;
    const tpNetPct = (tpNetProfit / capital) * 100;

    const slPrice = buyPrice * 0.99;
    const slNetReceive = coinQty * slPrice * (1 - halfFeeRate);
    const slNetLoss = slNetReceive - capital;
    const slNetPct = (slNetLoss / capital) * 100;

    return {
      coinQty,
      bepPrice,
      tpPrice,
      tpNetProfit,
      tpNetPct,
      slPrice,
      slNetLoss,
      slNetPct,
    };
  }, [capitalInput, buyPriceInput, totalFeeInput]);

  return (
    <div
      className={
        embedded
          ? 'p-4 flex flex-col gap-3.5'
          : 'rounded-xl border border-[#1E2430] bg-[#10141C] p-4 flex flex-col gap-3.5'
      }
    >
      {/* Baris Info + Tombol Auto Live */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-zinc-400">
          Simulasi BEP, TP &amp; SL bersih potong fee
        </span>

        <button
          type="button"
          onClick={() => {
            setSyncLivePrice(true);
            if (livePrice > 0) setBuyPriceInput(String(livePrice));
          }}
          className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors ${
            syncLivePrice
              ? 'bg-[#171E2C] text-zinc-100 border-zinc-600'
              : 'bg-[#0C1017] text-zinc-400 border-[#232B3A] hover:text-white'
          }`}
        >
          {syncLivePrice ? (
            <>
              <RefreshCw className="w-3 h-3" />
              Auto Live
            </>
          ) : (
            <>
              <Lock className="w-3 h-3" />
              Manual
            </>
          )}
        </button>
      </div>

      {/* Form Input */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <div>
          <label htmlFor="calc-capital" className="block text-[11px] text-zinc-500 mb-1">
            Modal (Rp)
          </label>
          <input
            id="calc-capital"
            type="number"
            min={0}
            step={10000}
            value={capitalInput}
            onChange={(e) => setCapitalInput(e.target.value)}
            className="w-full bg-[#0C1017] border border-[#232B3A] focus:border-zinc-400 rounded-lg px-2.5 py-2 sm:py-1.5 text-[16px] sm:text-sm font-mono num-tabular text-white focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="calc-buy-price" className="block text-[11px] text-zinc-500 mb-1">
            Harga Beli (Rp)
          </label>
          <input
            id="calc-buy-price"
            type="number"
            min={0}
            step="any"
            value={buyPriceInput}
            onChange={(e) => {
              setSyncLivePrice(false);
              setBuyPriceInput(e.target.value);
            }}
            className="w-full bg-[#0C1017] border border-[#232B3A] focus:border-zinc-400 rounded-lg px-2.5 py-2 sm:py-1.5 text-[16px] sm:text-sm font-mono num-tabular text-white focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="calc-fee" className="block text-[11px] text-zinc-500 mb-1">
            Fee+Pajak (%)
          </label>
          <input
            id="calc-fee"
            type="number"
            min={0}
            max={10}
            step={0.01}
            value={totalFeeInput}
            onChange={(e) => setTotalFeeInput(e.target.value)}
            className="w-full bg-[#0C1017] border border-[#232B3A] focus:border-zinc-400 rounded-lg px-2.5 py-2 sm:py-1.5 text-[16px] sm:text-sm font-mono num-tabular text-white focus:outline-none"
          />
        </div>
      </div>

      {/* Estimasi Aset Didapat */}
      {calc && (
        <div className="text-xs text-zinc-400 flex items-center justify-between bg-[#0C1017] border border-[#1B2230] rounded-lg px-3 py-1.5 font-mono num-tabular">
          <span className="font-sans text-[11px] text-zinc-500">Estimasi Koin</span>
          <span className="text-zinc-200 font-semibold">
            {formatCoinVolume(calc.coinQty)} {baseAsset}
          </span>
        </div>
      )}

      {/* Hasil BEP, TP, SL */}
      <div className="space-y-1.5">
        <div className="rounded-lg bg-[#0C1017] border border-[#1B2230] px-3 py-2 flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-medium text-amber-300 inline-flex items-center gap-1">
              <span>Harga BEP (Impas)</span>
              <InfoTooltip
                title="Harga BEP (Break Even Point)"
                description="Harga jual minimal agar modal Anda kembali utuh setelah dipotong fee beli, fee jual, dan pajak Indodax. Anda baru benar-benar profit jika menjual di atas harga ini."
                align="left"
              />
            </div>
            <div className="text-[10px] text-zinc-500">Titik impas setelah fee</div>
          </div>
          <div className="text-right font-mono num-tabular">
            <div className="text-sm font-semibold text-zinc-100">
              {calc ? formatIdrPrice(calc.bepPrice) : '-'}
            </div>
            <div className="text-[11px] text-zinc-500">Rp 0</div>
          </div>
        </div>

        <div className="rounded-lg bg-[#0C1017] border border-emerald-500/20 px-3 py-2 flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-medium text-emerald-400">
              Target Profit (+1,5%)
            </div>
            <div className="text-[10px] text-zinc-500">Cuan bersih setelah fee</div>
          </div>
          <div className="text-right font-mono num-tabular">
            <div className="text-sm font-semibold text-zinc-100">
              {calc ? formatIdrPrice(calc.tpPrice) : '-'}
            </div>
            <div className="text-[11px] font-semibold text-emerald-400">
              {calc
                ? `${formatIdrAmount(calc.tpNetProfit, true)} (+${calc.tpNetPct
                    .toFixed(2)
                    .replace('.', ',')}%)`
                : '-'}
            </div>
          </div>
        </div>

        <div className="rounded-lg bg-[#0C1017] border border-rose-500/20 px-3 py-2 flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-medium text-rose-400">
              Batas Cut Loss (-1,0%)
            </div>
            <div className="text-[10px] text-zinc-500">Rugi maksimal termasuk fee</div>
          </div>
          <div className="text-right font-mono num-tabular">
            <div className="text-sm font-semibold text-zinc-100">
              {calc ? formatIdrPrice(calc.slPrice) : '-'}
            </div>
            <div className="text-[11px] font-semibold text-rose-400">
              {calc
                ? `${formatIdrAmount(calc.slNetLoss, true)} (${calc.slNetPct
                    .toFixed(2)
                    .replace('.', ',')}%)`
                : '-'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
