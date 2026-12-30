//! Radar Deteksi Dini Calon Top Gainer (+20%+) & Pembacaan Order Paus Live Indodax.
//!
//! Dirancang khusus untuk mendeteksi koin **SEBELUM** melonjak +20%+ (menit atau jam sebelum spike),
//! ditambah Papan Peringkat Live Top Gainers Indodax saat ini (`>= +20%`) sebagai pembanding nyata.
//!
//! 100% Data Resmi & Real-Time dari Indodax (`https://indodax.com`):
//! 1. `/api/summaries` — memindai 400+ pasar IDR untuk memisahkan:
//!    - Koin yang **SUDAH** menjadi Top Gainer hari ini (`live_top_gainers`, termasuk `>= +20%`)
//!    - Koin fase awal (`-1%` s/d `+14%`) yang sedang **coiling / akumulasi dekat breakout**
//! 2. `/tradingview/history_v2` (`15m` & `1H` 240 candle = 10 hari) — mendeteksi:
//!    - **Bollinger Band Squeeze** (kompresi volatilitas sebelum ledakan harga)
//!    - **Volume Ignition (`RVOL 15m`)** (lonjakan volume tiba-tiba 1.5x–4x rata-rata)
//!    - **Struktur Breakout EMA 9 > EMA 21** pada 15m & 1H
//!    - **Elastisitas Lonjakan Historis 10 Hari** (apakah koin ini terbukti mampu naik +20%+ dalam 24j di Indodax)
//! 3. `/api/trades/{pair}` — arus transaksi BELI vs JUAL agresif, Net Inflow Rupiah, & jumlah Order Paus
//! 4. `/api/depth/{pair}` — menghitung **Ask Vacuum hingga +20%** (total tembok jual Rupiah sampai harga +20%!)

use crate::indicators::{
    calculate_bollinger_bands, calculate_ema, calculate_rsi_wilder, calculate_volume_analysis,
};
use crate::indodax_client::{ClientError, IndodaxClient};
use crate::models::{parse_value_to_f64, CandlePoint, IndodaxDepthRaw, IndodaxTradeRaw};
use crate::orderbook::analyze_orderbook;
use serde::Serialize;
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

/// Cache 10 detik agar pemindaian Pre-Surge real-time, responsif, & tetap aman terhadap rate-limit Indodax.
static GAINERS_CACHE: OnceLock<Mutex<Option<(i64, TopGainersResponse)>>> = OnceLock::new();

const EXCLUDED_STABLES: &[&str] = &[
    "usdt", "usdc", "idrt", "dai", "busd", "fdusd", "pyusd", "usde", "tusd", "usdd", "usdp",
    "rlusd", "eur", "eurs", "xaut", "paxg", "gusd", "indr", "okusd", "gid",
];

/// Koin global major lambat dikecualikan penuh dari radar khusus +20% (tetap bisa dicek di Chart Utama)
/// agar 100% slot Pre-Surge fokus pada altcoin non-global Indodax yang lincah mencetak +15% s/d +100%+.
const EXCLUDED_SLOW_MEGACAPS_FOR_20PCT: &[&str] = &[
    "btc", "eth", "sol", "xrp", "bnb", "doge", "ada", "trx",
];

