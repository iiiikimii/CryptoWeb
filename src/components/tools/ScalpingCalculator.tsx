/**
 * Kalkulator Scalping Indodax (Kanan Bawah):
 * Membantu trader pemula menghitung titik impas (BEP), target profit (+1.5%),
 * dan batas cut loss (-1.0%) secara bersih SETELAH dipotong fee beli + jual + pajak Indodax (default 0.51%).
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Calculator, Lock, RefreshCw } from 'lucide-react';
import {
  formatCoinVolume,
  formatIdrAmount,
  formatIdrPrice,
} from '../../utils/formatters';
import { InfoTooltip } from '../common/InfoTooltip';

interface ScalpingCalculatorProps {
  livePrice: number;
  baseAsset: string;
}

export const ScalpingCalculator: React.FC<ScalpingCalculatorProps> = ({
  livePrice,
  baseAsset,
}) => {
  // Default modal Rp 400.000 & total fee beli+jual+pajak Indodax 0.51%
  const [capitalInput, setCapitalInput] = useState<string>('400000');
  const [buyPriceInput, setBuyPriceInput] = useState<string>('');
  const [totalFeeInput, setTotalFeeInput] = useState<string>('0.51');
  const [syncLivePrice, setSyncLivePrice] = useState<boolean>(true);

  // Sinkronkan input Harga Beli secara otomatis dengan harga live selama mode "Auto Live" aktif
  useEffect(() => {
    if (syncLivePrice && livePrice > 0) {
      setBuyPriceInput(String(livePrice));
    }
  }, [livePrice, syncLivePrice]);

  // Saat berganti koin (baseAsset berubah), aktifkan kembali Auto Live agar harga tidak tertinggal dari koin sebelumnya
  useEffect(() => {
    setSyncLivePrice(true);
  }, [baseAsset]);

  // Perhitungan BEP, Target Profit (+1.5%), dan Cut Loss (-1.0%) bersih setelah fee
  const calc = useMemo(() => {
    const capital = Math.max(0, Number(capitalInput.replace(/,/g, '.')) || 0);
    const buyPrice = Math.max(0, Number(buyPriceInput.replace(/,/g, '.')) || 0);
    const totalFeePct = Math.max(0, Number(totalFeeInput.replace(/,/g, '.')) || 0);

    if (capital <= 0 || buyPrice <= 0) {
      return null;
    }

    // Bagi rata total fee round-trip ke sisi beli dan sisi jual (misal 0.51% -> 0.255% beli & 0.255% jual)
    const halfFeeRate = totalFeePct / 100 / 2;
    const coinQty = capital / (buyPrice * (1 + halfFeeRate));

    // Harga BEP (Impas): harga jual di mana hasil bersih setelah fee jual = modal awal persis
    const bepPrice = buyPrice * ((1 + halfFeeRate) / Math.max(0.0001, 1 - halfFeeRate));

    // Target Profit (+1.5% di atas harga beli) beserta profit bersih Rupiah setelah fee
    const tpPrice = buyPrice * 1.015;
    const tpNetReceive = coinQty * tpPrice * (1 - halfFeeRate);
    const tpNetProfit = tpNetReceive - capital;
    const tpNetPct = (tpNetProfit / capital) * 100;

    // Batas Cut Loss (-1.0% di bawah harga beli) beserta kerugian bersih Rupiah termasuk fee
    const slPrice = buyPrice * 0.99;
    const slNetReceive = coinQty * slPrice * (1 - halfFeeRate);
    const slNetLoss = slNetReceive - capital;
    const slNetPct = (slNetLoss / capital) * 100;

    return {
      capital,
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
    <section className="rounded-xl border border-[#232C3F] bg-[#121722] p-4 flex flex-col gap-3.5">
      {/* Header Kalkulator */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-white flex items-center gap-1.5">
            <Calculator className="w-4 h-4 text-sky-400" />
            Kalkulator Scalping Indodax
          </h2>
          <p className="text-[11px] text-slate-400">
            Hitung BEP, Take Profit & Cut Loss bersih setelah potongan fee
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setSyncLivePrice(true);
            if (livePrice > 0) setBuyPriceInput(String(livePrice));
          }}
          className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors ${
            syncLivePrice
              ? 'bg-sky-500/15 text-sky-300 border-sky-500/40'
              : 'bg-[#181F2E] text-slate-300 border-[#2B364D] hover:text-white'
          }`}
          title="Klik untuk mengembalikan Harga Beli mengikuti harga pasar live"
        >
          {syncLivePrice ? (
            <>
              <RefreshCw className="w-3 h-3" />
              Auto Live
            </>
          ) : (
            <>
              <Lock className="w-3 h-3" />
              Harga Manual
            </>
          )}
        </button>
      </div>

      {/* Form Input: Modal, Harga Beli, Total Fee */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div>
          <label
            htmlFor="calc-capital"
            className="block text-[11px] font-medium text-slate-400 mb-1"
          >
            Modal (Rp)
          </label>
          <input
            id="calc-capital"
            type="number"
            min={0}
            step={10000}
            value={capitalInput}
            onChange={(e) => setCapitalInput(e.target.value)}
            className="w-full bg-[#0B0E14] border border-[#2B364D] focus:border-sky-500 rounded-lg px-2.5 py-1.5 text-sm font-mono num-tabular text-white focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="calc-buy-price"
            className="block text-[11px] font-medium text-slate-400 mb-1"
          >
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
            className="w-full bg-[#0B0E14] border border-[#2B364D] focus:border-sky-500 rounded-lg px-2.5 py-1.5 text-sm font-mono num-tabular text-white focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="calc-fee"
            className="block text-[11px] font-medium text-slate-400 mb-1"
          >
            Total Fee+Pajak (%)
          </label>
          <input
            id="calc-fee"
            type="number"
            min={0}
            max={10}
            step={0.01}
            value={totalFeeInput}
            onChange={(e) => setTotalFeeInput(e.target.value)}
            className="w-full bg-[#0B0E14] border border-[#2B364D] focus:border-sky-500 rounded-lg px-2.5 py-1.5 text-sm font-mono num-tabular text-white focus:outline-none"
          />
        </div>
      </div>

      {/* Estimasi Jumlah Koin */}
      {calc && (
        <div className="text-[11px] text-slate-400 flex items-center justify-between bg-[#0B0E14] border border-[#232C3F] rounded-lg px-3 py-1.5 font-mono num-tabular">
          <span>Estimasi Aset Didapat:</span>
          <strong className="text-slate-200">
            {formatCoinVolume(calc.coinQty)} {baseAsset}
          </strong>
        </div>
      )}

      {/* 3 Kartu Hasil: BEP, Target Profit (+1.5%), Cut Loss (-1.0%) */}
      <div className="space-y-2">
        {/* Harga BEP (Impas) */}
        <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 px-3 py-2 flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold text-amber-300 inline-flex items-center gap-1.5">
              <span>Harga BEP (Titik Impas)</span>
              <InfoTooltip
                title="Harga BEP (Break Even Point)"
                description="Harga jual minimal agar modal Anda kembali utuh setelah dipotong fee beli, fee jual, dan pajak Indodax. Anda baru benar-benar profit jika menjual di atas harga ini."
                align="left"
              />
            </div>
            <div className="text-[11px] text-slate-400">
              Jual di atas harga ini baru mulai cuan
            </div>
          </div>
          <div className="text-right font-mono num-tabular">
            <div className="text-sm font-bold text-white">
              {calc ? formatIdrPrice(calc.bepPrice) : '-'}
            </div>
            <div className="text-[11px] text-amber-300">Rp 0 (Impas)</div>
          </div>
        </div>

        {/* Target Profit (+1.5%) */}
        <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold text-emerald-300">
              Target Profit (+1,5%)
            </div>
            <div className="text-[11px] text-slate-400">
              Estimasi cuan bersih setelah fee
            </div>
          </div>
          <div className="text-right font-mono num-tabular">
            <div className="text-sm font-bold text-white">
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

        {/* Batas Cut Loss (-1.0%) */}
        <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-3 py-2 flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold text-rose-300">
              Batas Cut Loss (-1,0%)
            </div>
            <div className="text-[11px] text-slate-400">
              Batas aman rugi bersih termasuk fee
            </div>
          </div>
          <div className="text-right font-mono num-tabular">
            <div className="text-sm font-bold text-white">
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
    </section>
  );
};
