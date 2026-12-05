//! HTTP Client untuk mengambil data real-time dari API publik Indodax.
//! Menggunakan `reqwest` dengan backend TLS murni (`rustls-tls`) agar ringan dan cepat di-build di Vercel.

use crate::models::{
    CandlePoint, IndodaxDepthRaw, IndodaxOhlcvRow, IndodaxSummariesRaw, IndodaxTradeRaw,
};
use reqwest::Client;
use std::error::Error as StdError;
use std::fmt;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

const INDODAX_BASE_URL: &str = "https://indodax.com";

/// Error kustom yang thread-safe (`Send + Sync`) agar kompatibel dengan `vercel_runtime::Error`.
#[derive(Debug)]
pub struct ClientError(pub String);

impl fmt::Display for ClientError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.0)
    }
}

impl StdError for ClientError {}

/// Pembungkus `reqwest::Client` untuk seluruh endpoint publik Indodax.
pub struct IndodaxClient {
    http: Client,
}

impl IndodaxClient {
    /// Membuat instance client dengan timeout 6 detik agar serverless function tetap responsif.
    pub fn new() -> Result<Self, ClientError> {
        let http = Client::builder()
            .timeout(Duration::from_secs(6))
            .user_agent("IndodaxScalpingDashboard/1.0 (+https://vercel.com)")
            .build()
            .map_err(|e| ClientError(format!("Gagal menginisialisasi HTTP client: {}", e)))?;

        Ok(Self { http })
    }

    /// Mengambil waktu UNIX saat ini dalam satuan detik.
    pub fn now_unix_secs() -> i64 {
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs() as i64)
            .unwrap_or(0)
    }

    /// Menarik data OHLCV real-time dari TradingView history Indodax.
    ///
    /// Rentang waktu `from` dihitung mundur sekitar 300 candle ke belakang sesuai timeframe
    /// agar indikator EMA(21) dan RSI(14) Wilder's Smoothing memiliki periode pemanasan (warmup)
    /// yang matang dan akurat.
    pub async fn fetch_ohlcv(
        &self,
        pair_upper: &str,
        tf: &str,
    ) -> Result<Vec<CandlePoint>, ClientError> {
        let now = Self::now_unix_secs();
        let tf_minutes: i64 = tf.parse().unwrap_or(1).max(1);
        // Ambil 320 candle ke belakang agar kurva RSI Wilder sangat stabil dan cocok dengan TradingView
        let lookback_secs = tf_minutes * 60 * 320;
        let from = now - lookback_secs;

        let url = format!(
            "{}/tradingview/history_v2?symbol={}&tf={}&from={}&to={}",
            INDODAX_BASE_URL, pair_upper, tf, from, now
        );

        let rows: Vec<IndodaxOhlcvRow> = self
            .http
            .get(&url)
            .send()
            .await
            .map_err(|e| ClientError(format!("Gagal menghubungi OHLCV Indodax: {}", e)))?
            .error_for_status()
            .map_err(|e| ClientError(format!("Status error OHLCV Indodax: {}", e)))?
            .json()
            .await
            .map_err(|e| ClientError(format!("Gagal parsing JSON OHLCV Indodax: {}", e)))?;

        // Konversi ke CandlePoint, urutkan menaik berdasarkan waktu, dan hapus duplikat timestamp
        // (Lightweight Charts mewajibkan timestamp terurut naik secara ketat / strictly ascending)
        let mut candles: Vec<CandlePoint> = rows
            .into_iter()
            .filter(|r| r.time > 0 && r.close > 0.0)
            .map(|r| CandlePoint {
                time: r.time,
                open: r.open,
                high: r.high,
                low: r.low,
                close: r.close,
                volume: r.volume,
            })
            .collect();

        candles.sort_by_key(|c| c.time);
        candles.dedup_by_key(|c| c.time);

        Ok(candles)
    }

    /// Menarik data orderbook mentah dari `https://indodax.com/api/depth/{pair_lower}`.
    pub async fn fetch_depth(&self, pair_lower: &str) -> Result<IndodaxDepthRaw, ClientError> {
        let url = format!("{}/api/depth/{}", INDODAX_BASE_URL, pair_lower);

        self.http
            .get(&url)
            .send()
            .await
            .map_err(|e| ClientError(format!("Gagal menghubungi Depth Indodax: {}", e)))?
            .error_for_status()
            .map_err(|e| ClientError(format!("Status error Depth Indodax: {}", e)))?
            .json()
            .await
            .map_err(|e| ClientError(format!("Gagal parsing JSON Depth Indodax: {}", e)))
    }

    /// Menarik daftar transaksi terakhir dari `https://indodax.com/api/trades/{pair_lower}`.
    pub async fn fetch_trades(&self, pair_lower: &str) -> Result<Vec<IndodaxTradeRaw>, ClientError> {
        let url = format!("{}/api/trades/{}", INDODAX_BASE_URL, pair_lower);

        self.http
            .get(&url)
            .send()
            .await
            .map_err(|e| ClientError(format!("Gagal menghubungi Trades Indodax: {}", e)))?
            .error_for_status()
            .map_err(|e| ClientError(format!("Status error Trades Indodax: {}", e)))?
            .json()
            .await
            .map_err(|e| ClientError(format!("Gagal parsing JSON Trades Indodax: {}", e)))
    }

    /// Menarik ringkasan seluruh koin dari `https://indodax.com/api/summaries`.
    pub async fn fetch_summaries(&self) -> Result<IndodaxSummariesRaw, ClientError> {
        let url = format!("{}/api/summaries", INDODAX_BASE_URL);

        self.http
            .get(&url)
            .send()
            .await
            .map_err(|e| ClientError(format!("Gagal menghubungi Summaries Indodax: {}", e)))?
            .error_for_status()
            .map_err(|e| ClientError(format!("Status error Summaries Indodax: {}", e)))?
            .json()
            .await
            .map_err(|e| ClientError(format!("Gagal parsing JSON Summaries Indodax: {}", e)))
    }
}
