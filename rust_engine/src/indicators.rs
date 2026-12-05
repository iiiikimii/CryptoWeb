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
    VolumeAnalysis, VwapSnapshot,
};

#[inline]
fn round2(v: f64) -> f64 {
    (v * 100.0).round() / 100.0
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

    let confluence_score = score.clamp(5.0, 96.0).round() as u8;
    let confluence_label = match confluence_score {
        76..=100 => "Sangat Kuat (Strong Buy)",
        60..=75 => "Cenderung Bullish",
        43..=59 => "Netral / Tunggu Konfirmasi",
        28..=42 => "Cenderung Bearish",
        _ => "Tekanan Jual Kuat (Hindari Buy)",
    }
    .to_string();

    // Hitung Zona Entry Bertahap (Scaling-In 40% + 60%) & TP1 / TP2 / SL berbasis ATR + Support/Resistance
    let sl_pct = (atr_pct * 2.4).clamp(1.1, 2.5);
    let tp1_pct = (sl_pct * 1.45).clamp(1.6, 3.2);
    let tp2_pct = (sl_pct * 2.5).clamp(2.8, 5.5);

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
