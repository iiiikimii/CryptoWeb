//! Struct data JSON untuk komunikasi dengan API publik Indodax dan Frontend React.
//! Seluruh field response frontend menggunakan `camelCase` agar sinkron 1:1
//! dengan interface TypeScript di `src/types/market.ts`.

use serde::{Deserialize, Deserializer, Serialize};
use serde_json::Value;
use std::collections::HashMap;

/// Metadata statis untuk koin populer utama (fallback label & referensi).
/// Seluruh koin `*_idr` Indodax kini juga dimuat otomatis secara dinamis di `/api/screener`.
#[derive(Debug, Clone, Copy)]
pub struct CoinMeta {
    pub pair: &'static str,
    pub ticker_key: &'static str,
    pub symbol: &'static str,
    pub base_asset: &'static str,
    pub fallback_name: &'static str,
}

/// 12 koin IDR populer sebagai referensi default.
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

fn deserialize_f64_from_any<'de, D>(deserializer: D) -> Result<f64, D::Error>
where
    D: Deserializer<'de>,
{
    let val = Value::deserialize(deserializer)?;
    Ok(parse_value_to_f64(&val))
}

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

#[derive(Debug, Deserialize, Default)]
pub struct IndodaxDepthRaw {
    #[serde(default)]
    pub buy: Vec<Vec<Value>>,
    #[serde(default)]
    pub sell: Vec<Vec<Value>>,
}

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

#[derive(Debug, Deserialize, Default)]
pub struct IndodaxSummariesRaw {
    #[serde(default)]
    pub tickers: HashMap<String, IndodaxTickerRaw>,
    #[serde(default)]
    pub prices_24h: HashMap<String, Value>,
    #[serde(default)]
    pub prices_7d: HashMap<String, Value>,
}

#[derive(Debug, Deserialize, Default)]
pub struct IndodaxTickerRaw {
    #[serde(default, deserialize_with = "deserialize_f64_from_any")]
    pub buy: f64,
    #[serde(default, deserialize_with = "deserialize_f64_from_any")]
    pub sell: f64,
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

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IndicatorPoint {
    pub time: i64,
    pub value: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RsiSnapshot {
    pub value: Option<f64>,
    pub signal: String,
    pub zone: String,
    pub series: Vec<IndicatorPoint>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PriceWall {
    pub price: f64,
    pub volume: f64,
    pub value_idr: f64,
}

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

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MarketActivity {
    pub trades_last_1m: usize,
    pub buy_trades_1m: usize,
    pub sell_trades_1m: usize,
    pub status: String,
    pub level: String,
}

/// Rencana trading real-time (Entry, Take Profit, Stop Loss, Risk/Reward)
/// yang dihitung otomatis oleh Rust berdasarkan volatilitas candle & tembok orderbook.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TradePlan {
    pub entry_price: f64,
    pub take_profit_price: f64,
    pub take_profit_pct: f64,
    pub net_profit_pct: f64,
    pub stop_loss_price: f64,
    pub stop_loss_pct: f64,
    pub risk_reward: f64,
    pub basis: String,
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
    pub trade_plan: TradePlan,
    pub updated_at: i64,
}

/// Data satu koin IDR untuk daftar seluruh pasar Indodax (`GET /api/screener`).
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
    pub spread_pct: f64,
    /// Kurva mini grafik (7 titik) berbasis harga riil Indodax (7h, 24j, low, high, last)
    pub sparkline: Vec<f64>,
}

/// Rekomendasi koin "Saran Buy Hari Ini" real-time lengkap dengan target TP & SL.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DailyBuyPick {
    pub pair: String,
    pub symbol: String,
    pub base_asset: String,
    pub name: String,
    pub last_price: f64,
    pub change_24h_percent: f64,
    pub volume_24h_idr: f64,
    pub score: u8,
    pub setup_label: String,
    pub entry_price: f64,
    pub take_profit_price: f64,
    pub take_profit_pct: f64,
    pub net_profit_pct: f64,
    pub stop_loss_price: f64,
    pub stop_loss_pct: f64,
    pub risk_reward: f64,
    pub reason: String,
    pub sparkline: Vec<f64>,
}

/// Respons lengkap endpoint `GET /api/screener` (semua koin IDR Indodax + saran buy harian).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScreenerResponse {
    pub coins: Vec<ScreenerCoin>,
    pub daily_picks: Vec<DailyBuyPick>,
    pub total_coins: usize,
    pub updated_at: i64,
}
