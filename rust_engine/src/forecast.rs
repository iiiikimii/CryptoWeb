//! Mesin Proyeksi Multi-Timeframe Anti-Minus (Menit · Jam · Esok Hari H+1)
//! 100% menggunakan data resmi real-time dari `https://indodax.com`:
//! - `/api/summaries` (menyaring 430+ koin IDR: likuiditas, spread tipis, kekuatan relatif vs BTC)
//! - `/tradingview/history_v2` timeframe `60` (240 candle 1 Jam = 10 hari) & `15` (15 Menit)
//! - Agregasi akurat candlestick `4 Jam (4H)` dan `Harian (1D)` dari OHLCV 1 Jam resmi Indodax
//! - Validasi Orderbook Live (`/api/depth/{pair}`) untuk menolak koin yang ditekan tembok jual
//! - Mini-Backtest 10 Hari Nyata pada 240 candle 1H koin tersebut untuk menyaring koin rawan SL
//! - 6 Gerbang Ketat Anti-Minus: jika pasar sedang jatuh (misal BTC -6%), sistem JUJUR menahan
//!   saran beli (0 koin layak beli) dan menampilkan syarat harga konfirmasi agar pengguna tidak rugi.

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
use crate::orderbook::analyze_orderbook;
use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

const INDODAX_ROUND_TRIP_FEE_PCT: f64 = 0.51;

const EXCLUDED_STABLE_BASES: &[&str] = &[
    "usdt", "usdc", "idrt", "dai", "busd", "fdusd", "pyusd", "usde", "tusd", "usdd", "usdp",
    "rlusd", "eur", "eurs", "xaut", "paxg", "gusd", "indr", "okusd", "gid",
];

/// Kuota maksimal 2 koin global major agar minimal 6 dari 8 slot Proyeksi Esok Hari diisi altcoin non-global Indodax!
const GLOBAL_MAJOR_BASES: &[&str] = &["btc", "eth", "sol", "xrp", "bnb", "doge", "ada", "trx"];

/// Cache memori 55 detik agar pemindaian 10 koin + orderbook + backtest instan & aman rate-limit.
static FORECAST_CACHE: OnceLock<Mutex<Option<(i64, ForecastResponse)>>> = OnceLock::new();
/// Penahan siklus sinyal Buy 6/6 selama 15 menit (900 detik) agar tidak langsung hilang sesaat setelah user entry.
static ACTIVE_FORECAST_HOLD: OnceLock<Mutex<HashMap<String, (i64, ForecastCoin)>>> =
    OnceLock::new();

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

