/**
 * Grafik Candlestick real-time menggunakan TradingView `lightweight-charts` (v4).
 * Desain terminal modern bersih dengan EMA 9 (biru), EMA 21 (oranye), timeframe 1m/3m/5m,
 * dan fallback rapi bila koin sangat sepi belum memiliki candle terbaru.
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
  ema50?: IndicatorPoint[];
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
  ema50 = [],
  lastPrice,
  isLoading,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const ema9SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const ema21SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const ema50SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const lastFittedKeyRef = useRef<string>('');

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const chart = createChart(container, {
      layout: {
        background: { type: ColorType.Solid, color: '#12161F' },
        textColor: '#71717A',
        fontFamily: 'JetBrains Mono, ui-monospace, monospace',
        fontSize: 11,
        // Sembunyikan watermark logo TradingView agar jelas bahwa 100% data bersumber dari Indodax
        attributionLogo: false,
      },
      grid: {
        vertLines: { color: '#1A202D', style: LineStyle.Solid },
        horzLines: { color: '#1A202D', style: LineStyle.Solid },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: '#3F4A5F',
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: '#1E2534',
        },
        horzLine: {
          color: '#3F4A5F',
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: '#1E2534',
        },
      },
      rightPriceScale: {
        borderColor: '#1E2430',
        scaleMargins: { top: 0.1, bottom: 0.12 },
      },
      timeScale: {
        borderColor: '#1E2430',
        timeVisible: true,
        secondsVisible: false,
      },
      localization: {
        locale: 'id-ID',
      },
      // Memungkinkan scroll vertikal halaman di iOS & Android tanpa terperangkap di area chart
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: false,
      },
      handleScale: {
        axisPressedMouseMove: true,
        mouseWheel: true,
        pinch: true,
      },
      width: container.clientWidth,
      height: container.clientHeight || 380,
    });

    const candleSeries = chart.addCandlestickSeries({
      upColor: '#10B981',
      downColor: '#F43F5E',
      borderUpColor: '#10B981',
      borderDownColor: '#F43F5E',
      wickUpColor: '#10B981',
      wickDownColor: '#F43F5E',
    });

    const ema9Series = chart.addLineSeries({
      color: '#38BDF8',
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: true,
    });

    const ema21Series = chart.addLineSeries({
      color: '#F59E0B',
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: true,
    });

    const ema50Series = chart.addLineSeries({
      color: '#A855F7',
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: true,
    });

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    ema9SeriesRef.current = ema9Series;
    ema21SeriesRef.current = ema21Series;
    ema50SeriesRef.current = ema50Series;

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
      ema50SeriesRef.current = null;
    };
  }, []);

  useEffect(() => {
    const candleSeries = candleSeriesRef.current;
    const ema9Series = ema9SeriesRef.current;
    const ema21Series = ema21SeriesRef.current;
    const ema50Series = ema50SeriesRef.current;
    const chart = chartRef.current;
    if (!candleSeries || !ema9Series || !ema21Series || !ema50Series || !chart) return;

    if (candles.length === 0) {
      candleSeries.setData([]);
      ema9Series.setData([]);
      ema21Series.setData([]);
      ema50Series.setData([]);
      return;
    }

    const samplePrice = lastPrice > 0 ? lastPrice : candles[candles.length - 1].close;
    const { precision, minMove } = getPricePrecision(samplePrice);
    const priceFormat = { type: 'price' as const, precision, minMove };

    candleSeries.applyOptions({ priceFormat });
    ema9Series.applyOptions({ priceFormat });
    ema21Series.applyOptions({ priceFormat });
    ema50Series.applyOptions({ priceFormat });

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

    ema50Series.setData(
      ema50.map((pt) => ({
        time: (pt.time + WIB_OFFSET_SECS) as UTCTimestamp,
        value: pt.value,
      }))
    );

    const currentKey = `${pair}:${timeframe}`;
    if (lastFittedKeyRef.current !== currentKey) {
      chart.timeScale().fitContent();
      lastFittedKeyRef.current = currentKey;
    }
  }, [pair, timeframe, candles, ema9, ema21, ema50, lastPrice]);

  const emaSummary = useMemo(() => {
    const latestEma9 = ema9.length > 0 ? ema9[ema9.length - 1].value : null;
    const latestEma21 = ema21.length > 0 ? ema21[ema21.length - 1].value : null;
    const latestEma50 = ema50.length > 0 ? ema50[ema50.length - 1].value : null;
    return { latestEma9, latestEma21, latestEma50 };
  }, [ema9, ema21, ema50]);

  return (
    <section className="rounded-2xl border border-white/[0.06] bg-[#12161F] flex flex-col">
      {/* Toolbar Grafik Minimalis */}
      <div className="px-4 sm:px-5 py-3 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm font-semibold text-white tracking-tight">
            {symbol}
          </span>

          <div className="flex flex-wrap items-center gap-3 text-xs font-mono num-tabular">
            <span className="inline-flex items-center gap-1.5 text-sky-400">
              <span className="w-2 h-0.5 bg-sky-400 rounded-full" />
              EMA 9{' '}
              <span className="text-zinc-300">
                {emaSummary.latestEma9 !== null
                  ? formatIdrPrice(emaSummary.latestEma9, false)
                  : '-'}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-amber-400">
              <span className="w-2 h-0.5 bg-amber-400 rounded-full" />
              EMA 21{' '}
              <span className="text-zinc-300">
                {emaSummary.latestEma21 !== null
                  ? formatIdrPrice(emaSummary.latestEma21, false)
                  : '-'}
              </span>
            </span>
            <span className="hidden sm:inline-flex items-center gap-1.5 text-purple-400">
              <span className="w-2 h-0.5 bg-purple-400 rounded-full" />
              EMA 50{' '}
              <span className="text-zinc-300">
                {emaSummary.latestEma50 !== null
                  ? formatIdrPrice(emaSummary.latestEma50, false)
                  : '-'}
              </span>
            </span>
            <InfoTooltip
              title="EMA 9 & EMA 21"
              description="Garis rata-rata harga untuk melihat arah tren cepat. Jika EMA 9 (biru) berada di atas EMA 21 (oranye), artinya tren jangka pendek cenderung naik."
              align="left"
            />
          </div>
        </div>

        {/* Segmented Control Timeframe */}
        <div className="inline-flex items-center gap-0.5 bg-[#0A0D13] p-0.5 rounded-lg border border-[#1E2430]">
          {TIMEFRAMES.map((tf) => {
            const active = timeframe === tf.value;
            return (
              <button
                key={tf.value}
                type="button"
                onClick={() => onChangeTimeframe(tf.value)}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold font-mono transition-colors ${
                  active
                    ? 'bg-zinc-100 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {tf.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Kanvas Candlestick */}
      <div className="relative w-full h-[320px] sm:h-[390px] lg:h-[430px] overflow-hidden rounded-b-2xl">
        <div ref={containerRef} className="w-full h-full" />

        {isLoading && candles.length === 0 && (
          <div className="absolute inset-0 bg-[#10141C]/85 flex flex-col items-center justify-center gap-2 text-zinc-400 text-xs">
            <div className="w-5 h-5 border-2 border-zinc-400 border-t-transparent rounded-full animate-spin" />
            <span>Memuat data candlestick...</span>
          </div>
        )}

        {!isLoading && candles.length === 0 && (
          <div className="absolute inset-0 bg-[#10141C]/90 flex flex-col items-center justify-center gap-1 text-center px-6">
            <div className="text-sm font-medium text-zinc-200">
              Belum ada candle pada timeframe {timeframe}m
            </div>
            <p className="text-xs text-zinc-500 max-w-sm">
              Koin ini sedang jarang ditransaksikan pada interval {timeframe} menit. Coba
              pindah ke timeframe 5m atau pilih koin bervolume lebih tinggi.
            </p>
          </div>
        )}
      </div>
    </section>
  );
};