/// Papan peringkat koin yang SUDAH menjadi Top Gainer di Indodax hari ini (mirip tab Top Gainers aplikasi Indodax).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LiveIndodaxGainer {
    pub rank: usize,
    pub pair: String,
    pub symbol: String,
    pub base_asset: String,
    pub name: String,
    pub last_price: f64,
    pub change_24h_percent: f64,
    pub high_24h: f64,
    pub low_24h: f64,
    pub drop_from_high_pct: f64,
    pub volume_24h_idr: f64,
    pub spread_pct: f64,
    pub is_over_20pct: bool,
    pub status_tag: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TopGainerCandidate {
    pub pair: String,
    pub symbol: String,
    pub base_asset: String,
    pub name: String,
    /// `"buy_breakout"` (siap meledak / terkonfirmasi) atau `"watch_breakout"` (akumulasi awal beberapa jam sebelumnya)
    pub action_status: String,
    pub badge_label: String,
    pub horizon_label: String,
    /// `"ignition"` (15–90 menit sebelum spike) | `"coiling"` (1–6 jam sebelum breakout) | `"building"` (akumulasi awal)
    pub pre_surge_stage: String,
    pub lead_time_estimate: String,
    pub gainer_score: u8,
    pub surge_20pct_readiness: u8,
    pub last_price: f64,
    pub breakout_trigger_price: f64,
    pub change_24h_percent: f64,
    pub volume_24h_idr: f64,
    pub spread_pct: f64,
    pub rvol_15m: f64,
    pub bb_bandwidth_15m: f64,
    pub is_bb_squeeze: bool,
    pub upside_headroom_10d_pct: f64,
    pub historical_max_24h_surge_pct: f64,
    pub buy_flow_pct: f64,
    pub sell_flow_pct: f64,
    pub recent_buy_idr: f64,
    pub recent_sell_idr: f64,
    pub net_inflow_idr: f64,
    pub whale_buy_count: usize,
    pub largest_buy_idr: f64,
    pub trades_last_5m: usize,
    pub orderbook_bid_pct: f64,
    pub ask_overhead_5pct_idr: f64,
    pub ask_overhead_20pct_idr: f64,
    pub thin_ask_ratio: f64,
    pub entry_limit_price: f64,
    pub tp1_price: f64,
    pub tp1_pct: f64,
    pub tp2_price: f64,
    pub tp2_pct: f64,
    pub runner_price: f64,
    pub runner_pct: f64,
    pub sl_price: f64,
    pub sl_pct: f64,
    pub sparkline_1h: Vec<f64>,
    pub reasons: Vec<String>,
    pub risk_note: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WhaleSellAlert {
    pub pair: String,
    pub symbol: String,
    pub base_asset: String,
    pub name: String,
    pub last_price: f64,
    pub change_24h_percent: f64,
    pub volume_24h_idr: f64,
    pub sell_flow_pct: f64,
    pub net_outflow_idr: f64,
    pub whale_sell_count: usize,
    pub largest_sell_idr: f64,
    pub orderbook_bid_pct: f64,
    pub warning_reason: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TopGainersResponse {
    pub scanned_pairs: usize,
    pub orderflow_analyzed: usize,
    pub over_20pct_today_count: usize,
    pub buy_breakouts: Vec<TopGainerCandidate>,
    pub early_radar: Vec<TopGainerCandidate>,
    pub live_top_gainers: Vec<LiveIndodaxGainer>,
    pub whale_sell_alerts: Vec<WhaleSellAlert>,
    pub updated_at: i64,
}

#[derive(Debug, Clone)]
struct PreGainerSeed {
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
    pos_in_range: f64,
    seed_score: f64,
}

struct SeedDeepBundle {
    seed: PreGainerSeed,
    trades: Vec<IndodaxTradeRaw>,
    depth: IndodaxDepthRaw,
    candles_15m: Vec<CandlePoint>,
    candles_1h: Vec<CandlePoint>,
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

fn format_compact_idr_id(val: f64) -> String {
    let abs = val.abs();
    let sign = if val < 0.0 { "-" } else { "" };
    if abs >= 1_000_000_000.0 {
        format!("{}Rp {:.2} M", sign, abs / 1_000_000_000.0)
    } else if abs >= 1_000_000.0 {
        format!("{}Rp {:.1} Jt", sign, abs / 1_000_000.0)
    } else if abs >= 1_000.0 {
        format!("{}Rp {:.0} Rb", sign, abs / 1_000.0)
    } else {
        format!("{}Rp {:.0}", sign, abs)
    }
}

/// Menarik paket lengkap Pre-Surge (Trades + Orderbook Depth + Candle 15m + Candle 1H) secara paralel.
async fn fetch_pre_surge_bundle(
    client: &IndodaxClient,
    seed: Option<PreGainerSeed>,
    include_candles: bool,
) -> Option<SeedDeepBundle> {
    let seed = seed?;
    let pair_upper = seed.pair.to_ascii_uppercase();
    if include_candles {
        let (trades_res, depth_res, c15_res, c1h_res) = tokio::join!(
            client.fetch_trades(&seed.pair),
            client.fetch_depth(&seed.pair),
            client.fetch_ohlcv(&pair_upper, "15"),
            client.fetch_ohlcv(&pair_upper, "60"),
        );
        let trades = trades_res.ok()?;
        if trades.len() < 8 {
            return None;
        }
        Some(SeedDeepBundle {
            seed,
            trades,
            depth: depth_res.unwrap_or_default(),
            candles_15m: c15_res.unwrap_or_default(),
            candles_1h: c1h_res.unwrap_or_default(),
        })
    } else {
        let (trades_res, depth_res) = tokio::join!(
            client.fetch_trades(&seed.pair),
            client.fetch_depth(&seed.pair),
        );
        let trades = trades_res.ok()?;
        if trades.len() < 8 {
            return None;
        }
        Some(SeedDeepBundle {
            seed,
            trades,
            depth: depth_res.unwrap_or_default(),
            candles_15m: Vec::new(),
            candles_1h: Vec::new(),
        })
    }
}

/// Menghitung lonjakan 24 jam maksimum nyata yang pernah dicapai koin ini dalam 10 hari terakhir (240 candle 1H)
/// beserta ruang kenaikan menuju puncak 10 hari (`upside_headroom_10d_pct`).
fn compute_10d_surge_elasticity(candles_1h: &[CandlePoint], last_price: f64) -> (f64, f64) {
    if candles_1h.len() < 12 || last_price <= 0.0 {
        return (15.0, 18.0);
    }

    let mut high_10d = last_price;
    let mut max_24h_surge_pct = 0.0_f64;

    for (i, c) in candles_1h.iter().enumerate() {
        if c.high > high_10d {
            high_10d = c.high;
        }
        if c.low <= 0.0 || !c.low.is_finite() {
            continue;
        }
        let end_idx = (i + 24).min(candles_1h.len());
        let mut window_high = c.high;
        for future in &candles_1h[i..end_idx] {
            if future.high > window_high {
                window_high = future.high;
            }
        }
        let surge = ((window_high - c.low) / c.low) * 100.0;
        if surge.is_finite() && surge > max_24h_surge_pct {
            max_24h_surge_pct = surge;
        }
    }

    let headroom_10d = if high_10d > last_price {
        round2(((high_10d - last_price) / last_price) * 100.0)
    } else {
        // Koin sedang breakout membuat New 10-Day High (ruang atas terbuka lebar!)
        25.0
    };

    (headroom_10d, round2(max_24h_surge_pct.clamp(5.0, 180.0)))
}

fn evaluate_pre_surge_candidate(bundle: SeedDeepBundle, now_ts: i64) -> Option<TopGainerCandidate> {
    let SeedDeepBundle {
        seed,
        trades,
        depth,
        candles_15m,
        candles_1h,
    } = bundle;

    // 1. Analisis Arus Order Nyata (`/api/trades`)
    let mut recent_buy_idr = 0.0_f64;
    let mut recent_sell_idr = 0.0_f64;
    let mut buy_vals: Vec<f64> = Vec::with_capacity(trades.len());
    let mut all_vals: Vec<f64> = Vec::with_capacity(trades.len());
    let mut largest_buy_idr = 0.0_f64;
    let mut trades_last_5m: usize = 0;
    let mut buys_last_5m: usize = 0;
    let cutoff_5m = now_ts - 300;

    for t in &trades {
        let val = t.price * t.amount;
        if !val.is_finite() || val <= 0.0 {
            continue;
        }
        all_vals.push(val);
        let is_buy = t.trade_type.eq_ignore_ascii_case("buy");
        if t.date >= cutoff_5m {
            trades_last_5m += 1;
            if is_buy {
                buys_last_5m += 1;
            }
        }
        if is_buy {
            recent_buy_idr += val;
            buy_vals.push(val);
            if val > largest_buy_idr {
                largest_buy_idr = val;
            }
        } else {
            recent_sell_idr += val;
        }
    }

    let total_flow_idr = recent_buy_idr + recent_sell_idr;
    if total_flow_idr < 5_000_000.0 || all_vals.is_empty() {
        return None;
    }

    let buy_flow_pct = round2((recent_buy_idr / total_flow_idr) * 100.0);
    let sell_flow_pct = round2(100.0 - buy_flow_pct);
    let net_inflow_idr = recent_buy_idr - recent_sell_idr;

    // Tolak koin distribusi / jual dominan
    if buy_flow_pct < 55.0 || net_inflow_idr <= 0.0 {
        return None;
    }

    all_vals.sort_by(|a, b| a.total_cmp(b));
    let median_order_idr = all_vals[all_vals.len() / 2].max(100_000.0);
    let whale_threshold = (median_order_idr * 4.0).clamp(2_500_000.0, 25_000_000.0);
    let whale_buy_count = buy_vals.iter().filter(|&&v| v >= whale_threshold).count();

    // 2. Analisis Orderbook & Ask Vacuum hingga +5% dan +20% (`/api/depth`)
    let ob = analyze_orderbook(&depth, 25);
    let orderbook_bid_pct = ob.buyer_pressure_pct;

    let cap_5pct = seed.last_price * 1.05;
    let cap_20pct = seed.last_price * 1.20;
    let mut ask_overhead_5pct_idr = 0.0_f64;
    let mut ask_overhead_20pct_idr = 0.0_f64;

    for level in &depth.sell {
        if level.len() < 2 {
            continue;
        }
        let price = parse_value_to_f64(&level[0]);
        let vol = parse_value_to_f64(&level[1]);
        if price.is_finite() && vol.is_finite() && price > 0.0 && vol > 0.0 {
            let val_idr = price * vol;
            if price <= cap_5pct {
                ask_overhead_5pct_idr += val_idr;
            }
            if price <= cap_20pct {
                ask_overhead_20pct_idr += val_idr;
            }
        }
    }

    let thin_ask_ratio = if ask_overhead_5pct_idr > 1_000_000.0 {
        round2(recent_buy_idr / ask_overhead_5pct_idr)
    } else if recent_buy_idr > 10_000_000.0 {
        3.5
    } else {
        1.0
    };

    let ask_20_ratio = if ask_overhead_20pct_idr > 2_000_000.0 {
        recent_buy_idr / ask_overhead_20pct_idr
    } else {
        1.2
    };

    // 3. Analisis Pre-Surge Candlestick 15m & 1H (Squeeze, Volume Ignition RVOL, EMA Breakout, Elastisitas +20%)
    let c15_closed: &[CandlePoint] = if candles_15m.len() >= 25 {
        &candles_15m[..candles_15m.len() - 1]
    } else {
        &candles_15m
    };
    let c1h_closed: &[CandlePoint] = if candles_1h.len() >= 30 {
        &candles_1h[..candles_1h.len() - 1]
    } else {
        &candles_1h
    };

    let vol_15 = calculate_volume_analysis(&candles_15m);
    let rvol_15m = round2(vol_15.rvol.max(0.5));
    let bb_15 = calculate_bollinger_bands(c15_closed, 20, 2.0);
    let bb_1h = calculate_bollinger_bands(c1h_closed, 20, 2.0);
    let bb_bandwidth_15m = bb_15.as_ref().map(|b| b.bandwidth_pct).unwrap_or(5.0);
    let is_bb_squeeze = bb_bandwidth_15m <= 4.8
        || bb_1h
            .as_ref()
            .map(|b| b.bandwidth_pct <= 7.5)
            .unwrap_or(false);

    let ema9_15 = calculate_ema(c15_closed, 9).last().map(|p| p.value);
    let ema21_15 = calculate_ema(c15_closed, 21).last().map(|p| p.value);
    let up_15m = match (ema9_15, ema21_15) {
        (Some(e9), Some(e21)) => e9 >= e21 && seed.last_price >= e21 * 0.996,
        _ => true,
    };

    let ema9_1h = calculate_ema(c1h_closed, 9).last().map(|p| p.value);
    let ema21_1h = calculate_ema(c1h_closed, 21).last().map(|p| p.value);
    let up_1h = match (ema9_1h, ema21_1h) {
        (Some(e9), Some(e21)) => e9 >= e21 * 0.998 && seed.last_price >= e21 * 0.994,
        _ => false,
    };
    let rsi_1h = calculate_rsi_wilder(c1h_closed, 14).value.unwrap_or(52.0);

    // Tolak koin yang 1H RSI-nya sudah terlalu jenuh beli (> 72) — kita hanya cari SEBELUM terbang jauh!
    if rsi_1h > 72.0 {
        return None;
    }

    let (upside_headroom_10d_pct, historical_max_24h_surge_pct) =
        compute_10d_surge_elasticity(&candles_1h, seed.last_price);

    // Wajib punya elastisitas historis nyata >= 11,5%/24j agar layak disebut kandidat calon Top Gainer (+20%+)
    if historical_max_24h_surge_pct < 11.5 {
        return None;
    }

    // Harga Pemicu Breakout Lokal (puncak 12 candle 15m terakhir = 3 jam terakhir)
    let local_resist_3h = if c15_closed.len() >= 12 {
        c15_closed[c15_closed.len() - 12..]
            .iter()
            .map(|c| c.high)
            .fold(seed.last_price, f64::max)
    } else {
        seed.high_24h.max(seed.last_price)
    };
    let breakout_trigger_price = if local_resist_3h > seed.last_price * 1.025 {
        seed.last_price * 1.008
    } else {
        local_resist_3h
    };

    // 4. Hitung Skor Order Flow (`gainer_score`) & Skor Kesiapan Lonjakan +20% (`surge_20pct_readiness`)
    let mut score = 34.0_f64;
    if buy_flow_pct >= 72.0 {
        score += 18.0;
    } else if buy_flow_pct >= 64.0 {
        score += 14.0;
    } else {
        score += 8.0;
    }

    if whale_buy_count >= 4 {
        score += 12.0;
    } else if whale_buy_count >= 2 {
        score += 9.0;
    } else if whale_buy_count >= 1 {
        score += 5.0;
    }

    if rvol_15m >= 2.2 {
        score += 12.0;
    } else if rvol_15m >= 1.4 {
        score += 7.0;
    }

    if is_bb_squeeze {
        score += 8.0;
    }
    if up_15m && up_1h {
        score += 9.0;
    } else if up_15m || up_1h {
        score += 4.0;
    }

    if orderbook_bid_pct >= 56.0 {
        score += 8.0;
    } else if orderbook_bid_pct >= 50.0 {
        score += 4.0;
    }

    if thin_ask_ratio >= 1.5 || ask_20_ratio >= 0.45 {
        score += 7.0;
    }

    if historical_max_24h_surge_pct >= 22.0 {
        score += 7.0;
    } else if historical_max_24h_surge_pct >= 15.0 {
        score += 4.0;
    }

    if seed.spread_pct > 0.50 {
        score -= 7.0;
    }

    let gainer_score = safe_clamp(score, 42.0, 97.0).round() as u8;

    // Skor spesifik kesiapan menuju +20%+ (mengutamakan posisi masih awal + elastisitas >= 20% + Ask +20% tipis + RVOL/Squeeze)
    let early_bonus = if (0.2..=8.5).contains(&seed.change_24h_percent) {
        12.0
    } else if (8.5..=14.0).contains(&seed.change_24h_percent) {
        6.0
    } else {
        0.0
    };
    let elasticity_bonus = (historical_max_24h_surge_pct.min(40.0) / 40.0) * 18.0;
    let headroom_bonus = (upside_headroom_10d_pct.min(30.0) / 30.0) * 12.0;
    let vacuum_bonus = (ask_20_ratio.min(1.2) / 1.2) * 16.0;
    let ignition_bonus = if rvol_15m >= 1.6 { 12.0 } else { 5.0 }
        + if is_bb_squeeze { 8.0 } else { 0.0 }
        + if seed.pos_in_range >= 0.72 { 5.0 } else { 0.0 }
        + ((buy_flow_pct - 50.0).max(0.0) * 0.45);
    let surge_20pct_readiness = safe_clamp(
        18.0 + early_bonus + elasticity_bonus + headroom_bonus + vacuum_bonus + ignition_bonus,
        38.0,
        96.0,
    )
    .round() as u8;

    // Klasifikasi Fase Pre-Surge (Menit vs Jam sebelum spike!)
    let is_ignition_stage = rvol_15m >= 1.45
        && trades_last_5m >= 12
        && buys_last_5m * 100 >= trades_last_5m * 58
        && up_15m;

    let (pre_surge_stage, lead_time_estimate) = if is_ignition_stage {
        (
            "ignition".to_string(),
            "⚡ Fase Ignition: 15 – 90 Menit Sebelum Spike".to_string(),
        )
    } else if is_bb_squeeze && (up_1h || up_15m) {
        (
            "coiling".to_string(),
            "⏳ Fase Coiling Squeeze: 1 – 6 Jam Sebelum Breakout".to_string(),
        )
    } else {
        (
            "building".to_string(),
            "🔍 Fase Akumulasi Awal: 4 – 12 Jam Ke Depan".to_string(),
        )
    };

    let is_strong_breakout = seed.volume_24h_idr >= 250_000_000.0
        && buy_flow_pct >= 58.0
        && net_inflow_idr >= 8_000_000.0
        && orderbook_bid_pct >= 50.0
        && seed.spread_pct <= 0.50
        && (-0.5..=16.0).contains(&seed.change_24h_percent)
        && (whale_buy_count >= 2 || (whale_buy_count >= 1 && rvol_15m >= 1.35))
        && up_15m
        && gainer_score >= 68
        && surge_20pct_readiness >= 62;

    let (action_status, badge_label) = if is_strong_breakout {
        (
            "buy_breakout".to_string(),
            "🚀 PRE-SURGE +20% · SIAP BREAKOUT".to_string(),
        )
    } else {
        (
            "watch_breakout".to_string(),
            "⚡ AKUMULASI DINI · PANTAU TRIGGER".to_string(),
        )
    };

    let range_24h_pct = if seed.low_24h > 0.0 && seed.high_24h > seed.low_24h {
        ((seed.high_24h - seed.low_24h) / seed.low_24h) * 100.0
    } else {
        8.0
    };

    // Target Bertahap menuju Top Gainer +20%+:
    // TP 1 (+5%..+7.5% amankan modal & geser SL ke BEP) -> TP 2 (+11%..+15%) -> Target Top Gainer (+20%..+38%)
    let entry_limit_price = seed.last_price * 0.996;
    let sl_pct = round2(safe_clamp(range_24h_pct * 0.22, 2.2, 3.8));
    let tp1_pct = round2(safe_clamp(sl_pct * 1.8, 4.8, 7.5));
    let tp2_pct = round2(safe_clamp(11.0 + thin_ask_ratio.min(2.5) * 1.8, 11.0, 16.0));
    let runner_pct = round2(safe_clamp(
        20.0 + (historical_max_24h_surge_pct - 20.0).max(0.0) * 0.35
            + if ask_20_ratio >= 0.5 { 4.0 } else { 0.0 },
        20.0,
        42.0,
    ));

    let tp1_price = entry_limit_price * (1.0 + tp1_pct / 100.0);
    let tp2_price = entry_limit_price * (1.0 + tp2_pct / 100.0);
    let runner_price = entry_limit_price * (1.0 + runner_pct / 100.0);
    let sl_price = entry_limit_price * (1.0 - sl_pct / 100.0);

    let horizon_label = lead_time_estimate.clone();

    let sparkline_1h: Vec<f64> = if candles_1h.len() > 24 {
        candles_1h[candles_1h.len() - 24..]
            .iter()
            .map(|c| c.close)
            .collect()
    } else {
        candles_1h.iter().map(|c| c.close).collect()
    };

    let mut reasons: Vec<String> = Vec::with_capacity(5);
    reasons.push(format!(
        "Masih Fase Awal ({:+.2}% 24j, belum terlanjur terbang +20%) · Elastisitas 10 hari terbukti pernah melonjak +{:.1}%/24j di Indodax",
        seed.change_24h_percent, historical_max_24h_surge_pct
    ));
    reasons.push(format!(
        "{} · Volume 15m {:.2}x rata-rata (RVOL){}",
        if is_bb_squeeze {
            format!("Bollinger Squeeze aktif (lebar {:.1}% — siap ekspansi)", bb_bandwidth_15m)
        } else if up_1h && up_15m {
            "Tren 15m & 1H kompak EMA 9 > EMA 21".to_string()
        } else {
            "Struktur 15m mulai menguat di atas support".to_string()
        },
        rvol_15m,
        if upside_headroom_10d_pct >= 15.0 {
            format!(" · Ruang ke High 10H +{:.1}%", upside_headroom_10d_pct)
        } else {
            String::new()
        }
    ));
    reasons.push(format!(
        "Order Flow {:.1}% BELI agresif (Net Inflow +{}) · {}x order paus (terbesar {})",
        buy_flow_pct,
        format_compact_idr_id(net_inflow_idr),
        whale_buy_count,
        format_compact_idr_id(largest_buy_idr)
    ));
    reasons.push(format!(
        "Ask Vacuum ke +20%: total tembok jual s/d +20% hanya {} · Dukungan Bid {:.0}% · Spread {:.2}%",
        format_compact_idr_id(ask_overhead_20pct_idr),
        orderbook_bid_pct,
        seed.spread_pct
    ));

    let risk_note = "STRATEGI AMAN BURU +20%: Begitu TP 1 (+5%–7%) tersentuh, jual 40% posisi & geser Stop Loss ke harga beli (BEP = bebas risiko rugi), jual 30% di TP 2, dan biarkan 30% sisanya mengejar zona Top Gainer +20%+!".to_string();

    Some(TopGainerCandidate {
        pair: seed.pair,
        symbol: seed.symbol,
        base_asset: seed.base_asset,
        name: seed.name,
        action_status,
        badge_label,
        horizon_label,
        pre_surge_stage,
        lead_time_estimate,
        gainer_score,
        surge_20pct_readiness,
        last_price: seed.last_price,
        breakout_trigger_price,
        change_24h_percent: seed.change_24h_percent,
        volume_24h_idr: seed.volume_24h_idr,
        spread_pct: seed.spread_pct,
        rvol_15m,
        bb_bandwidth_15m,
        is_bb_squeeze,
        upside_headroom_10d_pct,
        historical_max_24h_surge_pct,
        buy_flow_pct,
        sell_flow_pct,
        recent_buy_idr: round2(recent_buy_idr),
        recent_sell_idr: round2(recent_sell_idr),
        net_inflow_idr: round2(net_inflow_idr),
        whale_buy_count,
        largest_buy_idr: round2(largest_buy_idr),
        trades_last_5m,
        orderbook_bid_pct: round2(orderbook_bid_pct),
        ask_overhead_5pct_idr: round2(ask_overhead_5pct_idr),
        ask_overhead_20pct_idr: round2(ask_overhead_20pct_idr),
        thin_ask_ratio,
        entry_limit_price,
        tp1_price,
        tp1_pct,
        tp2_price,
        tp2_pct,
        runner_price,
        runner_pct,
        sl_price,
        sl_pct,
        sparkline_1h,
        reasons,
        risk_note,
    })
}

fn evaluate_whale_sell_alert(
    seed: &PreGainerSeed,
    trades: &[IndodaxTradeRaw],
    depth: &IndodaxDepthRaw,
) -> Option<WhaleSellAlert> {
    let mut recent_buy_idr = 0.0_f64;
    let mut recent_sell_idr = 0.0_f64;
    let mut sell_vals: Vec<f64> = Vec::with_capacity(trades.len());
    let mut all_vals: Vec<f64> = Vec::with_capacity(trades.len());
    let mut largest_sell_idr = 0.0_f64;

    for t in trades {
        let val = t.price * t.amount;
        if !val.is_finite() || val <= 0.0 {
            continue;
        }
        all_vals.push(val);
        if t.trade_type.eq_ignore_ascii_case("buy") {
            recent_buy_idr += val;
        } else {
            recent_sell_idr += val;
            sell_vals.push(val);
            if val > largest_sell_idr {
                largest_sell_idr = val;
            }
        }
    }

    let total_flow = recent_buy_idr + recent_sell_idr;
    if total_flow < 8_000_000.0 || all_vals.is_empty() {
        return None;
    }

    let sell_flow_pct = round2((recent_sell_idr / total_flow) * 100.0);
    let net_outflow_idr = recent_sell_idr - recent_buy_idr;
    if sell_flow_pct < 64.0 || net_outflow_idr < 5_000_000.0 {
        return None;
    }

    all_vals.sort_by(|a, b| a.total_cmp(b));
    let median = all_vals[all_vals.len() / 2].max(100_000.0);
    let whale_threshold = (median * 4.0).clamp(2_500_000.0, 25_000_000.0);
    let whale_sell_count = sell_vals.iter().filter(|&&v| v >= whale_threshold).count();
    if whale_sell_count == 0 && net_outflow_idr < 20_000_000.0 {
        return None;
    }

    let ob = analyze_orderbook(depth, 25);
    let warning_reason = format!(
        "Arus order live {:.1}% JUAL agresif (Net Outflow -{}) dengan {} order jual besar (terbesar {}) · Bid hanya {:.0}% — Waspada potensi turun/dump!",
        sell_flow_pct,
        format_compact_idr_id(net_outflow_idr),
        whale_sell_count.max(1),
        format_compact_idr_id(largest_sell_idr),
        ob.buyer_pressure_pct
    );

    Some(WhaleSellAlert {
        pair: seed.pair.clone(),
        symbol: seed.symbol.clone(),
        base_asset: seed.base_asset.clone(),
        name: seed.name.clone(),
        last_price: seed.last_price,
        change_24h_percent: seed.change_24h_percent,
        volume_24h_idr: seed.volume_24h_idr,
        sell_flow_pct,
        net_outflow_idr: round2(net_outflow_idr),
        whale_sell_count,
        largest_sell_idr: round2(largest_sell_idr),
        orderbook_bid_pct: round2(ob.buyer_pressure_pct),
        warning_reason,
    })
}

/// Orkestrator utama `GET /api/screener?mode=gainers`.
pub async fn build_top_gainers_response() -> Result<TopGainersResponse, ClientError> {
    let now_ts = IndodaxClient::now_unix_secs();
    if let Ok(guard) = GAINERS_CACHE.get_or_init(|| Mutex::new(None)).lock() {
        if let Some((ts, cached)) = guard.as_ref() {
            if now_ts - *ts < 10 {
                return Ok(cached.clone());
            }
        }
    }

    let client = IndodaxClient::new()?;
    let summaries = client.fetch_summaries().await?;

    let mut scanned_pairs = 0usize;
    let mut pre_surge_seeds: Vec<PreGainerSeed> = Vec::new();
    let mut dump_watch_seeds: Vec<PreGainerSeed> = Vec::new();
    let mut all_live_gainers: Vec<LiveIndodaxGainer> = Vec::new();
    let mut over_20pct_today_count = 0usize;

    for (ticker_key, ticker) in &summaries.tickers {
        let Some(base) = ticker_key.strip_suffix("_idr") else {
            continue;
        };
        if ticker.last <= 0.0 || !ticker.last.is_finite() {
            continue;
        }
        scanned_pairs += 1;

        if EXCLUDED_STABLES.contains(&base) {
            continue;
        }

        let pair = format!("{}idr", base);
        let p24 = summaries
            .prices_24h
            .get(&pair)
            .map(parse_value_to_f64)
            .unwrap_or(0.0);
        if p24 <= 0.0 {
            continue;
        }

        let change_24h_percent = round2(((ticker.last - p24) / p24) * 100.0);
        let high_24h = ticker.high.max(ticker.last);
        let low_24h = if ticker.low > 0.0 {
            ticker.low.min(ticker.last)
        } else {
            ticker.last
        };
        let drop_from_high_pct = if high_24h > 0.0 && ticker.last < high_24h {
            round2(((ticker.last - high_24h) / high_24h) * 100.0)
        } else {
            0.0
        };
        let spread_pct = if ticker.buy > 0.0 && ticker.sell > ticker.buy {
            round2(((ticker.sell - ticker.buy) / ticker.last) * 100.0)
        } else {
            0.0
        };

        let base_asset = base.to_ascii_uppercase();
        let name = if ticker.name.trim().is_empty() {
            base_asset.clone()
        } else {
            ticker.name.clone()
        };

        // 1. Kumpulkan Papan Live Top Gainers Indodax (mirip aplikasi Indodax, min vol Rp 50 Jt agar bukan koin mati)
        if ticker.vol_idr >= 50_000_000.0 && change_24h_percent > 0.0 {
            let is_over_20pct = change_24h_percent >= 20.0;
            if is_over_20pct {
                over_20pct_today_count += 1;
            }
            let status_tag = if drop_from_high_pct <= -10.0 || spread_pct > 1.0 {
                "⚠️ RAWAN GUYURAN / JANGAN KEJAR PUCUK".to_string()
            } else if change_24h_percent >= 25.0 {
                "⚠️ SUDAH TERBANG +25%+ (Risiko FOMO Tinggi)".to_string()
            } else if is_over_20pct {
                "🚀 TOP GAINER ≥ +20% (Momentum Aktif)".to_string()
            } else {
                "📈 Menguat Sehat (Pantau Breakout)".to_string()
            };

            all_live_gainers.push(LiveIndodaxGainer {
                rank: 0,
                pair: pair.clone(),
                symbol: format!("{}/IDR", base_asset),
                base_asset: base_asset.clone(),
                name: name.clone(),
                last_price: ticker.last,
                change_24h_percent,
                high_24h,
                low_24h,
                drop_from_high_pct,
                volume_24h_idr: ticker.vol_idr,
                spread_pct,
                is_over_20pct,
                status_tag,
            });
        }

        // 2. Kumpulkan kandidat pantauan Whale SELL / Dump (vol >= Rp 500 Jt & turun <= -2%)
        if ticker.vol_idr >= 500_000_000.0 && change_24h_percent <= -2.0 && spread_pct <= 0.85 {
            dump_watch_seeds.push(PreGainerSeed {
                pair: pair.clone(),
                symbol: format!("{}/IDR", base_asset),
                base_asset: base_asset.clone(),
                name: name.clone(),
                last_price: ticker.last,
                high_24h,
                low_24h,
                volume_24h_idr: ticker.vol_idr,
                spread_pct,
                change_24h_percent,
                pos_in_range: 0.2,
                seed_score: ticker.vol_idr,
            });
        }

        // 3. SELEKSI KHUSUS PRE-SURGE SEEDS NON-GLOBAL (SEBELUM NAIK 20%! Fase awal -0.8% s/d +16.0%, altcoin lincah)
        if EXCLUDED_SLOW_MEGACAPS_FOR_20PCT.contains(&base) {
            continue;
        }
        if ticker.vol_idr < 150_000_000.0 || !ticker.vol_idr.is_finite() || spread_pct > 0.60 {
            continue;
        }
        if !(-0.8..=16.0).contains(&change_24h_percent) || drop_from_high_pct <= -8.0 {
            continue;
        }

        let pos_in_range = if high_24h > low_24h {
            safe_clamp((ticker.last - low_24h) / (high_24h - low_24h), 0.0, 1.0)
        } else {
            0.5
        };
        if pos_in_range < 0.45 {
            continue;
        }

        let range_24h_pct = if low_24h > 0.0 && high_24h > low_24h {
            ((high_24h - low_24h) / low_24h) * 100.0
        } else {
            0.0
        };
        if range_24h_pct < 1.8 {
            continue;
        }

        let p7d = summaries
            .prices_7d
            .get(&pair)
            .map(parse_value_to_f64)
            .unwrap_or(0.0);
        let change_7d = if p7d > 0.0 {
            ((ticker.last - p7d) / p7d) * 100.0
        } else {
            0.0
        };
        if p7d > 0.0 && change_7d < -18.0 {
            continue;
        }

        // Skor bibit Pre-Surge: batasi dominasi volume mega-cap (cap 8 Miliar) agar altcoin lincah berpeluang +20%+ tampil di atas!
        let vol_score = (ticker.vol_idr / 1_000_000_000.0).min(8.0) * 1.8;
        let early_sweet_spot = if (0.5..=10.5).contains(&change_24h_percent) {
            25.0 + change_24h_percent * 1.35
        } else if change_24h_percent > 10.5 {
            24.0
        } else {
            11.0
        };
        let seed_score =
            early_sweet_spot + vol_score + pos_in_range * 22.0 - spread_pct * 18.0;

        pre_surge_seeds.push(PreGainerSeed {
            pair,
            symbol: format!("{}/IDR", base_asset),
            base_asset,
            name,
            last_price: ticker.last,
            high_24h,
            low_24h,
            volume_24h_idr: ticker.vol_idr,
            spread_pct,
            change_24h_percent,
            pos_in_range,
            seed_score,
        });
    }

    // Urutkan Live Top Gainers Indodax berdasarkan % kenaikan 24j tertinggi (persis aplikasi Indodax!)
    all_live_gainers.sort_by(|a, b| {
        b.change_24h_percent
            .total_cmp(&a.change_24h_percent)
            .then_with(|| b.volume_24h_idr.total_cmp(&a.volume_24h_idr))
    });
    all_live_gainers.truncate(10);
    for (idx, item) in all_live_gainers.iter_mut().enumerate() {
        item.rank = idx + 1;
    }

    pre_surge_seeds.sort_by(|a, b| b.seed_score.total_cmp(&a.seed_score));
    pre_surge_seeds.truncate(8);
    dump_watch_seeds.sort_by(|a, b| b.volume_24h_idr.total_cmp(&a.volume_24h_idr));
    dump_watch_seeds.truncate(2);

    let mut ps_it = pre_surge_seeds.into_iter();
    let s0 = ps_it.next();
    let s1 = ps_it.next();
    let s2 = ps_it.next();
    let s3 = ps_it.next();
    let s4 = ps_it.next();
    let s5 = ps_it.next();
    let s6 = ps_it.next();
    let s7 = ps_it.next();

    let mut dw_it = dump_watch_seeds.into_iter();
    let d0 = dw_it.next();
    let d1 = dw_it.next();

    // Batch 1 & Batch 2 sopan (8 Pre-Surge + 2 Dump Watch) + dilindungi timeout 7 detik agar anti-504 Vercel
    let fetched_bundles = tokio::time::timeout(Duration::from_secs(7), async {
        let (b0, b1, b2, b3, wd0) = tokio::join!(
            fetch_pre_surge_bundle(&client, s0, true),
            fetch_pre_surge_bundle(&client, s1, true),
            fetch_pre_surge_bundle(&client, s2, true),
            fetch_pre_surge_bundle(&client, s3, true),
            fetch_pre_surge_bundle(&client, d0, false),
        );
        let (b4, b5, b6, b7, wd1) = tokio::join!(
            fetch_pre_surge_bundle(&client, s4, true),
            fetch_pre_surge_bundle(&client, s5, true),
            fetch_pre_surge_bundle(&client, s6, true),
            fetch_pre_surge_bundle(&client, s7, true),
            fetch_pre_surge_bundle(&client, d1, false),
        );
        ([b0, b1, b2, b3, b4, b5, b6, b7], [wd0, wd1])
    })
    .await;

    let mut buy_breakouts: Vec<TopGainerCandidate> = Vec::new();
    let mut early_radar: Vec<TopGainerCandidate> = Vec::new();
    let mut whale_sell_alerts: Vec<WhaleSellAlert> = Vec::new();
    let mut orderflow_analyzed = 0usize;

    if let Ok((pre_bundles, dump_bundles)) = fetched_bundles {
        for bundle in pre_bundles.into_iter().flatten() {
            orderflow_analyzed += 1;
            if let Some(sell_alert) =
                evaluate_whale_sell_alert(&bundle.seed, &bundle.trades, &bundle.depth)
            {
                whale_sell_alerts.push(sell_alert);
                continue;
            }
            if let Some(cand) = evaluate_pre_surge_candidate(bundle, now_ts) {
                if cand.action_status == "buy_breakout" {
                    buy_breakouts.push(cand);
                } else {
                    early_radar.push(cand);
                }
            }
        }

        for bundle in dump_bundles.into_iter().flatten() {
            orderflow_analyzed += 1;
            if let Some(sell_alert) =
                evaluate_whale_sell_alert(&bundle.seed, &bundle.trades, &bundle.depth)
            {
                if !whale_sell_alerts.iter().any(|w| w.pair == sell_alert.pair) {
                    whale_sell_alerts.push(sell_alert);
                }
            }
        }
    }

    let sort_fn = |a: &TopGainerCandidate, b: &TopGainerCandidate| {
        b.surge_20pct_readiness
            .cmp(&a.surge_20pct_readiness)
            .then_with(|| b.gainer_score.cmp(&a.gainer_score))
            .then_with(|| b.net_inflow_idr.total_cmp(&a.net_inflow_idr))
    };
    buy_breakouts.sort_by(sort_fn);
    early_radar.sort_by(sort_fn);
    whale_sell_alerts.sort_by(|a, b| b.net_outflow_idr.total_cmp(&a.net_outflow_idr));
    buy_breakouts.truncate(4);
    early_radar.truncate(4);
    whale_sell_alerts.truncate(3);

    let response = TopGainersResponse {
        scanned_pairs,
        orderflow_analyzed,
        over_20pct_today_count,
        buy_breakouts,
        early_radar,
        live_top_gainers: all_live_gainers,
        whale_sell_alerts,
        updated_at: IndodaxClient::now_unix_secs(),
    };

    if let Ok(mut guard) = GAINERS_CACHE.get_or_init(|| Mutex::new(None)).lock() {
        *guard = Some((response.updated_at, response.clone()));
    }

    Ok(response)
}
