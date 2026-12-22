//! Radar Pembacaan Transaksi Order Signifikan (Whale Order Flow) & Calon Top Gainer Indodax.
//!
//! 100% data asli & resmi dari Indodax (`https://indodax.com`):
//! - `/api/summaries` — pemindaian 400+ koin IDR aktif (likuiditas, momentum awal, spread)
//! - `/api/trades/{pair}` — pembacaan transaksi eksekusi nyata (arus BELI vs JUAL agresif,
//!   deteksi order beli paus tunggal besar, Net Inflow Rupiah, & kecepatan transaksi/menit)
//! - `/api/depth/{pair}` — pembacaan orderbook live (kekuatan Bid Wall & tipisnya tembok Ask di atas +5%)
//!
//! Prinsip Anti-Jebakan Volume & Kejujuran Risiko:
//! - Menolak tegas koin yang arus transaksinya didominasi JUAL (`buy_flow_pct < 54%`) atau sudah anjlok >12% dari High 24j.
//! - Target bertahap (TP 1 Konservatif, TP 2 Momentum +10%–18%, dan zona Runner +25%–50%+ bila breakout berlanjut)
//!   adalah proyeksi berbasis arus order & tipisnya resistance — BUKAN jaminan profit pasti. Wajib disiplin SL!

use crate::indodax_client::{ClientError, IndodaxClient};
use crate::models::{parse_value_to_f64, IndodaxDepthRaw, IndodaxTradeRaw};
use crate::orderbook::analyze_orderbook;
use serde::Serialize;
use std::sync::{Mutex, OnceLock};

/// Cache 15 detik agar radar cepat & aman terhadap rate-limit Indodax.
static GAINERS_CACHE: OnceLock<Mutex<Option<(i64, TopGainersResponse)>>> = OnceLock::new();

