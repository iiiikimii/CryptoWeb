//! Struct data JSON untuk komunikasi dengan API publik Indodax dan Frontend React.
//! Seluruh field response frontend menggunakan `camelCase` agar sinkron 1:1
//! dengan interface TypeScript di `src/types/market.ts`.

use serde::{Deserialize, Deserializer, Serialize};
use serde_json::Value;
use std::collections::HashMap;

/// Metadata statis untuk daftar koin IDR paling likuid di Indodax.
/// Untuk menambah koin baru, cukup tambahkan entri baru pada array `LIQUID_IDR_COINS`.
#[derive(Debug, Clone, Copy)]
pub struct CoinMeta {
    /// Kode pair huruf kecil tanpa pemisah (digunakan di depth, trades, prices_24h), misal: "solidr"
    pub pair: &'static str,
    /// Kunci ticker pada endpoint /api/summaries, misal: "sol_idr"
    pub ticker_key: &'static str,
    /// Label tampilan untuk pengguna, misal: "SOL/IDR"
    pub symbol: &'static str,
    /// Kode aset dasar, misal: "SOL"
    pub base_asset: &'static str,
    /// Nama fallback jika API summaries tidak menyertakan nama
    pub fallback_name: &'static str,
}

/// 12 koin IDR paling likuid di Indodax untuk fitur Radar Koin Aktif & Dropdown Header.
pub const LIQUID_IDR_COINS: &[CoinMeta] = &[
    CoinMeta { pair: "btcidr", ticker_key: "btc_idr", symbol: "BTC/IDR", base_asset: "BTC", fallback_name: "Bitcoin" },
    CoinMeta { pair: "solidr", ticker_key: "sol_idr", symbol: "SOL/IDR", base_asset: "SOL", fallback_name: "Solana" },
    CoinMeta { pair: "xrpidr", ticker_key: "xrp_idr", symbol: "XRP/IDR", base_asset: "XRP", fallback_name: "XRP" },
    CoinMeta { pair: "ethidr", ticker_key: "eth_idr", symbol: "ETH/IDR", base_asset: "ETH", fallback_name: "Ethereum" },
    CoinMeta { pair: "dogeidr", ticker_key: "doge_idr", symbol: "DOGE/IDR", base_asset: "DOGE", fallback_name: "Dogecoin" },
    CoinMeta { pair: "pepeidr", ticker_key: "pepe_idr", symbol: "PEPE/IDR", base_asset: "PEPE", fallback_name: "Pepe" },
    CoinMeta { pair: "suiidr", ticker_key: "sui_idr", symbol: "SUI/IDR", base_asset: "SUI", fallback_name: "Sui" },
    CoinMeta { pair: "adaidr", ticker_key: "ada_idr", symbol: "ADA/IDR", base_asset: "ADA", fallback_name: "Cardano" },
    CoinMeta { pair: "avaxidr", ticker_key: "avax_idr", symbol: "AVAX/IDR", base_asset: "AVAX", fallback_name: "Avalanche" },
    CoinMeta { pair: "shibidr", ticker_key: "shib_idr", symbol: "SHIB/IDR", base_asset: "SHIB", fallback_name: "Shiba Inu" },
    CoinMeta { pair: "bnbidr", ticker_key: "bnb_idr", symbol: "BNB/IDR", base_asset: "BNB", fallback_name: "BNB" },
    CoinMeta { pair: "trxidr", ticker_key: "trx_idr", symbol: "TRX/IDR", base_asset: "TRX", fallback_name: "Tron" },
];

/// Helper fleksibel untuk mengubah `serde_json::Value` (angka maupun string angka) ke `f64`.
/// Penting karena API Indodax sering mengirim angka sebagai string (contoh: `"0.051327"` atau `"1074477"`).
pub fn parse_value_to_f64(value: &Value) -> f64 {
    match value {
        Value::Number(n) => n.as_f64().unwrap_or(0.0),
        Value::String(s) => s.trim().parse::<f64>().unwrap_or(0.0),
        _ => 0.0,
    }
}

/// Helper fleksibel untuk mengubah `serde_json::Value` (angka maupun string) ke `i64`.
pub fn parse_value_to_i64(value: &Value) -> i64 {
    match value {
        Value::Number(n) => n.as_i64().unwrap_or(0),
        Value::String(s) => s.trim().parse::<i64>().unwrap_or(0),
        _ => 0,
    }
}

/// Custom deserializer serde agar field numerik Indodax yang kadang berupa angka dan kadang string tetap aman dibaca.
fn deserialize_f64_from_any<'de, D>(deserializer: D) -> Result<f64, D::Error>
where
    D: Deserializer<'de>,
{
    let val = Value::deserialize(deserializer)?;
    Ok(parse_value_to_f64(&val))
}

/// Custom deserializer serde untuk timestamp/integer yang kadang dikirim sebagai string.
fn deserialize_i64_from_any<'de, D>(deserializer: D) -> Result<i64, D::Error>
where
    D: Deserializer<'de>,
{
    let val = Value::deserialize(deserializer)?;
    Ok(parse_value_to_i64(&val))
}

// ============================================================================
// 1. DTO MENTAH DARI API PUBLIK INDODAX
// ============================================================================

/// Satu baris candle dari `https://indodax.com/tradingview/history_v2`.
/// Indodax mengembalikan key berformat PascalCase (`Time`, `Open`, `High`, `Low`, `Close`, `Volume`).
#[derive(Debug, Deserialize)]
pub struct IndodaxOhlcvRow {
    #[serde(rename = "Time", deserialize_with = "deserialize_i64_from_any")]
    pub time: i64,
    #[serde(rename = "Open", deserialize_with = "deserialize_f64_from_any")]
    pub open: f64,
    #[serde(rename = "High", deserialize_with = "deserialize_f64_from_any")]
    pub high: f64,
    #[serde(rename = "Low", deserialize_with = "deserialize_f64_from_any")]
    pub low: f64,
    #[serde(rename = "Close", deserialize_with = "deserialize_f64_from_any")]
    pub close: f64,
    #[serde(rename = "Volume", default, deserialize_with = "deserialize_f64_from_any")]
    pub volume: f64,
}

