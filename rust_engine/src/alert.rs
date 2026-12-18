//! Modul Pengingat Buy Instan via Telegram Bot Resmi (< 1 Detik, Gratis Selamanya, Tanpa Nomor HP).
//!
//! Arsitektur Zero-Database & Multi-Pengguna:
//! 1. **Mode Multi-Pengguna di Website (Zero-Storage Privacy):**
//!    - Pengunjung TIDAK PERLU memasukkan nomor telepon sama sekali — cukup `Chat ID` Telegram
//!      (dan opsional `Bot Token` pribadi bila server belum memasang `TELEGRAM_BOT_TOKEN`).
//!    - Data hanya disimpan di perangkat/browser pengguna masing-masing — TIDAK PERNAH disimpan di server/DB.
//!    - Dikirim lewat `POST` JSON HTTPS terenkripsi, divalidasi Same-Origin, di-rate-limit berbasis hash
//!      satu-arah (bukan Chat ID plaintext!), dan teks pesan 100% dibangkitkan server dari data resmi Indodax.
//! 2. **Mode Pemilik 24 Jam (Vercel Environment Variables + GitHub Actions):**
//!    - Membaca `TELEGRAM_BOT_TOKEN` & `TELEGRAM_CHAT_ID` dari Vercel Env dengan verifikasi
//!      `ALERT_CRON_SECRET` secara constant-time.

use crate::forecast::build_forecast_response;
use crate::indodax_client::{ClientError, IndodaxClient};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

static ALERT_HTTP: OnceLock<Client> = OnceLock::new();
/// Cooldown anti-spam berbasis HASH SATU-ARAH (bukan Chat ID plaintext!) — maks 1 pesan/30 menit per (user, koin).
static ALERT_COOLDOWN: OnceLock<Mutex<HashMap<u64, i64>>> = OnceLock::new();
/// Rate-limit tombol Tes Telegram berbasis HASH SATU-ARAH — maks 1 tes/15 detik per pengguna.
static TEST_RATE_LIMIT: OnceLock<Mutex<HashMap<u64, i64>>> = OnceLock::new();

