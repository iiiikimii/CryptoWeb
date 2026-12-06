//! HTTP Client berkecepatan tinggi dengan Connection Pool global (`OnceLock<Client>`)
//! dan TTL Cache memori ringan agar permintaan ke API publik Indodax jauh lebih cepat,
//! hemat TLS handshake, dan aman dari rate-limit (HTTP 429).

use crate::models::{
    CandlePoint, IndodaxDepthRaw, IndodaxOhlcvRow, IndodaxSummariesRaw, IndodaxTradeRaw,
};
use reqwest::Client;
use std::collections::HashMap;
use std::error::Error as StdError;
use std::fmt;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

const INDODAX_BASE_URL: &str = "https://indodax.com";

/// Connection pool HTTP global agar tidak mengulang TLS handshake pada setiap request.
static SHARED_HTTP: OnceLock<Client> = OnceLock::new();

/// Cache memori 4 detik untuk `/api/summaries` (JSON 94 KB) agar tidak diunduh berulang-ulang.
static SUMMARIES_CACHE: OnceLock<Mutex<Option<(i64, IndodaxSummariesRaw)>>> = OnceLock::new();

/// Cache memori OHLCV per `(pair_upper, tf)` (2 detik untuk 1m/3m/5m, 45 detik untuk 15m).
static OHLCV_CACHE: OnceLock<Mutex<HashMap<String, (i64, Vec<CandlePoint>)>>> = OnceLock::new();

#[derive(Debug)]
pub struct ClientError(pub String);

impl fmt::Display for ClientError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.0)
    }
}

impl StdError for ClientError {}

pub struct IndodaxClient {
    http: Client,
}

impl IndodaxClient {
    pub fn new() -> Result<Self, ClientError> {
        let http = SHARED_HTTP
            .get_or_init(|| {
                Client::builder()
                    .timeout(Duration::from_secs(8))
                    .pool_max_idle_per_host(8)
                    .pool_idle_timeout(Duration::from_secs(15))
                    .user_agent("Mozilla/5.0 (compatible; IndodaxPulse/1.0)")
                    .build()
                    .unwrap_or_else(|_| Client::new())
            })
            .clone();

        Ok(Self { http })
    }

