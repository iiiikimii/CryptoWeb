//! Struct data JSON untuk komunikasi dengan API publik Indodax, Feed Berita Crypto, dan Frontend React.
//! Seluruh field response frontend menggunakan `camelCase` agar sinkron 1:1 dengan `src/types/market.ts`.

use serde::{Deserialize, Deserializer, Serialize};
use serde_json::Value;
use std::collections::HashMap;

#[derive(Debug, Clone, Copy)]
pub struct CoinMeta {
    pub pair: &'static str,
    pub ticker_key: &'static str,
    pub symbol: &'static str,
    pub base_asset: &'static str,
    pub fallback_name: &'static str,
}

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

pub fn parse_value_to_f64(value: &Value) -> f64 {
    let parsed = match value {
        Value::Number(n) => n.as_f64().unwrap_or(0.0),
        Value::String(s) => s.trim().parse::<f64>().unwrap_or(0.0),
        _ => 0.0,
    };
    if parsed.is_finite() {
        parsed
    } else {
        0.0
    }
}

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

#[derive(Debug, Clone, Deserialize, Default)]
pub struct IndodaxSummariesRaw {
    #[serde(default)]
    pub tickers: HashMap<String, IndodaxTickerRaw>,
    #[serde(default)]
    pub prices_24h: HashMap<String, Value>,
    #[serde(default)]
    pub prices_7d: HashMap<String, Value>,
}

#[derive(Debug, Clone, Deserialize, Default)]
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
    /// Menangkap field dinamis resmi Indodax seperti `vol_btc`, `vol_sol`, `vol_pepe`.
    #[serde(flatten)]
    pub extra: HashMap<String, Value>,
}

