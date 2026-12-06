//! Mesin Proyeksi Multi-Timeframe Mendalam (Menit · Jam · Esok Hari H+1)
//! 100% menggunakan data resmi real-time dari `https://indodax.com`:
//! - `/api/summaries` (menyaring 430+ koin IDR berdasarkan likuiditas & spread ketat)
//! - `/tradingview/history_v2` timeframe `15` (15 Menit) dan `60` (1 Jam, 240 candle = 10 hari)
//! - Agregasi akurat candlestick `4 Jam (4H)` langsung dari data OHLCV 1 Jam resmi Indodax
//! - Penyelarasan dengan tren pemimpin pasar `BTC/IDR` (1H & 4H) + Breadth pasar IDR Indodax
//! - Estimasi waktu nyata (`Menit`, `Jam`, `Esok Hari 12–24 Jam`) dihitung matematis dari ATR riil Indodax

use crate::indicators::{
    calculate_atr, calculate_bollinger_bands, calculate_ema, calculate_macd, calculate_rsi_wilder,
    calculate_volume_analysis, detect_candle_pattern,
};
use crate::indodax_client::{ClientError, IndodaxClient};
use crate::models::{
    parse_value_to_f64, CandlePoint, ForecastCoin, ForecastResponse, IndodaxSummariesRaw,
    MarketHealthSummary, TimeframeSignal,
};
use crate::news::compute_indodax_green_pct;
use std::sync::{Mutex, OnceLock};

const INDODAX_ROUND_TRIP_FEE_PCT: f64 = 0.51;

const EXCLUDED_STABLE_BASES: &[&str] = &[
    "usdt", "usdc", "idrt", "dai", "busd", "fdusd", "pyusd", "usde", "tusd", "usdd", "usdp",
    "rlusd", "eur", "eurs", "xaut", "paxg", "gusd",
];

/// Cache memori 55 detik untuk hasil pemindaian multi-timeframe agar respons instan & aman dari rate-limit.
static FORECAST_CACHE: OnceLock<Mutex<Option<(i64, ForecastResponse)>>> = OnceLock::new();

#[derive(Debug, Clone)]
struct PreCandidate {
    pair: String,
    symbol: String,
    base_asset: String,
    name: String,
    last_price: f64,
    high_24h: f64,
    low_24h: f64,
    volume_24h_idr: f64,
    spread_pct: f64,
    change_24h_percent: f64,
    pre_score: f64,
}

#[inline]
fn round2(v: f64) -> f64 {
    if !v.is_finite() {
        return 0.0;
    }
    (v * 100.0).round() / 100.0
}

#[inline]
fn safe_clamp(val: f64, min_v: f64, max_v: f64) -> f64 {
    let lo = if min_v.is_finite() { min_v } else { 0.0 };
    let hi = if max_v.is_finite() { max_v.max(lo) } else { lo };
    if !val.is_finite() {
        return lo;
    }
    val.max(lo).min(hi)
}

fn format_idr_inline(price: f64) -> String {
    if !price.is_finite() || price <= 0.0 {
        return "Rp 0".to_string();
    }
    if price < 1.0 {
        format!("Rp {:.6}", price)
    } else if price < 100.0 {
        format!("Rp {:.2}", price)
    } else {
        format!("Rp {:.0}", price)
    }
}

/// Menggabungkan candlestick 1 Jam resmi Indodax menjadi candlestick 4 Jam (4H) yang presisi
/// berdasarkan bucket waktu UTC 14.400 detik (4 jam).
fn aggregate_to_4h(candles_1h: &[CandlePoint]) -> Vec<CandlePoint> {
    if candles_1h.is_empty() {
        return Vec::new();
    }
    const FOUR_HOURS_SECS: i64 = 4 * 3600;
    let mut out: Vec<CandlePoint> = Vec::with_capacity(candles_1h.len() / 4 + 1);

    for c in candles_1h {
        let bucket = (c.time / FOUR_HOURS_SECS) * FOUR_HOURS_SECS;
        if let Some(last) = out.last_mut() {
            if last.time == bucket {
                if c.high > last.high {
                    last.high = c.high;
                }
                if c.low < last.low {
                    last.low = c.low;
                }
                last.close = c.close;
                last.volume += c.volume.max(0.0);
                continue;
            }
        }
        out.push(CandlePoint {
            time: bucket,
            open: c.open,
            high: c.high,
            low: c.low,
            close: c.close,
            volume: c.volume.max(0.0),
        });
    }
    out
}

