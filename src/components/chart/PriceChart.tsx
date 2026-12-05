/**
 * Grafik Candlestick real-time menggunakan TradingView `lightweight-charts` (v4).
 * Menampilkan:
 * - Candlestick OHLCV dari Indodax
 * - Garis EMA 9 (biru langit) & EMA 21 (oranye) hasil perhitungan presisi f64 di Rust
 * - Tombol ganti timeframe scalping: 1m, 3m, 5m
 * - Penyesuaian presisi desimal otomatis (agar BTC Rp 850jt dan PEPE Rp 0,051327 sama-sama presisi)
 */

import React, { useEffect, useMemo, useRef } from 'react';
import {
  ColorType,
  CrosshairMode,
  LineStyle,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from 'lightweight-charts';
import type {
  CandlePoint,
  IndicatorPoint,
  TimeframeOption,
} from '../../types/market';
import { formatIdrPrice, getPricePrecision } from '../../utils/formatters';
import { InfoTooltip } from '../common/InfoTooltip';

interface PriceChartProps {
  pair: string;
  symbol: string;
  timeframe: TimeframeOption;
  onChangeTimeframe: (tf: TimeframeOption) => void;
  candles: CandlePoint[];
  ema9: IndicatorPoint[];
  ema21: IndicatorPoint[];
  lastPrice: number;
  isLoading: boolean;
}

const TIMEFRAMES: { value: TimeframeOption; label: string }[] = [
  { value: '1', label: '1m' },
  { value: '3', label: '3m' },
  { value: '5', label: '5m' },
];

export const PriceChart: React.FC<PriceChartProps> = ({
  pair,
  symbol,
  timeframe,
  onChangeTimeframe,
  candles,
  ema9,
  ema21,
  lastPrice,
  isLoading,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const ema9SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const ema21SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const lastFittedKeyRef = useRef<string>('');

  // Inisialisasi instance TradingView Lightweight Charts satu kali saat mount
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const chart = createChart(container, {
      layout: {
        background: { type: ColorType.Solid, color: '#121722' },
        textColor: '#94A3B8',
        fontFamily: 'JetBrains Mono, ui-monospace, monospace',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: '#1B2335', style: LineStyle.Dotted },
        horzLines: { color: '#1B2335', style: LineStyle.Dotted },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: '#475569',
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: '#1E293B',
        },
        horzLine: {
          color: '#475569',
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: '#1E293B',
        },
      },
      rightPriceScale: {
        borderColor: '#232C3F',
        scaleMargins: { top: 0.1, bottom: 0.12 },
      },
      timeScale: {
        borderColor: '#232C3F',
        timeVisible: true,
        secondsVisible: false,
      },
      localization: {
        locale: 'id-ID',
      },
      width: container.clientWidth,
      height: container.clientHeight || 360,
    });

    // 1. Seri Candlestick utama
    const candleSeries = chart.addCandlestickSeries({
      upColor: '#10B981',
      downColor: '#F43F5E',
      borderUpColor: '#10B981',
      borderDownColor: '#F43F5E',
      wickUpColor: '#10B981',
      wickDownColor: '#F43F5E',
    });

    // 2. Garis EMA 9 (Biru — sinyal pergerakan cepat)
    const ema9Series = chart.addLineSeries({
      color: '#38BDF8',
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: true,
    });

    // 3. Garis EMA 21 (Oranye — penunjuk tren menengah)
    const ema21Series = chart.addLineSeries({
      color: '#F59E0B',
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: true,
    });

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    ema9SeriesRef.current = ema9Series;
    ema21SeriesRef.current = ema21Series;

    // Pastikan grafik selalu responsif mengikuti ukuran layar
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          chart.applyOptions({ width, height });
        }
      }
    });
    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
      chart.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
      ema9SeriesRef.current = null;
      ema21SeriesRef.current = null;
    };
  }, []);

  // Perbarui data candlestick, EMA 9, EMA 21, dan presisi sumbu harga tiap polling masuk
  useEffect(() => {
    const candleSeries = candleSeriesRef.current;
    const ema9Series = ema9SeriesRef.current;
    const ema21Series = ema21SeriesRef.current;
    const chart = chartRef.current;
    if (!candleSeries || !ema9Series || !ema21Series || !chart) return;

    if (candles.length === 0) return;

    const samplePrice = lastPrice > 0 ? lastPrice : candles[candles.length - 1].close;
    const { precision, minMove } = getPricePrecision(samplePrice);
    const priceFormat = { type: 'price' as const, precision, minMove };

    candleSeries.applyOptions({ priceFormat });
    ema9Series.applyOptions({ priceFormat });
    ema21Series.applyOptions({ priceFormat });

    // Sesuaikan offset WIB (+7 jam = 25200 detik) agar sumbu waktu menampilkan jam Indonesia
    const WIB_OFFSET_SECS = 7 * 3600;

    candleSeries.setData(
      candles.map((c) => ({
        time: (c.time + WIB_OFFSET_SECS) as UTCTimestamp,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      }))
    );

    ema9Series.setData(
      ema9.map((pt) => ({
        time: (pt.time + WIB_OFFSET_SECS) as UTCTimestamp,
        value: pt.value,
      }))
    );

    ema21Series.setData(
      ema21.map((pt) => ({
        time: (pt.time + WIB_OFFSET_SECS) as UTCTimestamp,
        value: pt.value,
      }))
    );

    // Atur tampilan awal (fitContent) hanya saat ganti koin/timeframe agar zoom pengguna tidak terganggu saat polling
    const currentKey = `${pair}:${timeframe}`;
    if (lastFittedKeyRef.current !== currentKey) {
      chart.timeScale().fitContent();
      lastFittedKeyRef.current = currentKey;
    }
  }, [pair, timeframe, candles, ema9, ema21, lastPrice]);

  // Ringkasan nilai EMA terakhir dan sinyal crossover sederhana untuk pemula
  const emaSummary = useMemo(() => {
    const latestEma9 = ema9.length > 0 ? ema9[ema9.length - 1].value : null;
    const latestEma21 = ema21.length > 0 ? ema21[ema21.length - 1].value : null;
    const isBullishCross =
      latestEma9 !== null && latestEma21 !== null && latestEma9 > latestEma21;
    return { latestEma9, latestEma21, isBullishCross };
  }, [ema9, ema21]);

  return (
    <section className="rounded-xl border border-[#232C3F] bg-[#121722] flex flex-col">
      {/* Baris Kontrol Grafik: Judul, Legenda EMA 9 & 21, dan Tombol Timeframe */}
      <div className="px-3 sm:px-4 py-2.5 border-b border-[#232C3F] flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
          <span className="text-sm font-semibold text-white">{symbol}</span>

          {/* Legenda EMA 9 & EMA 21 + Tooltip Edukasi */}
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 text-xs font-mono num-tabular">
            <span className="inline-flex items-center gap-1.5 text-sky-400">
              <span className="w-2.5 h-0.5 bg-sky-400 rounded-full" />
              EMA 9:{' '}
              <strong className="text-slate-200">
                {emaSummary.latestEma9 !== null
                  ? formatIdrPrice(emaSummary.latestEma9, false)
                  : '-'}
              </strong>
            </span>
            <span className="inline-flex items-center gap-1.5 text-amber-400">
              <span className="w-2.5 h-0.5 bg-amber-400 rounded-full" />
              EMA 21:{' '}
              <strong className="text-slate-200">
                {emaSummary.latestEma21 !== null
                  ? formatIdrPrice(emaSummary.latestEma21, false)
                  : '-'}
              </strong>
            </span>
            <InfoTooltip
              title="EMA 9 & EMA 21"
              description="Garis rata-rata harga untuk melihat arah tren cepat. Jika EMA 9 (biru) berada di atas EMA 21 (oranye), artinya tren jangka pendek cenderung naik."
              align="left"
            />
          </div>

          {emaSummary.latestEma9 !== null && emaSummary.latestEma21 !== null && (
            <span
              className={`hidden md:inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium ${
                emaSummary.isBullishCross
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                  : 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
              }`}
            >
              {emaSummary.isBullishCross
                ? 'Tren Pendek: Naik (EMA 9 > 21)'
                : 'Tren Pendek: Turun (EMA 9 < 21)'}
            </span>
          )}
        </div>

        {/* Pemilih Timeframe 1m / 3m / 5m */}
        <div className="inline-flex items-center gap-1 bg-[#0B0E14] p-1 rounded-lg border border-[#232C3F]">
          <span className="text-[11px] text-slate-400 px-1.5 hidden sm:inline">
            Timeframe:
          </span>
          {TIMEFRAMES.map((tf) => {
            const active = timeframe === tf.value;
            return (
              <button
                key={tf.value}
                type="button"
                onClick={() => onChangeTimeframe(tf.value)}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold font-mono transition-colors ${
                  active
                    ? 'bg-sky-500 text-slate-950 shadow-sm'
                    : 'text-slate-300 hover:text-white hover:bg-[#181F2E]'
                }`}
              >
                {tf.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Kanvas Grafik TradingView Lightweight Charts */}
      <div className="relative w-full h-[290px] sm:h-[360px] lg:h-[390px] overflow-hidden rounded-b-xl">
        <div ref={containerRef} className="w-full h-full" />

        {isLoading && candles.length === 0 && (
          <div className="absolute inset-0 bg-[#121722]/80 backdrop-blur-sm flex flex-col items-center justify-center gap-2 text-slate-300 text-sm">
            <div className="w-6 h-6 border-2 border-sky-400 border-t-transparent rounded-full animate-spin" />
            <span>Menarik data candlestick live dari Indodax...</span>
          </div>
        )}
      </div>
    </section>
  );
};