// ============================================================================
// 2. DTO ANALISIS TEKNIKAL MENDALAM (7 INDIKATOR + STRATEGI ENTRY)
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
pub struct MacdSnapshot {
    pub macd_line: f64,
    pub signal_line: f64,
    pub histogram: f64,
    pub trend: String,
    pub signal: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BollingerSnapshot {
    pub upper: f64,
    pub middle: f64,
    pub lower: f64,
    pub bandwidth_pct: f64,
    pub percent_b: f64,
    pub status: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StochRsiSnapshot {
    pub k: f64,
    pub d: f64,
    pub zone: String,
    pub signal: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VwapSnapshot {
    pub value: f64,
    pub diff_pct: f64,
    pub position: String,
    pub signal: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VolumeAnalysis {
    pub latest_volume: f64,
    pub avg_volume_20: f64,
    pub rvol: f64,
    pub status: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PivotLevels {
    pub pivot: f64,
    pub s1: f64,
    pub s2: f64,
    pub r1: f64,
    pub r2: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IndicatorCheck {
    pub name: String,
    pub value_text: String,
    pub bias: String, // "bullish" | "bearish" | "neutral"
    pub explanation: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EntryZone {
    pub label: String,
    pub price: f64,
    pub allocation_pct: u8,
    pub note: String,
}

/// Analisis multi-indikator lengkap + panduan entry bertahap (Scaling-In / TP1 & TP2 / SL).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeepAnalysis {
    pub confluence_score: u8,
    pub confluence_label: String,
    pub ema50_value: Option<f64>,
    pub atr_value: f64,
    pub atr_pct: f64,
    pub macd: Option<MacdSnapshot>,
    pub bollinger: Option<BollingerSnapshot>,
    pub stoch_rsi: Option<StochRsiSnapshot>,
    pub vwap: Option<VwapSnapshot>,
    pub volume: VolumeAnalysis,
    pub pivots: PivotLevels,
    pub checks: Vec<IndicatorCheck>,
    pub entry_zones: Vec<EntryZone>,
    pub tp1_price: f64,
    pub tp1_pct: f64,
    pub tp2_price: f64,
    pub tp2_pct: f64,
    pub sl_price: f64,
    pub sl_pct: f64,
    pub risk_reward: f64,
    pub strategy_steps: Vec<String>,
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
pub struct WhaleTradeItem {
    pub time: i64,
    /// `"buy"` atau `"sell"`
    pub side: String,
    pub price: f64,
    pub amount: f64,
    pub value_idr: f64,
    pub is_whale: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MarketActivity {
    pub trades_last_1m: usize,
    pub buy_trades_1m: usize,
    pub sell_trades_1m: usize,
    pub status: String,
    pub level: String,
    /// Persentase volume Rupiah transaksi BELI vs JUAL dari hingga 500 transaksi live terakhir Indodax.
    pub buy_volume_pct: f64,
    pub sell_volume_pct: f64,
    pub flow_label: String,
    pub flow_bias: String, // "bullish" | "bearish" | "neutral"
    pub recent_buy_idr: f64,
    pub recent_sell_idr: f64,
    pub net_inflow_idr: f64,
    pub whale_buy_count: usize,
    pub whale_sell_count: usize,
    pub largest_order_idr: f64,
    pub largest_order_side: String, // "buy" | "sell" | "none"
    pub order_direction_verdict: String,
    pub recent_whale_trades: Vec<WhaleTradeItem>,
}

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

/// Konsultan Analisis Real-Time per Timeframe (1m / 3m / 5m):
/// Menghitung harga Entry Limit realistis, TP1/TP2 sesuai rentang swing chart aktif,
/// proyeksi skenario naik & skenario batal, serta konteks tren 15m, BTC, dan Berita Indodax.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TradeAdvisor {
    /// "avoid" | "wait" | "buy" | "take_profit"
    pub action: String,
    pub action_label: String,
    pub setup_type: String,
    pub timeframe_label: String,
    pub safety_score: u8,
    pub order_type: String,
    pub ideal_entry_price: f64,
    pub entry_discount_pct: f64,
    pub realistic_tp1_price: f64,
    pub realistic_tp1_pct: f64,
    pub realistic_tp1_net_pct: f64,
    pub realistic_tp2_price: f64,
    pub realistic_tp2_pct: f64,
    pub realistic_sl_price: f64,
    pub realistic_sl_pct: f64,
    pub swing_low: f64,
    pub swing_high: f64,
    pub bullish_scenario: String,
    pub bearish_scenario: String,
    pub mtf_trend_15m: String, // "bullish" | "bearish" | "neutral"
    pub mtf_summary: String,
    pub candle_pattern: String,
    pub candle_pattern_bias: String, // "bullish" | "bearish" | "neutral"
    pub btc_change_24h: f64,
    pub indodax_green_pct: u8,
    pub live_spread_pct: f64,
    pub total_cost_pct: f64,
    pub news_sentiment: String, // "bullish" | "bearish" | "neutral"
    pub news_headline: Option<String>,
    pub news_note: String,
    pub red_flags: Vec<String>,
    pub green_flags: Vec<String>,
    pub wait_condition: String,
    pub action_plan: Vec<String>,
    /// Timestamp candle terakhir yang sudah TUTUP (anti-repainting) & jadwal candle aktif berikutnya tutup
    pub signal_candle_time: i64,
    pub next_candle_close_ts: i64,
}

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
    pub drop_from_high_pct: f64,
    pub volume_24h_idr: f64,
    pub is_volume_trap: bool,
    pub volume_trap_warning: Option<String>,
    pub candles: Vec<CandlePoint>,
    pub ema9: Vec<IndicatorPoint>,
    pub ema21: Vec<IndicatorPoint>,
    pub ema50: Vec<IndicatorPoint>,
    pub rsi: RsiSnapshot,
    pub orderbook: OrderbookAnalysis,
    pub activity: MarketActivity,
    pub trade_plan: TradePlan,
    pub deep_analysis: DeepAnalysis,
    pub advisor: TradeAdvisor,
    pub updated_at: i64,
}

// ============================================================================
// 3. DTO SCREENER & BERITA CRYPTO REAL-TIME
// ============================================================================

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
    pub volume_24h_base: f64,
    pub volume_share_pct: f64,
    pub drop_from_high_pct: f64,
    /// "healthy_buy" | "dump_trap" | "pump_risk" | "neutral"
    pub volume_quality: String,
    pub high_24h: f64,
    pub low_24h: f64,
    pub spread_pct: f64,
    pub sparkline: Vec<f64>,
}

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

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScreenerResponse {
    pub coins: Vec<ScreenerCoin>,
    pub daily_picks: Vec<DailyBuyPick>,
    pub total_coins: usize,
    pub total_market_volume_idr: f64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NewsItem {
    pub id: String,
    pub title: String,
    pub summary: String,
    pub link: String,
    pub source: String,
    pub published_at: String,
    pub published_ts: i64,
    pub sentiment: String, // "bullish" | "bearish" | "neutral"
    pub sentiment_label: String,
    pub mentioned_coins: Vec<String>, // misal ["BTC", "SOL"]
    pub primary_pair: Option<String>, // misal Some("solidr")
}

/// Calling koin otomatis dari berita hari ini (koin dengan katalis berita positif/aktif).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NewsCoinCall {
    pub pair: String,
    pub symbol: String,
    pub base_asset: String,
    pub mentions: usize,
    pub bullish_count: usize,
    pub bearish_count: usize,
    pub call_type: String, // "POTENSI NAIK" | "PANTAU KETAT" | "WASPADA"
    pub headline: String,
    pub source: String,
    pub link: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FearGreedData {
    pub value: u8,
    pub classification: String,
    pub label_id: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NewsResponse {
    pub fear_greed: Option<FearGreedData>,
    pub coin_calls: Vec<NewsCoinCall>,
    pub articles: Vec<NewsItem>,
    pub updated_at: i64,
}

/// Berita & Pengumuman Resmi Indodax khusus untuk 1 koin tertentu (`GET /api/news?pair=edenidr&name=OpenEden`).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CoinNewsResponse {
    pub pair: String,
    pub symbol: String,
    pub base_asset: String,
    pub sentiment: String, // "bullish" | "bearish" | "neutral"
    pub sentiment_label: String,
    pub risk_alert: Option<String>,
    pub articles: Vec<NewsItem>,
    pub updated_at: i64,
}

// ============================================================================
// 3. DTO PROYEKSI MULTI-TIMEFRAME (MENIT · JAM · ESOK HARI H+1)
// ============================================================================

/// Ringkasan sinyal satu timeframe (15m / 1H / 4H) dari candlestick resmi Indodax.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TimeframeSignal {
    pub label: String,   // "15 Menit" | "1 Jam" | "4 Jam (H+1)"
    pub bias: String,    // "bullish" | "bearish" | "neutral"
    pub summary: String, // Misal "EMA 9>21 · RSI 44 naik"
}

/// Barometer kesehatan pasar Indodax (BTC 1H/4H + Breadth IDR) untuk proteksi anti-rugi.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MarketHealthSummary {
    pub btc_price_idr: f64,
    pub btc_change_24h: f64,
    pub btc_trend_1h: String, // "bullish" | "bearish" | "neutral"
    pub btc_trend_4h: String, // "bullish" | "bearish" | "neutral"
    pub btc_rsi_1h: f64,
    pub indodax_green_pct: u8,
    pub regime_label: String, // "Pasar Kondusif" | "Selektif / Sideways" | "Waspada Tekanan Jual"
    pub regime_tone: String,  // "bullish" | "neutral" | "bearish"
    pub capital_advice: String,
    pub anti_loss_note: String,
}

/// Satu kandidat koin hasil analisis mendalam 15m + 1H + 4H + 1D + Orderbook Live + Backtest 10 Hari Indodax.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ForecastCoin {
    pub pair: String,
    pub symbol: String,
    pub base_asset: String,
    pub name: String,
    pub action_status: String, // "buy" (Lulus 6 Gerbang) | "wait" (Tunggu Konfirmasi) | "avoid" (Jangan Masuk / Tren Turun)
    pub gates_passed: u8,      // Jumlah gerbang lulus (0..=6)
    pub gates_total: u8,       // Total gerbang ketat (6)
    pub failed_gates: Vec<String>, // Alasan tegas gerbang yang gagal (agar transparan kenapa ditolak)
    pub trigger_condition: String, // Harga / syarat candle tutup yang wajib ditunggu sebelum beli
    pub horizon_id: String,    // "short" (Menit) | "intraday" (Jam) | "tomorrow" (Esok Hari)
    pub horizon_badge: String, // "⚡ 30–90 Menit" | "⏱️ 2–8 Jam" | "🌅 Esok Hari (12–24 Jam)"
    pub eta_label: String,     // Estimasi waktu realistis berbasis ATR riil Indodax
    pub eta_basis: String,     // Rumus transparan jarak TP ÷ volatilitas riil
    pub confidence_score: u8,  // 0–100 (Skor konfluensi multi-timeframe ketat)
    pub verdict_label: String, // "LAYAK BELI TERKONFIRMASI" | "TUNGGU KONFIRMASI" | "JANGAN BELI — TREN TURUN"
    pub setup_type: String,    // Misal "Akumulasi Higher-Low 4H", "Relatif Kuat vs BTC", "Tren Turun (Hindari)"
    pub last_price: f64,
    pub change_24h_percent: f64,
    pub relative_strength_vs_btc: f64, // Selisih performa 24j koin dibanding BTC/IDR
    pub volume_24h_idr: f64,
    pub spread_pct: f64,
    pub buyer_pressure_pct: f64, // Tekanan beli orderbook live Indodax (50% jika belum dicek)
    pub backtest_win_rate: u8,   // Win rate nyata 10 hari terakhir pada candle 1H koin ini (0–100)
    pub backtest_wins: u8,
    pub backtest_trades: u8,
    pub limit_entry_price: f64,
    pub entry_discount_pct: f64,
    pub tp1_price: f64,
    pub tp1_pct: f64,
    pub tp1_net_pct: f64,
    pub tp2_price: f64,
    pub tp2_pct: f64,
    pub tp2_net_pct: f64,
    pub sl_price: f64,
    pub sl_pct: f64,
    pub risk_reward: f64,
    pub invalidation_rule: String,
    pub tf_signals: Vec<TimeframeSignal>,
    pub reasons: Vec<String>,
    pub risk_warning: String,
    pub recommended_chart_tf: String, // "1" | "3" | "5"
    pub sparkline: Vec<f64>,
}

/// Respon penuh `GET /api/forecast` (100% OHLCV, Orderbook & summaries resmi Indodax).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ForecastResponse {
    pub market_health: MarketHealthSummary,
    pub actionable_buys: Vec<ForecastCoin>, // HANYA koin yang lulus ketat 6 gerbang anti-minus
    pub watchlist_wait: Vec<ForecastCoin>,  // Koin yang belum layak beli / ditolak + syarat tunggu konfirmasi
    pub candidates: Vec<ForecastCoin>,      // Gabungan terurut (kompatibilitas mundur)
    pub scanned_pairs: usize,
    pub deep_analyzed_pairs: usize,
    pub updated_at: i64,
}