const ALERT_COOLDOWN_SECS: i64 = 1800; // 30 menit
const TEST_COOLDOWN_SECS: i64 = 15; // 15 detik

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TelegramAlertRequest {
    #[serde(default)]
    pub chat_id: String,
    /// Opsional: jika dikosongkan, server otomatis menggunakan `TELEGRAM_BOT_TOKEN` resmi situs.
    #[serde(default)]
    pub bot_token: String,
    /// Hanya menerima `"status"`, `"test"`, atau `"signal"`. Server menolak teks kustom (anti-phishing).
    #[serde(default)]
    pub mode: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TelegramBotStatus {
    pub server_bot_configured: bool,
    pub bot_username: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AlertCheckResult {
    pub sent: bool,
    pub sent_count: usize,
    pub alerted_pairs: Vec<String>,
    pub skipped_cooldown: usize,
    pub market_regime: String,
    pub message: String,
    pub checked_at: i64,
}

#[derive(Debug, Deserialize)]
struct TelegramApiError {
    #[serde(default)]
    description: String,
}

/// Hash satu-arah FNV-1a 64-bit agar memori rate-limit server TIDAK PERNAH menyimpan Chat ID plaintext.
fn hash_key(input: &str) -> u64 {
    let mut hash: u64 = 0xcbf29ce484222325;
    for &b in input.as_bytes() {
        hash ^= b as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    hash
}

/// Perbandingan byte constant-time untuk memverifikasi token rahasia `ALERT_CRON_SECRET`.
pub fn constant_time_eq(a: &str, b: &str) -> bool {
    let ab = a.as_bytes();
    let bb = b.as_bytes();
    if ab.len() != bb.len() || ab.is_empty() {
        return false;
    }
    let mut diff: u8 = 0;
    for (&x, &y) in ab.iter().zip(bb.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

/// Validasi ketat Telegram Chat ID (angka 5–20 digit, boleh diawali `-` untuk grup/channel).
pub fn sanitize_telegram_chat_id(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    let (prefix, digits) = if let Some(rest) = trimmed.strip_prefix('-') {
        ("-", rest)
    } else {
        ("", trimmed)
    };
    if (5..=20).contains(&digits.len()) && digits.chars().all(|c| c.is_ascii_digit()) {
        Some(format!("{}{}", prefix, digits))
    } else {
        None
    }
}

/// Validasi ketat Telegram Bot Token format `@BotFather` (`<angka>:<alfanumerik_- >`) untuk mencegah path traversal/SSRF.
pub fn sanitize_telegram_bot_token(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    let mut parts = trimmed.split(':');
    let id_part = parts.next()?;
    let secret_part = parts.next()?;
    if parts.next().is_some() {
        return None;
    }
    let valid_id = (6..=15).contains(&id_part.len()) && id_part.chars().all(|c| c.is_ascii_digit());
    let valid_secret = (20..=64).contains(&secret_part.len())
        && secret_part
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-');

    if valid_id && valid_secret {
        Some(format!("{}:{}", id_part, secret_part))
    } else {
        None
    }
}

/// Validasi username publik bot Telegram (hanya alfanumerik & underscore, tanpa token).
fn sanitize_bot_username(raw: &str) -> Option<String> {
    let clean = raw.trim().trim_start_matches('@');
    if (5..=32).contains(&clean.len())
        && clean
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_')
    {
        Some(clean.to_string())
    } else {
        None
    }
}

/// Status publik non-sensitif: memberi tahu UI apakah pemilik situs sudah memasang `TELEGRAM_BOT_TOKEN`.
pub fn get_server_bot_status() -> TelegramBotStatus {
    let server_bot_configured = std::env::var("TELEGRAM_BOT_TOKEN")
        .ok()
        .and_then(|v| sanitize_telegram_bot_token(&v))
        .is_some();

    let bot_username = std::env::var("TELEGRAM_BOT_USERNAME")
        .ok()
        .and_then(|v| sanitize_bot_username(&v));

    TelegramBotStatus {
        server_bot_configured,
        bot_username,
    }
}

fn format_idr_plain(price: f64) -> String {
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

async fn send_telegram_message(
    bot_token: &str,
    chat_id: &str,
    text: &str,
) -> Result<(), ClientError> {
    let client = ALERT_HTTP
        .get_or_init(|| {
            Client::builder()
                .timeout(Duration::from_secs(6))
                .pool_max_idle_per_host(4)
                .pool_idle_timeout(Duration::from_secs(20))
                .user_agent("IndodaxPulse-TelegramAlert/1.0")
                .build()
                .unwrap_or_else(|_| Client::new())
        })
        .clone();

    // URL tujuan di-hardcode ketat hanya ke Telegram Bot API resmi (anti-SSRF)
    let url = format!("https://api.telegram.org/bot{}/sendMessage", bot_token);

    let resp = client
        .post(&url)
        .json(&json!({
            "chat_id": chat_id,
            "text": text,
            "disable_web_page_preview": true
        }))
        .send()
        .await
        .map_err(|_| ClientError("Gagal menghubungi server resmi Telegram.".to_string()))?;

    let status = resp.status();
    if status.is_success() {
        return Ok(());
    }

    let body_text = resp.text().await.unwrap_or_default();
    let desc = serde_json::from_str::<TelegramApiError>(&body_text)
        .map(|e| e.description.to_ascii_lowercase())
        .unwrap_or_else(|_| body_text.to_ascii_lowercase());

    if status.as_u16() == 401 || desc.contains("unauthorized") {
        return Err(ClientError(
            "Bot Token Telegram tidak valid — periksa kembali token dari @BotFather.".to_string(),
        ));
    }
    if desc.contains("bot can't initiate")
        || desc.contains("chat not found")
        || desc.contains("bot was blocked")
    {
        return Err(ClientError(
            "Bot belum diizinkan mengirim ke Chat ID ini — buka bot Telegram Anda lalu tekan START terlebih dahulu."
                .to_string(),
        ));
    }

    Err(ClientError(
        "Telegram menolak pesan — pastikan Chat ID & Bot Token Anda sudah benar dan bot sudah di-START."
            .to_string(),
    ))
}

/// Inti pengirim pengingat Telegram Bot (< 1 detik) untuk Mode Multi-Pengguna & Mode Pemilik 24 Jam.
pub async fn dispatch_telegram_alert(
    raw_chat_id: &str,
    raw_bot_token_opt: Option<&str>,
    is_test: bool,
) -> Result<AlertCheckResult, ClientError> {
    let chat_id = sanitize_telegram_chat_id(raw_chat_id).ok_or_else(|| {
        ClientError("Format Chat ID Telegram tidak valid (harus angka 5–20 digit, contoh: 123456789).".to_string())
    })?;

    let token_source = match raw_bot_token_opt.map(str::trim).filter(|s| !s.is_empty()) {
        Some(user_token) => user_token.to_string(),
        None => std::env::var("TELEGRAM_BOT_TOKEN").map_err(|_| {
            ClientError(
                "Bot Telegram resmi server belum dipasang — masukkan Bot Token pribadi Anda dari @BotFather di form bawah."
                    .to_string(),
            )
        })?,
    };

    let bot_token = sanitize_telegram_bot_token(&token_source).ok_or_else(|| {
        ClientError(
            "Format Bot Token Telegram tidak valid (contoh: 123456789:AAHxxx dari @BotFather)."
                .to_string(),
        )
    })?;

    let now = IndodaxClient::now_unix_secs();
    let chat_hash = hash_key(&chat_id);

    if is_test {
        if let Ok(mut guard) = TEST_RATE_LIMIT
            .get_or_init(|| Mutex::new(HashMap::new()))
            .lock()
        {
            if let Some(&last_ts) = guard.get(&chat_hash) {
                let elapsed = now - last_ts;
                if elapsed < TEST_COOLDOWN_SECS {
                    return Err(ClientError(format!(
                        "Tunggu {} detik lagi sebelum mengirim pesan uji berikutnya (anti-spam).",
                        TEST_COOLDOWN_SECS - elapsed
                    )));
                }
            }
            if guard.len() > 256 {
                guard.clear();
            }
            guard.insert(chat_hash, now);
        }

        let test_msg = "IndodaxPulse — TELEGRAM BOT AKTIF (< 1 Detik)\n\
            ====================================\n\
            Telegram Anda berhasil terhubung secara instan & privat.\n\
            - Tanpa nomor HP & tanpa database server (Zero-Storage)\n\
            - Hanya mengirim saat ada koin Indodax lulus ketat 6/6 Gerbang Anti-Minus\n\
            - Tidak pernah meminta OTP, PIN, atau akses akun Indodax Anda.";

        send_telegram_message(&bot_token, &chat_id, test_msg).await?;
        return Ok(AlertCheckResult {
            sent: true,
            sent_count: 1,
            alerted_pairs: vec!["TEST".to_string()],
            skipped_cooldown: 0,
            market_regime: "Test Mode".to_string(),
            message: "Pesan uji instan berhasil dikirim ke Telegram Anda!".to_string(),
            checked_at: now,
        });
    }

    let forecast = build_forecast_response().await?;
    let regime = forecast.market_health.regime_label.clone();

    if forecast.actionable_buys.is_empty() {
        return Ok(AlertCheckResult {
            sent: false,
            sent_count: 0,
            alerted_pairs: Vec::new(),
            skipped_cooldown: 0,
            market_regime: regime,
            message: "0 koin lulus 6/6 Gerbang — tidak ada pesan dikirim (Mode Proteksi Modal)."
                .to_string(),
            checked_at: now,
        });
    }

    let mut fresh_buys = Vec::new();
    let mut skipped_cooldown = 0usize;

    if let Ok(guard) = ALERT_COOLDOWN
        .get_or_init(|| Mutex::new(HashMap::new()))
        .lock()
    {
        for coin in &forecast.actionable_buys {
            let cooldown_key = hash_key(&format!("{}:{}", chat_hash, coin.pair));
            if let Some(&last_sent) = guard.get(&cooldown_key) {
                if now - last_sent < ALERT_COOLDOWN_SECS {
                    skipped_cooldown += 1;
                    continue;
                }
            }
            fresh_buys.push(coin.clone());
        }
    }

    if fresh_buys.is_empty() {
        return Ok(AlertCheckResult {
            sent: false,
            sent_count: 0,
            alerted_pairs: Vec::new(),
            skipped_cooldown,
            market_regime: regime,
            message: "Koin lulus 6/6 masih dalam masa cooldown anti-spam 30 menit.".to_string(),
            checked_at: now,
        });
    }

    fresh_buys.truncate(2);
    let mut lines: Vec<String> = Vec::new();
    lines.push(format!(
        "IndodaxPulse — SARAN BUY 6/6 GERBANG\nPasar: {} ({}% Hijau)",
        regime, forecast.market_health.indodax_green_pct
    ));

    let mut alerted_pairs: Vec<String> = Vec::new();
    for coin in &fresh_buys {
        alerted_pairs.push(coin.symbol.clone());
        lines.push(format!(
            "\nKoin: {} (Skor {}/100)\nHorizon: {}\nHarga Live: {}\nAntre Limit: {}\nTP 1: {} (+{:.1}%)\nTP 2: {} (+{:.1}%)\nSL Wajib: {} (-{:.1}%)\nBacktest 10H: {}/{} ({}%)",
            coin.symbol,
            coin.confidence_score,
            coin.eta_label,
            format_idr_plain(coin.last_price),
            format_idr_plain(coin.limit_entry_price),
            format_idr_plain(coin.tp1_price),
            coin.tp1_pct,
            format_idr_plain(coin.tp2_price),
            coin.tp2_pct,
            format_idr_plain(coin.sl_price),
            coin.sl_pct,
            coin.backtest_wins,
            coin.backtest_trades,
            coin.backtest_win_rate
        ));
    }
    lines.push("\nWajib Limit Order, maks 50% modal/posisi & disiplin pasang SL!".to_string());

    let message_body = lines.join("\n");
    send_telegram_message(&bot_token, &chat_id, &message_body).await?;

    if let Ok(mut guard) = ALERT_COOLDOWN
        .get_or_init(|| Mutex::new(HashMap::new()))
        .lock()
    {
        if guard.len() > 512 {
            guard.clear();
        }
        for coin in &fresh_buys {
            let cooldown_key = hash_key(&format!("{}:{}", chat_hash, coin.pair));
            guard.insert(cooldown_key, now);
        }
    }

    Ok(AlertCheckResult {
        sent: true,
        sent_count: alerted_pairs.len(),
        alerted_pairs,
        skipped_cooldown,
        market_regime: regime,
        message: "Notifikasi Buy 6/6 instan berhasil dikirim ke Telegram Anda!".to_string(),
        checked_at: now,
    })
}

/// Mode 24 Jam Pemilik Situs (membaca `TELEGRAM_BOT_TOKEN` & `TELEGRAM_CHAT_ID` dari Vercel Env Vars).
pub async fn run_owner_env_alert_check(is_test: bool) -> Result<AlertCheckResult, ClientError> {
    let raw_token = std::env::var("TELEGRAM_BOT_TOKEN").map_err(|_| {
        ClientError("Konfigurasi server TELEGRAM_BOT_TOKEN belum diatur di Vercel.".to_string())
    })?;
    let raw_chat_id = std::env::var("TELEGRAM_CHAT_ID").map_err(|_| {
        ClientError("Konfigurasi server TELEGRAM_CHAT_ID belum diatur di Vercel.".to_string())
    })?;

    dispatch_telegram_alert(&raw_chat_id, Some(&raw_token), is_test).await
}