    pub fn now_unix_secs() -> i64 {
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs() as i64)
            .unwrap_or(0)
    }

    /// Menarik data OHLCV real-time dari TradingView history Indodax dengan cache TTL ringan.
    pub async fn fetch_ohlcv(
        &self,
        pair_upper: &str,
        tf: &str,
    ) -> Result<Vec<CandlePoint>, ClientError> {
        let now = Self::now_unix_secs();
        let cache_key = format!("{}:{}", pair_upper, tf);
        let ttl_secs: i64 = match tf {
            "60" => 120,
            "15" => 45,
            _ => 2,
        };

        // Cek cache memori lebih dulu untuk mengurangi beban rate-limit Indodax
        if let Ok(guard) = OHLCV_CACHE.get_or_init(|| Mutex::new(HashMap::new())).lock() {
            if let Some((ts, cached)) = guard.get(&cache_key) {
                if now - *ts < ttl_secs && !cached.is_empty() {
                    return Ok(cached.clone());
                }
            }
        }

        let tf_minutes: i64 = tf.parse().unwrap_or(1).max(1);
        let candle_count: i64 = match tf {
            "60" => 240, // 10 hari penuh (cukup untuk 60 candle 4H + EMA 50 1H)
            "15" => 160, // 40 jam penuh
            _ => 300,
        };
        let lookback_secs = tf_minutes * 60 * candle_count;
        let from = now - lookback_secs;

        let url = format!(
            "{}/tradingview/history_v2?symbol={}&tf={}&from={}&to={}",
            INDODAX_BASE_URL, pair_upper, tf, from, now
        );

        let fetch_result = async {
            let rows: Vec<IndodaxOhlcvRow> = self
                .http
                .get(&url)
                .send()
                .await
                .map_err(|e| ClientError(format!("OHLCV timeout/network: {}", e)))?
                .error_for_status()
                .map_err(|e| ClientError(format!("OHLCV status error: {}", e)))?
                .json()
                .await
                .map_err(|e| ClientError(format!("OHLCV JSON error: {}", e)))?;

            let mut candles: Vec<CandlePoint> = rows
                .into_iter()
                .filter(|r| {
                    r.time > 0
                        && r.open.is_finite()
                        && r.high.is_finite()
                        && r.low.is_finite()
                        && r.close.is_finite()
                        && r.volume.is_finite()
                        && r.open > 0.0
                        && r.high > 0.0
                        && r.low > 0.0
                        && r.close > 0.0
                })
                .map(|r| CandlePoint {
                    time: r.time,
                    open: r.open,
                    high: r.high,
                    low: r.low,
                    close: r.close,
                    volume: r.volume.max(0.0),
                })
                .collect();

            candles.sort_by_key(|c| c.time);
            candles.dedup_by_key(|c| c.time);
            Ok::<Vec<CandlePoint>, ClientError>(candles)
        }
        .await;

        match fetch_result {
            Ok(candles) => {
                if !candles.is_empty() {
                    if let Ok(mut guard) =
                        OHLCV_CACHE.get_or_init(|| Mutex::new(HashMap::new())).lock()
                    {
                        if guard.len() > 80 {
                            guard.clear();
                        }
                        guard.insert(cache_key, (now, candles.clone()));
                    }
                }
                Ok(candles)
            }
            Err(err) => {
                // Fallback ke data OHLCV terakhir di memori bila Indodax sempat 429/lambat
                if let Ok(guard) = OHLCV_CACHE.get_or_init(|| Mutex::new(HashMap::new())).lock() {
                    if let Some((ts, cached)) = guard.get(&cache_key) {
                        if now - *ts < 120 && !cached.is_empty() {
                            return Ok(cached.clone());
                        }
                    }
                }
                Err(err)
            }
        }
    }

    pub async fn fetch_depth(&self, pair_lower: &str) -> Result<IndodaxDepthRaw, ClientError> {
        let url = format!("{}/api/depth/{}", INDODAX_BASE_URL, pair_lower);

        self.http
            .get(&url)
            .send()
            .await
            .map_err(|e| ClientError(format!("Depth network error: {}", e)))?
            .error_for_status()
            .map_err(|e| ClientError(format!("Depth status error: {}", e)))?
            .json()
            .await
            .map_err(|e| ClientError(format!("Depth JSON error: {}", e)))
    }

    pub async fn fetch_trades(&self, pair_lower: &str) -> Result<Vec<IndodaxTradeRaw>, ClientError> {
        let url = format!("{}/api/trades/{}", INDODAX_BASE_URL, pair_lower);

        self.http
            .get(&url)
            .send()
            .await
            .map_err(|e| ClientError(format!("Trades network error: {}", e)))?
            .error_for_status()
            .map_err(|e| ClientError(format!("Trades status error: {}", e)))?
            .json()
            .await
            .map_err(|e| ClientError(format!("Trades JSON error: {}", e)))
    }

    /// Menarik ringkasan seluruh pasar dari `https://indodax.com/api/summaries` dengan cache 4 detik
    /// dan fallback otomatis jika Indodax sempat sibuk.
    pub async fn fetch_summaries(&self) -> Result<IndodaxSummariesRaw, ClientError> {
        let now = Self::now_unix_secs();

        if let Ok(guard) = SUMMARIES_CACHE.get_or_init(|| Mutex::new(None)).lock() {
            if let Some((ts, cached)) = guard.as_ref() {
                if now - *ts < 4 {
                    return Ok(cached.clone());
                }
            }
        }

        let url = format!("{}/api/summaries", INDODAX_BASE_URL);
        let res = async {
            self.http
                .get(&url)
                .send()
                .await
                .map_err(|e| ClientError(format!("Summaries network error: {}", e)))?
                .error_for_status()
                .map_err(|e| ClientError(format!("Summaries status error: {}", e)))?
                .json::<IndodaxSummariesRaw>()
                .await
                .map_err(|e| ClientError(format!("Summaries JSON error: {}", e)))
        }
        .await;

        match res {
            Ok(data) => {
                if let Ok(mut guard) = SUMMARIES_CACHE.get_or_init(|| Mutex::new(None)).lock() {
                    *guard = Some((now, data.clone()));
                }
                Ok(data)
            }
            Err(err) => {
                // Fallback ke summaries terakhir (< 60 detik) agar tidak langsung error 502
                if let Ok(guard) = SUMMARIES_CACHE.get_or_init(|| Mutex::new(None)).lock() {
                    if let Some((ts, cached)) = guard.as_ref() {
                        if now - *ts < 60 {
                            return Ok(cached.clone());
                        }
                    }
                }
                Err(err)
            }
        }
    }
}
