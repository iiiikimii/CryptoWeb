//! Entrypoint library `rust_engine`.
//! Menggabungkan seluruh modul inti (models, indodax_client, indicators, orderbook)
//! dan menyediakan fungsi orkestrasi tingkat tinggi agar file di folder `/api`
//! hanya bertugas sebagai lapisan HTTP handler tipis (Clean Architecture).

pub mod alert;
pub mod forecast;
pub mod gainers;
pub mod indicators;
pub mod indodax_client;
pub mod models;
pub mod news;
pub mod orderbook;

use crate::indicators::{
    build_deep_analysis, build_trade_advisor, calculate_ema, calculate_rsi_wilder,
};
use crate::indodax_client::{ClientError, IndodaxClient};
use crate::models::{
    parse_value_to_f64, CandlePoint, DailyBuyPick, IndodaxDepthRaw, IndodaxSummariesRaw,
    MarketResponse, OrderbookAnalysis, ScreenerCoin, ScreenerResponse, TradePlan, LIQUID_IDR_COINS,
};
use crate::news::compute_indodax_green_pct;
use crate::orderbook::{analyze_orderbook, analyze_trade_activity};
use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};

/// Cache penahan siklus Saran Buy Harian (15 menit / 900 detik) agar koin yang baru Anda beli
/// tidak mendadak menghilang dari daftar hanya karena fluktuasi tipis 0,1%–0,3%.
static ACTIVE_DAILY_PICKS_HOLD: OnceLock<Mutex<HashMap<String, (i64, DailyBuyPick)>>> =
    OnceLock::new();

/// Estimasi biaya round-trip Indodax (Beli + Jual + Pajak) sebesar 0,51%.
const INDODAX_ROUND_TRIP_FEE_PCT: f64 = 0.51;

/// Daftar stablecoin / aset terpatok fiat-emas yang dikecualikan dari daftar Saran Buy Harian
/// (tetap muncul di daftar Semua Koin agar bisa dipantau/difavoritkan).
const EXCLUDED_DAILY_PICK_BASES: &[&str] = &[
    "usdt", "usdc", "idrt", "dai", "busd", "fdusd", "pyusd", "usde", "tusd", "usdd", "usdp",
    "rlusd", "eur", "eurs", "xaut", "paxg", "gusd",
];

/// Mengurai query string sederhana dengan batas panjang (maks 256 byte, 10 parameter)
/// untuk mencegah penyalahgunaan query string raksasa (DoS guard).
pub fn parse_query_params(query: Option<&str>) -> HashMap<String, String> {
    let mut map = HashMap::new();
    if let Some(q) = query {
        let bounded = if q.len() > 256 {
            let mut end = 256;
            while end > 0 && !q.is_char_boundary(end) {
                end -= 1;
            }
            &q[..end]
        } else {
            q
        };
        for pair in bounded.split('&').take(10) {
            if let Some((k, v)) = pair.split_once('=') {
                if !k.is_empty() && k.len() <= 32 && v.len() <= 64 {
                    map.insert(k.to_ascii_lowercase(), v.trim().to_string());
                }
            }
        }
    }
    map
}

/// Membersihkan parameter `pair` agar hanya berisi karakter alfanumerik aman (maks 20 karakter, default: `"solidr"`).
pub fn sanitize_pair(raw: Option<&str>) -> String {
    let cleaned: String = raw
        .unwrap_or("solidr")
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .map(|c| c.to_ascii_lowercase())
        .take(20)
        .collect();

    if cleaned.len() >= 4 && cleaned.ends_with("idr") {
        cleaned
    } else {
        "solidr".to_string()
    }
}

/// Memvalidasi parameter timeframe chart yang diizinkan (`1`, `3`, `5`, atau `15` menit).
pub fn sanitize_timeframe(raw: Option<&str>) -> String {
    match raw.unwrap_or("1") {
        "1" => "1".to_string(),
        "3" => "3".to_string(),
        "5" => "5".to_string(),
        "15" => "15".to_string(),
        _ => "1".to_string(),
    }
}

/// Mengubah format `"solidr"` menjadi label tampilan `"SOL/IDR"` dan kunci ticker `"sol_idr"`.
fn resolve_pair_labels(pair_lower: &str) -> (String, String) {
    if let Some(meta) = LIQUID_IDR_COINS.iter().find(|c| c.pair == pair_lower) {
        return (meta.symbol.to_string(), meta.ticker_key.to_string());
    }
    let base = pair_lower.trim_end_matches("idr");
    let symbol = format!("{}/IDR", base.to_ascii_uppercase());
    let ticker_key = format!("{}_idr", base);
    (symbol, ticker_key)
}

