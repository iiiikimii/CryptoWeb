//! Entrypoint library `rust_engine`.
//! Menggabungkan seluruh modul inti (models, indodax_client, indicators, orderbook)
//! dan menyediakan fungsi orkestrasi tingkat tinggi agar file di folder `/api`
//! hanya bertugas sebagai lapisan HTTP handler tipis (Clean Architecture).

pub mod indicators;
pub mod indodax_client;
pub mod models;
pub mod orderbook;

use crate::indicators::{calculate_ema, calculate_rsi_wilder};
use crate::indodax_client::{ClientError, IndodaxClient};
use crate::models::{
    parse_value_to_f64, MarketResponse, ScreenerCoin, ScreenerResponse, LIQUID_IDR_COINS,
};
use crate::orderbook::{analyze_orderbook, analyze_trade_activity};
use std::collections::HashMap;

/// Mengurai query string sederhana (misal: `"pair=solidr&tf=1"`) menjadi `HashMap`
/// tanpa membutuhkan crate tambahan agar waktu kompilasi tetap singkat.
pub fn parse_query_params(query: Option<&str>) -> HashMap<String, String> {
    let mut map = HashMap::new();
    if let Some(q) = query {
        for pair in q.split('&') {
            if let Some((k, v)) = pair.split_once('=') {
                if !k.is_empty() {
                    map.insert(k.to_ascii_lowercase(), v.trim().to_string());
                }
            }
        }
    }
    map
}

/// Membersihkan parameter `pair` agar hanya berisi karakter alfanumerik aman (default: `"solidr"`).
pub fn sanitize_pair(raw: Option<&str>) -> String {
    let cleaned: String = raw
        .unwrap_or("solidr")
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .map(|c| c.to_ascii_lowercase())
        .collect();

    if cleaned.len() >= 4 && cleaned.ends_with("idr") {
        cleaned
    } else {
        "solidr".to_string()
    }
}

/// Memvalidasi parameter timeframe scalping yang diizinkan (`1`, `3`, atau `5` menit).
pub fn sanitize_timeframe(raw: Option<&str>) -> String {
    match raw.unwrap_or("1") {
        "1" => "1".to_string(),
        "3" => "3".to_string(),
        "5" => "5".to_string(),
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

/// Menghitung persentase perubahan harga 24 jam secara aman terhadap pembagian nol.
fn compute_change_24h(last_price: f64, price_24h: f64) -> f64 {
    if price_24h > 0.0 && last_price > 0.0 {
        let pct = ((last_price - price_24h) / price_24h) * 100.0;
        (pct * 100.0).round() / 100.0
    } else {
        0.0
    }
}

/// Orkestrator utama untuk endpoint `GET /api/market?pair={pair}&tf={tf}`.
/// Menarik OHLCV, Depth, Trades, dan Summaries secara paralel (`tokio::try_join!`)
/// agar latensi respons sangat rendah untuk polling tiap 2 detik.
pub async fn build_market_response(
    raw_pair: Option<&str>,
    raw_tf: Option<&str>,
) -> Result<MarketResponse, ClientError> {
    let pair_lower = sanitize_pair(raw_pair);
    let pair_upper = pair_lower.to_ascii_uppercase();
    let timeframe = sanitize_timeframe(raw_tf);
    let (symbol, ticker_key) = resolve_pair_labels(&pair_lower);

    let client = IndodaxClient::new()?;

    // Eksekusi 4 panggilan API Indodax secara serentak (paralel)
    let (candles, depth, trades, summaries) = tokio::try_join!(
        client.fetch_ohlcv(&pair_upper, &timeframe),
        client.fetch_depth(&pair_lower),
        client.fetch_trades(&pair_lower),
        client.fetch_summaries(),
    )?;

    // Hitung indikator teknikal langsung di Rust (f64)
    let ema9 = calculate_ema(&candles, 9);
    let ema21 = calculate_ema(&candles, 21);
    let rsi = calculate_rsi_wilder(&candles, 14);

    // Analisis orderbook (25 antrean teratas) dan kecepatan transaksi 1 menit terakhir
    let now_ts = IndodaxClient::now_unix_secs();
    let orderbook = analyze_orderbook(&depth, 25);
    let activity = analyze_trade_activity(&trades, now_ts);

    // Ambil metrik 24 jam dari summaries (fallback ke candle terakhir jika ticker tidak tersedia)
    let ticker = summaries.tickers.get(&ticker_key);
    let last_from_candle = candles.last().map(|c| c.close).unwrap_or(0.0);
    let last_price = ticker
        .map(|t| if t.last > 0.0 { t.last } else { last_from_candle })
        .unwrap_or(last_from_candle);

    let price_24h = summaries
        .prices_24h
        .get(&pair_lower)
        .map(parse_value_to_f64)
        .unwrap_or(0.0);

    let change_24h_percent = compute_change_24h(last_price, price_24h);
    let high_24h = ticker.map(|t| t.high).unwrap_or(last_price);
    let low_24h = ticker.map(|t| t.low).unwrap_or(last_price);
    let volume_24h_idr = ticker.map(|t| t.vol_idr).unwrap_or(0.0);

    Ok(MarketResponse {
        pair: pair_lower,
        symbol,
        timeframe,
        last_price,
        change_24h_percent,
        high_24h,
        low_24h,
        volume_24h_idr,
        candles,
        ema9,
        ema21,
        rsi,
        orderbook,
        activity,
        updated_at: now_ts,
    })
}

/// Orkestrator utama untuk endpoint `GET /api/screener`.
/// Mengambil data live 12 koin IDR paling likuid dari `https://indodax.com/api/summaries`.
pub async fn build_screener_response() -> Result<ScreenerResponse, ClientError> {
    let client = IndodaxClient::new()?;
    let summaries = client.fetch_summaries().await?;
    let now_ts = IndodaxClient::now_unix_secs();

    let mut coins = Vec::with_capacity(LIQUID_IDR_COINS.len());

    for meta in LIQUID_IDR_COINS {
        if let Some(ticker) = summaries.tickers.get(meta.ticker_key) {
            let price_24h = summaries
                .prices_24h
                .get(meta.pair)
                .map(parse_value_to_f64)
                .unwrap_or(0.0);

            let change_24h_percent = compute_change_24h(ticker.last, price_24h);
            let name = if ticker.name.trim().is_empty() {
                meta.fallback_name.to_string()
            } else {
                ticker.name.clone()
            };

            coins.push(ScreenerCoin {
                pair: meta.pair.to_string(),
                symbol: meta.symbol.to_string(),
                base_asset: meta.base_asset.to_string(),
                name,
                last_price: ticker.last,
                change_24h_percent,
                volume_24h_idr: ticker.vol_idr,
                high_24h: ticker.high,
                low_24h: ticker.low,
            });
        }
    }

    Ok(ScreenerResponse {
        coins,
        updated_at: now_ts,
    })
}