const EXCLUDED_STABLES: &[&str] = &[
    "usdt", "usdc", "idrt", "dai", "busd", "fdusd", "pyusd", "usde", "tusd", "usdd", "usdp",
    "rlusd", "eur", "eurs", "xaut", "paxg", "gusd",
];

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TopGainerCandidate {
    pub pair: String,
    pub symbol: String,
    pub base_asset: String,
    pub name: String,
    /// `"buy_breakout"` (akumulasi order signifikan kuat) atau `"watch_breakout"` (radar awal / pantau)
    pub action_status: String,
    pub badge_label: String,
    pub horizon_label: String,
    pub gainer_score: u8,
    pub last_price: f64,
    pub change_24h_percent: f64,
    pub volume_24h_idr: f64,
    pub spread_pct: f64,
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
    pub buy_breakouts: Vec<TopGainerCandidate>,
    pub early_radar: Vec<TopGainerCandidate>,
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
    seed_score: f64,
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

async fn fetch_pair_orderflow(
    client: &IndodaxClient,
    seed: Option<PreGainerSeed>,
) -> Option<(PreGainerSeed, Vec<IndodaxTradeRaw>, IndodaxDepthRaw)> {
    let seed = seed?;
    let (trades_res, depth_res) = tokio::join!(
        client.fetch_trades(&seed.pair),
        client.fetch_depth(&seed.pair),
    );
    let trades = trades_res.ok()?;
    if trades.len() < 8 {
        return None;
    }
    let depth = depth_res.unwrap_or_default();
    Some((seed, trades, depth))
}

fn evaluate_orderflow_gainer(
    seed: PreGainerSeed,
    trades: &[IndodaxTradeRaw],
    depth: &IndodaxDepthRaw,
    now_ts: i64,
) -> Option<TopGainerCandidate> {
    let mut recent_buy_idr = 0.0_f64;
    let mut recent_sell_idr = 0.0_f64;
    let mut buy_vals: Vec<f64> = Vec::with_capacity(trades.len());
    let mut all_vals: Vec<f64> = Vec::with_capacity(trades.len());
    let mut largest_buy_idr = 0.0_f64;
    let mut trades_last_5m: usize = 0;
    let mut buys_last_5m: usize = 0;
    let cutoff_5m = now_ts - 300;

    for t in trades {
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

    // ANTI-JEBAKAN VOLUME: Tolak tegas koin yang arus eksekusinya didominasi JUAL!
    if buy_flow_pct < 54.0 || net_inflow_idr <= 0.0 {
        return None;
    }

    // Hitung ukuran median transaksi agar deteksi "Order Signifikan / Paus" adaptif untuk tiap koin
    all_vals.sort_by(|a, b| a.total_cmp(b));
    let median_order_idr = all_vals[all_vals.len() / 2].max(100_000.0);
    let whale_threshold = (median_order_idr * 4.0).clamp(2_500_000.0, 25_000_000.0);
    let whale_buy_count = buy_vals.iter().filter(|&&v| v >= whale_threshold).count();

    // Analisis Orderbook Live Indodax (Bid pressure + tipisnya tembok Ask hingga +5% di atas harga live)
    let ob = analyze_orderbook(depth, 25);
    let orderbook_bid_pct = ob.buyer_pressure_pct;

    let cap_5pct = seed.last_price * 1.05;
    let mut ask_overhead_5pct_idr = 0.0_f64;
    for level in &depth.sell {
        if level.len() < 2 {
            continue;
        }
        let price = parse_value_to_f64(&level[0]);
        let vol = parse_value_to_f64(&level[1]);
        if price.is_finite() && vol.is_finite() && price > 0.0 && price <= cap_5pct && vol > 0.0 {
            ask_overhead_5pct_idr += price * vol;
        }
    }
    let thin_ask_ratio = if ask_overhead_5pct_idr > 1_000_000.0 {
        round2(recent_buy_idr / ask_overhead_5pct_idr)
    } else if recent_buy_idr > 10_000_000.0 {
        3.5
    } else {
        1.0
    };

    // Skor Calon Top Gainer (0–98) 100% berbasis arus order nyata + orderbook + momentum sehat
    let mut score = 38.0_f64;
    if buy_flow_pct >= 72.0 {
        score += 22.0;
    } else if buy_flow_pct >= 64.0 {
        score += 16.0;
    } else if buy_flow_pct >= 58.0 {
        score += 10.0;
    } else {
        score += 5.0;
    }

    if whale_buy_count >= 5 {
        score += 14.0;
    } else if whale_buy_count >= 2 {
        score += 10.0;
    } else if whale_buy_count >= 1 {
        score += 6.0;
    }

    if orderbook_bid_pct >= 58.0 {
        score += 10.0;
    } else if orderbook_bid_pct >= 50.0 {
        score += 6.0;
    }

    if thin_ask_ratio >= 1.5 {
        score += 8.0;
    } else if thin_ask_ratio >= 0.8 {
        score += 4.0;
    }

    if trades_last_5m >= 25 && buys_last_5m * 100 >= trades_last_5m * 55 {
        score += 6.0;
    } else if trades_last_5m >= 10 {
        score += 3.0;
    }

    if (1.0..=18.0).contains(&seed.change_24h_percent) {
        score += 6.0;
    } else if seed.change_24h_percent > 28.0 {
        // Penalti anti-FOMO pucuk bila sudah terbang terlalu tinggi
        score -= 10.0;
    }

    if seed.spread_pct > 0.80 {
        score -= 8.0;
    }

    let gainer_score = safe_clamp(score, 40.0, 96.0).round() as u8;

    let is_strong_breakout = seed.volume_24h_idr >= 1_500_000_000.0
        && buy_flow_pct >= 65.0
        && net_inflow_idr >= 15_000_000.0
        && orderbook_bid_pct >= 54.0
        && seed.spread_pct <= 0.35
        && (0.5..=14.0).contains(&seed.change_24h_percent)
        && whale_buy_count >= 2
        && gainer_score >= 74;

    let (action_status, badge_label) = if is_strong_breakout {
        (
            "buy_breakout".to_string(),
            "🔥 SARAN BUY BREAKOUT · CALON TOP GAINER".to_string(),
        )
    } else {
        (
            "watch_breakout".to_string(),
            "⚡ RADAR AWAL ORDER PAUS · PANTAU".to_string(),
        )
    };

    let range_24h_pct = if seed.low_24h > 0.0 && seed.high_24h > seed.low_24h {
        ((seed.high_24h - seed.low_24h) / seed.low_24h) * 100.0
    } else {
        8.0
    };

    // Hitung Entry Limit + Target Bertahap (TP 1 Konservatif, TP 2 Momentum 10%–18%, Runner 25%–50%+) + SL Ketat
    let entry_limit_price = seed.last_price * 0.996;
    let sl_pct = round2(safe_clamp(range_24h_pct * 0.22, 2.2, 4.2));
    let tp1_pct = round2(safe_clamp(sl_pct * 1.55, 3.8, 6.5));
    let tp2_pct = round2(safe_clamp(
        10.0 + (thin_ask_ratio.min(3.0) * 2.5) + if whale_buy_count >= 3 { 2.5 } else { 0.0 },
        10.0,
        18.0,
    ));
    let runner_pct = round2(safe_clamp(
        tp2_pct * 2.2 + if thin_ask_ratio >= 2.0 { 10.0 } else { 0.0 },
        25.0,
        55.0,
    ));

    let tp1_price = entry_limit_price * (1.0 + tp1_pct / 100.0);
    let tp2_price = entry_limit_price * (1.0 + tp2_pct / 100.0);
    let runner_price = entry_limit_price * (1.0 + runner_pct / 100.0);
    let sl_price = entry_limit_price * (1.0 - sl_pct / 100.0);

    let horizon_label = if trades_last_5m >= 20 {
        "Hari Ini · Momentum Cepat (15m–4 Jam)".to_string()
    } else {
        "Hari Ini – Esok Hari (Swing Breakout H+1)".to_string()
    };

    let mut reasons: Vec<String> = Vec::with_capacity(4);
    reasons.push(format!(
        "Arus order live Indodax {:.1}% BELI agresif vs {:.1}% Jual (Net Inflow +{})",
        buy_flow_pct,
        sell_flow_pct,
        format_compact_idr_id(net_inflow_idr)
    ));
    if whale_buy_count > 0 {
        reasons.push(format!(
            "Terdeteksi {} transaksi beli signifikan/paus (order tunggal terbesar {})",
            whale_buy_count,
            format_compact_idr_id(largest_buy_idr)
        ));
    } else {
        reasons.push(format!(
            "Akumulasi beli bertahap {} dalam riwayat transaksi terbaru ({} transaksi/5 mnt)",
            format_compact_idr_id(recent_buy_idr),
            trades_last_5m
        ));
    }
    reasons.push(format!(
        "Orderbook Bid {:.0}% mendukung · Tembok jual +5% sebesar {} (rasio serapan {:.2}x)",
        orderbook_bid_pct,
        format_compact_idr_id(ask_overhead_5pct_idr),
        thin_ask_ratio
    ));
    reasons.push(format!(
        "Likuiditas 24j {} · Spread {:.2}% · Performa 24j {:+.2}% (belum anjlok dari pucuk)",
        format_compact_idr_id(seed.volume_24h_idr),
        seed.spread_pct,
        seed.change_24h_percent
    ));

    let risk_note = "RISIKO TINGGI: Target +10% s/d +50%+ BUKAN jaminan pasti! Wajib jual bertahap (40% di TP 1, 40% di TP 2, sisakan 20% untuk Runner dengan Trailing SL) dan disiplin Stop Loss.".to_string();

    Some(TopGainerCandidate {
        pair: seed.pair,
        symbol: seed.symbol,
        base_asset: seed.base_asset,
        name: seed.name,
        action_status,
        badge_label,
        horizon_label,
        gainer_score,
        last_price: seed.last_price,
        change_24h_percent: seed.change_24h_percent,
        volume_24h_idr: seed.volume_24h_idr,
        spread_pct: seed.spread_pct,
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
            if now_ts - *ts < 15 {
                return Ok(cached.clone());
            }
        }
    }

    let client = IndodaxClient::new()?;
    let summaries = client.fetch_summaries().await?;

    let mut scanned_pairs = 0usize;
    let mut seeds: Vec<PreGainerSeed> = Vec::new();
    let mut dump_watch_seeds: Vec<PreGainerSeed> = Vec::new();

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
        if ticker.vol_idr < 1_000_000_000.0 || !ticker.vol_idr.is_finite() {
            continue;
        }

        let spread_pct = if ticker.buy > 0.0 && ticker.sell > ticker.buy {
            round2(((ticker.sell - ticker.buy) / ticker.last) * 100.0)
        } else {
            0.0
        };
        if spread_pct > 0.65 {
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
        let base_asset = base.to_ascii_uppercase();
        let name = if ticker.name.trim().is_empty() {
            base_asset.clone()
        } else {
            ticker.name.clone()
        };

        // Kumpulkan juga koin bervolume besar yang mulai tertekan untuk mendeteksi Whale SELL / Dump!
        if ticker.vol_idr >= 500_000_000.0 && change_24h_percent <= -2.0 {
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
                seed_score: ticker.vol_idr,
            });
        }

        // Tolak koin merah jatuh & tolak koin yang sudah terbang ekstrem > +45% (rawan guyuran)
        if !(-0.5..=45.0).contains(&change_24h_percent) {
            continue;
        }

        // Anti-jebakan volume: tolak koin yang sudah jatuh > 12% dari High 24j
        if high_24h > 0.0 && ticker.last < high_24h {
            let drop_pct = ((ticker.last - high_24h) / high_24h) * 100.0;
            if drop_pct <= -12.0 {
                continue;
            }
        }

        let pos_in_range = if high_24h > low_24h {
            safe_clamp((ticker.last - low_24h) / (high_24h - low_24h), 0.0, 1.0)
        } else {
            0.5
        };

        // Prioritaskan koin yang sedang menguat di separuh atas rentang 24j + likuiditas aktif
        let vol_score = (ticker.vol_idr / 1_000_000_000.0).min(40.0) * 1.1;
        let mom_score = if (1.5..=22.0).contains(&change_24h_percent) {
            change_24h_percent * 2.1
        } else if change_24h_percent > 22.0 {
            28.0 - (change_24h_percent - 22.0) * 0.5
        } else {
            change_24h_percent * 1.5
        };
        let seed_score = mom_score + vol_score + pos_in_range * 18.0 - spread_pct * 12.0;

        seeds.push(PreGainerSeed {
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
            seed_score,
        });
    }

    seeds.sort_by(|a, b| b.seed_score.total_cmp(&a.seed_score));
    seeds.truncate(6);
    dump_watch_seeds.sort_by(|a, b| b.volume_24h_idr.total_cmp(&a.volume_24h_idr));
    for d in dump_watch_seeds.into_iter().take(2) {
        if !seeds.iter().any(|s| s.pair == d.pair) {
            seeds.push(d);
        }
    }
    seeds.truncate(8);

    let mut it = seeds.into_iter();
    let (r0, r1, r2, r3, r4, r5, r6, r7) = tokio::join!(
        fetch_pair_orderflow(&client, it.next()),
        fetch_pair_orderflow(&client, it.next()),
        fetch_pair_orderflow(&client, it.next()),
        fetch_pair_orderflow(&client, it.next()),
        fetch_pair_orderflow(&client, it.next()),
        fetch_pair_orderflow(&client, it.next()),
        fetch_pair_orderflow(&client, it.next()),
        fetch_pair_orderflow(&client, it.next()),
    );

    let fetched: Vec<(PreGainerSeed, Vec<IndodaxTradeRaw>, IndodaxDepthRaw)> =
        [r0, r1, r2, r3, r4, r5, r6, r7]
            .into_iter()
            .flatten()
            .collect();
    let orderflow_analyzed = fetched.len();

    let mut buy_breakouts: Vec<TopGainerCandidate> = Vec::new();
    let mut early_radar: Vec<TopGainerCandidate> = Vec::new();
    let mut whale_sell_alerts: Vec<WhaleSellAlert> = Vec::new();

    for (seed, trades, depth) in fetched {
        if let Some(sell_alert) = evaluate_whale_sell_alert(&seed, &trades, &depth) {
            whale_sell_alerts.push(sell_alert);
            continue;
        }
        if let Some(cand) = evaluate_orderflow_gainer(seed, &trades, &depth, now_ts) {
            if cand.action_status == "buy_breakout" {
                buy_breakouts.push(cand);
            } else {
                early_radar.push(cand);
            }
        }
    }

    let sort_fn = |a: &TopGainerCandidate, b: &TopGainerCandidate| {
        b.gainer_score
            .cmp(&a.gainer_score)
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
        buy_breakouts,
        early_radar,
        whale_sell_alerts,
        updated_at: IndodaxClient::now_unix_secs(),
    };

    if let Ok(mut guard) = GAINERS_CACHE.get_or_init(|| Mutex::new(None)).lock() {
        *guard = Some((response.updated_at, response.clone()));
    }

    Ok(response)
}