/// Menghitung persentase perubahan harga secara aman terhadap pembagian nol.
fn compute_change_pct(last_price: f64, ref_price: f64) -> f64 {
    if ref_price > 0.0 && last_price > 0.0 {
        let pct = ((last_price - ref_price) / ref_price) * 100.0;
        (pct * 100.0).round() / 100.0
    } else {
        0.0
    }
}

/// Membulatkan nilai ke 2 angka di belakang koma (aman dari NaN/Infinity).
#[inline]
fn round2(v: f64) -> f64 {
    if !v.is_finite() {
        return 0.0;
    }
    (v * 100.0).round() / 100.0
}

/// Clamp `f64` anti-panic terhadap `NaN` atau `min > max`.
#[inline]
fn safe_clamp(val: f64, min_v: f64, max_v: f64) -> f64 {
    let lo = if min_v.is_finite() { min_v } else { 0.0 };
    let hi = if max_v.is_finite() { max_v.max(lo) } else { lo };
    if !val.is_finite() {
        return lo;
    }
    val.max(lo).min(hi)
}

/// Membentuk seri mini-grafik (sparkline) 7 titik secara deterministik dari data harga riil Indodax
/// (`price_7d`, `price_24h`, `low_24h`, `high_24h`, `last_price`) tanpa data dummy acak.
fn build_sparkline(
    price_7d: f64,
    price_24h: f64,
    low_24h: f64,
    high_24h: f64,
    last_price: f64,
) -> Vec<f64> {
    if last_price <= 0.0 {
        return Vec::new();
    }
    let p24 = if price_24h > 0.0 { price_24h } else { last_price };
    let p7 = if price_7d > 0.0 { price_7d } else { p24 };
    let lo = if low_24h > 0.0 { low_24h } else { last_price.min(p24) };
    let hi = if high_24h > 0.0 { high_24h } else { last_price.max(p24) };
    let mid_7_24 = (p7 + p24) * 0.5;
    let mid_intraday = (lo + hi) * 0.5;

    // Urutkan titik low/high sesuai arah tren 24 jam agar bentuk kurva natural & akurat
    if last_price >= p24 {
        vec![p7, mid_7_24, p24, lo, mid_intraday, hi, last_price]
    } else {
        vec![p7, mid_7_24, p24, hi, mid_intraday, lo, last_price]
    }
}

/// Menghitung rencana Entry, Take Profit (TP), dan Stop Loss (SL) real-time untuk koin yang sedang aktif
/// berdasarkan volatilitas 14 candle terakhir (ATR) serta posisi Tembok Beli/Jual di orderbook.
fn build_active_trade_plan(
    last_price: f64,
    candles: &[CandlePoint],
    orderbook: &OrderbookAnalysis,
) -> TradePlan {
    if last_price <= 0.0 {
        return TradePlan {
            entry_price: 0.0,
            take_profit_price: 0.0,
            take_profit_pct: 1.5,
            net_profit_pct: round2(1.5 - INDODAX_ROUND_TRIP_FEE_PCT),
            stop_loss_price: 0.0,
            stop_loss_pct: 1.0,
            risk_reward: 1.5,
            basis: "Menunggu data harga pasar...".to_string(),
        };
    }

    // 1. Hitung rata-rata rentang volatilitas candle 14 periode terakhir dalam persen
    let recent_slice = if candles.len() > 14 {
        &candles[candles.len() - 14..]
    } else {
        candles
    };

    let avg_candle_range_pct = if !recent_slice.is_empty() {
        let sum_pct: f64 = recent_slice
            .iter()
            .filter(|c| c.close > 0.0)
            .map(|c| ((c.high - c.low).max(0.0) / c.close) * 100.0)
            .sum();
        sum_pct / (recent_slice.len() as f64)
    } else {
        0.4
    };

    // Baseline SL & TP berbasis volatilitas (selalu menutup fee Indodax 0,51%)
    let mut sl_pct = safe_clamp(avg_candle_range_pct * 2.2, 1.0, 2.2);
    let mut tp_pct = safe_clamp(sl_pct * 1.75, 1.6, 4.0);
    let mut anchored_tp = false;
    let mut anchored_sl = false;

    // 2. Jika ada Tembok Jual Terkuat pada jarak sehat (+1,3% s/d +4,5%), pasang TP tepat di bawahnya
    if let Some(ref sell_wall) = orderbook.strongest_sell_wall {
        let wall_dist_pct = ((sell_wall.price - last_price) / last_price) * 100.0;
        if (1.3..=4.5).contains(&wall_dist_pct) {
            tp_pct = (wall_dist_pct - 0.12).max(1.2);
            anchored_tp = true;
        }
    }

    // 3. Jika ada Tembok Beli Terkuat pada jarak aman (-0,8% s/d -2,4%), pasang SL tepat di bawahnya
    if let Some(ref buy_wall) = orderbook.strongest_buy_wall {
        let wall_dist_pct = ((last_price - buy_wall.price) / last_price) * 100.0;
        if (0.8..=2.4).contains(&wall_dist_pct) {
            sl_pct = (wall_dist_pct + 0.15).min(2.6);
            anchored_sl = true;
        }
    }

    // Pastikan Risk/Reward tetap sehat minimal 1 : 1.35
    if tp_pct < sl_pct * 1.35 {
        tp_pct = safe_clamp(sl_pct * 1.5, 1.6, 4.5);
    }

    let take_profit_price = last_price * (1.0 + tp_pct / 100.0);
    let stop_loss_price = last_price * (1.0 - sl_pct / 100.0);
    let risk_reward = if sl_pct > 0.0 { tp_pct / sl_pct } else { 1.5 };

    let basis = match (anchored_tp, anchored_sl) {
        (true, true) => "TP tepat di bawah Tembok Jual • SL di bawah Tembok Beli".to_string(),
        (true, false) => "TP tepat di bawah Tembok Jual • SL berbasis volatilitas".to_string(),
        (false, true) => "SL di bawah Tembok Beli • TP berbasis rasio Risk/Reward".to_string(),
        (false, false) => "Kalkulasi otomatis dari volatilitas candle aktif & fee Indodax".to_string(),
    };

    TradePlan {
        entry_price: last_price,
        take_profit_price,
        take_profit_pct: round2(tp_pct),
        net_profit_pct: round2(tp_pct - INDODAX_ROUND_TRIP_FEE_PCT),
        stop_loss_price,
        stop_loss_pct: round2(sl_pct),
        risk_reward: round2(risk_reward),
        basis,
    }
}