/// Data orderbook mentah dari `https://indodax.com/api/depth/{pair}`.
/// Setiap elemen adalah pasangan `[harga, volume_koin]`.
#[derive(Debug, Deserialize, Default)]
pub struct IndodaxDepthRaw {
    #[serde(default)]
    pub buy: Vec<Vec<Value>>,
    #[serde(default)]
    pub sell: Vec<Vec<Value>>,
}

/// Satu riwayat transaksi dari `https://indodax.com/api/trades/{pair}`.
#[allow(dead_code)]
#[derive(Debug, Deserialize)]
pub struct IndodaxTradeRaw {
    #[serde(default)]
    pub tid: Value,
    #[serde(rename = "type", default)]
    pub trade_type: String,
    #[serde(default, deserialize_with = "deserialize_f64_from_any")]
    pub price: f64,
    #[serde(default, deserialize_with = "deserialize_f64_from_any")]
    pub amount: f64,
    #[serde(default, deserialize_with = "deserialize_i64_from_any")]
    pub date: i64,
}

/// Ringkasan seluruh pasar dari `https://indodax.com/api/summaries`.
#[derive(Debug, Deserialize, Default)]
pub struct IndodaxSummariesRaw {
    #[serde(default)]
    pub tickers: HashMap<String, IndodaxTickerRaw>,
    #[serde(default)]
    pub prices_24h: HashMap<String, Value>,
}

/// Data ticker per pasangan koin di dalam `IndodaxSummariesRaw`.
#[derive(Debug, Deserialize, Default)]
pub struct IndodaxTickerRaw {
    #[serde(default, deserialize_with = "deserialize_f64_from_any")]
    pub last: f64,
    #[serde(default, deserialize_with = "deserialize_f64_from_any")]
    pub high: f64,
    #[serde(default, deserialize_with = "deserialize_f64_from_any")]
    pub low: f64,
    #[serde(default, deserialize_with = "deserialize_f64_from_any")]
    pub vol_idr: f64,
    #[serde(default)]
    pub name: String,
}

// ============================================================================
// 2. DTO RESPONS RINGKAS UNTUK FRONTEND REACT
// ============================================================================

/// Satu titik candlestick untuk TradingView Lightweight Charts.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CandlePoint {
    pub time: i64,
    pub open: f64,
    pub high: f64,
    pub low: f64,
    pub close: f64,
    pub volume: f64,
}

/// Satu titik garis indikator (EMA 9, EMA 21, atau seri RSI).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IndicatorPoint {
    pub time: i64,
    pub value: f64,
}

/// Hasil olahan indikator RSI(14) metode Wilder's Smoothing.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RsiSnapshot {
    /// Nilai RSI terakhir (None jika jumlah candle belum mencukupi periode 14)
    pub value: Option<f64>,
    /// Label sinyal ramah pemula dalam Bahasa Indonesia
    pub signal: String,
    /// Kategori zona untuk pewarnaan UI: "oversold" | "overbought" | "neutral"
    pub zone: String,
    /// Riwayat nilai RSI untuk referensi/plotting
    pub series: Vec<IndicatorPoint>,
}

/// Representasi "Tembok Paus" (Whale Wall) terkuat di Orderbook (Support atau Resistance).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PriceWall {
    pub price: f64,
    pub volume: f64,
    pub value_idr: f64,
}

/// Ringkasan analisis Orderbook dari 25 antrean teratas.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OrderbookAnalysis {
    pub buyer_pressure_pct: f64,
    pub seller_pressure_pct: f64,
    pub total_bid_idr: f64,
    pub total_ask_idr: f64,
    pub strongest_buy_wall: Option<PriceWall>,
    pub strongest_sell_wall: Option<PriceWall>,
    pub depth_levels_used: usize,
}

/// Kecepatan transaksi pasar dalam 1 menit terakhir.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MarketActivity {
    pub trades_last_1m: usize,
    pub buy_trades_1m: usize,
    pub sell_trades_1m: usize,
    /// "Sepi" | "Normal" | "Ramai (Cocok Scalping)"
    pub status: String,
    /// "quiet" | "normal" | "busy"
    pub level: String,
}

/// Respons lengkap endpoint `GET /api/market?pair=solidr&tf=1`.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MarketResponse {
    pub pair: String,
    pub symbol: String,
    pub timeframe: String,
    pub last_price: f64,
    pub change_24h_percent: f64,
    pub high_24h: f64,
    pub low_24h: f64,
    pub volume_24h_idr: f64,
    pub candles: Vec<CandlePoint>,
    pub ema9: Vec<IndicatorPoint>,
    pub ema21: Vec<IndicatorPoint>,
    pub rsi: RsiSnapshot,
    pub orderbook: OrderbookAnalysis,
    pub activity: MarketActivity,
    pub updated_at: i64,
}

/// Data ringkas satu koin untuk tabel Radar Koin Aktif (`GET /api/screener`).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScreenerCoin {
    pub pair: String,
    pub symbol: String,
    pub base_asset: String,
    pub name: String,
    pub last_price: f64,
    pub change_24h_percent: f64,
    pub volume_24h_idr: f64,
    pub high_24h: f64,
    pub low_24h: f64,
}

/// Respons lengkap endpoint `GET /api/screener`.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScreenerResponse {
    pub coins: Vec<ScreenerCoin>,
    pub updated_at: i64,
}