/// Menyaring 430+ pasar IDR Indodax untuk memilih 7 kandidat paling likuid, spread tipis,
/// dan tidak berada di pucuk ekstrem agar dianalisis mendalam dengan candlestick 15m + 1H + 4H.
fn select_top_candidates(summaries: &IndodaxSummariesRaw) -> (usize, Vec<PreCandidate>) {
    let mut scanned_pairs = 0usize;
    let mut pool: Vec<PreCandidate> = Vec::new();

    for (ticker_key, ticker) in &summaries.tickers {
        let Some(base) = ticker_key.strip_suffix("_idr") else {
            continue;
        };
        if ticker.last <= 0.0 || !ticker.last.is_finite() {
            continue;
        }
        scanned_pairs += 1;

        if EXCLUDED_STABLE_BASES.contains(&base) {
            continue;
        }

        // Filter ketat anti-rugi: hanya koin likuid (>= Rp 750 Juta/24j) & spread <= 0,70%
        if ticker.vol_idr < 750_000_000.0 || !ticker.vol_idr.is_finite() {
            continue;
        }

        let spread_pct = if ticker.buy > 0.0 && ticker.sell > ticker.buy {
            round2(((ticker.sell - ticker.buy) / ticker.last) * 100.0)
        } else {
            0.0
        };
        if spread_pct > 0.70 {
            continue;
        }

        let high_24h = ticker.high.max(ticker.last);
        let low_24h = if ticker.low > 0.0 {
            ticker.low.min(ticker.last)
        } else {
            ticker.last
        };
        if high_24h <= low_24h || low_24h <= 0.0 {
            continue;
        }

        let range_24h_pct = ((high_24h - low_24h) / low_24h) * 100.0;
        if range_24h_pct < 1.8 {
            continue;
        }

        let pos_in_24h = safe_clamp((ticker.last - low_24h) / (high_24h - low_24h), 0.0, 1.0);
        // Tolak koin yang sudah terlalu di pucuk 24j (> 86%) agar user tidak jadi korban FOMO
        if pos_in_24h > 0.86 {
            continue;
        }

        let pair = format!("{}idr", base);
        let p24 = summaries
            .prices_24h
            .get(&pair)
            .map(parse_value_to_f64)
            .unwrap_or(0.0);
        let change_24h_percent = if p24 > 0.0 {
            round2(((ticker.last - p24) / p24) * 100.0)
        } else {
            0.0
        };

        // Skor awal seleksi (prioritas likuiditas besar + spread tipis + area pantulan sehat)
        let mut pre_score: f64 = 0.0;
        pre_score += (ticker.vol_idr / 1_000_000_000.0).ln_1p() * 14.0;
        if spread_pct <= 0.15 {
            pre_score += 12.0;
        } else if spread_pct <= 0.35 {
            pre_score += 6.0;
        }
        if (0.15..=0.58).contains(&pos_in_24h) {
            pre_score += 14.0;
        } else if (0.58..=0.75).contains(&pos_in_24h) {
            pre_score += 7.0;
        }
        if (3.0..=15.0).contains(&range_24h_pct) {
            pre_score += 8.0;
        }
        if change_24h_percent > -10.0 && change_24h_percent < 14.0 {
            pre_score += 6.0;
        }

        let base_upper = base.to_ascii_uppercase();
        let name = if ticker.name.trim().is_empty() {
            base_upper.clone()
        } else {
            ticker.name.trim().to_string()
        };

        pool.push(PreCandidate {
            pair,
            symbol: format!("{}/IDR", base_upper),
            base_asset: base_upper,
            name,
            last_price: ticker.last,
            high_24h,
            low_24h,
            volume_24h_idr: ticker.vol_idr,
            spread_pct,
            change_24h_percent,
            pre_score,
        });
    }

    pool.sort_by(|a, b| {
        b.pre_score
            .partial_cmp(&a.pre_score)
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    pool.truncate(7);

    (scanned_pairs, pool)
}

async fn fetch_pair_mtf(
    client: &IndodaxClient,
    cand: Option<PreCandidate>,
) -> Option<(PreCandidate, Vec<CandlePoint>, Vec<CandlePoint>)> {
    let c = cand?;
    let pair_upper = c.pair.to_ascii_uppercase();
    let (res_15m, res_1h) = tokio::join!(
        client.fetch_ohlcv(&pair_upper, "15"),
        client.fetch_ohlcv(&pair_upper, "60"),
    );
    let candles_1h = res_1h.ok()?;
    if candles_1h.len() < 35 {
        return None;
    }
    let candles_15m = res_15m.unwrap_or_default();
    Some((c, candles_15m, candles_1h))
}

fn evaluate_market_health(
    summaries: &IndodaxSummariesRaw,
    btc_1h_raw: &[CandlePoint],
) -> MarketHealthSummary {
    let btc_ticker = summaries.tickers.get("btc_idr");
    let btc_price_idr = btc_ticker.map(|t| t.last).unwrap_or(0.0);
    let btc_p24 = summaries
        .prices_24h
        .get("btcidr")
        .map(parse_value_to_f64)
        .unwrap_or(0.0);
    let btc_change_24h = if btc_p24 > 0.0 && btc_price_idr > 0.0 {
        round2(((btc_price_idr - btc_p24) / btc_p24) * 100.0)
    } else {
        0.0
    };
    let indodax_green_pct = compute_indodax_green_pct(summaries);

    let btc_1h = if btc_1h_raw.len() >= 30 {
        &btc_1h_raw[..btc_1h_raw.len() - 1]
    } else {
        btc_1h_raw
    };
    let btc_4h_vec = aggregate_to_4h(btc_1h);
    let btc_4h: &[CandlePoint] = if btc_4h_vec.len() >= 15 {
        &btc_4h_vec[..btc_4h_vec.len() - 1]
    } else {
        &btc_4h_vec
    };

    let btc_ema9_1h = calculate_ema(btc_1h, 9).last().map(|p| p.value);
    let btc_ema21_1h = calculate_ema(btc_1h, 21).last().map(|p| p.value);
    let btc_rsi_1h = calculate_rsi_wilder(btc_1h, 14).value.unwrap_or(50.0);

    let btc_trend_1h = match (btc_ema9_1h, btc_ema21_1h) {
        (Some(e9), Some(e21)) if e9 > e21 * 1.001 => "bullish".to_string(),
        (Some(e9), Some(e21)) if e9 < e21 * 0.999 => "bearish".to_string(),
        _ => "neutral".to_string(),
    };

    let btc_ema9_4h = calculate_ema(btc_4h, 9).last().map(|p| p.value);
    let btc_ema21_4h = calculate_ema(btc_4h, 21).last().map(|p| p.value);
    let btc_trend_4h = match (btc_ema9_4h, btc_ema21_4h) {
        (Some(e9), Some(e21)) if e9 > e21 * 1.001 => "bullish".to_string(),
        (Some(e9), Some(e21)) if e9 < e21 * 0.999 => "bearish".to_string(),
        _ => "neutral".to_string(),
    };

    let (regime_label, regime_tone, capital_advice, anti_loss_note) = if btc_trend_4h == "bullish"
        && btc_trend_1h != "bearish"
        && indodax_green_pct >= 50
    {
        (
            "Pasar Kondusif (Tren Naik Sehat)".to_string(),
            "bullish".to_string(),
            "Porsi aman: 50% – 70% modal, tetap cicil via Limit Order.".to_string(),
            "BTC/IDR 4H menguat dan mayoritas pasar IDR hijau — peluang lanjut naik hingga esok hari sangat sehat. Tetap kunci TP1 & pasang SL disiplin."
                .to_string(),
        )
    } else if btc_trend_4h == "bearish" && (btc_trend_1h == "bearish" || indodax_green_pct < 35) {
        (
            "Waspada Tekanan Jual (Mode Bertahan)".to_string(),
            "bearish".to_string(),
            "Porsi aman: Maks 20% – 30% modal saja, WAJIB antre Limit di Support.".to_string(),
            "BTC/IDR & pasar Indodax sedang tertekan. JANGAN beli di harga berjalan (Market Buy) — hanya tunggu di harga Limit Support dan ambil TP1 cepat."
                .to_string(),
        )
    } else {
        (
            "Pasar Selektif / Konsolidasi".to_string(),
            "neutral".to_string(),
            "Porsi aman: 35% – 50% modal, pilih koin dengan Skor ≥ 68.".to_string(),
            "Pasar sedang memilih arah. Koin dengan struktur Higher-Low 4H & volume meningkat berpotensi jalan duluan dalam beberapa jam hingga esok hari."
                .to_string(),
        )
    };

    MarketHealthSummary {
        btc_price_idr,
        btc_change_24h,
        btc_trend_1h,
        btc_trend_4h,
        btc_rsi_1h: round2(btc_rsi_1h),
        indodax_green_pct,
        regime_label,
        regime_tone,
        capital_advice,
        anti_loss_note,
    }
}

/// Analisis mendalam 1 koin menggunakan 3 timeframe candle resmi Indodax (15m + 1H + 4H).
fn analyze_candidate_mtf(
    cand: PreCandidate,
    candles_15m_raw: &[CandlePoint],
    candles_1h_raw: &[CandlePoint],
    market_health: &MarketHealthSummary,
) -> Option<ForecastCoin> {
    // Anti-Repainting: hanya gunakan candle yang SUDAH TUTUP (closed candles) untuk analisis sinyal
    let c15: &[CandlePoint] = if candles_15m_raw.len() >= 25 {
        &candles_15m_raw[..candles_15m_raw.len() - 1]
    } else {
        candles_15m_raw
    };
    let c1h: &[CandlePoint] = if candles_1h_raw.len() >= 30 {
        &candles_1h_raw[..candles_1h_raw.len() - 1]
    } else {
        candles_1h_raw
    };
    let c4h_vec = aggregate_to_4h(c1h);
    let c4h: &[CandlePoint] = if c4h_vec.len() >= 18 {
        &c4h_vec[..c4h_vec.len() - 1]
    } else {
        &c4h_vec
    };

    let last_price = if cand.last_price > 0.0 {
        cand.last_price
    } else {
        candles_1h_raw.last().map(|c| c.close).unwrap_or(0.0)
    };
    if !last_price.is_finite() || last_price <= 0.0 {
        return None;
    }

    // === 1. ANALISIS 15 MENIT (Timing Menit: 30–90 mnt) ===
    let ema9_15 = calculate_ema(c15, 9).last().map(|p| p.value);
    let ema21_15 = calculate_ema(c15, 21).last().map(|p| p.value);
    let rsi_15_snap = calculate_rsi_wilder(c15, 14);
    let rsi_15 = rsi_15_snap.value.unwrap_or(50.0);
    let rsi_15_up = if rsi_15_snap.series.len() >= 2 {
        rsi_15_snap.series[rsi_15_snap.series.len() - 1].value
            > rsi_15_snap.series[rsi_15_snap.series.len() - 2].value
    } else {
        false
    };
    let (_, atr_15m_pct) = calculate_atr(c15, 14);
    let vol_15 = calculate_volume_analysis(c15);
    let (pattern_15, pattern_15_bias) = detect_candle_pattern(c15);

    let up_15m = match (ema9_15, ema21_15) {
        (Some(e9), Some(e21)) => e9 >= e21 && last_price >= e21 * 0.997,
        _ => false,
    };
    let down_15m = match (ema9_15, ema21_15) {
        (Some(e9), Some(e21)) => e9 < e21 && last_price < e9,
        _ => false,
    };

    let tf15_signal = if up_15m && rsi_15 <= 68.0 {
        TimeframeSignal {
            label: "15 Menit".to_string(),
            bias: "bullish".to_string(),
            summary: format!("EMA 9>21 · RSI {:.0}{}", rsi_15, if rsi_15_up { " ↑" } else { "" }),
        }
    } else if rsi_15 <= 38.0 && rsi_15_up {
        TimeframeSignal {
            label: "15 Menit".to_string(),
            bias: "bullish".to_string(),
            summary: format!("Rebound RSI {:.0} ↑ · Vol {:.1}x", rsi_15, vol_15.rvol),
        }
    } else if down_15m {
        TimeframeSignal {
            label: "15 Menit".to_string(),
            bias: "bearish".to_string(),
            summary: format!("EMA 9<21 · RSI {:.0}", rsi_15),
        }
    } else {
        TimeframeSignal {
            label: "15 Menit".to_string(),
            bias: "neutral".to_string(),
            summary: format!("Konsolidasi · RSI {:.0}", rsi_15),
        }
    };

    // === 2. ANALISIS 1 JAM (Intraday: 2–8 Jam) ===
    let ema9_1h = calculate_ema(c1h, 9).last().map(|p| p.value);
    let ema21_1h = calculate_ema(c1h, 21).last().map(|p| p.value);
    let ema50_1h = calculate_ema(c1h, 50).last().map(|p| p.value);
    let rsi_1h_snap = calculate_rsi_wilder(c1h, 14);
    let rsi_1h = rsi_1h_snap.value.unwrap_or(50.0);
    let rsi_1h_up = if rsi_1h_snap.series.len() >= 2 {
        rsi_1h_snap.series[rsi_1h_snap.series.len() - 1].value
            >= rsi_1h_snap.series[rsi_1h_snap.series.len() - 2].value
    } else {
        false
    };
    let macd_1h = calculate_macd(c1h);
    let bb_1h = calculate_bollinger_bands(c1h, 20, 2.0);
    let (_, atr_1h_pct) = calculate_atr(c1h, 14);
    let vol_1h = calculate_volume_analysis(c1h);

    let up_1h = match (ema9_1h, ema21_1h) {
        (Some(e9), Some(e21)) => e9 >= e21,
        _ => false,
    };
    let stack_1h = match (ema9_1h, ema21_1h, ema50_1h) {
        (Some(e9), Some(e21), Some(e50)) => e9 > e21 && e21 > e50,
        _ => false,
    };
    let macd_1h_bull = macd_1h
        .as_ref()
        .map(|m| m.trend == "bullish" || m.histogram > 0.0)
        .unwrap_or(false);
    let bb_squeeze_1h = bb_1h.as_ref().map(|b| b.bandwidth_pct <= 4.2).unwrap_or(false);
    let bb_discount_1h = bb_1h.as_ref().map(|b| b.percent_b <= 32.0).unwrap_or(false);

    let tf1h_signal = if stack_1h && rsi_1h <= 68.0 {
        TimeframeSignal {
            label: "1 Jam".to_string(),
            bias: "bullish".to_string(),
            summary: format!("EMA 9>21>50 · RSI {:.0}", rsi_1h),
        }
    } else if up_1h && macd_1h_bull {
        TimeframeSignal {
            label: "1 Jam".to_string(),
            bias: "bullish".to_string(),
            summary: format!("MACD (+) · RSI {:.0}", rsi_1h),
        }
    } else if bb_discount_1h && rsi_1h <= 42.0 {
        TimeframeSignal {
            label: "1 Jam".to_string(),
            bias: "bullish".to_string(),
            summary: format!("Area Diskon BB · RSI {:.0}", rsi_1h),
        }
    } else if !up_1h && !macd_1h_bull {
        TimeframeSignal {
            label: "1 Jam".to_string(),
            bias: "bearish".to_string(),
            summary: format!("EMA 9<21 · RSI {:.0}", rsi_1h),
        }
    } else {
        TimeframeSignal {
            label: "1 Jam".to_string(),
            bias: "neutral".to_string(),
            summary: format!(
                "{} · RSI {:.0}",
                if bb_squeeze_1h { "BB Squeeze" } else { "Netral" },
                rsi_1h
            ),
        }
    };

    // === 3. ANALISIS 4 JAM / H+1 (Swing Esok Hari: 12–24 Jam) ===
    let ema9_4h = calculate_ema(c4h, 9).last().map(|p| p.value);
    let ema21_4h = calculate_ema(c4h, 21).last().map(|p| p.value);
    let rsi_4h_snap = calculate_rsi_wilder(c4h, 14);
    let rsi_4h = rsi_4h_snap.value.unwrap_or(50.0);
    let (_, atr_4h_pct) = calculate_atr(c4h, 14);

    // Deteksi struktur Higher-Low 4H (ciri khas koin akumulasi siap naik keesokan hari)
    let higher_low_4h = if c4h.len() >= 14 {
        let mid = c4h.len() - 7;
        let prev_low = c4h[c4h.len() - 14..mid]
            .iter()
            .map(|c| c.low)
            .filter(|&v| v > 0.0)
            .fold(f64::INFINITY, f64::min);
        let recent_low = c4h[mid..]
            .iter()
            .map(|c| c.low)
            .filter(|&v| v > 0.0)
            .fold(f64::INFINITY, f64::min);
        prev_low.is_finite() && recent_low.is_finite() && recent_low > prev_low * 1.003
    } else {
        false
    };

    let up_4h = match (ema9_4h, ema21_4h) {
        (Some(e9), Some(e21)) => e9 >= e21,
        _ => false,
    };

    // Hitung Support & Resistance nyata 48 jam (1H) dan 10 hari (4H)
    let window_48h = if c1h.len() > 48 {
        &c1h[c1h.len() - 48..]
    } else {
        c1h
    };
    let support_48h = window_48h
        .iter()
        .map(|c| c.low)
        .filter(|&v| v > 0.0)
        .fold(f64::INFINITY, f64::min);
    let support_48h = if support_48h.is_finite() {
        support_48h
    } else {
        cand.low_24h
    };

    let resist_48h = window_48h
        .iter()
        .map(|c| c.high)
        .filter(|&v| v > 0.0)
        .fold(0.0_f64, f64::max);
    let resist_48h = if resist_48h > 0.0 {
        resist_48h
    } else {
        cand.high_24h
    };

    let resist_10d = c1h
        .iter()
        .map(|c| c.high)
        .filter(|&v| v > 0.0)
        .fold(0.0_f64, f64::max);
    let headroom_10d_pct = if resist_10d > last_price {
        ((resist_10d - last_price) / last_price) * 100.0
    } else {
        3.5
    };

    let tf4h_signal = if up_4h && higher_low_4h {
        TimeframeSignal {
            label: "4 Jam (H+1)".to_string(),
            bias: "bullish".to_string(),
            summary: format!("Higher-Low · EMA 9>21 · RSI {:.0}", rsi_4h),
        }
    } else if higher_low_4h || (up_4h && rsi_4h <= 66.0) {
        TimeframeSignal {
            label: "4 Jam (H+1)".to_string(),
            bias: "bullish".to_string(),
            summary: format!(
                "{} · RSI {:.0}",
                if higher_low_4h { "Akumulasi HL" } else { "Tren 4H Naik" },
                rsi_4h
            ),
        }
    } else if rsi_4h <= 34.0 {
        TimeframeSignal {
            label: "4 Jam (H+1)".to_string(),
            bias: "neutral".to_string(),
            summary: format!("Oversold 4H (RSI {:.0}) · Siap Rebound", rsi_4h),
        }
    } else {
        TimeframeSignal {
            label: "4 Jam (H+1)".to_string(),
            bias: "bearish".to_string(),
            summary: format!("Tren 4H Turun · RSI {:.0}", rsi_4h),
        }
    };

    // === 4. HITUNG SKOR KHUSUS UNTUK MASING-MASING 3 HORIZON ===
    let mut score_short: f64 = 46.0;
    if up_15m {
        score_short += 14.0;
    }
    if rsi_15 <= 44.0 && rsi_15_up {
        score_short += 14.0;
    } else if (44.0..=62.0).contains(&rsi_15) && up_15m {
        score_short += 8.0;
    } else if rsi_15 > 70.0 {
        score_short -= 18.0;
    }
    if pattern_15_bias == "bullish" {
        score_short += 10.0;
    } else if pattern_15_bias == "bearish" {
        score_short -= 10.0;
    }
    if vol_15.rvol >= 1.25 {
        score_short += 9.0;
    }
    if cand.spread_pct <= 0.20 {
        score_short += 7.0;
    } else if cand.spread_pct > 0.45 {
        score_short -= 10.0;
    }

    let mut score_intraday: f64 = 48.0;
    if stack_1h {
        score_intraday += 16.0;
    } else if up_1h {
        score_intraday += 9.0;
    } else {
        score_intraday -= 6.0;
    }
    if macd_1h_bull {
        score_intraday += 10.0;
    }
    if bb_squeeze_1h {
        score_intraday += 9.0;
    } else if bb_discount_1h {
        score_intraday += 10.0;
    }
    if (35.0..=62.0).contains(&rsi_1h) && rsi_1h_up {
        score_intraday += 9.0;
    } else if rsi_1h > 70.0 {
        score_intraday -= 18.0;
    }
    if vol_1h.rvol >= 1.15 {
        score_intraday += 7.0;
    }

    let mut score_tomorrow: f64 = 48.0;
    if higher_low_4h {
        score_tomorrow += 16.0;
    }
    if up_4h {
        score_tomorrow += 12.0;
    } else if rsi_4h <= 36.0 {
        score_tomorrow += 8.0;
    } else {
        score_tomorrow -= 8.0;
    }
    if headroom_10d_pct >= 5.0 {
        score_tomorrow += 10.0;
    } else if headroom_10d_pct >= 2.5 {
        score_tomorrow += 5.0;
    }
    if macd_1h_bull || bb_discount_1h {
        score_tomorrow += 8.0;
    }
    if rsi_4h > 70.0 {
        score_tomorrow -= 16.0;
    }
    if cand.volume_24h_idr >= 5_000_000_000.0 {
        score_tomorrow += 6.0;
    }

    // Penyesuaian risiko makro BTC/IDR Indodax (Anti-Rugi)
    let macro_adj: f64 = match market_health.regime_tone.as_str() {
        "bullish" => 5.0,
        "bearish" => -7.0,
        _ => 0.0,
    };
    score_short += macro_adj;
    score_intraday += macro_adj;
    score_tomorrow += macro_adj;

    // Pilih horizon alami terbaik berdasarkan bukti teknikal koin ini
    let (horizon_id, horizon_badge, best_score, setup_type, recommended_chart_tf) =
        if score_tomorrow >= score_intraday && score_tomorrow >= score_short {
            let setup = if higher_low_4h && up_4h {
                "Akumulasi Higher-Low 4H (Swing H+1)"
            } else if rsi_4h <= 38.0 {
                "Pantulan Area Murah 4H (Esok Hari)"
            } else {
                "Struktur Lanjutan Tren 4H (H+1)"
            };
            (
                "tomorrow".to_string(),
                "🌅 Esok Hari (12–24 Jam)".to_string(),
                score_tomorrow,
                setup.to_string(),
                "5".to_string(),
            )
        } else if score_intraday >= score_short {
            let setup = if bb_squeeze_1h {
                "Bollinger Squeeze 1H (Siap Breakout)"
            } else if bb_discount_1h {
                "Pullback Diskon 1H (Pantulan Intraday)"
            } else {
                "Momentum Tren 1H (MACD & EMA)"
            };
            (
                "intraday".to_string(),
                "⏱️ Intraday (2–8 Jam)".to_string(),
                score_intraday,
                setup.to_string(),
                "5".to_string(),
            )
        } else {
            let setup = if rsi_15 <= 42.0 && rsi_15_up {
                "Rebound Support 15m (Scalp Cepat)"
            } else {
                "Momentum Breakout 15m"
            };
            (
                "short".to_string(),
                "⚡ Cepat (30–90 Menit)".to_string(),
                score_short,
                setup.to_string(),
                "3".to_string(),
            )
        };

    let confidence_score = safe_clamp(best_score, 35.0, 94.0).round() as u8;
    let verdict_label = if confidence_score >= 76 {
        "Konfluensi Sangat Kuat".to_string()
    } else if confidence_score >= 64 {
        "Potensi Naik Terkonfirmasi".to_string()
    } else {
        "Pantau Ketat di Zona Limit".to_string()
    };

    // === 5. RENCANA ANTI-RUGI (LIMIT ENTRY, TP1, TP2, SL, INVALIDATION) ===
    // Selalu rekomendasikan antre Limit di bawah harga live (EMA/Support) agar tidak pernah beli pucuk
    let raw_entry = match horizon_id.as_str() {
        "short" => {
            let anchor = ema9_15.unwrap_or(last_price * 0.997);
            safe_clamp(anchor, last_price * 0.992, last_price * 0.9985)
        }
        "intraday" => {
            let anchor = ema21_1h
                .filter(|&e| e > 0.0 && e < last_price)
                .unwrap_or(last_price * 0.993);
            safe_clamp(anchor, last_price * 0.985, last_price * 0.996)
        }
        _ => {
            let support_zone = support_48h + (last_price - support_48h).max(0.0) * 0.25;
            safe_clamp(support_zone, last_price * 0.978, last_price * 0.994)
        }
    };
    let limit_entry_price = raw_entry;
    let entry_discount_pct = round2(((limit_entry_price - last_price) / last_price) * 100.0);

    let min_cost_cover = safe_clamp(cand.spread_pct, 0.0, 2.0) + INDODAX_ROUND_TRIP_FEE_PCT + 0.55;

    let (tp1_pct, tp2_pct, sl_pct, eta_label, eta_basis) = match horizon_id.as_str() {
        "short" => {
            let atr_m = safe_clamp(atr_15m_pct, 0.25, 1.8);
            let sl = round2(safe_clamp(atr_m * 2.1, 0.85, 1.6));
            let tp1_lo = min_cost_cover.max(1.2);
            let tp1_hi = (tp1_lo + 1.4).max(2.6);
            let tp1 = round2(safe_clamp(atr_m * 3.2, tp1_lo, tp1_hi));
            let tp2 = round2(safe_clamp(tp1 * 1.65, tp1 + 0.8, tp1 * 2.1));

            let est_blocks = safe_clamp(tp1 / (atr_m * 0.72), 2.0, 6.0);
            let min_mins = ((est_blocks * 15.0).round() as u32).clamp(25, 75);
            let max_mins = (min_mins + 30).clamp(45, 105);
            (
                tp1,
                tp2,
                sl,
                format!("Estimasi {} – {} Menit", min_mins, max_mins),
                format!(
                    "Jarak TP1 +{:.1}% ÷ gerak riil Indodax {:.2}%/15m (ATR 15m)",
                    tp1, atr_m
                ),
            )
        }
        "intraday" => {
            let atr_h = safe_clamp(atr_1h_pct, 0.45, 3.2);
            let sl = round2(safe_clamp(atr_h * 1.9, 1.25, 2.6));
            let tp1_lo = min_cost_cover.max(1.8);
            let resist_dist = if resist_48h > limit_entry_price {
                ((resist_48h - limit_entry_price) / limit_entry_price) * 100.0 * 0.85
            } else {
                atr_h * 3.0
            };
            let tp1_hi = (tp1_lo + 2.6).max(4.5);
            let tp1 = round2(safe_clamp(resist_dist.min(atr_h * 3.4), tp1_lo, tp1_hi));
            let tp2 = round2(safe_clamp(tp1 * 1.75, tp1 + 1.2, tp1 * 2.2));

            let est_hrs = safe_clamp(tp1 / (atr_h * 0.65), 2.0, 7.0);
            let min_h = (est_hrs.floor() as u32).clamp(2, 6);
            let max_h = (min_h + 3).clamp(4, 9);
            (
                tp1,
                tp2,
                sl,
                format!("Estimasi {} – {} Jam", min_h, max_h),
                format!(
                    "Jarak TP1 +{:.1}% ÷ gerak riil Indodax {:.2}%/jam (ATR 1H)",
                    tp1, atr_h
                ),
            )
        }
        _ => {
            let atr_4 = safe_clamp(atr_4h_pct, 0.9, 5.5);
            let sl = round2(safe_clamp(atr_4 * 1.35, 1.8, 3.6));
            let tp1_lo = min_cost_cover.max(2.6);
            let tp1_hi = (tp1_lo + 4.2).max(6.8);
            let swing_target = headroom_10d_pct * 0.68;
            let tp1 = round2(safe_clamp(swing_target.min(atr_4 * 2.6), tp1_lo, tp1_hi));
            let tp2 = round2(safe_clamp(
                (tp1 * 1.75).min(headroom_10d_pct * 0.92).max(tp1 + 1.8),
                tp1 + 1.5,
                tp1 * 2.4,
            ));

            let est_blocks_4h = safe_clamp(tp1 / (atr_4 * 0.58), 2.5, 6.0);
            let min_h = ((est_blocks_4h * 4.0).round() as u32).clamp(10, 18);
            let max_h = (min_h + 8).clamp(18, 28);
            (
                tp1,
                tp2,
                sl,
                format!("Estimasi {} – {} Jam (Esok Hari)", min_h, max_h),
                format!(
                    "Jarak TP1 +{:.1}% ÷ gerak riil Indodax {:.2}%/4jam (ATR 4H · ruang 10h +{:.1}%)",
                    tp1, atr_4, headroom_10d_pct
                ),
            )
        }
    };

    let tp1_price = limit_entry_price * (1.0 + tp1_pct / 100.0);
    let tp2_price = limit_entry_price * (1.0 + tp2_pct / 100.0);
    let sl_price = limit_entry_price * (1.0 - sl_pct / 100.0);
    let tp1_net_pct = round2(tp1_pct - INDODAX_ROUND_TRIP_FEE_PCT);
    let tp2_net_pct = round2(tp2_pct - INDODAX_ROUND_TRIP_FEE_PCT);
    let risk_reward = round2(tp1_pct / sl_pct.max(0.2));

    let invalidation_rule = match horizon_id.as_str() {
        "short" => format!(
            "BATAL jika candle 15m tutup di bawah {} — jangan ditahan, disiplin Cut Loss di {}.",
            format_idr_inline(sl_price),
            format_idr_inline(sl_price)
        ),
        "intraday" => format!(
            "BATAL jika candle 1 Jam tutup di bawah Support {} — segera Cut Loss agar kerugian terkunci kecil.",
            format_idr_inline(sl_price)
        ),
        _ => format!(
            "BATAL jika candle 4 Jam tutup di bawah {} (struktur Higher-Low patah) — keluar disiplin di {}.",
            format_idr_inline(sl_price),
            format_idr_inline(sl_price)
        ),
    };

    // Kumpulkan bukti teknikal riil yang mudah dibaca pemula
    let mut reasons: Vec<String> = Vec::with_capacity(4);
    if higher_low_4h {
        reasons.push("Struktur 4H membentuk Higher-Low (dasar harga makin tinggi) — sinyal kuat akumulasi menuju esok hari.".to_string());
    }
    if stack_1h {
        reasons.push(format!(
            "Tren 1 Jam sangat sehat (EMA 9 > EMA 21 > EMA 50) dengan RSI {:.1} yang belum jenuh beli.",
            rsi_1h
        ));
    } else if macd_1h_bull {
        reasons.push(format!(
            "MACD 1 Jam positif (+) & RSI 1H di {:.1} — dorongan pembeli aktif menopang kenaikan.",
            rsi_1h
        ));
    } else if bb_squeeze_1h {
        reasons.push("Bollinger Bands 1 Jam menyempit (Squeeze) — energi harga terkumpul siap bergerak tajam.".to_string());
    } else if bb_discount_1h {
        reasons.push(format!(
            "Harga berada di area bawah Bollinger 1H (diskon) dengan RSI {:.1} — rasio untung vs rugi jauh lebih aman.",
            rsi_1h
        ));
    }
    if up_15m || (rsi_15 <= 42.0 && rsi_15_up) {
        reasons.push(format!(
            "Konfirmasi 15 Menit mendukung ({} · RSI {:.1}) dengan pola {}.",
            if up_15m { "EMA 9 > EMA 21" } else { "RSI mulai melengkung naik" },
            rsi_15,
            pattern_15
        ));
    }
    if reasons.len() < 3 {
        reasons.push(format!(
            "Likuiditas Indodax tinggi dengan spread tipis {:.2}% & masih punya ruang +{:.1}% menuju Resistance 10 hari ({}).",
            cand.spread_pct,
            headroom_10d_pct,
            format_idr_inline(resist_10d)
        ));
    }
    reasons.truncate(3);

    let risk_warning = if market_health.regime_tone == "bearish" {
        "BTC/IDR 4H masih lemah — gunakan maks 25–30% modal & wajib tunggu harga turun menjemput Limit Order.".to_string()
    } else if !up_4h {
        "Tren 4H belum sepenuhnya balik naik — amankan minimal 60% posisi saat TP 1 tercapai, jangan serakah.".to_string()
    } else if cand.spread_pct > 0.35 {
        format!(
            "Spread Indodax {:.2}% — WAJIB pasang Limit Order (Maker), hindari Market Buy agar tidak langsung minus.",
            cand.spread_pct
        )
    } else {
        format!(
            "Waspadai aksi profit taking di area Resistance {} — jual bertahap di TP 1 lalu geser SL ke harga impas (BEP).",
            format_idr_inline(resist_48h)
        )
    };

    // Sparkline riil dari 24 harga tutup candle 1 Jam terakhir Indodax
    let sparkline: Vec<f64> = if candles_1h_raw.len() > 24 {
        candles_1h_raw[candles_1h_raw.len() - 24..]
            .iter()
            .map(|c| c.close)
            .collect()
    } else {
        candles_1h_raw.iter().map(|c| c.close).collect()
    };

    Some(ForecastCoin {
        pair: cand.pair,
        symbol: cand.symbol,
        base_asset: cand.base_asset,
        name: cand.name,
        horizon_id,
        horizon_badge,
        eta_label,
        eta_basis,
        confidence_score,
        verdict_label,
        setup_type,
        last_price,
        change_24h_percent: cand.change_24h_percent,
        volume_24h_idr: cand.volume_24h_idr,
        spread_pct: cand.spread_pct,
        limit_entry_price,
        entry_discount_pct,
        tp1_price,
        tp1_pct,
        tp1_net_pct,
        tp2_price,
        tp2_pct,
        tp2_net_pct,
        sl_price,
        sl_pct,
        risk_reward,
        invalidation_rule,
        tf_signals: vec![tf15_signal, tf1h_signal, tf4h_signal],
        reasons,
        risk_warning,
        recommended_chart_tf,
        sparkline,
    })
}

/// Orkestrator utama `GET /api/forecast` — memindai 430+ pasar Indodax lalu menganalisis mendalam
/// 7 kandidat terbaik + BTC/IDR dengan data candlestick resmi 15m, 1H, dan 4H.
pub async fn build_forecast_response() -> Result<ForecastResponse, ClientError> {
    let now = IndodaxClient::now_unix_secs();
    if let Ok(guard) = FORECAST_CACHE.get_or_init(|| Mutex::new(None)).lock() {
        if let Some((ts, cached)) = guard.as_ref() {
            if now - *ts < 55 {
                return Ok(cached.clone());
            }
        }
    }

    let client = IndodaxClient::new()?;
    let summaries = client.fetch_summaries().await?;
    let (scanned_pairs, top_pool) = select_top_candidates(&summaries);

    let mut iter = top_pool.into_iter();
    let c0 = iter.next();
    let c1 = iter.next();
    let c2 = iter.next();
    let c3 = iter.next();
    let c4 = iter.next();
    let c5 = iter.next();
    let c6 = iter.next();

    // Batch 1: BTC/IDR 1H + 3 kandidat pertama (maks 7 koneksi paralel -> ramah rate-limit Indodax)
    let (btc_1h_res, r0, r1, r2) = tokio::join!(
        client.fetch_ohlcv("BTCIDR", "60"),
        fetch_pair_mtf(&client, c0),
        fetch_pair_mtf(&client, c1),
        fetch_pair_mtf(&client, c2),
    );

    // Batch 2: 4 kandidat berikutnya (maks 8 koneksi paralel)
    let (r3, r4, r5, r6) = tokio::join!(
        fetch_pair_mtf(&client, c3),
        fetch_pair_mtf(&client, c4),
        fetch_pair_mtf(&client, c5),
        fetch_pair_mtf(&client, c6),
    );

    let btc_1h = btc_1h_res.unwrap_or_default();
    let market_health = evaluate_market_health(&summaries, &btc_1h);

    let mut candidates: Vec<ForecastCoin> = Vec::new();
    let mut deep_analyzed_pairs = 0usize;

    for item in [r0, r1, r2, r3, r4, r5, r6].into_iter().flatten() {
        deep_analyzed_pairs += 1;
        let (cand, candles_15m, candles_1h) = item;
        if let Some(analyzed) =
            analyze_candidate_mtf(cand, &candles_15m, &candles_1h, &market_health)
        {
            candidates.push(analyzed);
        }
    }

    candidates.sort_by(|a, b| {
        b.confidence_score
            .cmp(&a.confidence_score)
            .then_with(|| {
                b.volume_24h_idr
                    .partial_cmp(&a.volume_24h_idr)
                    .unwrap_or(std::cmp::Ordering::Equal)
            })
    });

    let updated_at = IndodaxClient::now_unix_secs();
    let response = ForecastResponse {
        market_health,
        candidates,
        scanned_pairs,
        deep_analyzed_pairs,
        updated_at,
    };

    if let Ok(mut guard) = FORECAST_CACHE.get_or_init(|| Mutex::new(None)).lock() {
        *guard = Some((updated_at, response.clone()));
    }

    Ok(response)
}