/// Orkestrator utama untuk endpoint `GET /api/market?pair={pair}&tf={tf}`.
pub async fn build_market_response(
    raw_pair: Option<&str>,
    raw_tf: Option<&str>,
) -> Result<MarketResponse, ClientError> {
    let pair_lower = sanitize_pair(raw_pair);
    let pair_upper = pair_lower.to_ascii_uppercase();
    let timeframe = sanitize_timeframe(raw_tf);
    let (symbol, ticker_key) = resolve_pair_labels(&pair_lower);

    let client = IndodaxClient::new()?;

    // Tarik seluruh data Indodax secara paralel & TAHAN GANGGUAN (fault-tolerant `tokio::join!`).
    // Tidak memanggil RSS WordPress di jalur panas `/api/market` agar respons tetap sangat cepat
    // dan tidak menyebabkan timeout / "Menyambungkan ulang..." di frontend.
    let (ohlcv_res, depth_res, trades_res, summaries_res, candles_15m_res) = tokio::join!(
        client.fetch_ohlcv(&pair_upper, &timeframe),
        client.fetch_depth(&pair_lower),
        client.fetch_trades(&pair_lower),
        client.fetch_summaries(),
        client.fetch_ohlcv(&pair_upper, "15"),
    );

    // Hanya kembalikan error 502 bila BOTH OHLCV & Summaries gagal bersamaan.
    if ohlcv_res.is_err() && summaries_res.is_err() {
        let err_msg = ohlcv_res
            .err()
            .map(|e| e.0)
            .unwrap_or_else(|| "API Indodax sedang tidak merespons".to_string());
        return Err(ClientError(err_msg));
    }

    let mut candles = ohlcv_res.unwrap_or_default();
    let depth = depth_res.unwrap_or_else(|_| IndodaxDepthRaw::default());
    let trades = trades_res.unwrap_or_default();
    let summaries = summaries_res.unwrap_or_else(|_| IndodaxSummariesRaw::default());
    let candles_15m = candles_15m_res.unwrap_or_default();
    let news_sentiment = "neutral".to_string();
    let news_headline: Option<String> = None;

    let now_ts = IndodaxClient::now_unix_secs();
    let ticker = summaries.tickers.get(&ticker_key);
    let last_from_candle = candles.last().map(|c| c.close).unwrap_or(0.0);
    let last_price = ticker
        .map(|t| if t.last > 0.0 { t.last } else { last_from_candle })
        .unwrap_or(last_from_candle);

    // Sinkronkan harga live ticker ke candle aktif terakhir agar grafik candlestick
    // dan 7 indikator teknikal bergerak persis real-time mengikuti harga terbaru Indodax.
    let tf_secs: i64 = timeframe.parse::<i64>().unwrap_or(1).max(1) * 60;
    if last_price > 0.0 {
        if let Some(last_candle) = candles.last_mut() {
            if now_ts - last_candle.time <= tf_secs * 2 {
                last_candle.close = last_price;
                if last_price > last_candle.high {
                    last_candle.high = last_price;
                }
                if last_price < last_candle.low {
                    last_candle.low = last_price;
                }
            }
        }
    }

    let ema9 = calculate_ema(&candles, 9);
    let ema21 = calculate_ema(&candles, 21);
    let ema50 = calculate_ema(&candles, 50);
    let rsi = calculate_rsi_wilder(&candles, 14);

    let orderbook = analyze_orderbook(&depth, 25);
    let activity = analyze_trade_activity(&trades, now_ts);

    let price_24h = summaries
        .prices_24h
        .get(&pair_lower)
        .map(parse_value_to_f64)
        .unwrap_or(0.0);

    let change_24h_percent = compute_change_pct(last_price, price_24h);
    let high_24h = ticker.map(|t| t.high).unwrap_or(last_price);
    let low_24h = ticker.map(|t| t.low).unwrap_or(last_price);
    let volume_24h_idr = ticker.map(|t| t.vol_idr).unwrap_or(0.0);

    let trade_plan = build_active_trade_plan(last_price, &candles, &orderbook);
    let deep_analysis = build_deep_analysis(
        last_price,
        high_24h,
        low_24h,
        &candles,
        &ema9,
        &ema21,
        &ema50,
        &rsi,
        &orderbook,
        &activity,
    );

    // Hitung metrik makro Indodax (BTC 24j, Breadth % hijau, dan Spread Bid-Ask live)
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
    let btc_change_24h = compute_change_pct(btc_last, btc_p24);
    let indodax_green_pct = compute_indodax_green_pct(&summaries);

    let live_spread_pct = ticker
        .map(|t| {
            if t.buy > 0.0 && t.sell > t.buy && last_price > 0.0 {
                round2(((t.sell - t.buy) / last_price) * 100.0)
            } else {
                0.0
            }
        })
        .unwrap_or(0.0);

    // ANTI-REPAINTING: Evaluasi keputusan sinyal, pola candle, Entry, TP, dan SL HANYA memakai
    // candle yang sudah TUTUP (closed candles) agar saran tidak berubah-ubah tiap 1,5 detik di tengah candle!
    let closed_candles: &[CandlePoint] = if candles.len() >= 30 {
        &candles[..candles.len() - 1]
    } else {
        &candles
    };
    let closed_candles_15m: &[CandlePoint] = if candles_15m.len() >= 25 {
        &candles_15m[..candles_15m.len() - 1]
    } else {
        &candles_15m
    };

    let closed_ref_price = closed_candles
        .last()
        .map(|c| c.close)
        .filter(|&p| p > 0.0)
        .unwrap_or(last_price);

    let closed_ema9 = calculate_ema(closed_candles, 9);
    let closed_ema21 = calculate_ema(closed_candles, 21);
    let closed_ema50 = calculate_ema(closed_candles, 50);
    let closed_rsi = calculate_rsi_wilder(closed_candles, 14);
    let closed_deep = build_deep_analysis(
        closed_ref_price,
        high_24h,
        low_24h,
        closed_candles,
        &closed_ema9,
        &closed_ema21,
        &closed_ema50,
        &closed_rsi,
        &orderbook,
        &activity,
    );

    let signal_candle_time = closed_candles.last().map(|c| c.time).unwrap_or(now_ts);
    let next_candle_close_ts = candles
        .last()
        .map(|c| c.time + tf_secs)
        .unwrap_or(now_ts + tf_secs);

    let drop_from_high_pct = if high_24h > 0.0 && last_price > 0.0 && last_price < high_24h {
        round2(((last_price - high_24h) / high_24h) * 100.0)
    } else {
        0.0
    };

    let is_volume_trap = drop_from_high_pct <= -15.0
        || activity.sell_volume_pct >= 62.0
        || (volume_24h_idr >= 300_000_000.0 && change_24h_percent <= -5.0);

    let volume_trap_warning = if is_volume_trap {
        Some(format!(
            "WASPADA JEBAKAN VOLUME PADA {}: Harga sudah jatuh {:.1}% dari High 24j (24j {:+.1}%) dengan arus transaksi {:.0}% JUAL vs {:.0}% Beli. Volume besar saat harga turun berarti paus sedang BUANG BARANG (Distribusi) — JANGAN MASUK!",
            symbol, drop_from_high_pct, change_24h_percent, activity.sell_volume_pct, activity.buy_volume_pct
        ))
    } else {
        None
    };

    let advisor = build_trade_advisor(
        &symbol,
        &timeframe,
        closed_ref_price,
        closed_candles,
        closed_candles_15m,
        &closed_rsi,
        &closed_deep,
        &orderbook,
        &activity,
        btc_change_24h,
        indodax_green_pct,
        live_spread_pct,
        &news_sentiment,
        news_headline,
        signal_candle_time,
        next_candle_close_ts,
        change_24h_percent,
        drop_from_high_pct,
    );

    // Selaraskan trade_plan (yang tampil di Hero & garis TP/SL chart) dengan target realistis
    // sesuai timeframe aktif (1m / 3m / 5m) dari advisor agar konsisten 100% di seluruh layar.
    let synced_rr = if advisor.realistic_sl_pct > 0.0 {
        round2(advisor.realistic_tp1_pct / advisor.realistic_sl_pct)
    } else {
        trade_plan.risk_reward
    };
    let synced_trade_plan = TradePlan {
        entry_price: advisor.ideal_entry_price,
        take_profit_price: advisor.realistic_tp1_price,
        take_profit_pct: advisor.realistic_tp1_pct,
        net_profit_pct: advisor.realistic_tp1_net_pct,
        stop_loss_price: advisor.realistic_sl_price,
        stop_loss_pct: advisor.realistic_sl_pct,
        risk_reward: synced_rr,
        basis: format!("{} · {}", advisor.timeframe_label, advisor.setup_type),
    };

    Ok(MarketResponse {
        pair: pair_lower,
        symbol,
        timeframe,
        last_price,
        change_24h_percent,
        high_24h,
        low_24h,
        drop_from_high_pct,
        volume_24h_idr,
        is_volume_trap,
        volume_trap_warning,
        candles,
        ema9,
        ema21,
        ema50,
        rsi,
        orderbook,
        activity,
        trade_plan: synced_trade_plan,
        deep_analysis,
        advisor,
        updated_at: now_ts,
    })
}

