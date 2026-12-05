//! Modul perhitungan indikator teknikal dengan presisi `f64`:
//! - EMA (Exponential Moving Average) periode 9 dan 21
//! - RSI (Relative Strength Index) periode 14 menggunakan metode Wilder's Smoothing

use crate::models::{CandlePoint, IndicatorPoint, RsiSnapshot};

/// Menghitung Exponential Moving Average (EMA) untuk periode tertentu (misal: 9 atau 21).
///
/// Rumus:
/// 1. Titik awal EMA (indeks `period - 1`) = SMA (Simple Moving Average) dari `period` candle pertama.
/// 2. Multiplier `k = 2.0 / (period + 1)`.
/// 3. Untuk setiap candle berikutnya: `EMA_t = (Close_t - EMA_{t-1}) * k + EMA_{t-1}`.
pub fn calculate_ema(candles: &[CandlePoint], period: usize) -> Vec<IndicatorPoint> {
    if period == 0 || candles.len() < period {
        return Vec::new();
    }

    let multiplier = 2.0 / (period as f64 + 1.0);
    let mut result = Vec::with_capacity(candles.len() - period + 1);

    // Langkah 1: Hitung SMA awal sebagai benih (seed) EMA pertama
    let initial_sum: f64 = candles[..period].iter().map(|c| c.close).sum();
    let mut ema = initial_sum / period as f64;

    result.push(IndicatorPoint {
        time: candles[period - 1].time,
        value: ema,
    });

    // Langkah 2: Terapkan rumus eksponensial ke seluruh candle selanjutnya
    for candle in &candles[period..] {
        ema = (candle.close - ema) * multiplier + ema;
        result.push(IndicatorPoint {
            time: candle.time,
            value: ema,
        });
    }

    result
}

/// Menghitung RSI(14) menggunakan metode **Wilder's Smoothing** (standar TradingView & Indodax).
///
/// Rumus Wilder's Smoothing:
/// 1. Hitung perubahan harga antar candle: `delta = close[i] - close[i - 1]`.
///    - Jika `delta > 0`: `gain = delta`, `loss = 0`.
///    - Jika `delta < 0`: `gain = 0`, `loss = -delta`.
/// 2. Rata-rata awal (indeks `period`): rata-rata aritmatika dari `period` gain & loss pertama.
/// 3. Smoothing Wilder untuk indeks selanjutnya (`i > period`):
///    - `avg_gain = (avg_gain * (period - 1) + gain) / period`
///    - `avg_loss = (avg_loss * (period - 1) + loss) / period`
/// 4. `RS = avg_gain / avg_loss`, lalu `RSI = 100.0 - (100.0 / (1.0 + RS))`.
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

    // Langkah 1 & 2: Akumulasi gain & loss untuk periode awal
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

    // Langkah 3: Wilder's Running Moving Average (RMA) untuk sisa candle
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

    let latest = series.last().map(|pt| (pt.value * 100.0).round() / 100.0);
    let (zone, signal) = classify_rsi(latest);

    RsiSnapshot {
        value: latest,
        signal,
        zone,
        series,
    }
}

/// Menghitung nilai RSI dari pasangan `avg_gain` dan `avg_loss` dengan penanganan kasus ekstrem.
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

/// Mengklasifikasikan nilai RSI menjadi zona visual & sinyal Bahasa Indonesia ramah pemula.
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
        None => (
            "neutral".to_string(),
            "Data Belum Cukup".to_string(),
        ),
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
                high: c,
                low: c,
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
        // SMA awal dari [10, 11, 12] = 11.0
        assert!((ema3[0].value - 11.0).abs() < 1e-9);
        // Multiplier k = 2/(3+1) = 0.5 -> (13 - 11)*0.5 + 11 = 12.0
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
    fn test_rsi_wilder_downtrend_is_oversold() {
        let closes: Vec<f64> = (0..25).map(|i| 200.0 - i as f64 * 3.0).collect();
        let candles = make_candles(&closes);
        let rsi = calculate_rsi_wilder(&candles, 14);
        assert_eq!(rsi.zone, "oversold");
        assert!(rsi.value.unwrap() < 1.0);
    }
}