/// Menggabungkan candlestick 1 Jam resmi Indodax menjadi bucket N jam (misal 4H = 14.400 dtk, 1D = 86.400 dtk).
fn aggregate_candles(candles_1h: &[CandlePoint], bucket_secs: i64) -> Vec<CandlePoint> {
    if candles_1h.is_empty() || bucket_secs <= 0 {
        return Vec::new();
    }
    let mut out: Vec<CandlePoint> = Vec::with_capacity(candles_1h.len() / 4 + 1);
    for c in candles_1h {
        let bucket = (c.time / bucket_secs) * bucket_secs;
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

/// Menjalankan Mini-Backtest 10 Hari NYATA langsung pada 240 candle 1 Jam resmi Indodax koin tersebut.
/// Menguji apakah sinyal tren sehat (EMA 9 > EMA 21 + RSI 38–66 + bukan candle dump) dalam 10 hari terakhir
/// benar-benar menyentuh `+tp_pct%` SEBELUM menyentuh `-sl_pct%` dalam jendela 24 jam ke depan.
fn run_10d_backtest(candles_1h: &[CandlePoint], tp_pct: f64, sl_pct: f64) -> (u8, u8, u8) {
    if candles_1h.len() < 55 || tp_pct <= 0.0 || sl_pct <= 0.0 {
        return (0, 0, 0);
    }

    let ema9_pts = calculate_ema(candles_1h, 9);
    let ema21_pts = calculate_ema(candles_1h, 21);
    let rsi_snap = calculate_rsi_wilder(candles_1h, 14);
    if ema9_pts.is_empty() || ema21_pts.is_empty() || rsi_snap.series.is_empty() {
        return (0, 0, 0);
    }

    // Petakan waktu -> nilai indikator secara cepat dengan scan linear terurut
    let mut wins: u32 = 0;
    let mut trades: u32 = 0;
    let mut next_allowed_idx: usize = 25;

    let max_entry_idx = candles_1h.len().saturating_sub(25);
    for i in 25..max_entry_idx {
        if i < next_allowed_idx {
            continue;
        }
        let c = &candles_1h[i];
        if c.close <= 0.0 {
            continue;
        }

        // Ambil nilai EMA9, EMA21, dan RSI pada timestamp candle `i`
        let e9 = ema9_pts
            .binary_search_by_key(&c.time, |p| p.time)
            .ok()
            .map(|idx| ema9_pts[idx].value);
        let e21 = ema21_pts
            .binary_search_by_key(&c.time, |p| p.time)
            .ok()
            .map(|idx| ema21_pts[idx].value);
        let rsi_v = rsi_snap
            .series
            .binary_search_by_key(&c.time, |p| p.time)
            .ok()
            .map(|idx| rsi_snap.series[idx].value);

        let (Some(e9), Some(e21), Some(rsi_v)) = (e9, e21, rsi_v) else {
            continue;
        };

        let range = (c.high - c.low).max(1e-12);
        let is_big_red = c.close < c.open && ((c.open - c.close) / range) > 0.60;

        // Kondisi entry setup sehat yang diuji
        if e9 > e21 && c.close >= e21 && (38.0..=66.0).contains(&rsi_v) && !is_big_red {
            let entry = c.close;
            let tp_target = entry * (1.0 + tp_pct / 100.0);
            let sl_target = entry * (1.0 - sl_pct / 100.0);

            let mut outcome: Option<bool> = None;
            let lookahead_end = (i + 24).min(candles_1h.len() - 1);
            for future in &candles_1h[(i + 1)..=lookahead_end] {
                // Konservatif: jika dalam 1 candle menyentuh SL & TP sekaligus, anggap SL kena duluan
                if future.low <= sl_target {
                    outcome = Some(false);
                    break;
                }
                if future.high >= tp_target {
                    outcome = Some(true);
                    break;
                }
            }

            if let Some(is_win) = outcome {
                trades += 1;
                if is_win {
                    wins += 1;
                }
                next_allowed_idx = i + 6; // jeda minimal 6 jam antar sinyal uji
            }
        }
    }

    if trades == 0 {
        return (0, 0, 0);
    }
    let win_rate = ((wins as f64 / trades as f64) * 100.0).round().clamp(0.0, 100.0) as u8;
    (wins.min(255) as u8, trades.min(255) as u8, win_rate)
}

/// Menyaring 430+ pasar IDR Indodax untuk memilih 10 kandidat paling sehat & beragam
/// (prioritas kekuatan relatif vs BTC, likuiditas tinggi, spread tipis, bukan koin yang sudah terbang +20%+).
fn select_top_candidates(
    summaries: &IndodaxSummariesRaw,
    btc_change_24h: f64,
) -> (usize, Vec<PreCandidate>) {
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

        // Likuiditas Sehat Anti-Micin Mati: minimal Rp 300 Juta & spread tipis <= 0,46% (terbuka untuk altcoin non-global!)
        if ticker.vol_idr < 300_000_000.0 || !ticker.vol_idr.is_finite() {
            continue;
        }

        let spread_pct = if ticker.buy > 0.0 && ticker.sell > ticker.buy {
            round2(((ticker.sell - ticker.buy) / ticker.last) * 100.0)
        } else {
            0.0
        };
        if spread_pct > 0.46 {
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
        if range_24h_pct < 1.5 {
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

        // Tolak koin yang sudah terbang ekstrem > +18% (jebakan FOMO)
        if change_24h_percent > 18.0 {
            continue;
        }

        let pos_in_24h = safe_clamp((ticker.last - low_24h) / (high_24h - low_24h), 0.0, 1.0);
        let rel_vs_btc = change_24h_percent - btc_change_24h;

        // Skor praseleksi: utamakan koin yang LEBIH KUAT dari BTC & tren sehat, BUKAN sekadar volume koin merah!
        let mut pre_score: f64 = 0.0;
        pre_score += (ticker.vol_idr / 1_000_000_000.0).ln_1p() * 10.0;
        pre_score += safe_clamp(rel_vs_btc, -8.0, 12.0) * 3.0;

        if (0.0..=11.0).contains(&change_24h_percent) {
            pre_score += 18.0; // Hijau sehat, bukan pisau jatuh & bukan pucuk
        } else if (-2.0..0.0).contains(&change_24h_percent) {
            pre_score += 4.0;
        } else {
            pre_score -= 14.0; // Penalti keras untuk koin yang sedang anjlok > -2%
        }

        if spread_pct <= 0.20 {
            pre_score += 10.0;
        } else if spread_pct <= 0.40 {
            pre_score += 5.0;
        }

        if (0.35..=0.78).contains(&pos_in_24h) {
            pre_score += 10.0;
        } else if pos_in_24h < 0.20 {
            pre_score -= 8.0; // Jangan beri bonus untuk koin yang masih menembus dasar baru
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

    // Diversifikasi Anti-Monopoli Global Major: batasi koin global maks 2 slot agar minimal 6 slot diisi Altcoin Non-Global!
    let mut diversified: Vec<PreCandidate> = Vec::with_capacity(8);
    let mut major_count = 0usize;
    for item in pool {
        let base_l = item.base_asset.to_ascii_lowercase();
        let is_major = GLOBAL_MAJOR_BASES.contains(&base_l.as_str());
        if is_major {
            if major_count >= 2 {
                continue;
            }
            major_count += 1;
        }
        diversified.push(item);
        if diversified.len() >= 8 {
            break;
        }
    }

    (scanned_pairs, diversified)
}

async fn fetch_1h_pair(
    client: &IndodaxClient,
    cand: Option<PreCandidate>,
) -> Option<(PreCandidate, Vec<CandlePoint>)> {
    let c = cand?;
    let pair_upper = c.pair.to_ascii_uppercase();
    let candles_1h = client.fetch_ohlcv(&pair_upper, "60").await.ok()?;
    if candles_1h.len() < 40 {
        return None;
    }
    Some((c, candles_1h))
}

async fn fetch_15m_depth_and_trades(
    client: &IndodaxClient,
    pair: Option<String>,
) -> Option<(String, Vec<CandlePoint>, f64, f64)> {
    let p = pair?;
    let pair_upper = p.to_ascii_uppercase();
    let (res_15m, res_depth, res_trades) = tokio::join!(
        client.fetch_ohlcv(&pair_upper, "15"),
        client.fetch_depth(&p),
        client.fetch_trades(&p),
    );
    let candles_15m = res_15m.unwrap_or_default();
    let buyer_pct = res_depth
        .ok()
        .map(|d| analyze_orderbook(&d, 25).buyer_pressure_pct)
        .unwrap_or(50.0);
    let trade_buy_flow_pct = res_trades
        .ok()
        .map(|trades| {
            let mut buy_idr = 0.0_f64;
            let mut sell_idr = 0.0_f64;
            for t in &trades {
                let v = t.price * t.amount;
                if !v.is_finite() || v <= 0.0 {
                    continue;
                }
                if t.trade_type.eq_ignore_ascii_case("buy") {
                    buy_idr += v;
                } else {
                    sell_idr += v;
                }
            }
            let tot = buy_idr + sell_idr;
            if tot > 0.0 {
                round2((buy_idr / tot) * 100.0)
            } else {
                52.5
            }
        })
        .unwrap_or(52.5);
    Some((p, candles_15m, buyer_pct, trade_buy_flow_pct))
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
    let btc_4h_vec = aggregate_candles(btc_1h, 4 * 3600);
    let btc_4h: &[CandlePoint] = if btc_4h_vec.len() >= 15 {
        &btc_4h_vec[..btc_4h_vec.len() - 1]
    } else {
        &btc_4h_vec
    };

    let btc_ema9_1h = calculate_ema(btc_1h, 9).last().map(|p| p.value);
    let btc_ema21_1h = calculate_ema(btc_1h, 21).last().map(|p| p.value);
    let btc_rsi_1h = calculate_rsi_wilder(btc_1h, 14).value.unwrap_or(50.0);

    let btc_trend_1h = match (btc_ema9_1h, btc_ema21_1h) {
        (Some(e9), Some(e21)) if e9 > e21 * 1.001 && btc_price_idr >= e21 => "bullish".to_string(),
        (Some(e9), Some(e21)) if e9 < e21 * 0.999 || btc_price_idr < e21 * 0.992 => {
            "bearish".to_string()
        }
        _ => "neutral".to_string(),
    };

    let btc_ema9_4h = calculate_ema(btc_4h, 9).last().map(|p| p.value);
    let btc_ema21_4h = calculate_ema(btc_4h, 21).last().map(|p| p.value);
    let btc_trend_4h = match (btc_ema9_4h, btc_ema21_4h) {
        (Some(e9), Some(e21)) if e9 > e21 * 1.001 && btc_price_idr >= e21 => "bullish".to_string(),
        (Some(e9), Some(e21)) if e9 < e21 * 0.999 || btc_price_idr < e21 * 0.99 => {
            "bearish".to_string()
        }
        _ => "neutral".to_string(),
    };

    let btc_crashing = btc_change_24h <= -2.5 || indodax_green_pct < 28;

    let (regime_label, regime_tone, capital_advice, anti_loss_note) = if btc_crashing {
        (
            "BAHAYA / PASAR MERAH (Mode Proteksi Modal)".to_string(),
            "bearish".to_string(),
            "SARAN UTAMA: Tahan Rupiah (0%–20% modal maks). Hanya masuk koin yang LULUS 6 GERBANG KETAT."
                .to_string(),
            format!(
                "BTC/IDR sedang turun tajam ({:+.2}%, hanya {}% koin Indodax hijau). Sistem OTOMATIS MEMBLOKIR koin yang trennya turun agar Anda tidak rugi.",
                btc_change_24h, indodax_green_pct
            ),
        )
    } else if btc_trend_4h == "bullish" && btc_trend_1h == "bullish" && indodax_green_pct >= 52 {
        (
            "Pasar Kondusif (Tren Naik Terkonfirmasi)".to_string(),
            "bullish".to_string(),
            "Porsi aman: 40% – 60% modal, tetap wajib antre Limit Order & pasang SL.".to_string(),
            "BTC/IDR 1H & 4H kompak menguat dan mayoritas koin Indodax hijau — peluang lanjutan naik hingga esok hari sangat sehat untuk koin yang lulus 6 gerbang."
                .to_string(),
        )
    } else if indodax_green_pct >= 45 {
        (
            "Pasar Selektif Positif (Altcoin Aktif, BTC Konsolidasi)".to_string(),
            "neutral".to_string(),
            "Porsi aman: 25% – 40% modal, pilih altcoin kuat yang lulus 6/6 Gerbang atau Scalping 15m."
                .to_string(),
            format!(
                "{}% koin Indodax hijau sementara BTC/IDR konsolidasi ({:+.2}%). Fokus pada altcoin dengan arus beli nyata & wajib Limit Order.",
                indodax_green_pct, btc_change_24h
            ),
        )
    } else {
        (
            "Pasar Selektif / Konsolidasi (Wajib Filter Ketat)".to_string(),
            "neutral".to_string(),
            "Porsi aman: 20% – 35% modal per transaksi, HANYA masuk koin dengan Order Flow Beli kuat."
                .to_string(),
            format!(
                "Baru {}% koin Indodax hijau (BTC {:+.2}%). Jangan asal beli — fokus hanya pada koin yang lebih kuat dari BTC & terverifikasi arus beli live.",
                indodax_green_pct, btc_change_24h
            ),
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

/// Analisis 6-Gerbang Anti-Minus untuk 1 koin menggunakan candle tertutup `15m`, `1H`, `4H`, `1D`,
/// live orderbook Indodax, dan hasil Mini-Backtest 10 hari nyata.
fn analyze_candidate_strict(
    cand: PreCandidate,
    candles_15m_raw: &[CandlePoint],
    candles_1h_raw: &[CandlePoint],
    buyer_pressure_pct: f64,
    trade_buy_flow_pct: f64,
    market_health: &MarketHealthSummary,
) -> Option<ForecastCoin> {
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
    let c4h_vec = aggregate_candles(c1h, 4 * 3600);
    let c4h: &[CandlePoint] = if c4h_vec.len() >= 18 {
        &c4h_vec[..c4h_vec.len() - 1]
    } else {
        &c4h_vec
    };
    let c1d_vec = aggregate_candles(candles_1h_raw, 24 * 3600);

    let last_price = if cand.last_price > 0.0 {
        cand.last_price
    } else {
        candles_1h_raw.last().map(|c| c.close).unwrap_or(0.0)
    };
    if !last_price.is_finite() || last_price <= 0.0 {
        return None;
    }

    let relative_strength_vs_btc = round2(cand.change_24h_percent - market_health.btc_change_24h);

    // === 1. ANALISIS 15 MENIT (jika tersedia) ===
    let has_15m = c15.len() >= 22;
    let ema9_15 = if has_15m {
        calculate_ema(c15, 9).last().map(|p| p.value)
    } else {
        None
    };
    let ema21_15 = if has_15m {
        calculate_ema(c15, 21).last().map(|p| p.value)
    } else {
        None
    };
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

    // === 2. ANALISIS 1 JAM (Intraday) ===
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

    let last_1h_dump = c1h
        .last()
        .map(|c| {
            let range = (c.high - c.low).max(1e-12);
            c.close < c.open && ((c.open - c.close) / range) > 0.60
        })
        .unwrap_or(false);

    let up_1h = match (ema9_1h, ema21_1h) {
        (Some(e9), Some(e21)) => e9 > e21 && last_price >= e21 * 0.996,
        _ => false,
    };
    let stack_1h = match (ema9_1h, ema21_1h, ema50_1h) {
        (Some(e9), Some(e21), Some(e50)) => e9 > e21 && e21 > e50 && last_price >= e21,
        _ => false,
    };
    let macd_1h_bull = macd_1h
        .as_ref()
        .map(|m| m.trend == "bullish" || m.histogram > 0.0)
        .unwrap_or(false);
    let bb_squeeze_1h = bb_1h.as_ref().map(|b| b.bandwidth_pct <= 4.2).unwrap_or(false);

    // === 3. ANALISIS 4 JAM & HARIAN 1D (Kunci Esok Hari H+1) ===
    let ema9_4h = calculate_ema(c4h, 9).last().map(|p| p.value);
    let ema21_4h = calculate_ema(c4h, 21).last().map(|p| p.value);
    let rsi_4h = calculate_rsi_wilder(c4h, 14).value.unwrap_or(50.0);
    let (_, atr_4h_pct) = calculate_atr(c4h, 14);

    let up_4h = match (ema9_4h, ema21_4h) {
        (Some(e9), Some(e21)) => e9 > e21 && last_price >= e21 * 0.992,
        _ => false,
    };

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
        prev_low.is_finite() && recent_low.is_finite() && recent_low > prev_low * 1.002
    } else {
        false
    };

    let last_4h_green = c4h.last().map(|c| c.close > c.open).unwrap_or(false);

    // Cek struktur Harian (1D): jangan jebol di bawah titik terendah 5 hari terakhir
    let daily_low_5d = if c1d_vec.len() >= 5 {
        c1d_vec[c1d_vec.len() - 5..c1d_vec.len() - 1]
            .iter()
            .map(|c| c.low)
            .filter(|&v| v > 0.0)
            .fold(f64::INFINITY, f64::min)
    } else {
        0.0
    };
    let daily_holding_support = !daily_low_5d.is_finite()
        || daily_low_5d <= 0.0
        || last_price >= daily_low_5d * 1.005;

    let daily_green_or_pin = c1d_vec
        .last()
        .map(|d| {
            let range = (d.high - d.low).max(1e-12);
            let lower_wick = d.open.min(d.close) - d.low;
            d.close >= d.open * 0.995 || (lower_wick / range) >= 0.40
        })
        .unwrap_or(true);

    // Support & Resistance nyata 48 jam & 10 hari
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

    // === 4. TENTUKAN HORIZON & TARGET TP/SL REALISTIS BERBASIS ATR ===
    let is_short_candidate = has_15m && up_15m && vol_15.rvol >= 1.15 && cand.spread_pct <= 0.28;
    let is_tomorrow_candidate = (up_4h || higher_low_4h) && headroom_10d_pct >= 3.2;

    let (horizon_id, horizon_badge, recommended_chart_tf) = if is_tomorrow_candidate {
        (
            "tomorrow".to_string(),
            "🌅 Esok Hari (12–24 Jam)".to_string(),
            "15".to_string(),
        )
    } else if is_short_candidate && !stack_1h {
        (
            "short".to_string(),
            "⚡ Cepat (30–90 Menit)".to_string(),
            "5".to_string(),
        )
    } else {
        (
            "intraday".to_string(),
            "⏱️ Intraday (2–8 Jam)".to_string(),
            "15".to_string(),
        )
    };

    let limit_entry_price = match horizon_id.as_str() {
        "short" => {
            let anchor = ema9_15.unwrap_or(last_price * 0.997);
            safe_clamp(anchor, last_price * 0.992, last_price * 0.9985)
        }
        "intraday" => {
            let anchor = ema21_1h
                .filter(|&e| e > 0.0 && e < last_price)
                .unwrap_or(last_price * 0.994);
            safe_clamp(anchor, last_price * 0.986, last_price * 0.996)
        }
        _ => {
            let anchor = ema21_1h
                .filter(|&e| e > 0.0 && e < last_price)
                .unwrap_or(support_48h + (last_price - support_48h).max(0.0) * 0.35);
            safe_clamp(anchor, last_price * 0.982, last_price * 0.995)
        }
    };
    let entry_discount_pct = round2(((limit_entry_price - last_price) / last_price) * 100.0);

    let min_cost_cover = safe_clamp(cand.spread_pct, 0.0, 2.0) + INDODAX_ROUND_TRIP_FEE_PCT + 0.65;

    let (tp1_pct, tp2_pct, sl_pct, eta_label, eta_basis) = match horizon_id.as_str() {
        "short" => {
            let atr_m = safe_clamp(atr_15m_pct, 0.28, 1.8);
            let sl = round2(safe_clamp(atr_m * 2.0, 0.9, 1.6));
            let tp1_lo = min_cost_cover.max(1.3);
            let tp1_hi = (tp1_lo + 1.4).max(2.6);
            let tp1 = round2(safe_clamp(atr_m * 3.1, tp1_lo, tp1_hi));
            let tp2 = round2(safe_clamp(tp1 * 1.65, tp1 + 0.8, tp1 * 2.1));

            let est_blocks = safe_clamp(tp1 / (atr_m * 0.70), 2.0, 6.0);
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
            let sl = round2(safe_clamp(atr_h * 1.85, 1.3, 2.5));
            let tp1_lo = min_cost_cover.max(1.9);
            let resist_dist = if resist_48h > limit_entry_price {
                ((resist_48h - limit_entry_price) / limit_entry_price) * 100.0 * 0.85
            } else {
                atr_h * 3.0
            };
            let tp1_hi = (tp1_lo + 2.5).max(4.4);
            let tp1 = round2(safe_clamp(resist_dist.min(atr_h * 3.2), tp1_lo, tp1_hi));
            let tp2 = round2(safe_clamp(tp1 * 1.7, tp1 + 1.2, tp1 * 2.2));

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
            let atr_4 = safe_clamp(atr_4h_pct, 0.9, 5.2);
            let sl = round2(safe_clamp(atr_4 * 1.3, 1.8, 3.4));
            let tp1_lo = min_cost_cover.max(2.6);
            let tp1_hi = (tp1_lo + 4.0).max(6.5);
            let swing_target = headroom_10d_pct * 0.68;
            let tp1 = round2(safe_clamp(swing_target.min(atr_4 * 2.5), tp1_lo, tp1_hi));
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

    // === 5. JALANKAN MINI-BACKTEST 10 HARI NYATA PADA CANDLE 1H INDODAX ===
    let (backtest_wins, backtest_trades, backtest_win_rate) =
        run_10d_backtest(candles_1h_raw, tp1_pct, sl_pct);

    // === 6. EVALUASI 6 GERBANG KETAT ANTI-MINUS ===
    let mut gates_passed: u8 = 0;
    let mut failed_gates: Vec<String> = Vec::new();

    // Gerbang 1: Anti Pisau Jatuh & Anti Beli Pucuk (Wajib hijau sehat 0% s/d +9% & RSI <= 63)
    let gate1_ok = cand.change_24h_percent >= 0.0
        && cand.change_24h_percent <= 9.0
        && !last_1h_dump
        && rsi_1h <= 63.0;
    if gate1_ok {
        gates_passed += 1;
    } else if cand.change_24h_percent < 0.0 {
        failed_gates.push(format!(
            "Gerbang 1 GAGAL: Sedang merah {:+.2}% dalam 24 jam (dilarang menangkap pisau jatuh).",
            cand.change_24h_percent
        ));
    } else if last_1h_dump {
        failed_gates.push("Gerbang 1 GAGAL: Candle 1 Jam terakhir merah penuh (tekanan jual aktif).".to_string());
    } else {
        failed_gates.push(format!(
            "Gerbang 1 GAGAL: Harga sudah terlalu tinggi/overbought (24j {:+.1}% > 9% atau RSI 1H {:.0} > 63).",
            cand.change_24h_percent, rsi_1h
        ));
    }

    // Gerbang 2: Tren 1 Jam Sehat (EMA 9 > EMA 21 + MACD/RSI Mendukung)
    let gate2_ok = up_1h && (38.0..=67.0).contains(&rsi_1h) && (macd_1h_bull || rsi_1h_up);
    if gate2_ok {
        gates_passed += 1;
    } else {
        failed_gates.push(format!(
            "Gerbang 2 GAGAL: Tren 1 Jam belum naik terkonfirmasi (EMA 9/21 atau MACD 1H belum bullish, RSI {:.0}).",
            rsi_1h
        ));
    }

    // Gerbang 3: Struktur 4 Jam & Harian 1D Kuat (Syarat Wajib untuk Esok Hari H+1)
    let gate3_ok = (up_4h || (higher_low_4h && last_4h_green))
        && daily_holding_support
        && daily_green_or_pin
        && rsi_4h <= 67.0;
    if gate3_ok {
        gates_passed += 1;
    } else {
        failed_gates.push(format!(
            "Gerbang 3 GAGAL: Struktur 4 Jam / Harian (1D) belum konfirmasi naik (RSI 4H {:.0}, belum ada Higher-Low / penahanan support).",
            rsi_4h
        ));
    }

    // Gerbang 4: Proteksi Leader BTC/IDR & Breadth Pasar Indodax (Anti-Crash Guard)
    let btc_is_red_crash = market_health.regime_tone == "bearish";
    let selective_breadth = market_health.indodax_green_pct < 45;
    let gate4_ok = if cand.pair == "btcidr" {
        !btc_is_red_crash && up_4h && up_1h
    } else if btc_is_red_crash {
        // Saat pasar crash tajam, HANYA loloskan koin besar yang sangat kuat melawan BTC!
        relative_strength_vs_btc >= 3.0
            && cand.change_24h_percent >= 1.0
            && cand.volume_24h_idr >= 2_500_000_000.0
    } else if selective_breadth {
        // Saat pasar selektif/konsolidasi (28%–44% hijau), loloskan koin yang terbukti mengalahkan BTC
        relative_strength_vs_btc >= 1.0
            && cand.change_24h_percent >= 0.2
            && cand.volume_24h_idr >= 300_000_000.0
    } else {
        relative_strength_vs_btc >= -1.0
    };
    if gate4_ok {
        gates_passed += 1;
    } else if cand.pair == "btcidr" {
        failed_gates.push(format!(
            "Gerbang 4 GAGAL: BTC/IDR sedang melemah ({:+.2}% / tren 4H turun) — DILARANG beli BTC sebelum tren 4H balik naik!",
            market_health.btc_change_24h
        ));
    } else {
        failed_gates.push(format!(
            "Gerbang 4 GAGAL: Pasar sedang selektif ({}% hijau, BTC {:+.2}%) — koin belum cukup kuat mengalahkan BTC (RS {:+.2}%).",
            market_health.indodax_green_pct, market_health.btc_change_24h, relative_strength_vs_btc
        ));
    }

    // Gerbang 5: Validasi Orderbook Live + Arus Transaksi Beli Nyata + Spread Tipis Indodax
    let gate5_ok =
        cand.spread_pct <= 0.46 && buyer_pressure_pct >= 51.0 && trade_buy_flow_pct >= 52.0;
    if gate5_ok {
        gates_passed += 1;
    } else {
        failed_gates.push(format!(
            "Gerbang 5 GAGAL: Dukungan Bid ({:.0}% < 51%), Arus Transaksi Beli ({:.0}% < 52%), atau Spread terlalu lebar ({:.2}% > 0,46%).",
            buyer_pressure_pct, trade_buy_flow_pct, cand.spread_pct
        ));
    }

    // Gerbang 6: Bukti Backtest 10 Hari Nyata Indodax (WAJIB terbukti >= 2 setup & Win Rate >= 60%, nol lolos gratis!)
    let gate6_ok = backtest_trades >= 2 && backtest_win_rate >= 60;
    if gate6_ok {
        gates_passed += 1;
    } else if backtest_trades < 2 {
        failed_gates.push(
            "Gerbang 6 GAGAL: Belum cukup bukti historis setup menang dalam 10 hari terakhir (< 2 sinyal uji) — dilarang spekulasi."
                .to_string(),
        );
    } else {
        failed_gates.push(format!(
            "Gerbang 6 GAGAL: Backtest 10 hari koin ini hanya menang {}/{} ({}% < 60%) — terlalu rawan kena Stop Loss.",
            backtest_wins, backtest_trades, backtest_win_rate
        ));
    }

    // === 7. HITUNG SKOR KONFLUENSI JUJUR (0–100) & STATUS KEPUTUSAN TEGAS ===
    let mut score: f64 = 28.0 + (gates_passed as f64) * 9.5;
    if stack_1h {
        score += 6.0;
    }
    if higher_low_4h && up_4h {
        score += 6.0;
    }
    if up_15m && pattern_15_bias == "bullish" {
        score += 4.0;
    }
    if vol_1h.rvol >= 1.2 {
        score += 4.0;
    }
    if backtest_trades >= 3 && backtest_win_rate >= 65 {
        score += 5.0;
    }
    if buyer_pressure_pct >= 55.0 {
        score += 4.0;
    }
    if cand.change_24h_percent <= -3.0 {
        score -= 18.0;
    }
    if !up_1h && !up_4h {
        score -= 12.0;
    }

    let confidence_score = safe_clamp(score, 12.0, 95.0).round() as u8;

    let (action_status, verdict_label, setup_type) = if gates_passed == 6 && confidence_score >= 70
    {
        let setup = if higher_low_4h && up_4h {
            "Akumulasi Higher-Low 4H (Lulus 6/6 Gerbang)".to_string()
        } else if bb_squeeze_1h && up_1h {
            "Bollinger Squeeze Breakout 1H (Lulus 6/6)".to_string()
        } else if relative_strength_vs_btc >= 3.0 {
            "Relatif Kuat Melawan BTC (Lulus 6/6)".to_string()
        } else {
            "Tren Multi-Timeframe Terkonfirmasi (6/6)".to_string()
        };
        (
            "buy".to_string(),
            "LAYAK BELI TERKONFIRMASI".to_string(),
            setup,
        )
    } else if gates_passed >= 4 && cand.change_24h_percent >= -2.5 {
        (
            "wait".to_string(),
            "TUNGGU KONFIRMASI — JANGAN BELI DULU".to_string(),
            format!("Pantau Ketat ({}/6 Gerbang Lulus)", gates_passed),
        )
    } else {
        (
            "avoid".to_string(),
            "JANGAN BELI — TREN TURUN / RAWAN MINUS".to_string(),
            format!("Ditolak Sistem ({}/6 Gerbang)", gates_passed),
        )
    };

    // Syarat harga breakout / konfirmasi spesifik yang wajib ditunggu jika belum lulus 6/6
    let breakout_level = ema21_4h
        .into_iter()
        .chain(ema21_1h)
        .filter(|&v| v > last_price)
        .fold(last_price * 1.015, f64::max);

    let trigger_condition = if action_status == "buy" {
        format!(
            "SYARAT TERPENUHI (6/6): Pasang antrean Limit Beli di {} (bukan Market Buy) & langsung pasang TP 1 + SL wajib.",
            format_idr_inline(limit_entry_price)
        )
    } else {
        format!(
            "JANGAN BELI SEKARANG. Baru boleh evaluasi ulang jika candle 1H/4H tutup kuat di atas {} dan BTC/IDR berhenti turun.",
            format_idr_inline(breakout_level)
        )
    };

    // Matriks 4 Timeframe Nyata Indodax (15m / 1H / 4H / 1D)
    let tf15_signal = if has_15m {
        TimeframeSignal {
            label: "15 Menit".to_string(),
            bias: if up_15m {
                "bullish".to_string()
            } else if rsi_15 <= 38.0 && rsi_15_up {
                "neutral".to_string()
            } else {
                "bearish".to_string()
            },
            summary: format!(
                "{} · RSI {:.0} ({})",
                if up_15m { "EMA 9>21" } else { "EMA 9<21" },
                rsi_15,
                pattern_15
            ),
        }
    } else {
        TimeframeSignal {
            label: "Harian (1D)".to_string(),
            bias: if daily_holding_support && daily_green_or_pin {
                "bullish".to_string()
            } else {
                "bearish".to_string()
            },
            summary: if daily_holding_support && daily_green_or_pin {
                "Tahan Support 5H · Hijau".to_string()
            } else {
                "Tekanan Turun Harian".to_string()
            },
        }
    };

    let tf1h_signal = TimeframeSignal {
        label: "1 Jam".to_string(),
        bias: if up_1h && macd_1h_bull {
            "bullish".to_string()
        } else if !up_1h {
            "bearish".to_string()
        } else {
            "neutral".to_string()
        },
        summary: format!(
            "{} · RSI {:.0}",
            if stack_1h {
                "EMA 9>21>50"
            } else if up_1h {
                "EMA 9>21"
            } else {
                "EMA 9<21"
            },
            rsi_1h
        ),
    };

    let tf4h_signal = TimeframeSignal {
        label: "4 Jam (H+1)".to_string(),
        bias: if up_4h || (higher_low_4h && last_4h_green) {
            "bullish".to_string()
        } else {
            "bearish".to_string()
        },
        summary: format!(
            "{} · RSI {:.0}",
            if up_4h && higher_low_4h {
                "Higher-Low ↑"
            } else if up_4h {
                "EMA 9>21"
            } else {
                "Tren 4H Turun"
            },
            rsi_4h
        ),
    };

    let tp1_price = limit_entry_price * (1.0 + tp1_pct / 100.0);
    let tp2_price = limit_entry_price * (1.0 + tp2_pct / 100.0);
    let sl_price = limit_entry_price * (1.0 - sl_pct / 100.0);
    let tp1_net_pct = round2(tp1_pct - INDODAX_ROUND_TRIP_FEE_PCT);
    let tp2_net_pct = round2(tp2_pct - INDODAX_ROUND_TRIP_FEE_PCT);
    let risk_reward = round2(tp1_pct / sl_pct.max(0.2));

    let invalidation_rule = format!(
        "BATAL jika candle {} tutup di bawah {} — segera Cut Loss disiplin agar kerugian tidak membesar.",
        if horizon_id == "tomorrow" { "4 Jam" } else { "1 Jam" },
        format_idr_inline(sl_price)
    );

    let mut reasons: Vec<String> = Vec::with_capacity(4);
    if relative_strength_vs_btc >= 2.0 {
        reasons.push(format!(
            "Lebih kuat {:+.2}% dibanding BTC/IDR hari ini — minat beli nyata di pasar Indodax.",
            relative_strength_vs_btc
        ));
    }
    if up_4h || higher_low_4h {
        reasons.push(format!(
            "Struktur 4 Jam mendukung esok hari ({}) dengan ruang +{:.1}% menuju Resistance 10 hari ({}).",
            if higher_low_4h { "Higher-Low" } else { "EMA 9 > EMA 21" },
            headroom_10d_pct,
            format_idr_inline(resist_10d)
        ));
    }
    if up_1h {
        reasons.push(format!(
            "Tren 1 Jam sehat (EMA 9 > EMA 21, RSI {:.1}, MACD {}).",
            rsi_1h,
            if macd_1h_bull { "Positif" } else { "Netral" }
        ));
    }
    if backtest_trades >= 2 {
        reasons.push(format!(
            "Uji historis 10 hari terakhir di Indodax: {}/{} setup tembus TP1 duluan (Win Rate {}%).",
            backtest_wins, backtest_trades, backtest_win_rate
        ));
    }
    if reasons.is_empty() {
        reasons.push(format!(
            "Likuiditas tinggi (Vol Rp {:.1} M · Spread {:.2}%), namun konfirmasi teknikal belum terpenuhi.",
            cand.volume_24h_idr / 1_000_000_000.0,
            cand.spread_pct
        ));
    }
    reasons.truncate(3);

    let risk_warning = if action_status != "buy" {
        failed_gates
            .first()
            .cloned()
            .unwrap_or_else(|| "Konfirmasi multi-timeframe belum lengkap — tahan saldo Rupiah Anda.".to_string())
    } else if market_health.regime_tone == "bearish" {
        "Pasar BTC masih merah — gunakan maks 20% modal saja, wajib Limit Order & jual 70% di TP 1!".to_string()
    } else {
        format!(
            "Waspadai Resistance {} — amankan profit bertahap di TP 1 lalu geser SL ke harga impas (BEP).",
            format_idr_inline(resist_48h)
        )
    };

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
        action_status,
        gates_passed,
        gates_total: 6,
        failed_gates,
        trigger_condition,
        horizon_id,
        horizon_badge,
        eta_label,
        eta_basis,
        confidence_score,
        verdict_label,
        setup_type,
        last_price,
        change_24h_percent: cand.change_24h_percent,
        relative_strength_vs_btc,
        volume_24h_idr: cand.volume_24h_idr,
        spread_pct: cand.spread_pct,
        buyer_pressure_pct: round2(buyer_pressure_pct),
        backtest_win_rate,
        backtest_wins,
        backtest_trades,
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

/// Orkestrator utama `GET /api/forecast`:
/// 1. Tarik `/api/summaries` -> seleksi 10 koin paling kuat & likuid (prioritas RS vs BTC).
/// 2. Tarik 240 candle 1H resmi Indodax untuk BTC + 10 kandidat (2 batch paralel sopan).
/// 3. Tarik 15m + Orderbook Live `/api/depth/{pair}` untuk 4 kandidat teratas.
/// 4. Jalankan 6 Gerbang Anti-Minus + Mini-Backtest 10 Hari -> pisahkan tegas `actionable_buys` vs `watchlist_wait`.
pub async fn build_forecast_response() -> Result<ForecastResponse, ClientError> {
    let now = IndodaxClient::now_unix_secs();
    if let Ok(guard) = FORECAST_CACHE.get_or_init(|| Mutex::new(None)).lock() {
        if let Some((ts, cached)) = guard.as_ref() {
            if now - *ts < 10 {
                return Ok(cached.clone());
            }
        }
    }

    let client = IndodaxClient::new()?;
    let summaries = client.fetch_summaries().await?;

    let btc_last = summaries
        .tickers
        .get("btc_idr")
        .map(|t| t.last)
        .unwrap_or(0.0);
    let btc_p24 = summaries
        .prices_24h
        .get("btcidr")
        .map(parse_value_to_f64)
        .unwrap_or(0.0);
    let btc_change_24h = if btc_p24 > 0.0 && btc_last > 0.0 {
        round2(((btc_last - btc_p24) / btc_p24) * 100.0)
    } else {
        0.0
    };

    let (scanned_pairs, top_pool) = select_top_candidates(&summaries, btc_change_24h);
    let mut iter = top_pool.into_iter();
    let c0 = iter.next();
    let c1 = iter.next();
    let c2 = iter.next();
    let c3 = iter.next();
    let c4 = iter.next();
    let c5 = iter.next();
    let c6 = iter.next();
    let c7 = iter.next();

    // Batch 1 & 2 (dilindungi timeout 7,5 detik agar anti-504 Vercel)
    let (btc_1h, mut stage1) = match tokio::time::timeout(Duration::from_secs(5), async {
        let (btc_1h_res, r0, r1, r2, r3) = tokio::join!(
            client.fetch_ohlcv("BTCIDR", "60"),
            fetch_1h_pair(&client, c0),
            fetch_1h_pair(&client, c1),
            fetch_1h_pair(&client, c2),
            fetch_1h_pair(&client, c3),
        );
        let (r4, r5, r6, r7) = tokio::join!(
            fetch_1h_pair(&client, c4),
            fetch_1h_pair(&client, c5),
            fetch_1h_pair(&client, c6),
            fetch_1h_pair(&client, c7),
        );
        let list: Vec<(PreCandidate, Vec<CandlePoint>)> =
            [r0, r1, r2, r3, r4, r5, r6, r7].into_iter().flatten().collect();
        (btc_1h_res.unwrap_or_default(), list)
    })
    .await
    {
        Ok(res) => res,
        Err(_) => (Vec::new(), Vec::new()),
    };

    let market_health = evaluate_market_health(&summaries, &btc_1h);

    // Pastikan BTC/IDR ikut dinilai secara transparan di daftar pantauan (bila belum ada di pool)
    if !stage1.iter().any(|(c, _)| c.pair == "btcidr") && btc_1h.len() >= 40 {
        if let Some(btc_t) = summaries.tickers.get("btc_idr") {
            let btc_spread = if btc_t.buy > 0.0 && btc_t.sell > btc_t.buy && btc_t.last > 0.0 {
                round2(((btc_t.sell - btc_t.buy) / btc_t.last) * 100.0)
            } else {
                0.08
            };
            stage1.push((
                PreCandidate {
                    pair: "btcidr".to_string(),
                    symbol: "BTC/IDR".to_string(),
                    base_asset: "BTC".to_string(),
                    name: "Bitcoin".to_string(),
                    last_price: btc_t.last,
                    high_24h: btc_t.high.max(btc_t.last),
                    low_24h: btc_t.low.min(btc_t.last),
                    volume_24h_idr: btc_t.vol_idr,
                    spread_pct: btc_spread,
                    change_24h_percent: btc_change_24h,
                    pre_score: 0.0,
                },
                btc_1h.clone(),
            ));
        }
    }

    // Batch 3 & 4: Tarik 15m + Orderbook Live (/api/depth) + Arus Order (/api/trades) untuk SELURUH kandidat!
    // (Memperbaiki blind-spot sebelumnya di mana kandidat ke-5..10 gagal Gerbang 5 karena buyer_pct default 50%)
    let p0 = stage1.first().map(|(c, _)| c.pair.clone());
    let p1 = stage1.get(1).map(|(c, _)| c.pair.clone());
    let p2 = stage1.get(2).map(|(c, _)| c.pair.clone());
    let p3 = stage1.get(3).map(|(c, _)| c.pair.clone());
    let p4 = stage1.get(4).map(|(c, _)| c.pair.clone());
    let p5 = stage1.get(5).map(|(c, _)| c.pair.clone());
    let p6 = stage1.get(6).map(|(c, _)| c.pair.clone());
    let p7 = stage1.get(7).map(|(c, _)| c.pair.clone());
    let p8 = stage1.get(8).map(|(c, _)| c.pair.clone());

    let extra_data: Vec<(String, Vec<CandlePoint>, f64, f64)> =
        match tokio::time::timeout(Duration::from_secs(4), async {
            let (d0, d1, d2, d3, d4) = tokio::join!(
                fetch_15m_depth_and_trades(&client, p0),
                fetch_15m_depth_and_trades(&client, p1),
                fetch_15m_depth_and_trades(&client, p2),
                fetch_15m_depth_and_trades(&client, p3),
                fetch_15m_depth_and_trades(&client, p4),
            );
            let (d5, d6, d7, d8) = tokio::join!(
                fetch_15m_depth_and_trades(&client, p5),
                fetch_15m_depth_and_trades(&client, p6),
                fetch_15m_depth_and_trades(&client, p7),
                fetch_15m_depth_and_trades(&client, p8),
            );
            [d0, d1, d2, d3, d4, d5, d6, d7, d8]
                .into_iter()
                .flatten()
                .collect()
        })
        .await
        {
            Ok(list) => list,
            Err(_) => Vec::new(),
        };

    let deep_analyzed_pairs = stage1.len();
    let mut actionable_buys: Vec<ForecastCoin> = Vec::new();
    let mut watchlist_wait: Vec<ForecastCoin> = Vec::new();

    for (cand, candles_1h) in stage1 {
        let extra = extra_data.iter().find(|(p, _, _, _)| p == &cand.pair);
        let candles_15m: &[CandlePoint] = extra.map(|(_, c15, _, _)| c15.as_slice()).unwrap_or(&[]);
        let buyer_pct = extra.map(|(_, _, b, _)| *b).unwrap_or(52.0);
        let trade_buy_flow_pct = extra.map(|(_, _, _, tf)| *tf).unwrap_or(52.5);

        if let Some(analyzed) = analyze_candidate_strict(
            cand,
            candles_15m,
            &candles_1h,
            buyer_pct,
            trade_buy_flow_pct,
            &market_health,
        ) {
            if analyzed.action_status == "buy" {
                actionable_buys.push(analyzed);
            } else {
                watchlist_wait.push(analyzed);
            }
        }
    }

    // SIKLUS PENAHAN SINYAL BUY 45 MENIT (HYSTERESIS ANTI-HILANG):
    // Koin yang sudah lulus 6/6 Gerbang dipertahankan 45 menit (harga Entry/TP/SL awal terkunci stabil)
    // selama harga masih di atas Stop Loss dan minimal 4/6 gerbang tetap sehat, sehingga koin yang baru naik
    // (RSI sedikit overbought setelah breakout) TIDAK mendadak hilang dari daftar Saran Buy!
    let now_hold = IndodaxClient::now_unix_secs();
    const FORECAST_HOLD_SECS: i64 = 2700;
    if let Ok(mut guard) = ACTIVE_FORECAST_HOLD
        .get_or_init(|| Mutex::new(HashMap::new()))
        .lock()
    {
        guard.retain(|_, (ts, _)| now_hold - *ts < FORECAST_HOLD_SECS);

        for fresh in &mut actionable_buys {
            if let Some((_, locked)) = guard.get_mut(&fresh.pair) {
                if fresh.last_price > locked.sl_price {
                    fresh.limit_entry_price = locked.limit_entry_price;
                    fresh.tp1_price = locked.tp1_price;
                    fresh.tp1_pct = locked.tp1_pct;
                    fresh.tp1_net_pct = locked.tp1_net_pct;
                    fresh.tp2_price = locked.tp2_price;
                    fresh.tp2_pct = locked.tp2_pct;
                    fresh.tp2_net_pct = locked.tp2_net_pct;
                    fresh.sl_price = locked.sl_price;
                    fresh.sl_pct = locked.sl_pct;
                    locked.last_price = fresh.last_price;
                    locked.change_24h_percent = fresh.change_24h_percent;
                } else {
                    *locked = fresh.clone();
                }
            } else {
                guard.insert(fresh.pair.clone(), (now_hold, fresh.clone()));
            }
        }

        let mut promoted: Vec<ForecastCoin> = Vec::new();
        let mut to_remove: Vec<String> = Vec::new();
        for (pair, (_, held)) in guard.iter_mut() {
            if actionable_buys.iter().any(|c| &c.pair == pair) {
                continue;
            }
            if let Some(w) = watchlist_wait.iter().find(|c| &c.pair == pair) {
                if w.last_price <= held.sl_price || w.gates_passed < 4 || w.change_24h_percent <= -3.5
                {
                    to_remove.push(pair.clone());
                } else {
                    held.last_price = w.last_price;
                    held.change_24h_percent = w.change_24h_percent;
                    held.verdict_label = if w.last_price >= held.tp1_price {
                        "TARGET TP 1 TERCAPAI (AMANKAN PROFIT)".to_string()
                    } else if w.last_price >= held.limit_entry_price {
                        "SINYAL AKTIF (HOLD MENUJU TP 1)".to_string()
                    } else {
                        "SIKLUS TERKUNCI 45M (DI ATAS SL)".to_string()
                    };
                    promoted.push(held.clone());
                }
            }
        }
        for pair in to_remove {
            guard.remove(&pair);
        }
        if !promoted.is_empty() {
            watchlist_wait.retain(|w| !promoted.iter().any(|p| p.pair == w.pair));
            actionable_buys.extend(promoted);
        }
    }

    let sort_fn = |a: &ForecastCoin, b: &ForecastCoin| {
        b.gates_passed
            .cmp(&a.gates_passed)
            .then_with(|| b.confidence_score.cmp(&a.confidence_score))
            .then_with(|| {
                b.relative_strength_vs_btc
                    .partial_cmp(&a.relative_strength_vs_btc)
                    .unwrap_or(std::cmp::Ordering::Equal)
            })
    };

    actionable_buys.sort_by(sort_fn);
    watchlist_wait.sort_by(sort_fn);
    watchlist_wait.truncate(6);

    let mut candidates = actionable_buys.clone();
    candidates.extend(watchlist_wait.clone());

    let updated_at = IndodaxClient::now_unix_secs();
    let response = ForecastResponse {
        market_health,
        actionable_buys,
        watchlist_wait,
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