/// Menilai & menyusun daftar "Saran Buy Hari Ini" secara KETAT (Anti Pisau Jatuh & Anti-FOMO).
/// Kriteria kuantitatif ketat:
/// 1. Likuiditas tinggi (Volume 24j >= Rp 1 Miliar) & spread Bid-Ask tipis (<= 0,45%)
/// 2. Bukan stablecoin/aset emas statis
/// 3. DILARANG koin yang sedang turun (< -1,5%) atau sudah terbang ekstrem (> +13%)
/// 4. Posisi harga di zona sehat (30%–78% rentang 24j) — tidak di dasar jatuh & tidak di pucuk
/// 5. Saat BTC merah (<= -2,5%), HANYA meloloskan koin yang hijau (>= +0,5%) & relatif kuat vs BTC
fn build_daily_buy_picks(
    coins: &[ScreenerCoin],
    prices_7d: &HashMap<String, serde_json::Value>,
) -> Vec<DailyBuyPick> {
    let btc_change_24h = coins
        .iter()
        .find(|c| c.pair == "btcidr")
        .map(|c| c.change_24h_percent)
        .unwrap_or(0.0);
    let btc_is_red = btc_change_24h <= -2.5;

    let mut candidates: Vec<DailyBuyPick> = Vec::new();

    for coin in coins {
        let base_lower = coin.base_asset.to_ascii_lowercase();
        if EXCLUDED_DAILY_PICK_BASES.contains(&base_lower.as_str()) {
            continue;
        }
        if coin.last_price <= 0.0
            || coin.high_24h <= coin.low_24h
            || coin.low_24h <= 0.0
            || coin.volume_24h_idr < 2_000_000_000.0
            || coin.spread_pct > 0.25
        {
            continue;
        }

        // Anti Pisau Jatuh & Anti FOMO Pucuk: wajib hijau sehat (+0,3% s/d +9%) — tolak koin merah & pucuk!
        if coin.change_24h_percent < 0.3 || coin.change_24h_percent > 9.0 {
            continue;
        }

        // Saat BTC jatuh keras, tolak BTC sendiri & tolak altcoin yang tidak benar-benar kuat & besar
        let rel_vs_btc = coin.change_24h_percent - btc_change_24h;
        if btc_is_red
            && (coin.pair == "btcidr"
                || coin.change_24h_percent < 1.0
                || rel_vs_btc < 3.5
                || coin.volume_24h_idr < 4_000_000_000.0)
        {
            continue;
        }

        let range_24h_pct = ((coin.high_24h - coin.low_24h) / coin.low_24h) * 100.0;
        if range_24h_pct < 2.5 || range_24h_pct > 25.0 {
            continue;
        }

        // Posisi harga dalam rentang 24 jam (0.0 = terendah, 1.0 = tertinggi)
        let pos_in_range = safe_clamp(
            (coin.last_price - coin.low_24h) / (coin.high_24h - coin.low_24h),
            0.0,
            1.0,
        );
        // Tolak dasar yang masih jebol (< 30%) & tolak pucuk (> 78%)
        if !(0.30..=0.78).contains(&pos_in_range) {
            continue;
        }

        let price_7d = prices_7d
            .get(&coin.pair)
            .map(parse_value_to_f64)
            .unwrap_or(0.0);
        let change_7d_pct = compute_change_pct(coin.last_price, price_7d);
        // Tolak koin yang tren mingguannya sedang pendarahan berat
        if price_7d > 0.0 && change_7d_pct < -18.0 {
            continue;
        }

        // Hitung skor peluang ketat (wajib >= 70 untuk lolos)
        let mut score: f64 = 42.0;

        // 1. Bonus likuiditas volume 24j
        if coin.volume_24h_idr >= 15_000_000_000.0 {
            score += 18.0;
        } else if coin.volume_24h_idr >= 5_000_000_000.0 {
            score += 14.0;
        } else if coin.volume_24h_idr >= 2_000_000_000.0 {
            score += 10.0;
        } else {
            score += 6.0;
        }

        // 2. Bonus posisi harga sehat (tengah-bawah yang sudah memantul: 35% - 65%)
        if (0.35..=0.65).contains(&pos_in_range) {
            score += 14.0;
        } else {
            score += 8.0;
        }

        // 3. Bonus spread tipis (eksekusi cepat & murah)
        if coin.spread_pct <= 0.15 {
            score += 10.0;
        } else if coin.spread_pct <= 0.30 {
            score += 6.0;
        }

        // 4. Bonus kekuatan hijau sehat & lebih kuat dari BTC
        if (0.5..=8.0).contains(&coin.change_24h_percent) {
            score += 12.0;
        } else if coin.change_24h_percent > 8.0 {
            score += 6.0;
        }
        if rel_vs_btc >= 2.5 {
            score += 8.0;
        }
        if change_7d_pct >= 0.0 {
            score += 5.0;
        }

        let final_score = safe_clamp(score, 45.0, 96.0).round() as u8;
        if final_score < 70 {
            continue;
        }

        // Hitung Harga Entry Limit Realistis (-0,35% di bawah live) + TP & SL harian
        let entry_price = coin.last_price * 0.9965;
        let room_to_high_pct = ((coin.high_24h - entry_price) / entry_price) * 100.0;
        let sl_pct = safe_clamp(range_24h_pct * 0.16, 1.0, 2.0);
        let raw_tp_pct = safe_clamp(sl_pct * 1.65, 1.7, 3.6);
        let tp_pct = if room_to_high_pct >= 1.7 {
            raw_tp_pct.min(room_to_high_pct * 0.85).max(1.7)
        } else {
            raw_tp_pct
        };

        let take_profit_price = entry_price * (1.0 + tp_pct / 100.0);
        let stop_loss_price = entry_price * (1.0 - sl_pct / 100.0);
        let risk_reward = tp_pct / sl_pct;

        let setup_label = if rel_vs_btc >= 3.0 {
            "Relatif Kuat vs BTC".to_string()
        } else if coin.change_24h_percent >= 1.5 {
            "Tren Hijau Sehat".to_string()
        } else {
            "Konsolidasi Likuid".to_string()
        };

        let pos_pct = (pos_in_range * 100.0).round() as u32;
        let reason = format!(
            "RS vs BTC {:+.1}% • Posisi {}% rentang 24j • Spread {:.2}%",
            rel_vs_btc, pos_pct, coin.spread_pct
        );

        candidates.push(DailyBuyPick {
            pair: coin.pair.clone(),
            symbol: coin.symbol.clone(),
            base_asset: coin.base_asset.clone(),
            name: coin.name.clone(),
            last_price: coin.last_price,
            change_24h_percent: coin.change_24h_percent,
            volume_24h_idr: coin.volume_24h_idr,
            score: final_score,
            setup_label,
            entry_price,
            take_profit_price,
            take_profit_pct: round2(tp_pct),
            net_profit_pct: round2(tp_pct - INDODAX_ROUND_TRIP_FEE_PCT),
            stop_loss_price,
            stop_loss_pct: round2(sl_pct),
            risk_reward: round2(risk_reward),
            reason,
            sparkline: coin.sparkline.clone(),
        });
    }

    // Urutkan berdasarkan skor tertinggi, lalu volume 24j tertinggi
    candidates.sort_by(|a, b| {
        b.score
            .cmp(&a.score)
            .then_with(|| b.volume_24h_idr.total_cmp(&a.volume_24h_idr))
    });
    candidates.truncate(6);

    // SIKLUS PENAHAN SINYAL (15 MENIT HYSTERESIS):
    // Koin yang sudah masuk Saran Buy tidak langsung menghilang selama 15 menit (harga Entry/TP/SL terkunci stabil)
    // KECUALI bila harga live benar-benar jebol Stop Loss atau berubah menjadi dump_trap (turun < -3,5%).
    let now_ts = IndodaxClient::now_unix_secs();
    const HOLD_WINDOW_SECS: i64 = 900; // 15 menit
    if let Ok(mut guard) = ACTIVE_DAILY_PICKS_HOLD
        .get_or_init(|| Mutex::new(HashMap::new()))
        .lock()
    {
        // 1. Bersihkan sinyal kadaluwarsa (> 15 menit)
        guard.retain(|_, (ts, _)| now_ts - *ts < HOLD_WINDOW_SECS);

        // 2. Perbarui / simpan kandidat baru yang lolos ketat (pertahankan Entry/TP/SL lama bila masih aktif!)
        for fresh in &mut candidates {
            if let Some((_, locked)) = guard.get_mut(&fresh.pair) {
                if fresh.last_price > locked.stop_loss_price {
                    // Pertahankan angka Entry, TP, & SL awal agar tidak berubah-ubah saat user baru entry
                    fresh.entry_price = locked.entry_price;
                    fresh.take_profit_price = locked.take_profit_price;
                    fresh.take_profit_pct = locked.take_profit_pct;
                    fresh.net_profit_pct = locked.net_profit_pct;
                    fresh.stop_loss_price = locked.stop_loss_price;
                    fresh.stop_loss_pct = locked.stop_loss_pct;
                    fresh.risk_reward = locked.risk_reward;
                    locked.last_price = fresh.last_price;
                    locked.change_24h_percent = fresh.change_24h_percent;
                    locked.sparkline = fresh.sparkline.clone();
                } else {
                    *locked = fresh.clone();
                }
            } else {
                guard.insert(fresh.pair.clone(), (now_ts, fresh.clone()));
            }
        }

        // 3. Pertahankan koin yang masih dalam siklus 15 menit & belum jebol SL agar tidak tiba-tiba menghilang
        let mut retained_extras: Vec<DailyBuyPick> = Vec::new();
        let mut to_remove: Vec<String> = Vec::new();
        for (pair, (_, held)) in guard.iter_mut() {
            if candidates.iter().any(|c| &c.pair == pair) {
                continue;
            }
            if let Some(live_coin) = coins.iter().find(|c| &c.pair == pair) {
                let broken_sl = live_coin.last_price <= held.stop_loss_price;
                let is_dump = live_coin.volume_quality == "dump_trap"
                    || live_coin.change_24h_percent <= -3.5;
                if broken_sl || is_dump {
                    to_remove.push(pair.clone());
                } else {
                    held.last_price = live_coin.last_price;
                    held.change_24h_percent = live_coin.change_24h_percent;
                    held.sparkline = live_coin.sparkline.clone();
                    held.setup_label = "Sinyal Terkunci (Aktif 15m)".to_string();
                    retained_extras.push(held.clone());
                }
            }
        }
        for pair in to_remove {
            guard.remove(&pair);
        }

        candidates.extend(retained_extras);
        candidates.sort_by(|a, b| {
            b.score
                .cmp(&a.score)
                .then_with(|| b.volume_24h_idr.total_cmp(&a.volume_24h_idr))
        });
        candidates.truncate(6);
    }

    candidates
}

