//! Modul perhitungan indikator teknikal lengkap dengan presisi `f64`:
//! 1. EMA(9), EMA(21), EMA(50)
//! 2. RSI(14) metode Wilder's Smoothing
//! 3. MACD(12, 26, 9)
//! 4. Bollinger Bands(20, 2σ)
//! 5. VWAP (Volume-Weighted Average Price)
//! 6. ATR(14) (Average True Range)
//! 7. Stochastic RSI(14, 14, 3, 3)
//! 8. Analisis Lonjakan Volume (RVOL) & Pivot Points (S1/S2/R1/R2)
//! 9. Mesin Konfluensi Skor 0–100 + Strategi Entry Bertahap (Scaling-In, TP1, TP2, SL)

use crate::models::{
    BollingerSnapshot, CandlePoint, DeepAnalysis, EntryZone, IndicatorCheck, IndicatorPoint,
    MacdSnapshot, MarketActivity, OrderbookAnalysis, PivotLevels, RsiSnapshot, StochRsiSnapshot,
    TradeAdvisor, VolumeAnalysis, VwapSnapshot,
};

#[inline]
fn round2(v: f64) -> f64 {
    if !v.is_finite() {
        return 0.0;
    }
    (v * 100.0).round() / 100.0
}

/// Clamp `f64` anti-panic: kebal terhadap `NaN`, `Infinity`, maupun kondisi `min > max`
/// (mencegah crash HTTP 500 pada koin dengan spread lebar di Indodax).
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
    if price <= 0.0 {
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

/// Menghitung Exponential Moving Average (EMA) untuk periode tertentu.
pub fn calculate_ema(candles: &[CandlePoint], period: usize) -> Vec<IndicatorPoint> {
    if period == 0 || candles.len() < period {
        return Vec::new();
    }

    let multiplier = 2.0 / (period as f64 + 1.0);
    let mut result = Vec::with_capacity(candles.len() - period + 1);

    let initial_sum: f64 = candles[..period].iter().map(|c| c.close).sum();
    let mut ema = initial_sum / period as f64;

    result.push(IndicatorPoint {
        time: candles[period - 1].time,
        value: ema,
    });

    for candle in &candles[period..] {
        ema = (candle.close - ema) * multiplier + ema;
        result.push(IndicatorPoint {
            time: candle.time,
            value: ema,
        });
    }

    result
}

/// Menghitung EMA dari deret nilai mentah `f64` (dipakai untuk MACD & Signal Line).
fn calculate_ema_raw(values: &[f64], period: usize) -> Vec<f64> {
    if period == 0 || values.len() < period {
        return Vec::new();
    }
    let multiplier = 2.0 / (period as f64 + 1.0);
    let mut out = Vec::with_capacity(values.len() - period + 1);
    let initial: f64 = values[..period].iter().sum::<f64>() / period as f64;
    let mut ema = initial;
    out.push(ema);
    for &v in &values[period..] {
        ema = (v - ema) * multiplier + ema;
        out.push(ema);
    }
    out
}

/// Menghitung RSI(14) menggunakan metode Wilder's Smoothing.
pub fn calculate_rsi_wilder(candles: &[CandlePoint], period: usize) -> RsiSnapshot {
    if period == 0 || candles.len() <= period {
        return RsiSnapshot {
            value: None,
            signal: "Data candle belum cukup untuk menghitung RSI(14)".to_string(),
            zone: "neutral".to_string(),
            series: Vec::new(),
        };
    }

    let period_f = period as f64;
    let mut sum_gain = 0.0_f64;
    let mut sum_loss = 0.0_f64;

    for i in 1..=period {
        let delta = candles[i].close - candles[i - 1].close;
        if delta > 0.0 {
            sum_gain += delta;
        } else {
            sum_loss += -delta;
        }
    }

    let mut avg_gain = sum_gain / period_f;
    let mut avg_loss = sum_loss / period_f;

    let mut series = Vec::with_capacity(candles.len() - period);
    series.push(IndicatorPoint {
        time: candles[period].time,
        value: compute_rsi_value(avg_gain, avg_loss),
    });

    for i in (period + 1)..candles.len() {
        let delta = candles[i].close - candles[i - 1].close;
        let gain = if delta > 0.0 { delta } else { 0.0 };
        let loss = if delta < 0.0 { -delta } else { 0.0 };

        avg_gain = (avg_gain * (period_f - 1.0) + gain) / period_f;
        avg_loss = (avg_loss * (period_f - 1.0) + loss) / period_f;

        series.push(IndicatorPoint {
            time: candles[i].time,
            value: compute_rsi_value(avg_gain, avg_loss),
        });
    }

    let latest = series.last().map(|pt| round2(pt.value));
    let (zone, signal) = classify_rsi(latest);

    RsiSnapshot {
        value: latest,
        signal,
        zone,
        series,
    }
}

#[inline]
fn compute_rsi_value(avg_gain: f64, avg_loss: f64) -> f64 {
    if avg_loss == 0.0 && avg_gain == 0.0 {
        50.0
    } else if avg_loss == 0.0 {
        100.0
    } else if avg_gain == 0.0 {
        0.0
    } else {
        let rs = avg_gain / avg_loss;
        100.0 - (100.0 / (1.0 + rs))
    }
}

fn classify_rsi(rsi_opt: Option<f64>) -> (String, String) {
    match rsi_opt {
        Some(v) if v < 30.0 => (
            "oversold".to_string(),
            "OVERSOLD — Potensi Pantulan Naik".to_string(),
        ),
        Some(v) if v > 70.0 => (
            "overbought".to_string(),
            "OVERBOUGHT — Rawan Turun / Waktunya Jual".to_string(),
        ),
        Some(_) => (
            "neutral".to_string(),
            "NETRAL — Tunggu Momentum".to_string(),
        ),
        None => ("neutral".to_string(), "Data Belum Cukup".to_string()),
    }
}

/// Menghitung MACD (12, 26, 9) untuk mendeteksi perubahan momentum tren.
pub fn calculate_macd(candles: &[CandlePoint]) -> Option<MacdSnapshot> {
    if candles.len() < 35 {
        return None;
    }
    let closes: Vec<f64> = candles.iter().map(|c| c.close).collect();
    let ema12 = calculate_ema_raw(&closes, 12);
    let ema26 = calculate_ema_raw(&closes, 26);

    // Selaraskan panjang ema12 terhadap ema26 (offset = 26 - 12 = 14)
    let offset = 26 - 12;
    if ema12.len() <= offset || ema26.is_empty() {
        return None;
    }
    let macd_series: Vec<f64> = ema26
        .iter()
        .enumerate()
        .map(|(i, &e26)| ema12[i + offset] - e26)
        .collect();

    let signal_series = calculate_ema_raw(&macd_series, 9);
    if signal_series.len() < 2 {
        return None;
    }

    let macd_line = *macd_series.last()?;
    let prev_macd = macd_series[macd_series.len() - 2];
    let signal_line = *signal_series.last()?;
    let prev_signal = signal_series[signal_series.len() - 2];
    let histogram = macd_line - signal_line;
    let prev_hist = prev_macd - prev_signal;

    let (trend, signal) = if prev_macd <= prev_signal && macd_line > signal_line {
        (
            "bullish".to_string(),
            "Golden Cross — Momentum Naik Baru Mulai".to_string(),
        )
    } else if prev_macd >= prev_signal && macd_line < signal_line {
        (
            "bearish".to_string(),
            "Death Cross — Momentum Turun Mulai Aktif".to_string(),
        )
    } else if histogram > 0.0 && histogram >= prev_hist {
        (
            "bullish".to_string(),
            "Momentum Bullish Menguat".to_string(),
        )
    } else if histogram > 0.0 {
        (
            "neutral".to_string(),
            "Bullish Mulai Melambat".to_string(),
        )
    } else if histogram < 0.0 && histogram <= prev_hist {
        (
            "bearish".to_string(),
            "Tekanan Jual Masih Dominan".to_string(),
        )
    } else {
        (
            "neutral".to_string(),
            "Tekanan Jual Mulai Melemah (Siap Rebound)".to_string(),
        )
    };

    Some(MacdSnapshot {
        macd_line,
        signal_line,
        histogram,
        trend,
        signal,
    })
}

/// Menghitung Bollinger Bands (periode 20, 2 standar deviasi) untuk membaca batas mahal/murah & squeeze.
pub fn calculate_bollinger_bands(
    candles: &[CandlePoint],
    period: usize,
    std_mult: f64,
) -> Option<BollingerSnapshot> {
    if candles.len() < period || period == 0 {
        return None;
    }
    let slice = &candles[candles.len() - period..];
    let mean = slice.iter().map(|c| c.close).sum::<f64>() / period as f64;
    let variance = slice
        .iter()
        .map(|c| {
            let diff = c.close - mean;
            diff * diff
        })
        .sum::<f64>()
        / period as f64;
    let std_dev = variance.sqrt();

    let upper = mean + std_mult * std_dev;
    let lower = (mean - std_mult * std_dev).max(0.0);
    let last_close = candles.last()?.close;

    let bandwidth_pct = if mean > 0.0 {
        round2(((upper - lower) / mean) * 100.0)
    } else {
        0.0
    };
    let percent_b = if (upper - lower) > 0.0 {
        round2(((last_close - lower) / (upper - lower)) * 100.0)
    } else {
        50.0
    };

    let status = if bandwidth_pct < 1.2 {
        "Bollinger Squeeze — Harga Menyempit, Siap Meledak!".to_string()
    } else if percent_b <= 18.0 {
        "Dekat Lower Band — Harga Diskon / Area Pantulan".to_string()
    } else if percent_b >= 82.0 {
        "Dekat Upper Band — Harga Sudah Tinggi / Rawan Profit Taking".to_string()
    } else {
        "Berada di Area Tengah Band".to_string()
    };

    Some(BollingerSnapshot {
        upper,
        middle: mean,
        lower,
        bandwidth_pct,
        percent_b,
        status,
    })
}

/// Menghitung VWAP (Volume-Weighted Average Price) dari 60 candle terakhir.
pub fn calculate_vwap(candles: &[CandlePoint], last_price: f64) -> Option<VwapSnapshot> {
    if candles.is_empty() || last_price <= 0.0 {
        return None;
    }
    let slice = if candles.len() > 60 {
        &candles[candles.len() - 60..]
    } else {
        candles
    };

    let mut pv_sum = 0.0_f64;
    let mut vol_sum = 0.0_f64;
    for c in slice {
        let typical = (c.high + c.low + c.close) / 3.0;
        let vol = c.volume.max(0.0);
        pv_sum += typical * vol;
        vol_sum += vol;
    }

    if vol_sum <= 0.0 {
        return None;
    }

    let vwap = pv_sum / vol_sum;
    let diff_pct = round2(((last_price - vwap) / vwap) * 100.0);
    let (position, signal) = if last_price >= vwap {
        (
            "above".to_string(),
            "Di Atas VWAP — Pembeli Mengendalikan Harga Wajar".to_string(),
        )
    } else {
        (
            "below".to_string(),
            "Di Bawah VWAP — Harga di Bawah Rata-Rata Institusi".to_string(),
        )
    };

    Some(VwapSnapshot {
        value: vwap,
        diff_pct,
        position,
        signal,
    })
}

/// Menghitung ATR(14) (Average True Range) untuk mengukur gejolak harga murni (Rupiah & %).
pub fn calculate_atr(candles: &[CandlePoint], period: usize) -> (f64, f64) {
    if candles.len() <= period || period == 0 {
        return (0.0, 0.5);
    }

    let start = candles.len().saturating_sub(period + 1);
    let mut tr_sum = 0.0_f64;
    let mut count = 0usize;

    for i in (start + 1)..candles.len() {
        let high = candles[i].high;
        let low = candles[i].low;
        let prev_close = candles[i - 1].close;
        let tr = (high - low)
            .max((high - prev_close).abs())
            .max((low - prev_close).abs());
        tr_sum += tr;
        count += 1;
    }

    if count == 0 {
        return (0.0, 0.5);
    }
    let atr = tr_sum / count as f64;
    let last_close = candles.last().map(|c| c.close).unwrap_or(0.0);
    let atr_pct = if last_close > 0.0 {
        round2((atr / last_close) * 100.0)
    } else {
        0.5
    };
    (atr, atr_pct)
}

/// Menghitung Stochastic RSI (14, 3, 3) untuk timing scalping yang lebih sensitif daripada RSI biasa.
pub fn calculate_stoch_rsi(rsi_series: &[IndicatorPoint]) -> Option<StochRsiSnapshot> {
    if rsi_series.len() < 18 {
        return None;
    }

    let mut raw_stoch = Vec::with_capacity(rsi_series.len() - 13);
    for i in 13..rsi_series.len() {
        let window = &rsi_series[(i - 13)..=i];
        let min_r = window
            .iter()
            .map(|p| p.value)
            .fold(f64::INFINITY, f64::min);
        let max_r = window
            .iter()
            .map(|p| p.value)
            .fold(f64::NEG_INFINITY, f64::max);
        let val = if (max_r - min_r).abs() < 1e-9 {
            50.0
        } else {
            ((rsi_series[i].value - min_r) / (max_r - min_r)) * 100.0
        };
        raw_stoch.push(val);
    }

    if raw_stoch.len() < 5 {
        return None;
    }

    // %K = SMA 3 dari raw_stoch
    let mut k_series = Vec::with_capacity(raw_stoch.len() - 2);
    for i in 2..raw_stoch.len() {
        k_series.push((raw_stoch[i - 2] + raw_stoch[i - 1] + raw_stoch[i]) / 3.0);
    }

    if k_series.len() < 3 {
        return None;
    }
    let k = round2(*k_series.last()?);
    let d = round2(
        (k_series[k_series.len() - 3] + k_series[k_series.len() - 2] + k_series[k_series.len() - 1])
            / 3.0,
    );

    let (zone, signal) = if k < 20.0 {
        (
            "oversold".to_string(),
            if k > d {
                "Oversold & Mulai Cross Naik (Sinyal Cepat Beli)".to_string()
            } else {
                "Oversold Ekstrem — Pantau Pantulan".to_string()
            },
        )
    } else if k > 80.0 {
        (
            "overbought".to_string(),
            if k < d {
                "Overbought & Cross Turun (Sinyal Ambil Untung)".to_string()
            } else {
                "Overbought — Rawan Koreksi Cepat".to_string()
            },
        )
    } else {
        ("neutral".to_string(), "Momentum Menengah".to_string())
    };

    Some(StochRsiSnapshot { k, d, zone, signal })
}

/// Menghitung Relative Volume (RVOL): perbandingan volume 3 candle terakhir vs rata-rata 20 candle.
pub fn calculate_volume_analysis(candles: &[CandlePoint]) -> VolumeAnalysis {
    if candles.is_empty() {
        return VolumeAnalysis {
            latest_volume: 0.0,
            avg_volume_20: 0.0,
            rvol: 1.0,
            status: "Belum Ada Data Volume".to_string(),
        };
    }

    let recent_len = candles.len().min(3);
    let latest_volume = candles[candles.len() - recent_len..]
        .iter()
        .map(|c| c.volume)
        .sum::<f64>()
        / recent_len as f64;

    let avg_len = candles.len().min(20);
    let avg_volume_20 = candles[candles.len() - avg_len..]
        .iter()
        .map(|c| c.volume)
        .sum::<f64>()
        / avg_len as f64;

    let rvol = if avg_volume_20 > 0.0 {
        round2(latest_volume / avg_volume_20)
    } else {
        1.0
    };

    let status = if rvol >= 1.6 {
        "Lonjakan Volume — Minat Pasar Tinggi".to_string()
    } else if rvol >= 0.8 {
        "Volume Normal".to_string()
    } else {
        "Volume Lesu — Hindari Breakout Palsu".to_string()
    };

    VolumeAnalysis {
        latest_volume,
        avg_volume_20,
        rvol,
        status,
    }
}

/// Menghitung Classic Pivot Points (P, S1, S2, R1, R2) dari High/Low/Close 24 jam.
pub fn calculate_pivots(high_24h: f64, low_24h: f64, close: f64) -> PivotLevels {
    let h = high_24h.max(close);
    let l = if low_24h > 0.0 { low_24h.min(close) } else { close };
    let pivot = (h + l + close) / 3.0;
    let range = (h - l).max(0.0);

    PivotLevels {
        pivot,
        r1: (2.0 * pivot - l).max(close),
        s1: (2.0 * pivot - h).max(0.0),
        r2: (pivot + range).max(close),
        s2: (pivot - range).max(0.0),
    }
}

/// Menggabungkan seluruh 7 indikator teknikal + orderbook menjadi Skor Konfluensi (0–100),
/// zona entry bertahap (Scaling-In), TP1, TP2, SL, serta panduan langkah eksekusi Bahasa Indonesia.
#[allow(clippy::too_many_arguments)]
pub fn build_deep_analysis(
    last_price: f64,
    high_24h: f64,
    low_24h: f64,
    candles: &[CandlePoint],
    ema9: &[IndicatorPoint],
    ema21: &[IndicatorPoint],
    ema50: &[IndicatorPoint],
    rsi: &RsiSnapshot,
    orderbook: &OrderbookAnalysis,
    activity: &MarketActivity,
) -> DeepAnalysis {
    let ema9_val = ema9.last().map(|p| p.value);
    let ema21_val = ema21.last().map(|p| p.value);
    let ema50_val = ema50.last().map(|p| p.value);

    let macd = calculate_macd(candles);
    let bollinger = calculate_bollinger_bands(candles, 20, 2.0);
    let stoch_rsi = calculate_stoch_rsi(&rsi.series);
    let vwap = calculate_vwap(candles, last_price);
    let (atr_value, atr_pct) = calculate_atr(candles, 14);
    let volume = calculate_volume_analysis(candles);
    let pivots = calculate_pivots(high_24h, low_24h, last_price);

    let mut score: f64 = 50.0;
    let mut checks: Vec<IndicatorCheck> = Vec::with_capacity(7);

    // 1. RSI(14)
    let (rsi_bias, rsi_exp) = match rsi.value {
        Some(v) if v < 32.0 => {
            score += 14.0;
            ("bullish", "Area jenuh jual (oversold), peluang pantulan naik tinggi.")
        }
        Some(v) if v > 68.0 => {
            score -= 14.0;
            ("bearish", "Area jenuh beli (overbought), rawan aksi ambil untung.")
        }
        Some(_) => ("neutral", "Momentum seimbang, belum ekstrem."),
        None => ("neutral", "Menunggu candle mencukupi."),
    };
    checks.push(IndicatorCheck {
        name: "RSI (14) Wilder".to_string(),
        value_text: rsi.value.map(|v| format!("{:.1}", v)).unwrap_or_else(|| "-".into()),
        bias: rsi_bias.to_string(),
        explanation: rsi_exp.to_string(),
    });

    // 2. Struktur Tren EMA (9 / 21 / 50)
    let (ema_bias, ema_val_txt, ema_exp) = match (ema9_val, ema21_val, ema50_val) {
        (Some(e9), Some(e21), Some(e50)) if e9 > e21 && e21 > e50 => {
            score += 12.0;
            ("bullish", "EMA 9 > 21 > 50", "Struktur tren naik sempurna (Bullish Stack).")
        }
        (Some(e9), Some(e21), _) if e9 > e21 => {
            score += 6.0;
            ("bullish", "EMA 9 > 21", "Tren jangka pendek mulai mengarah naik.")
        }
        (Some(e9), Some(e21), Some(e50)) if e9 < e21 && e21 < e50 => {
            score -= 12.0;
            ("bearish", "EMA 9 < 21 < 50", "Struktur tren turun kuat, hati-hati menangkap pisau jatuh.")
        }
        (Some(e9), Some(e21), _) if e9 < e21 => {
            score -= 6.0;
            ("bearish", "EMA 9 < 21", "Tekanan jangka pendek masih turun.")
        }
        _ => ("neutral", "Menghitung", "Candle belum cukup untuk seluruh EMA."),
    };
    checks.push(IndicatorCheck {
        name: "Tren EMA 9/21/50".to_string(),
        value_text: ema_val_txt.to_string(),
        bias: ema_bias.to_string(),
        explanation: ema_exp.to_string(),
    });

    // 3. MACD (12, 26, 9)
    if let Some(ref m) = macd {
        match m.trend.as_str() {
            "bullish" => score += 10.0,
            "bearish" => score -= 10.0,
            _ => {}
        }
        checks.push(IndicatorCheck {
            name: "MACD (12,26,9)".to_string(),
            value_text: if m.histogram >= 0.0 {
                "Histogram (+)"
            } else {
                "Histogram (-)"
            }
            .to_string(),
            bias: m.trend.clone(),
            explanation: m.signal.clone(),
        });
    } else {
        checks.push(IndicatorCheck {
            name: "MACD (12,26,9)".to_string(),
            value_text: "-".to_string(),
            bias: "neutral".to_string(),
            explanation: "Menunggu minimal 35 candle.".to_string(),
        });
    }

    // 4. Bollinger Bands (20, 2σ)
    if let Some(ref bb) = bollinger {
        let bb_bias = if bb.percent_b <= 22.0 {
            score += 8.0;
            "bullish"
        } else if bb.percent_b >= 82.0 {
            score -= 8.0;
            "bearish"
        } else {
            "neutral"
        };
        checks.push(IndicatorCheck {
            name: "Bollinger (20,2)".to_string(),
            value_text: format!("Posisi {:.0}% · Lebar {:.1}%", bb.percent_b, bb.bandwidth_pct),
            bias: bb_bias.to_string(),
            explanation: bb.status.clone(),
        });
    }

    // 5. VWAP
    if let Some(ref v) = vwap {
        let v_bias = if v.position == "above" {
            score += 6.0;
            "bullish"
        } else {
            score -= 4.0;
            "bearish"
        };
        checks.push(IndicatorCheck {
            name: "VWAP (Harga Wajar)".to_string(),
            value_text: format!(
                "{}{:.2}% vs VWAP",
                if v.diff_pct >= 0.0 { "+" } else { "" },
                v.diff_pct
            ),
            bias: v_bias.to_string(),
            explanation: v.signal.clone(),
        });
    }

    // 6. Stochastic RSI
    if let Some(ref s) = stoch_rsi {
        let s_bias = match s.zone.as_str() {
            "oversold" => {
                score += 6.0;
                "bullish"
            }
            "overbought" => {
                score -= 6.0;
                "bearish"
            }
            _ => "neutral",
        };
        checks.push(IndicatorCheck {
            name: "Stochastic RSI".to_string(),
            value_text: format!("K {:.0} / D {:.0}", s.k, s.d),
            bias: s_bias.to_string(),
            explanation: s.signal.clone(),
        });
    }

    // 7. Orderbook & Lonjakan Volume
    let ob_bias = if orderbook.buyer_pressure_pct > 57.0 && volume.rvol >= 0.8 {
        score += 9.0;
        "bullish"
    } else if orderbook.seller_pressure_pct > 57.0 {
        score -= 9.0;
        "bearish"
    } else {
        "neutral"
    };
    checks.push(IndicatorCheck {
        name: "Orderbook & RVOL".to_string(),
        value_text: format!("Beli {:.0}% · Vol {:.1}x", orderbook.buyer_pressure_pct, volume.rvol),
        bias: ob_bias.to_string(),
        explanation: format!("{} ({} trx/mnt).", volume.status, activity.trades_last_1m),
    });

    let confluence_score = safe_clamp(score, 5.0, 96.0).round() as u8;
    let confluence_label = match confluence_score {
        76..=100 => "Sangat Kuat (Strong Buy)",
        60..=75 => "Cenderung Bullish",
        43..=59 => "Netral / Tunggu Konfirmasi",
        28..=42 => "Cenderung Bearish",
        _ => "Tekanan Jual Kuat (Hindari Buy)",
    }
    .to_string();

    // Hitung Zona Entry Bertahap (Scaling-In 40% + 60%) & TP1 / TP2 / SL berbasis ATR + Support/Resistance
    let sl_pct = safe_clamp(atr_pct * 2.4, 1.1, 2.5);
    let tp1_pct = safe_clamp(sl_pct * 1.45, 1.6, 3.2);
    let tp2_pct = safe_clamp(sl_pct * 2.5, 2.8, 5.5);

    // Entry 2 (Pullback Limit): pilih titik teraman antara Lower Bollinger, Tembok Beli, atau -0.7%
    let mut conservative_entry = last_price * 0.992;
    let mut conservative_note = "Antre Limit Order saat koreksi ringan (-0,8%)".to_string();
    if let Some(ref buy_wall) = orderbook.strongest_buy_wall {
        let dist = ((last_price - buy_wall.price) / last_price.max(1e-9)) * 100.0;
        if (0.3..=2.2).contains(&dist) {
            conservative_entry = buy_wall.price * 1.001;
            conservative_note = "Antre Limit tepat di atas Tembok Beli (Support Paus)".to_string();
        }
    } else if let Some(ref bb) = bollinger {
        if bb.lower > 0.0 && bb.lower < last_price {
            let dist = ((last_price - bb.lower) / last_price.max(1e-9)) * 100.0;
            if (0.3..=2.5).contains(&dist) {
                conservative_entry = bb.lower;
                conservative_note = "Antre Limit di area Lower Bollinger Band".to_string();
            }
        }
    }

    let tp1_price = last_price * (1.0 + tp1_pct / 100.0);
    let tp2_price = last_price * (1.0 + tp2_pct / 100.0);
    let sl_price = last_price * (1.0 - sl_pct / 100.0);
    let risk_reward = round2(tp2_pct / sl_pct.max(0.1));

    let entry_zones = vec![
        EntryZone {
            label: "Entry 1 (Cicil Awal)".to_string(),
            price: last_price,
            allocation_pct: 40,
            note: "Masuk 40% modal di harga sekarang jika candle mulai hijau".to_string(),
        },
        EntryZone {
            label: "Entry 2 (Antre Pullback)".to_string(),
            price: conservative_entry,
            allocation_pct: 60,
            note: conservative_note,
        },
    ];

    let mut strategy_steps = Vec::with_capacity(4);
    if confluence_score >= 60 {
        strategy_steps.push(
            "Konfluensi condong positif — hindari all-in sekaligus, pecah modal 40% di Entry 1 dan 60% antre Limit di Entry 2."
                .to_string(),
        );
    } else if confluence_score <= 42 {
        strategy_steps.push(
            "Tekanan jual masih dominan — lebih aman menunggu di Entry 2 (area Support) sampai RSI / StochRSI mulai melengkung naik."
                .to_string(),
        );
    } else {
        strategy_steps.push(
            "Sinyal masih netral — tunggu harga menembus EMA 9 atau pantulan jelas di area Entry 2 dengan dukungan volume."
                .to_string(),
        );
    }
    strategy_steps.push(format!(
        "Saat harga menyentuh TP 1 (+{:.1}%), jual 50% posisi untuk mengunci cuan bersih di atas fee Indodax (0,51%) lalu geser SL sisa koin ke harga BEP.",
        tp1_pct
    ));
    strategy_steps.push(format!(
        "Biarkan 50% sisa mengejar TP 2 (+{:.1}% / R:R 1:{:.1}), dan disiplin Cut Loss bila harga jebol di bawah batas SL (-{:.1}%).",
        tp2_pct, risk_reward, sl_pct
    ));

    DeepAnalysis {
        confluence_score,
        confluence_label,
        ema50_value: ema50_val,
        atr_value,
        atr_pct,
        macd,
        bollinger,
        stoch_rsi,
        vwap,
        volume,
        pivots,
        checks,
        entry_zones,
        tp1_price,
        tp1_pct: round2(tp1_pct),
        tp2_price,
        tp2_pct: round2(tp2_pct),
        sl_price,
        sl_pct: round2(sl_pct),
        risk_reward,
        strategy_steps,
    }
}

/// Mendeteksi pola Price Action Candlestick pada 3 candle terakhir untuk mencegah
/// kesalahan klasik pemula seperti "menangkap pisau jatuh" atau membeli puncak candle.
pub fn detect_candle_pattern(candles: &[CandlePoint]) -> (String, String) {
    if candles.len() < 3 {
        return ("Data candle belum cukup".to_string(), "neutral".to_string());
    }

    // Gunakan candle terakhir yang sudah terbentuk dan 2 candle sebelumnya
    let c2 = &candles[candles.len() - 1];
    let c1 = &candles[candles.len() - 2];
    let c0 = &candles[candles.len() - 3];

    let body1 = (c1.close - c1.open).abs();
    let range1 = (c1.high - c1.low).max(1e-12);
    let lower_wick1 = c1.open.min(c1.close) - c1.low;
    let upper_wick1 = c1.high - c1.open.max(c1.close);

    let body2 = (c2.close - c2.open).abs();
    let range2 = (c2.high - c2.low).max(1e-12);
    let lower_wick2 = c2.open.min(c2.close) - c2.low;
    let upper_wick2 = c2.high - c2.open.max(c2.close);

    let is_green0 = c0.close > c0.open;
    let is_green1 = c1.close > c1.open;
    let is_green2 = c2.close > c2.open;
    let is_red0 = c0.close < c0.open;
    let is_red1 = c1.close < c1.open;
    let is_red2 = c2.close < c2.open;

    // 1. Bullish Engulfing (Candle hijau besar menelan penuh candle merah sebelumnya)
    if is_red1 && is_green2 && c2.close > c1.open && c2.open <= c1.close && body2 > body1 * 1.05 {
        return (
            "Bullish Engulfing (Sinyal Balik Naik Kuat)".to_string(),
            "bullish".to_string(),
        );
    }

    // 2. Bearish Engulfing (Candle merah besar menelan penuh candle hijau sebelumnya)
    if is_green1 && is_red2 && c2.close < c1.open && c2.open >= c1.close && body2 > body1 * 1.05 {
        return (
            "Bearish Engulfing (Tekanan Jual Mendadak)".to_string(),
            "bearish".to_string(),
        );
    }

    // 3. Hammer / Pin Bar Bawah (Ekor bawah panjang >= 2x body — pembeli menahan kejatuhan)
    if (lower_wick2 >= body2 * 2.0 && lower_wick2 / range2 >= 0.55 && upper_wick2 <= range2 * 0.25)
        || (lower_wick1 >= body1 * 2.0
            && lower_wick1 / range1 >= 0.55
            && upper_wick1 <= range1 * 0.25
            && is_green2)
    {
        return (
            "Hammer / Pin Bar Bawah (Pembeli Menahan Harga)".to_string(),
            "bullish".to_string(),
        );
    }

    // 4. Shooting Star / Pin Bar Atas (Ekor atas panjang — penolakan keras dari penjual)
    if upper_wick2 >= body2 * 2.0 && upper_wick2 / range2 >= 0.55 && lower_wick2 <= range2 * 0.25 {
        return (
            "Shooting Star (Penolakan Atas — Rawan Turun)".to_string(),
            "bearish".to_string(),
        );
    }

    // 5. Tiga Candle Merah Beruntun (Pisau Jatuh — Dilarang tangkap sebelum berhenti!)
    if is_red0 && is_red1 && is_red2 && c2.close < c1.close && c1.close < c0.close {
        return (
            "3 Candle Merah Beruntun (Pisau Jatuh — Jangan Tangkap)".to_string(),
            "bearish".to_string(),
        );
    }

    // 6. Tiga Candle Hijau Beruntun (Momentum kuat, hati-hati kejar pucuk)
    if is_green0 && is_green1 && is_green2 && c2.close > c1.close && c1.close > c0.close {
        return (
            "3 Candle Hijau Beruntun (Momentum Naik — Jangan FOMO di Pucuk)".to_string(),
            "bullish".to_string(),
        );
    }

    // 7. Rebound awal (Candle sebelumnya merah, candle aktif mulai hijau di atas titik tengah)
    if is_red1 && is_green2 && c2.close > (c1.open + c1.close) * 0.5 {
        return (
            "Awal Pantulan Hijau (Menunggu Penutupan Candle)".to_string(),
            "bullish".to_string(),
        );
    }

    ("Konsolidasi / Belum Ada Pola Pembalikan Jelas".to_string(), "neutral".to_string())
}

/// Mesin Analisis Realistis Berbasis Chart Aktif (`1m`, `3m`, atau `5m`).
/// Fokus utama:
/// 1. Membaca struktur nyata chart yang sedang dipilih (Swing Low/High 25 candle, EMA 9/21/50, RSI, MACD, Pola Candle)
/// 2. Menghitung Harga Entry Limit realistis (antre di Support/EMA agar tidak langsung minus oleh spread & pucuk)
/// 3. Menghitung Target TP1/TP2 & SL yang benar-benar realistis untuk durasi timeframe aktif (`1m`, `3m`, `5m`)
/// 4. Menyajikan proyeksi skenario ke depan (Skenario Naik vs Skenario Batal) + konteks 15m, BTC & Berita Indodax
///    tanpa memblokir seluruh koin secara buta saat pasar harian sedang merah.
#[allow(clippy::too_many_arguments)]
pub fn build_trade_advisor(
    symbol: &str,
    timeframe: &str,
    ref_price: f64,
    closed_candles: &[CandlePoint],
    closed_candles_15m: &[CandlePoint],
    closed_rsi: &RsiSnapshot,
    closed_deep: &DeepAnalysis,
    orderbook: &OrderbookAnalysis,
    activity: &MarketActivity,
    btc_change_24h: f64,
    indodax_green_pct: u8,
    live_spread_pct: f64,
    news_sentiment: &str,
    news_headline: Option<String>,
    signal_candle_time: i64,
    next_candle_close_ts: i64,
    change_24h_percent: f64,
    drop_from_high_pct: f64,
) -> TradeAdvisor {
    let last_price = ref_price;
    let candles = closed_candles;
    let candles_15m = closed_candles_15m;
    let rsi = closed_rsi;
    let deep = closed_deep;
    const INDODAX_TAKER_FEE_PCT: f64 = 0.51;
    let total_cost_pct = round2(live_spread_pct + INDODAX_TAKER_FEE_PCT);

    // 1. Parameter realistis spesifik sesuai timeframe chart yang dipilih (1m / 3m / 5m / 15m)
    let (timeframe_label, horizon_text, tp1_min, tp1_max, sl_min, sl_max) = match timeframe {
        "1" => (
            "Chart 1 Menit · Scalp Cepat (5–20 mnt)".to_string(),
            "5–20 menit",
            0.95_f64,
            1.9_f64,
            0.75_f64,
            1.25_f64,
        ),
        "3" => (
            "Chart 3 Menit · Scalp Seimbang (15–45 mnt)".to_string(),
            "15–45 menit",
            1.2_f64,
            2.6_f64,
            0.9_f64,
            1.55_f64,
        ),
        "15" => (
            "Chart 15 Menit · Swing/Breakout (1–6 jam)".to_string(),
            "1–6 jam",
            2.1_f64,
            5.8_f64,
            1.45_f64,
            2.75_f64,
        ),
        _ => (
            "Chart 5 Menit · Intraday Scalp (30–90 mnt)".to_string(),
            "30–90 menit",
            1.5_f64,
            3.6_f64,
            1.1_f64,
            1.95_f64,
        ),
    };

    // 2. Hitung Swing Low & Swing High nyata dari 25 candle terakhir di chart yang sedang dilihat
    let swing_window = if candles.len() > 25 {
        &candles[candles.len() - 25..]
    } else {
        candles
    };

    let swing_low = swing_window
        .iter()
        .map(|c| c.low)
        .filter(|&v| v > 0.0)
        .fold(f64::INFINITY, f64::min);
    let swing_low = if swing_low.is_finite() {
        swing_low
    } else {
        last_price * 0.99
    };

    let swing_high = swing_window
        .iter()
        .map(|c| c.high)
        .filter(|&v| v > 0.0)
        .fold(0.0_f64, f64::max);
    let swing_high = if swing_high > 0.0 {
        swing_high
    } else {
        last_price * 1.015
    };

    let swing_span = (swing_high - swing_low).max(1e-12);
    let pos_in_swing = safe_clamp((last_price - swing_low) / swing_span, 0.0, 1.0);

    // 3. Evaluasi struktur chart aktif (EMA 9/21/50 + RSI + Arah RSI + Pola Candle + MACD)
    let ema9_now = calculate_ema(candles, 9).last().map(|p| p.value);
    let ema21_now = calculate_ema(candles, 21).last().map(|p| p.value);
    let chart_uptrend = match (ema9_now, ema21_now) {
        (Some(e9), Some(e21)) => e9 >= e21 && last_price >= e21 * 0.998,
        _ => false,
    };
    let chart_downtrend = match (ema9_now, ema21_now) {
        (Some(e9), Some(e21)) => e9 < e21 && last_price < e9,
        _ => false,
    };

    let rsi_val = rsi.value.unwrap_or(50.0);
    let rsi_turning_up = if rsi.series.len() >= 2 {
        rsi.series[rsi.series.len() - 1].value >= rsi.series[rsi.series.len() - 2].value
    } else {
        false
    };
    let macd_bullish = deep
        .macd
        .as_ref()
        .map(|m| m.trend == "bullish" || m.histogram > 0.0)
        .unwrap_or(false);

    let (candle_pattern, candle_pattern_bias) = detect_candle_pattern(candles);

    // 4. Evaluasi Tren 15 Menit sebagai referensi konteks (bukan pemblokir mutlak untuk scalp pendek)
    let ema9_15m = calculate_ema(candles_15m, 9);
    let ema21_15m = calculate_ema(candles_15m, 21);
    let rsi_15m = calculate_rsi_wilder(candles_15m, 14);
    let r15_txt = rsi_15m
        .value
        .map(|v| format!("{:.1}", v))
        .unwrap_or_else(|| "-".to_string());

    let (mtf_trend_15m, mtf_summary) = match (
        ema9_15m.last().map(|p| p.value),
        ema21_15m.last().map(|p| p.value),
    ) {
        (Some(e9), Some(e21)) if e9 > e21 && last_price >= e21 => (
            "bullish".to_string(),
            format!("Tren 15m NAIK (RSI 15m: {})", r15_txt),
        ),
        (Some(e9), Some(e21)) if e9 < e21 && last_price < e21 => (
            "bearish".to_string(),
            format!("Tren 15m TURUN (RSI 15m: {}) — cocok scalp pantulan cepat", r15_txt),
        ),
        (Some(_), Some(_)) => (
            "neutral".to_string(),
            format!("Tren 15m SIDEWAYS (RSI 15m: {})", r15_txt),
        ),
        _ => (
            "neutral".to_string(),
            "Tren 15m netral".to_string(),
        ),
    };

    // 5. Hitung Harga Entry Limit Realistis (sedikit di bawah harga live atau di Support/EMA terdekat)
    let mut ideal_entry_price = last_price;
    if last_price > 0.0 {
        if pos_in_swing <= 0.35 {
            // Harga sudah dekat area bawah swing -> antre Limit tipis di bawah harga live / tepat di atas Bid Wall
            ideal_entry_price = last_price * 0.9985;
            if let Some(ref wall) = orderbook.strongest_buy_wall {
                let dist = ((last_price - wall.price) / last_price) * 100.0;
                if (0.05..=0.9).contains(&dist) {
                    ideal_entry_price = wall.price * 1.0005;
                }
            }
        } else if chart_uptrend {
            // Sedang tren naik -> antre pullback tipis ke EMA 9 agar tidak beli pucuk
            let target = ema9_now.unwrap_or(last_price * 0.996).min(last_price * 0.998);
            let max_pullback = last_price * 0.992;
            ideal_entry_price = target.max(max_pullback);
        } else {
            // Harga di tengah/atas rentang -> antre di Support swing bawah atau EMA 21
            let mid_support = swing_low + swing_span * 0.28;
            ideal_entry_price = safe_clamp(mid_support, last_price * 0.985, last_price * 0.995);
        }
    }
    let entry_discount_pct = if last_price > 0.0 {
        round2(((ideal_entry_price - last_price) / last_price) * 100.0)
    } else {
        0.0
    };

    // 6. Hitung Target TP 1, TP 2, dan SL yang REALISTIS terhadap Swing High/Low & ATR chart aktif
    let base_sl_pct = safe_clamp(deep.atr_pct * 2.1, sl_min, sl_max);
    let swing_sl_dist = if ideal_entry_price > 0.0 && swing_low < ideal_entry_price {
        (((ideal_entry_price - swing_low) / ideal_entry_price) * 100.0) + 0.15
    } else {
        base_sl_pct
    };
    let realistic_sl_pct = round2(safe_clamp(swing_sl_dist, sl_min, sl_max));

    // Pastikan TP1 selalu realistis bisa tersentuh (mempertimbangkan Swing High & Sell Wall)
    // sekaligus tetap menutup biaya fee + spread Indodax tanpa pernah panic saat spread > 0,94%!
    let capped_spread_for_tp = safe_clamp(live_spread_pct, 0.0, 6.0);
    let min_profitable_tp1 = (capped_spread_for_tp + INDODAX_TAKER_FEE_PCT + 0.45).max(tp1_min);
    let effective_tp1_max = tp1_max.max(min_profitable_tp1 + 0.5);
    let swing_tp_dist = if ideal_entry_price > 0.0 && swing_high > ideal_entry_price {
        ((swing_high - ideal_entry_price) / ideal_entry_price) * 100.0 * 0.88
    } else {
        min_profitable_tp1 + 0.4
    };

    let mut tp1_pct = safe_clamp(swing_tp_dist, min_profitable_tp1, effective_tp1_max);
    if let Some(ref sell_wall) = orderbook.strongest_sell_wall {
        let wall_dist = ((sell_wall.price - ideal_entry_price) / ideal_entry_price.max(1e-9)) * 100.0;
        if wall_dist >= min_profitable_tp1 && wall_dist <= effective_tp1_max {
            tp1_pct = (wall_dist - 0.1).max(min_profitable_tp1);
        }
    }
    let realistic_tp1_pct = round2(tp1_pct);
    let realistic_tp1_net_pct = round2(realistic_tp1_pct - INDODAX_TAKER_FEE_PCT);
    let tp2_min = realistic_tp1_pct + 0.6;
    let tp2_max = (effective_tp1_max * 1.65).max(tp2_min + 0.4);
    let realistic_tp2_pct = round2(safe_clamp(realistic_tp1_pct * 1.65, tp2_min, tp2_max));

    let realistic_tp1_price = ideal_entry_price * (1.0 + realistic_tp1_pct / 100.0);
    let realistic_tp2_price = ideal_entry_price * (1.0 + realistic_tp2_pct / 100.0);
    let realistic_sl_price = ideal_entry_price * (1.0 - realistic_sl_pct / 100.0);

    // 7. Penilaian Skor Ketat Anti-Minus (Mulai netral 50 — wajib bukti nyata, tidak asal beri Buy!)
    let mut red_flags: Vec<String> = Vec::new();
    let mut green_flags: Vec<String> = Vec::new();
    let mut safety: i32 = 50;

    // Faktor utama: struktur chart yang sedang dipilih user
    if chart_uptrend {
        safety += 15;
        green_flags.push(format!(
            "Struktur chart {}m sedang NAIK (EMA 9 di atas EMA 21).",
            timeframe
        ));
    } else if chart_downtrend {
        safety -= 18;
        red_flags.push(format!(
            "Chart {}m sedang TREN TURUN (EMA 9 < EMA 21 & harga di bawah EMA 9) — dilarang melawan tren!",
            timeframe
        ));
    } else if pos_in_swing <= 0.35 && rsi_val <= 40.0 && rsi_turning_up {
        safety += 10;
        green_flags.push(format!(
            "Harga di area bawah swing {}m ({:.0}% rentang) & RSI mulai melengkung naik.",
            timeframe,
            pos_in_swing * 100.0
        ));
    }

    if candle_pattern_bias == "bullish" {
        safety += 12;
        green_flags.push(format!("Pola candle mendukung: {}.", candle_pattern));
    } else if candle_pattern_bias == "bearish" {
        safety -= 15;
        red_flags.push(format!("Pola candle waspada: {}.", candle_pattern));
    }

    if macd_bullish {
        safety += 8;
        green_flags.push("MACD menunjukkan momentum dorongan naik.".to_string());
    }

    if rsi_val > 70.0 {
        safety -= 22;
        red_flags.push(format!(
            "RSI {}m sudah Overbought ({:.1}) — jangan kejar harga di pucuk!",
            timeframe, rsi_val
        ));
    } else if rsi_val <= 38.0 && rsi_turning_up {
        safety += 12;
        green_flags.push(format!(
            "RSI {}m di area murah ({:.1}) dan mulai melengkung naik.",
            timeframe, rsi_val
        ));
    } else if (40.0..=62.0).contains(&rsi_val) && chart_uptrend {
        safety += 8;
        green_flags.push(format!("RSI {}m di zona sehat ({:.1}) untuk lanjut naik.", timeframe, rsi_val));
    }

    // Orderbook, Likuiditas Nyata 15m/500-Trade, & Spread (Anti-Flicker: koin Rp 1M+ tidak boleh ditolak hanya karena jeda 60 detik!)
    let recent_flow_idr = activity.recent_buy_idr + activity.recent_sell_idr;
    let truly_illiquid = activity.level == "quiet" && recent_flow_idr < 15_000_000.0;

    if truly_illiquid {
        safety -= 20;
        red_flags.push(format!(
            "Transaksi sangat sepi (aliran order hanya Rp {:.1} Jt) — rawan order lambat laku.",
            recent_flow_idr / 1_000_000.0
        ));
    } else if orderbook.buyer_pressure_pct >= 53.0 {
        safety += 9;
        green_flags.push(format!(
            "Tekanan beli Orderbook tebal ({:.1}% Bid) & likuiditas aktif (Rp {:.0} Jt perputaran terbaru).",
            orderbook.buyer_pressure_pct,
            (recent_flow_idr / 1_000_000.0).max(1.0)
        ));
    } else if orderbook.seller_pressure_pct >= 62.0 {
        safety -= 10;
        red_flags.push(format!(
            "Antrean jual cukup tebal ({:.1}% Ask) — ambil TP 1 lebih cepat.",
            orderbook.seller_pressure_pct
        ));
    }

    if live_spread_pct > 0.45 {
        safety -= 16;
        red_flags.push(format!(
            "Spread lebar ({:.2}%). WAJIB antre Limit Order, JANGAN klik Market Buy!",
            live_spread_pct
        ));
    } else if live_spread_pct <= 0.20 {
        safety += 7;
        green_flags.push(format!(
            "Spread tipis ({:.2}%) — sangat ideal untuk scalping harian.",
            live_spread_pct
        ));
    }

    // Konteks Makro (15m, BTC, Breadth, Berita) -> Pengaman Anti-Minus Ketat
    if mtf_trend_15m == "bullish" {
        safety += 10;
        green_flags.push(mtf_summary.clone());
    } else if mtf_trend_15m == "bearish" {
        safety -= 16;
        red_flags.push(
            "Tren besar 15 Menit sedang TURUN — risiko lanjut jebol sangat tinggi jika memaksa beli."
                .to_string(),
        );
    }

    if btc_change_24h <= -3.0 || indodax_green_pct < 28 {
        safety -= 16;
        red_flags.push(format!(
            "PASAR SEDANG MERAH DERAS (BTC {:.1}%, hanya {}% koin hijau) — sangat berisiko beli saat market jatuh!",
            btc_change_24h, indodax_green_pct
        ));
    } else if btc_change_24h >= 0.5 {
        safety += 6;
        green_flags.push(format!("BTC/IDR positif (+{:.1}%), mendukung kenaikan altcoin.", btc_change_24h));
    }

    let news_note = match (news_sentiment, news_headline.as_ref()) {
        ("bearish", Some(hl)) => {
            safety -= 10;
            red_flags.push(format!("Berita Indodax bernada waspada: \"{}\".", hl));
            format!("Berita Indodax waspada: \"{}\"", hl)
        }
        ("bullish", Some(hl)) => {
            safety += 8;
            green_flags.push(format!("Katalis berita positif Indodax: \"{}\".", hl));
            format!("Katalis positif Indodax: \"{}\"", hl)
        }
        (_, Some(hl)) => format!("Berita Indodax: \"{}\"", hl),
        _ => format!("Tidak ada berita negatif untuk {} di Indodax hari ini.", symbol),
    };

    // Deteksi JEBAKAN VOLUME / DISTRIBUSI PAUS (seperti kasus EDEN: volume besar tapi 70%+ transaksi JUAL & rontok dari High 24j!)
    let is_dump_volume_trap = drop_from_high_pct <= -15.0
        || activity.sell_volume_pct >= 62.0
        || change_24h_percent <= -6.0;

    if is_dump_volume_trap {
        safety -= 28;
        red_flags.push(format!(
            "BAHAYA JEBAKAN VOLUME / DUMPING: Harga sudah turun {:.1}% dari puncak 24j (24j {:+.1}%) & arus transaksi {:.0}% JUAL vs {:.0}% Beli — JANGAN MASUK!",
            drop_from_high_pct, change_24h_percent, activity.sell_volume_pct, activity.buy_volume_pct
        ));
    } else if activity.buy_volume_pct >= 60.0 {
        safety += 8;
        green_flags.push(format!(
            "Arus transaksi live Indodax dominan BELI ({:.0}% Beli vs {:.0}% Jual).",
            activity.buy_volume_pct, activity.sell_volume_pct
        ));
    }

    let raw_safety_score = safety.clamp(10, 96) as u8;

    // 8. Tentukan Keputusan Realistis + Jenis Setup
    let entry_str = format_idr_inline(ideal_entry_price);
    let tp1_str = format_idr_inline(realistic_tp1_price);
    let tp2_str = format_idr_inline(realistic_tp2_price);
    let sl_str = format_idr_inline(realistic_sl_price);
    let swing_low_str = format_idr_inline(swing_low);
    let swing_high_str = format_idr_inline(swing_high);

    let is_falling_knife = candle_pattern.contains("Pisau Jatuh")
        || (chart_downtrend && candle_pattern_bias == "bearish" && !rsi_turning_up)
        || (chart_downtrend && mtf_trend_15m == "bearish");
    let macro_crash_block = (btc_change_24h <= -3.0 && mtf_trend_15m == "bearish")
        || (indodax_green_pct < 32 && !chart_uptrend);
    let confirmed_oversold_bounce = rsi_val <= 36.0
        && rsi_turning_up
        && candle_pattern_bias == "bullish"
        && orderbook.buyer_pressure_pct >= 55.0
        && activity.buy_volume_pct >= 56.0;
    let healthy_fee_edge = realistic_tp1_net_pct >= 0.85 && live_spread_pct <= 0.38;
    let rel_vs_btc_chart = change_24h_percent - btc_change_24h;
    let healthy_market_context = indodax_green_pct >= 36
        || (change_24h_percent >= 0.4 && rel_vs_btc_chart >= 1.5 && activity.buy_volume_pct >= 58.0);
    let can_buy = raw_safety_score >= 72
        && green_flags.len() >= 3
        && green_flags.len() > red_flags.len()
        && !chart_downtrend
        && !macro_crash_block
        && !is_dump_volume_trap
        && news_sentiment != "bearish"
        && healthy_fee_edge
        && healthy_market_context
        && activity.buy_volume_pct >= 54.0
        && orderbook.buyer_pressure_pct >= 50.0
        && (mtf_trend_15m == "bullish" || confirmed_oversold_bounce);

    let (action, action_label, setup_type, order_type, wait_condition) = if is_dump_volume_trap {
        (
            "avoid".to_string(),
            "BAHAYA JEBAKAN VOLUME JUAL (DUMP) — DILARANG MASUK!".to_string(),
            "Distribusi / Buang Barang".to_string(),
            "DILARANG BELI (VOLUME JUAL DOMINAN)".to_string(),
            format!(
                "Volume besar pada {} BUKAN tanda naik — harga sudah rontok {:.1}% dari puncak 24j & {:.0}% transaksi live adalah PENJUALAN. Tahan Rupiah Anda agar tidak minus!",
                symbol, drop_from_high_pct, activity.sell_volume_pct
            ),
        )
    } else if rsi_val > 68.0 || pos_in_swing > 0.90 {
        (
            "take_profit".to_string(),
            "AREA PUCUK — JANGAN BELI / AMBIL PROFIT".to_string(),
            "Tunggu Koreksi".to_string(),
            "JANGAN KEJAR HARGA ATAS".to_string(),
            format!(
                "Harga sudah dekat puncak swing {}m ({}). Jangan beli di pucuk — tunggu koreksi sehat ke area {} terlebih dahulu.",
                timeframe, swing_high_str, entry_str
            ),
        )
    } else if truly_illiquid
        || live_spread_pct > 0.50
        || is_falling_knife
        || macro_crash_block
        || raw_safety_score < 48
    {
        (
            "avoid".to_string(),
            "JANGAN BELI — SEPI / TREN TURUN / RAWAN MINUS".to_string(),
            "Mode Proteksi Modal".to_string(),
            "TAHAN SALDO RUPIAH (JANGAN MASUK)".to_string(),
            format!(
                "Likuiditas sepi, spread lebar ({:.2}%), atau tren {}m/15m sedang turun. Tahan Rupiah Anda! Baru evaluasi lagi jika arus beli aktif & candle {}m tutup kuat di atas EMA 21.",
                live_spread_pct, timeframe, timeframe
            ),
        )
    } else if can_buy {
        let setup = if chart_uptrend {
            "Ikuti Tren Sehat"
        } else {
            "Pantulan Terkonfirmasi"
        };
        (
            "buy".to_string(),
            format!("LAYAK BELI ({}) — ANTRE LIMIT {}", setup.to_uppercase(), entry_str),
            setup.to_string(),
            format!("LIMIT BUY (MAKER) DI {}", entry_str),
            format!(
                "Konfirmasi multi-indikator valid (Skor {}/100, Beli {:.0}% vs Jual {:.0}%)! Pasang antrean Limit Beli di {} dengan TP 1 di {} (+{:.2}% · Net +{:.2}%) dan SL wajib di {}.",
                raw_safety_score.max(72), activity.buy_volume_pct, activity.sell_volume_pct, entry_str, tp1_str, realistic_tp1_pct, realistic_tp1_net_pct, sl_str
            ),
        )
    } else {
        (
            "wait".to_string(),
            "TUNGGU KONFIRMASI — BELUM LAYAK BELI".to_string(),
            "Pantau Saja (Belum Entry)".to_string(),
            "JANGAN MASUK DULU — TUNGGU KONFIRMASI".to_string(),
            format!(
                "Konfirmasi belum lengkap (Skor {}/100). Syarat anti-rugi: tren 15m naik, arus beli ≥ 54%, spread ≤ 0,35%, & net profit setelah fee ≥ 0,85%. Tahan Rupiah dulu!",
                raw_safety_score.min(64)
            ),
        )
    };

    // SINKRONISASI KETAT SKOR VS KEPUTUSAN (Anti-Kontradiksi: avoid TIDAK BOLEH pernah tampil skor 86!)
    let safety_score: u8 = match action.as_str() {
        "avoid" => raw_safety_score.min(38),
        "take_profit" => raw_safety_score.min(48),
        "wait" => raw_safety_score.min(64),
        "buy" => raw_safety_score.max(72),
        _ => raw_safety_score.min(60),
    };

    // 9. Proyeksi Arah Ke Depan Spesifik Timeframe (Skenario Naik vs Skenario Batal)
    let bullish_scenario = format!(
        "Selama chart {}m bertahan di atas Support {}, dalam {} ke depan harga berpeluang menguji TP 1 {} (+{:.2}%) hingga TP 2 {} (+{:.2}%).",
        timeframe, swing_low_str, horizon_text, tp1_str, realistic_tp1_pct, tp2_str, realistic_tp2_pct
    );

    let bearish_scenario = format!(
        "Skenario BATAL jika candle {}m tutup di bawah {}. Harga berisiko lanjut melemah — segera Cut Loss disiplin di {} (-{:.2}%) agar rugi tidak melebar.",
        timeframe, swing_low_str, sl_str, realistic_sl_pct
    );

    // 10. Langkah Eksekusi Harian yang Nyata & Realistis
    let action_plan = vec![
        format!(
            "Antre LIMIT ORDER (bukan Instant/Market) di {} ({:+.2}% dari harga live) agar tidak langsung rugi spread {:.2}%.",
            entry_str, entry_discount_pct, live_spread_pct
        ),
        format!(
            "Begitu terbeli, langsung pasang antrean jual TP 1 di {} (+{:.2}% kotor / estimasi +{:.2}% bersih setelah fee) — ambil profit cepat sesuai durasi {}m ({}).",
            tp1_str, realistic_tp1_pct, realistic_tp1_net_pct, timeframe, horizon_text
        ),
        format!(
            "Jika harga tembus TP 1, sisakan sebagian kecil menuju TP 2 ({}), atau jual 100% di TP 1 jika BTC masih merah agar profit harian langsung aman di saldo Rupiah.",
            tp2_str
        ),
        format!(
            "Disiplin Cut Loss di {} (-{:.2}%). Target realistis harian: cukup 1–3 setup bersih (+0,8% s/d +1,5% bersih per transaksi), lalu berhenti saat target tercapai.",
            sl_str, realistic_sl_pct
        ),
    ];

    TradeAdvisor {
        action,
        action_label,
        setup_type,
        timeframe_label,
        safety_score,
        order_type,
        ideal_entry_price,
        entry_discount_pct,
        realistic_tp1_price,
        realistic_tp1_pct,
        realistic_tp1_net_pct,
        realistic_tp2_price,
        realistic_tp2_pct,
        realistic_sl_price,
        realistic_sl_pct,
        swing_low,
        swing_high,
        bullish_scenario,
        bearish_scenario,
        mtf_trend_15m,
        mtf_summary,
        candle_pattern,
        candle_pattern_bias,
        btc_change_24h,
        indodax_green_pct,
        live_spread_pct,
        total_cost_pct,
        news_sentiment: news_sentiment.to_string(),
        news_headline,
        news_note,
        red_flags,
        green_flags,
        wait_condition,
        action_plan,
        signal_candle_time,
        next_candle_close_ts,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_candles(closes: &[f64]) -> Vec<CandlePoint> {
        closes
            .iter()
            .enumerate()
            .map(|(i, &c)| CandlePoint {
                time: 1_700_000_000 + (i as i64 * 60),
                open: c,
                high: c * 1.005,
                low: c * 0.995,
                close: c,
                volume: 10.0,
            })
            .collect()
    }

    #[test]
    fn test_ema_calculation() {
        let closes = vec![10.0, 11.0, 12.0, 13.0, 14.0, 15.0];
        let candles = make_candles(&closes);
        let ema3 = calculate_ema(&candles, 3);
        assert_eq!(ema3.len(), 4);
        assert!((ema3[0].value - 11.0).abs() < 1e-9);
        assert!((ema3[1].value - 12.0).abs() < 1e-9);
    }

    #[test]
    fn test_rsi_wilder_uptrend_is_overbought() {
        let closes: Vec<f64> = (0..25).map(|i| 100.0 + i as f64 * 2.0).collect();
        let candles = make_candles(&closes);
        let rsi = calculate_rsi_wilder(&candles, 14);
        assert_eq!(rsi.zone, "overbought");
        assert!(rsi.value.unwrap() > 99.0);
    }

    #[test]
    fn test_macd_and_bollinger() {
        let closes: Vec<f64> = (0..50).map(|i| 100.0 + i as f64 * 1.5).collect();
        let candles = make_candles(&closes);
        assert!(calculate_macd(&candles).is_some());
        assert!(calculate_bollinger_bands(&candles, 20, 2.0).is_some());
    }
}
