/**
 * Panel Orderbook Translator (Kanan Atas) — Desain Bersih & Modern.
 * Menampilkan tekanan beli vs jual 25 antrean teratas, Tembok Beli (Support),
 * Tembok Jual (Resistance), dan kecepatan transaksi 1 menit terakhir.
 */

import React from 'react';
import type { MarketActivity, OrderbookAnalysis } from '../../types/market';
import {
  formatCoinVolume,
  formatCompactIdr,
  formatIdrPrice,
  formatWibTime,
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

  const activityBadge =
    activity?.level === 'busy'
      ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
      : activity?.level === 'normal'
        ? 'bg-[#171D28] text-zinc-200 border-[#263043]'
        : 'bg-[#141923] text-zinc-400 border-[#222A3A]';

  return (
    <section className="rounded-2xl border border-white/[0.06] bg-[#12161F] p-4 sm:p-5 flex flex-col gap-4">
      {/* Header + Badge Kecepatan Pasar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-white tracking-tight">
            Orderbook ({orderbook?.depthLevelsUsed ?? 25} Level)
          </h2>
          <p className="text-[11px] text-zinc-500">
            Tekanan Bid/Ask &amp; Tembok Paus Indodax
          </p>
        </div>

        <span
          className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-semibold border ${activityBadge}`}
        >
          {activity?.status ?? 'Memuat...'}
        </span>
      </div>

      {/* Bar Tekanan Beli vs Tekanan Jual */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs font-medium gap-1">
          <span className="text-emerald-400 font-mono num-tabular inline-flex items-center gap-1">
            Beli {buyerPct.toFixed(1)}%
            <InfoTooltip
              title="Buyer vs Seller Pressure"
              description="Perbandingan total uang Rupiah yang antre beli (hijau) melawan antre jual (merah) di 25 antrean teratas. Hijau lebih besar menandakan dukungan pembeli lebih kuat."
              align="left"
            />
          </span>
          <span className="text-rose-400 font-mono num-tabular">
            Jual {sellerPct.toFixed(1)}%
          </span>
        </div>

        <div className="h-2.5 w-full rounded-full bg-rose-500/80 overflow-hidden flex">
          <div
            className="h-full bg-emerald-500 transition-all duration-500 ease-out"
            style={{ width: `${buyerPct}%` }}
          />
        </div>

        <div className="flex items-center justify-between text-[11px] font-mono num-tabular text-zinc-500">
          <span>Bid {formatCompactIdr(orderbook?.totalBidIdr ?? 0)}</span>
          <span>Ask {formatCompactIdr(orderbook?.totalAskIdr ?? 0)}</span>
        </div>
      </div>

      {/* Support & Resistance Terkuat */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div className="rounded-lg bg-[#0C1017] border border-[#1B2230] p-2.5 space-y-1">
          <div className="flex items-center gap-1 text-[11px] font-medium text-emerald-400">
            <span>Tembok Beli (Support)</span>
            <InfoTooltip
              title="Tembok Beli (Support)"
              description="Harga dengan antrean beli terbesar dari pemodal besar. Area ini sering bertindak sebagai lantai penahan agar harga tidak mudah jatuh lebih dalam."
              align="left"
            />
          </div>
          <div className="text-sm font-bold font-mono num-tabular text-white">
            {orderbook?.strongestBuyWall
              ? formatIdrPrice(orderbook.strongestBuyWall.price)
              : '-'}
          </div>
          <div className="text-[11px] font-mono num-tabular text-zinc-400">
            {orderbook?.strongestBuyWall
              ? `${formatCompactIdr(orderbook.strongestBuyWall.valueIdr)} · ${formatCoinVolume(
                  orderbook.strongestBuyWall.volume
                )} ${baseAsset}`
              : 'Belum terdeteksi'}
          </div>
        </div>

        <div className="rounded-lg bg-[#0C1017] border border-[#1B2230] p-2.5 space-y-1">
          <div className="flex items-center gap-1 text-[11px] font-medium text-rose-400">
            <span>Tembok Jual (Resistance)</span>
            <InfoTooltip
              title="Tembok Jual (Resistance)"
              description="Harga dengan antrean jual terbesar yang berpotensi menghambat kenaikan harga. Ideal dijadikan patokan batas atas untuk memasang target jual (Take Profit)."
              align="right"
            />
          </div>
          <div className="text-sm font-bold font-mono num-tabular text-white">
            {orderbook?.strongestSellWall
              ? formatIdrPrice(orderbook.strongestSellWall.price)
              : '-'}
          </div>
          <div className="text-[11px] font-mono num-tabular text-zinc-400">
            {orderbook?.strongestSellWall
              ? `${formatCompactIdr(orderbook.strongestSellWall.valueIdr)} · ${formatCoinVolume(
                  orderbook.strongestSellWall.volume
                )} ${baseAsset}`
              : 'Belum terdeteksi'}
          </div>
        </div>
      </div>

      {/* Ringkasan Transaksi 1 Menit Terakhir + Arus Volume Beli vs Jual Nyata (Detektor Dump) */}
      <div className="rounded-lg bg-[#0C1017] border border-[#1B2230] p-3 space-y-2 text-xs">
        <div className="flex items-center justify-between">
          <span className="text-zinc-500">Kecepatan (1m)</span>
          <div className="flex items-center gap-2 font-mono num-tabular">
            <span className="text-zinc-100 font-semibold">
              {activity?.tradesLast1m ?? 0} trx
            </span>
            <span className="text-zinc-700">|</span>
            <span className="text-emerald-400">{activity?.buyTrades1m ?? 0}B</span>
            <span className="text-rose-400">{activity?.sellTrades1m ?? 0}J</span>
          </div>
        </div>

        {typeof activity?.buyVolumePct === 'number' &&
          typeof activity?.sellVolumePct === 'number' && (
            <div className="pt-2 border-t border-white/[0.05] space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-zinc-400 font-medium">
                  Arus Transaksi Live (Beli vs Jual)
                </span>
                <span
                  className={`font-mono font-bold ${
                    activity.flowBias === 'bearish'
                      ? 'text-rose-400'
                      : activity.flowBias === 'bullish'
                        ? 'text-emerald-400'
                        : 'text-zinc-300'
                  }`}
                >
                  {activity.buyVolumePct.toFixed(0)}% B / {activity.sellVolumePct.toFixed(0)}% J
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-rose-500/85 overflow-hidden flex">
                <div
                  className="h-full bg-emerald-500 transition-all duration-500"
                  style={{ width: `${activity.buyVolumePct}%` }}
                />
              </div>
              {activity.flowLabel && (
                <div
                  className={`text-[11px] font-semibold ${
                    activity.flowBias === 'bearish'
                      ? 'text-rose-300'
                      : activity.flowBias === 'bullish'
                        ? 'text-emerald-300'
                        : 'text-zinc-400'
                  }`}
                >
                  {activity.flowLabel}
                </div>
              )}
              {activity.orderDirectionVerdict && (
                <div
                  className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold border ${
                    activity.flowBias === 'bearish'
                      ? 'bg-rose-500/12 border-rose-500/35 text-rose-200'
                      : activity.flowBias === 'bullish'
                        ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-200'
                        : 'bg-white/[0.03] border-white/[0.08] text-zinc-300'
                  }`}
                >
                  {activity.orderDirectionVerdict}
                </div>
              )}
            </div>
          )}

        {/* Live Whale Order Tape (Transaksi Order Besar Nyata Indodax) */}
        {activity?.recentWhaleTrades && activity.recentWhaleTrades.length > 0 && (
          <div className="pt-2.5 border-t border-white/[0.06] space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-bold text-zinc-200">
                Transaksi Order Terbesar Live
              </span>
              {typeof activity.netInflowIdr === 'number' && (
                <span
                  className={`font-mono font-bold ${
                    activity.netInflowIdr >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  Net {activity.netInflowIdr >= 0 ? '+' : '-'}
                  {formatCompactIdr(Math.abs(activity.netInflowIdr))}
                </span>
              )}
            </div>

            <div className="space-y-1 max-h-40 overflow-y-auto pr-0.5">
              {activity.recentWhaleTrades.map((tr, idx) => {
                const isBuy = tr.side === 'buy';
                return (
                  <div
                    key={`${tr.time}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-md bg-[#111622] px-2 py-1 text-[11px] font-mono num-tabular"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold ${
                          isBuy
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-rose-500/20 text-rose-300'
                        }`}
                      >
                        {tr.isWhale ? (isBuy ? 'PAUS BELI' : 'PAUS JUAL') : isBuy ? 'BELI' : 'JUAL'}
                      </span>
                      <span className="text-zinc-200 truncate">
                        {formatIdrPrice(tr.price)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className={isBuy ? 'text-emerald-300 font-bold' : 'text-rose-300 font-bold'}>
                        {formatCompactIdr(tr.valueIdr)}
                      </span>
                      <span className="text-[10px] text-zinc-500">
                        {formatWibTime(tr.time)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