/// Orkestrator utama untuk endpoint `GET /api/screener`.
/// Mengembalikan **seluruh koin IDR aktif di Indodax** (diurutkan volume tertinggi)
/// beserta daftar **Saran Buy Hari Ini** lengkap dengan saran TP & SL real-time.
pub async fn build_screener_response() -> Result<ScreenerResponse, ClientError> {
    let client = IndodaxClient::new()?;
    let summaries = client.fetch_summaries().await?;
    let now_ts = IndodaxClient::now_unix_secs();

    let mut coins: Vec<ScreenerCoin> = Vec::with_capacity(summaries.tickers.len());

    for (ticker_key, ticker) in &summaries.tickers {
        // Ambil hanya pasar Rupiah (`*_idr`) yang aktif diperdagangkan
        let Some(base_raw) = ticker_key.strip_suffix("_idr") else {
            continue;
        };
        if ticker.last <= 0.0 || base_raw.is_empty() {
            continue;
        }

        let pair = format!("{}idr", base_raw);
        let base_asset = base_raw.to_ascii_uppercase();
        let symbol = format!("{}/IDR", base_asset);

        let price_24h = summaries
            .prices_24h
            .get(&pair)
            .map(parse_value_to_f64)
            .unwrap_or(0.0);

        let price_7d = summaries
            .prices_7d
            .get(&pair)
            .map(parse_value_to_f64)
            .unwrap_or(0.0);

        let change_24h_percent = compute_change_pct(ticker.last, price_24h);
        let spread_pct = if ticker.buy > 0.0 && ticker.sell > ticker.buy && ticker.last > 0.0 {
            round2(((ticker.sell - ticker.buy) / ticker.last) * 100.0)
        } else {
            0.0
        };

        let name = if ticker.name.trim().is_empty() {
            base_asset.clone()
        } else {
            ticker.name.clone()
        };

        let sparkline = build_sparkline(price_7d, price_24h, ticker.low, ticker.high, ticker.last);
        let volume_24h_idr = if ticker.vol_idr.is_finite() && ticker.vol_idr > 0.0 {
            ticker.vol_idr
        } else {
            0.0
        };
        let vol_base_key = format!("vol_{}", base_raw);
        let volume_24h_base = ticker
            .extra
            .get(&vol_base_key)
            .map(parse_value_to_f64)
            .filter(|v| v.is_finite() && *v > 0.0)
            .unwrap_or(0.0);

        let drop_from_high_pct = if ticker.high > 0.0 && ticker.last < ticker.high {
            round2(((ticker.last - ticker.high) / ticker.high) * 100.0)
        } else {
            0.0
        };

        let change_7d_pct = compute_change_pct(ticker.last, price_7d);
        let pos_in_24h_range = if ticker.high > ticker.low && ticker.low > 0.0 {
            safe_clamp(
                (ticker.last - ticker.low) / (ticker.high - ticker.low),
                0.0,
                1.0,
            )
        } else {
            0.5
        };
        let is_stable = EXCLUDED_DAILY_PICK_BASES.contains(&base_raw);

        // Klasifikasi Kualitas Volume Ketat & Valid (Anti Stablecoin, Anti Datar, Anti Jebakan Dump):
        // - dump_trap   : Volume >= Rp 200 Jt namun harga turun <= -3% ATAU sudah jatuh <= -12% dari High 24j
        // - pump_risk   : Sudah terbang >= +15% dalam 24j (rawan guyuran / FOMO pucuk)
        // - healthy_buy : Bukan stablecoin, Volume >= Rp 500 Jt, hijau sehat (+0,3%..+15%),
        //                 bertahan di separuh atas rentang 24j (>= 45%), drop dari High > -8%,
        //                 spread tipis <= 0,45%, dan tren mingguan tidak pendarahan (>= -15%).
        let volume_quality = if is_stable {
            "neutral".to_string()
        } else if volume_24h_idr >= 200_000_000.0
            && (change_24h_percent <= -3.0 || drop_from_high_pct <= -12.0)
        {
            "dump_trap".to_string()
        } else if change_24h_percent >= 15.0 {
            "pump_risk".to_string()
        } else if volume_24h_idr >= 500_000_000.0
            && (0.3..15.0).contains(&change_24h_percent)
            && drop_from_high_pct > -8.0
            && pos_in_24h_range >= 0.45
            && spread_pct <= 0.45
            && (price_7d <= 0.0 || change_7d_pct >= -15.0)
        {
            "healthy_buy".to_string()
        } else {
            "neutral".to_string()
        };

        coins.push(ScreenerCoin {
            pair,
            symbol,
            base_asset,
            name,
            last_price: ticker.last,
            change_24h_percent,
            volume_24h_idr,
            volume_24h_base,
            volume_share_pct: 0.0,
            drop_from_high_pct,
            volume_quality,
            high_24h: ticker.high,
            low_24h: ticker.low,
            spread_pct,
            sparkline,
        });
    }

    // Hitung total volume 24 jam seluruh pasar IDR resmi Indodax & porsi (%) tiap koin
    let total_market_volume_idr: f64 = coins
        .iter()
        .map(|c| c.volume_24h_idr)
        .filter(|v| v.is_finite() && *v > 0.0)
        .sum();
    if total_market_volume_idr > 0.0 {
        for coin in &mut coins {
            coin.volume_share_pct = round2((coin.volume_24h_idr / total_market_volume_idr) * 100.0);
        }
    }

    // Urutkan seluruh pasar dari volume 24 jam Rupiah terbanyak -> terkecil secara deterministik
    coins.sort_by(|a, b| {
        b.volume_24h_idr
            .total_cmp(&a.volume_24h_idr)
            .then_with(|| a.pair.cmp(&b.pair))
    });

    let daily_picks = build_daily_buy_picks(&coins, &summaries.prices_7d);
    let total_coins = coins.len();

    Ok(ScreenerResponse {
        coins,
        daily_picks,
        total_coins,
        total_market_volume_idr,
        updated_at: now_ts,
    })
}
