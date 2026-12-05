/**
 * Panel Orderbook Translator (Kanan Atas):
 * Menerjemahkan 25 antrean teratas Orderbook Indodax menjadi visual ramah pemula:
 * 1. Progress bar hijau vs merah untuk Tekanan Beli vs Tekanan Jual (berdasarkan total Rupiah)
 * 2. Kartu Tembok Beli Terkuat (Support) & Tembok Jual Terkuat (Resistance)
 * 3. Badge Kecepatan Transaksi 1 menit terakhir ("Sepi", "Normal", "Ramai (Cocok Scalping)")
 */

import React from 'react';
import { Flame, ShieldAlert, ShieldCheck, Zap } from 'lucide-react';
import type { MarketActivity, OrderbookAnalysis } from '../../types/market';
import {
  formatCoinVolume,
  formatCompactIdr,
  formatIdrPrice,
} from '../../utils/formatters';
import { InfoTooltip } from '../common/InfoTooltip';

interface OrderbookTranslatorProps {
  orderbook: OrderbookAnalysis | null;
  activity: MarketActivity | null;
  baseAsset: string;
}

export const OrderbookTranslator: React.FC<OrderbookTranslatorProps> = ({
  orderbook,
  activity,
  baseAsset,
}) => {
  const buyerPct = orderbook?.buyerPressurePct ?? 50;
  const sellerPct = orderbook?.sellerPressurePct ?? 50;

  const activityBadgeStyle =
    activity?.level === 'busy'
      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
      : activity?.level === 'normal'
        ? 'bg-sky-500/15 text-sky-300 border-sky-500/40'
        : 'bg-slate-700/50 text-slate-300 border-slate-600';

  return (
    <section className="rounded-xl border border-[#232C3F] bg-[#121722] p-4 flex flex-col gap-3.5">
      {/* Header + Badge Kecepatan Transaksi */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-white flex items-center gap-1.5">
            <Zap className="w-4 h-4 text-amber-400" />
            Orderbook Translator
          </h2>
          <p className="text-[11px] text-slate-400">
            Analisis {orderbook?.depthLevelsUsed ?? 25} antrean teratas Indodax
          </p>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${activityBadgeStyle}`}
        >
          <Flame className="w-3.5 h-3.5" />
          {activity?.status ?? 'Memuat...'}
        </span>
      </div>

      {/* Progress Bar Tekanan Beli vs Tekanan Jual */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs font-semibold gap-1">
          <span className="text-emerald-400 font-mono num-tabular inline-flex items-center gap-1">
            Tekanan Beli {buyerPct.toFixed(1)}%
            <InfoTooltip
              title="Buyer vs Seller Pressure"
              description="Perbandingan total uang Rupiah yang antre beli (hijau) melawan antre jual (merah) di 25 antrean teratas. Hijau lebih besar menandakan dukungan pembeli lebih kuat."
              align="left"
            />
          </span>
          <span className="text-rose-400 font-mono num-tabular">
            {sellerPct.toFixed(1)}% Tekanan Jual
          </span>
        </div>

        <div className="h-3.5 w-full rounded-full bg-rose-500/80 overflow-hidden flex border border-[#232C3F]">
          <div
            className="h-full bg-emerald-500 transition-all duration-500 ease-out"
            style={{ width: `${buyerPct}%` }}
          />
        </div>

        <div className="flex items-center justify-between text-[11px] font-mono num-tabular text-slate-400">
          <span>Antrean Bid: {formatCompactIdr(orderbook?.totalBidIdr ?? 0)}</span>
          <span>Antrean Ask: {formatCompactIdr(orderbook?.totalAskIdr ?? 0)}</span>
        </div>
      </div>

      {/* Kartu Tembok Beli (Support) & Tembok Jual (Resistance) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {/* Tembok Beli Terkuat */}
        <div className="rounded-lg bg-emerald-950/30 border border-emerald-500/30 p-3 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span>Tembok Beli (Support)</span>
            <InfoTooltip
              title="Tembok Beli (Support)"
              description="Harga dengan antrean beli terbesar dari pemodal besar. Area ini sering bertindak sebagai lantai penahan agar harga tidak mudah jatuh lebih dalam."
              align="left"
            />
          </div>
          <div className="text-base font-bold font-mono num-tabular text-white">
            {orderbook?.strongestBuyWall
              ? formatIdrPrice(orderbook.strongestBuyWall.price)
              : '-'}
          </div>
          <div className="text-[11px] font-mono num-tabular text-emerald-200/80">
            {orderbook?.strongestBuyWall
              ? `${formatCompactIdr(orderbook.strongestBuyWall.valueIdr)} (${formatCoinVolume(
                  orderbook.strongestBuyWall.volume
                )} ${baseAsset})`
              : 'Belum terdeteksi'}
          </div>
        </div>

        {/* Tembok Jual Terkuat */}
        <div className="rounded-lg bg-rose-950/30 border border-rose-500/30 p-3 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-rose-300">
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
            <span>Tembok Jual (Resistance)</span>
            <InfoTooltip
              title="Tembok Jual (Resistance)"
              description="Harga dengan antrean jual terbesar yang berpotensi menghambat kenaikan harga. Ideal dijadikan patokan batas atas untuk memasang target jual (Take Profit)."
              align="right"
            />
          </div>
          <div className="text-base font-bold font-mono num-tabular text-white">
            {orderbook?.strongestSellWall
              ? formatIdrPrice(orderbook.strongestSellWall.price)
              : '-'}
          </div>
          <div className="text-[11px] font-mono num-tabular text-rose-200/80">
            {orderbook?.strongestSellWall
              ? `${formatCompactIdr(orderbook.strongestSellWall.valueIdr)} (${formatCoinVolume(
                  orderbook.strongestSellWall.volume
                )} ${baseAsset})`
              : 'Belum terdeteksi'}
          </div>
        </div>
      </div>

      {/* Ringkasan Kecepatan Transaksi 1 Menit Terakhir */}
      <div className="rounded-lg bg-[#0B0E14] border border-[#232C3F] px-3 py-2 flex items-center justify-between text-xs">
        <span className="text-slate-400">Transaksi 1 Menit Terakhir</span>
        <div className="flex items-center gap-2 font-mono num-tabular">
          <span className="text-white font-semibold">
            {activity?.tradesLast1m ?? 0} trx/mnt
          </span>
          <span className="text-slate-600">|</span>
          <span className="text-emerald-400">{activity?.buyTrades1m ?? 0} Beli</span>
          <span className="text-rose-400">{activity?.sellTrades1m ?? 0} Jual</span>
        </div>
      </div>
    </section>
  );
};
