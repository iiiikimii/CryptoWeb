/**
 * Grafik Candlestick real-time (100% data Indodax) dengan **RSI(14) terintegrasi langsung
 * di dalam chart** (sub-pane bawah sejajar persis dengan setiap candle) + keterangan lengkap:
 * - Candle Hijau (Naik) & Merah (Turun)
 * - Garis Biru Penuh: EMA 9 (Tren Cepat)
 * - Garis Oranye Penuh: EMA 21 (Tren Menengah)
 * - Garis Ungu Putus-Putus: EMA 50 (Tren Utama)
 * - Garis Pink/Magenta (Bagian Bawah Chart): RSI (14) skala 0–100 + batas 70 (Merah) & 30 (Hijau)
 * - Garis Putus-Putus TP (Hijau) & SL (Merah) yang bisa diaktifkan/matikan
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ColorType,
  CrosshairMode,
  LineStyle,
  createChart,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type UTCTimestamp,
} from 'lightweight-charts';
import type {
  CandlePoint,
  IndicatorPoint,
  TimeframeOption,
  TradePlan,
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
  rsiSeries?: IndicatorPoint[];
  rsiValue?: number | null;
  lastPrice: number;
  tradePlan?: TradePlan;
  isLoading: boolean;
}

const TIMEFRAMES: { value: TimeframeOption; label: string }[] = [
  { value: '1', label: '1m' },
  { value: '3', label: '3m' },
  { value: '5', label: '5m' },
  { value: '15', label: '15m' },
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
  rsiSeries = [],
  rsiValue = null,
  lastPrice,
  tradePlan,
  isLoading,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const ema9SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const ema21SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const ema50SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const rsiLineSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const tpLineRef = useRef<IPriceLine | null>(null);
  const slLineRef = useRef<IPriceLine | null>(null);
  const lastFittedKeyRef = useRef<string>('');

  const [showEma9, setShowEma9] = useState(true);
  const [showEma21, setShowEma21] = useState(true);
  const [showEma50, setShowEma50] = useState(true);
  const [showRsi, setShowRsi] = useState(true);
  const [showTpSl, setShowTpSl] = useState(true);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const chart = createChart(container, {
      layout: {
        background: { type: ColorType.Solid, color: '#12161F' },
        textColor: '#94A3B8',
        fontFamily: 'JetBrains Mono, ui-monospace, monospace',
        fontSize: 11,
        attributionLogo: false,
      },
      grid: {
        vertLines: { color: '#1A202D', style: LineStyle.Solid },
        horzLines: { color: '#1A202D', style: LineStyle.Solid },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: '#475569',
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: '#1E2534',
        },
        horzLine: {
          color: '#475569',
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: '#1E2534',
        },
      },
      rightPriceScale: {
        borderColor: '#1E2430',
        minimumWidth: 84,
        scaleMargins: { top: 0.06, bottom: 0.28 },
      },
      timeScale: {
        borderColor: '#1E2430',
        timeVisible: true,
        secondsVisible: false,
      },
      localization: {
        locale: 'id-ID',
      },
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
      height: container.clientHeight || 460,
    });

    // 1. Seri Candlestick utama (bagian atas chart 72%)
    const candleSeries = chart.addCandlestickSeries({
      upColor: '#10B981',
      downColor: '#F43F5E',
      borderUpColor: '#10B981',
      borderDownColor: '#F43F5E',
      wickUpColor: '#10B981',
      wickDownColor: '#F43F5E',
    });

    // 2. Garis EMA 9 (Biru Langit)
    const ema9Series = chart.addLineSeries({
      color: '#38BDF8',
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: true,
    });

    // 3. Garis EMA 21 (Oranye)
    const ema21Series = chart.addLineSeries({
      color: '#F59E0B',
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: true,
    });

    // 4. Garis EMA 50 (Ungu putus-putus)
    const ema50Series = chart.addLineSeries({
      color: '#A855F7',
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: true,
    });

    // 5. Garis RSI(14) terintegrasi di bagian bawah chart (Pink/Magenta, skala terkunci 0–100)
    const rsiLineSeries = chart.addLineSeries({
      priceScaleId: 'rsi',
      color: '#EC4899',
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: true,
      priceFormat: { type: 'price', precision: 1, minMove: 0.1 },
      autoscaleInfoProvider: () => ({
        priceRange: { minValue: 0, maxValue: 100 },
      }),
    });

    chart.priceScale('rsi').applyOptions({
      scaleMargins: { top: 0.78, bottom: 0.02 },
      borderVisible: false,
      visible: false,
    });

    // Garis batas Overbought (70 - Merah) & Oversold (30 - Hijau) di dalam sub-pane RSI
    rsiLineSeries.createPriceLine({
      price: 70,
      color: 'rgba(244, 63, 94, 0.55)',
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      axisLabelVisible: false,
      title: 'RSI 70 (Overbought)',
    });
    rsiLineSeries.createPriceLine({
      price: 30,
      color: 'rgba(16, 185, 129, 0.55)',
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      axisLabelVisible: false,
      title: 'RSI 30 (Oversold)',
    });

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    ema9SeriesRef.current = ema9Series;
    ema21SeriesRef.current = ema21Series;
    ema50SeriesRef.current = ema50Series;
    rsiLineSeriesRef.current = rsiLineSeries;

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
      rsiLineSeriesRef.current = null;
      tpLineRef.current = null;
      slLineRef.current = null;
    };
  }, []);

  // Sinkronkan candlestick, EMA 9/21/50, dan RSI(14) di dalam chart
  useEffect(() => {
    const candleSeries = candleSeriesRef.current;
    const ema9Series = ema9SeriesRef.current;
    const ema21Series = ema21SeriesRef.current;
    const ema50Series = ema50SeriesRef.current;
    const rsiLineSeries = rsiLineSeriesRef.current;
    const chart = chartRef.current;
    if (
      !candleSeries ||
      !ema9Series ||
      !ema21Series ||
      !ema50Series ||
      !rsiLineSeries ||
      !chart
    ) {
      return;
    }

    // Sesuaikan ruang margin bawah candlestick otomatis saat RSI diaktifkan/dimatikan
    chart.priceScale('right').applyOptions({
      scaleMargins: showRsi ? { top: 0.06, bottom: 0.28 } : { top: 0.08, bottom: 0.1 },
    });

    if (candles.length === 0) {
      candleSeries.setData([]);
      ema9Series.setData([]);
      ema21Series.setData([]);
      ema50Series.setData([]);
      rsiLineSeries.setData([]);
      return;
    }

    const samplePrice = lastPrice > 0 ? lastPrice : candles[candles.length - 1].close;
    const { precision, minMove } = getPricePrecision(samplePrice);
    const priceFormat = { type: 'price' as const, precision, minMove };

    candleSeries.applyOptions({ priceFormat });
    ema9Series.applyOptions({ priceFormat, visible: showEma9 });
    ema21Series.applyOptions({ priceFormat, visible: showEma21 });
    ema50Series.applyOptions({ priceFormat, visible: showEma50 });
    rsiLineSeries.applyOptions({ visible: showRsi });

    const WIB_OFFSET_SECS = 7 * 3600;

    // Sanitasi data seri sebelum dikirim ke lightweight-charts agar bebas NaN/Infinity & selalu terurut naik
    const safeCandles = candles
      .filter(
        (c) =>
          Number.isFinite(c.time) &&
          c.time > 0 &&
          Number.isFinite(c.open) &&
          c.open > 0 &&
          Number.isFinite(c.high) &&
          c.high > 0 &&
          Number.isFinite(c.low) &&
          c.low > 0 &&
          Number.isFinite(c.close) &&
          c.close > 0
      )
      .sort((a, b) => a.time - b.time)
      .filter((c, idx, arr) => idx === 0 || c.time > arr[idx - 1].time);

    const sanitizeLinePoints = (points: IndicatorPoint[]) =>
      points
        .filter((pt) => Number.isFinite(pt.time) && pt.time > 0 && Number.isFinite(pt.value))
        .sort((a, b) => a.time - b.time)
        .filter((pt, idx, arr) => idx === 0 || pt.time > arr[idx - 1].time)
        .map((pt) => ({
          time: (pt.time + WIB_OFFSET_SECS) as UTCTimestamp,
          value: pt.value,
        }));

    candleSeries.setData(
      safeCandles.map((c) => ({
        time: (c.time + WIB_OFFSET_SECS) as UTCTimestamp,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      }))
    );

    ema9Series.setData(sanitizeLinePoints(ema9));
    ema21Series.setData(sanitizeLinePoints(ema21));
    ema50Series.setData(sanitizeLinePoints(ema50));
    rsiLineSeries.setData(sanitizeLinePoints(rsiSeries));

    const currentKey = `${pair}:${timeframe}`;
    if (lastFittedKeyRef.current !== currentKey) {
      chart.timeScale().fitContent();
      lastFittedKeyRef.current = currentKey;
    }
  }, [
    pair,
    timeframe,
    candles,
    ema9,
    ema21,
    ema50,
    rsiSeries,
    lastPrice,
    showEma9,
    showEma21,
    showEma50,
    showRsi,
  ]);

  // Sinkronkan garis bantu horizontal Target TP (Hijau) & Stop Loss SL (Merah)
  useEffect(() => {
    const candleSeries = candleSeriesRef.current;
    if (!candleSeries) return;

    if (tpLineRef.current) {
      candleSeries.removePriceLine(tpLineRef.current);
      tpLineRef.current = null;
    }
    if (slLineRef.current) {
      candleSeries.removePriceLine(slLineRef.current);
      slLineRef.current = null;
    }

    if (showTpSl && tradePlan && tradePlan.takeProfitPrice > 0 && tradePlan.stopLossPrice > 0) {
      tpLineRef.current = candleSeries.createPriceLine({
        price: tradePlan.takeProfitPrice,
        color: '#10B981',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: `TP +${tradePlan.takeProfitPct.toFixed(1)}%`,
      });
      slLineRef.current = candleSeries.createPriceLine({
        price: tradePlan.stopLossPrice,
        color: '#F43F5E',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: `SL -${tradePlan.stopLossPct.toFixed(1)}%`,
      });
    }
  }, [showTpSl, tradePlan]);

  const emaSummary = useMemo(() => {
    const latestEma9 = ema9.length > 0 ? ema9[ema9.length - 1].value : null;
    const latestEma21 = ema21.length > 0 ? ema21[ema21.length - 1].value : null;
    const latestEma50 = ema50.length > 0 ? ema50[ema50.length - 1].value : null;
    const trendHint =
      latestEma9 !== null && latestEma21 !== null && latestEma50 !== null
        ? latestEma9 > latestEma21 && latestEma21 > latestEma50
          ? { text: 'Tren Naik Kuat (Biru > Oranye > Ungu)', cls: 'text-emerald-400' }
          : latestEma9 < latestEma21 && latestEma21 < latestEma50
            ? { text: 'Tren Turun Kuat (Biru < Oranye < Ungu)', cls: 'text-rose-400' }
            : { text: 'Tren Transisi / Sideways', cls: 'text-amber-300' }
        : null;
    return { latestEma9, latestEma21, latestEma50, trendHint };
  }, [ema9, ema21, ema50]);

  return (
    <section className="rounded-2xl border border-white/[0.06] bg-[#12161F] flex flex-col">
      {/* Toolbar Grafik Atas */}
      <div className="px-4 sm:px-5 py-3 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
          <span className="text-sm font-bold text-white tracking-tight">
            {symbol}
          </span>

          <div className="flex flex-wrap items-center gap-2.5 text-xs font-mono num-tabular">
            <span className="inline-flex items-center gap-1.5 text-sky-400">
              <span className="w-3 h-0.5 bg-sky-400 rounded-full" />
              EMA 9:{' '}
              <span className="text-zinc-200">
                {emaSummary.latestEma9 !== null
                  ? formatIdrPrice(emaSummary.latestEma9, false)
                  : '-'}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-amber-400">
              <span className="w-3 h-0.5 bg-amber-400 rounded-full" />
              EMA 21:{' '}
              <span className="text-zinc-200">
                {emaSummary.latestEma21 !== null
                  ? formatIdrPrice(emaSummary.latestEma21, false)
                  : '-'}
              </span>
            </span>
            <span className="hidden sm:inline-flex items-center gap-1.5 text-purple-400">
              <span className="w-3 border-t-2 border-dashed border-purple-400" />
              EMA 50:{' '}
              <span className="text-zinc-200">
                {emaSummary.latestEma50 !== null
                  ? formatIdrPrice(emaSummary.latestEma50, false)
                  : '-'}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-pink-400">
              <span className="w-3 h-0.5 bg-pink-500 rounded-full" />
              RSI 14:{' '}
              <span className="text-zinc-200">
                {rsiValue !== null ? rsiValue.toFixed(1) : '-'}
              </span>
            </span>
            <InfoTooltip
              title="Cara Membaca EMA & RSI di Chart"
              description="Bagian atas adalah Candlestick + 3 garis EMA (Biru, Oranye, Ungu). Bagian bawah chart adalah garis Pink RSI(14) sejajar setiap candle — di bawah 30 berarti murah (Oversold), di atas 70 berarti mahal (Overbought)."
              align="left"
            />
          </div>
        </div>

        {/* Pemilih Timeframe */}
        <div className="inline-flex items-center gap-0.5 bg-[#0A0D13] p-0.5 rounded-lg border border-white/[0.08]">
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

      {/* Kanvas Candlestick + Sub-Pane RSI(14) Terintegrasi */}
      <div className="relative w-full h-[390px] sm:h-[450px] lg:h-[500px] overflow-hidden">
        <div ref={containerRef} className="w-full h-full" />

        {/* Garis Pemisah Visual & Label Area RSI(14) di Dalam Chart */}
        {showRsi && candles.length > 0 && (
          <div
            className="pointer-events-none absolute inset-x-0 border-t border-white/[0.07] px-3 pt-1 flex items-center justify-between text-[10px] font-mono"
            style={{ top: '75%' }}
          >
            <span className="inline-flex items-center gap-1.5 bg-[#12161F]/90 px-2 py-0.5 rounded text-pink-400 font-semibold">
              <span className="w-2.5 h-0.5 bg-pink-500 rounded-full" />
              RSI (14): {rsiValue !== null ? rsiValue.toFixed(1) : '--'}
            </span>
            <span className="bg-[#12161F]/80 px-1.5 py-0.5 rounded text-zinc-500 mr-20 hidden sm:inline">
              Merah 70 (Mahal) · Hijau 30 (Murah)
            </span>
          </div>
        )}

        {isLoading && candles.length === 0 && (
          <div className="absolute inset-0 bg-[#12161F]/85 flex flex-col items-center justify-center gap-2 text-zinc-400 text-xs">
            <div className="w-5 h-5 border-2 border-zinc-400 border-t-transparent rounded-full animate-spin" />
            <span>Memuat data candlestick Indodax...</span>
          </div>
        )}

        {!isLoading && candles.length === 0 && (
          <div className="absolute inset-0 bg-[#12161F]/90 flex flex-col items-center justify-center gap-1 text-center px-6">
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

      {/* Keterangan Lengkap Semua Garis pada Chart (Klik untuk Tampil/Sembunyi) */}
      <div className="px-4 sm:px-5 py-3 border-t border-white/[0.06] bg-[#0E121A] rounded-b-2xl space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
            Keterangan Garis pada Chart (Klik untuk Tampil/Sembunyi)
          </span>
          {emaSummary.trendHint && (
            <span className={`text-[11px] font-semibold ${emaSummary.trendHint.cls}`}>
              {emaSummary.trendHint.text}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2 text-[11px]">
          {/* Garis EMA 9 */}
          <button
            type="button"
            onClick={() => setShowEma9((v) => !v)}
            className={`text-left rounded-lg border px-2.5 py-2 flex items-start gap-2 transition-colors ${
              showEma9
                ? 'bg-[#131823] border-sky-500/30 text-zinc-200'
                : 'bg-[#0B0E14] border-white/[0.05] text-zinc-500 opacity-60'
            }`}
          >
            <span className="w-4 h-0.5 bg-sky-400 rounded-full mt-2 shrink-0" />
            <div>
              <div className="font-semibold text-sky-400">Garis Biru — EMA 9 (Tren Cepat)</div>
              <div className="text-[10px] text-zinc-400">
                Rata-rata 9 candle terakhir, paling cepat bereaksi terhadap harga.
              </div>
            </div>
          </button>

          {/* Garis EMA 21 */}
          <button
            type="button"
            onClick={() => setShowEma21((v) => !v)}
            className={`text-left rounded-lg border px-2.5 py-2 flex items-start gap-2 transition-colors ${
              showEma21
                ? 'bg-[#131823] border-amber-500/30 text-zinc-200'
                : 'bg-[#0B0E14] border-white/[0.05] text-zinc-500 opacity-60'
            }`}
          >
            <span className="w-4 h-0.5 bg-amber-400 rounded-full mt-2 shrink-0" />
            <div>
              <div className="font-semibold text-amber-400">Garis Oranye — EMA 21 (Menengah)</div>
              <div className="text-[10px] text-zinc-400">
                Jika Biru memotong ke atas Oranye = tanda awal momentum naik.
              </div>
            </div>
          </button>

          {/* Garis EMA 50 */}
          <button
            type="button"
            onClick={() => setShowEma50((v) => !v)}
            className={`text-left rounded-lg border px-2.5 py-2 flex items-start gap-2 transition-colors ${
              showEma50
                ? 'bg-[#131823] border-purple-500/30 text-zinc-200'
                : 'bg-[#0B0E14] border-white/[0.05] text-zinc-500 opacity-60'
            }`}
          >
            <span className="w-4 border-t-2 border-dashed border-purple-400 mt-2 shrink-0" />
            <div>
              <div className="font-semibold text-purple-400">
                Garis Ungu Putus² — EMA 50 (Utama)
              </div>
              <div className="text-[10px] text-zinc-400">
                Arah tren besar. Harga di atas Ungu = dominasi tren naik.
              </div>
            </div>
          </button>

          {/* Garis RSI (14) di Bawah Chart */}
          <button
            type="button"
            onClick={() => setShowRsi((v) => !v)}
            className={`text-left rounded-lg border px-2.5 py-2 flex items-start gap-2 transition-colors ${
              showRsi
                ? 'bg-[#131823] border-pink-500/35 text-zinc-200'
                : 'bg-[#0B0E14] border-white/[0.05] text-zinc-500 opacity-60'
            }`}
          >
            <span className="w-4 h-0.5 bg-pink-500 rounded-full mt-2 shrink-0" />
            <div>
              <div className="font-semibold text-pink-400">
                Garis Pink (Bawah) — RSI (14)
              </div>
              <div className="text-[10px] text-zinc-400">
                Sejajar candle: di bawah garis hijau (30) = Murah/Oversold; di atas merah (70) = Mahal/Overbought.
              </div>
            </div>
          </button>

          {/* Garis Target TP & SL */}
          <button
            type="button"
            onClick={() => setShowTpSl((v) => !v)}
            className={`text-left rounded-lg border px-2.5 py-2 flex items-start gap-2 transition-colors ${
              showTpSl
                ? 'bg-[#131823] border-emerald-500/25 text-zinc-200'
                : 'bg-[#0B0E14] border-white/[0.05] text-zinc-500 opacity-60'
            }`}
          >
            <div className="flex flex-col gap-1 mt-1.5 shrink-0">
              <span className="w-4 border-t border-dashed border-emerald-400" />
              <span className="w-4 border-t border-dashed border-rose-400" />
            </div>
            <div>
              <div className="font-semibold text-zinc-200">
                Garis <span className="text-emerald-400">TP</span> &amp;{' '}
                <span className="text-rose-400">SL</span> Putus-Putus
              </div>
              <div className="text-[10px] text-zinc-400">
                Batas atas Target Profit (Hijau) &amp; batas bawah Cut Loss (Merah) real-time.
              </div>
            </div>
          </button>

          {/* Candle & Garis Harga Live */}
          <div className="rounded-lg border border-white/[0.05] bg-[#131823]/70 px-2.5 py-2 flex items-start gap-2">
            <div className="flex items-center gap-0.5 mt-1 shrink-0">
              <span className="w-1.5 h-3.5 rounded-sm bg-emerald-500" />
              <span className="w-1.5 h-3.5 rounded-sm bg-rose-500" />
            </div>
            <div>
              <div className="font-semibold text-zinc-200">
                Candle <span className="text-emerald-400">Hijau</span>/
                <span className="text-rose-400">Merah</span> &amp; Harga Live
              </div>
              <div className="text-[10px] text-zinc-400">
                Hijau = naik, Merah = turun, garis putus mendatar ke angka kanan = harga live saat ini.
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
