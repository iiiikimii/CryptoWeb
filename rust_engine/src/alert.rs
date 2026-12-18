//! Modul Pengingat Buy WhatsApp via CallMeBot yang Dikeraskan Keamanannya
//! Mendukung 2 mode aman tanpa menyimpan nomor pengguna di database mana pun (Zero-Retention):
//!
//! 1. **Mode Multi-Pengguna di Website (Zero-Database Privacy):**
//!    - Setiap pengunjung memasukkan nomor WA & API Key CallMeBot pribadinya sendiri langsung di website.
//!    - Data disimpan HANYA di perangkat/browser pengguna masing-masing — TIDAK PERNAH disimpan di server,
//!      TIDAK ada database nomor, sehingga mustahil terjadi kebocoran nomor antar pengguna.
//!    - Dikirim melalui body POST HTTPS terenkripsi (bukan query URL), dicek Same-Origin, di-rate-limit
//!      berbasis hash satu-arah (bukan nomor plaintext!), dan teks pesan 100% dibangkitkan server dari data
//!      resmi Indodax (anti-phishing / anti-spam).
//! 2. **Mode Pemilik 24 Jam (Server Environment Variables + GitHub Actions):**
//!    - Menggunakan `CALLMEBOT_PHONE`, `CALLMEBOT_APIKEY`, & `ALERT_CRON_SECRET` di Vercel Env Vars
//!      dengan verifikasi token constant-time.

use crate::forecast::build_forecast_response;
use crate::indodax_client::{ClientError, IndodaxClient};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

static ALERT_HTTP: OnceLock<Client> = OnceLock::new();
/// Cooldown anti-spam berbasis HASH SATU-ARAH (bukan nomor WA asli!) — maks 1 pesan/30 menit per (user, koin).
static ALERT_COOLDOWN: OnceLock<Mutex<HashMap<u64, i64>>> = OnceLock::new();
/// Rate-limit tombol Tes WA berbasis HASH SATU-ARAH — maks 1 tes/60 detik per pengguna.
static TEST_RATE_LIMIT: OnceLock<Mutex<HashMap<u64, i64>>> = OnceLock::new();

const ALERT_COOLDOWN_SECS: i64 = 1800; // 30 menit
const TEST_COOLDOWN_SECS: i64 = 60; // 60 detik

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UserAlertRequest {
    pub phone: String,
    pub apikey: String,
    /// Hanya menerima `"test"` atau `"signal"`. Server menolak teks kustom demi mencegah phishing/spam.
    #[serde(default)]
    pub mode: String,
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

/// Hash satu-arah FNV-1a 64-bit agar memori rate-limit server TIDAK PERNAH menyimpan nomor WA plaintext.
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

/// Validasi & normalisasi nomor WhatsApp (menerima `08...` -> `628...` atau `628...`, hanya 8–16 digit).
pub fn sanitize_phone(raw: &str) -> Option<String> {
    let mut digits: String = raw.chars().filter(|c| c.is_ascii_digit()).collect();
    if digits.starts_with('0') && digits.len() >= 9 {
        digits = format!("62{}", &digits[1..]);
    }
    if (8..=16).contains(&digits.len()) {
        Some(digits)
    } else {
        None
    }
}

/// Validasi ketat API key CallMeBot (hanya alfanumerik aman, 4–32 karakter).
pub fn sanitize_apikey(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if (4..=32).contains(&trimmed.len()) && trimmed.chars().all(|c| c.is_ascii_alphanumeric()) {
        Some(trimmed.to_string())
    } else {
        None
    }
}

/// Percent-encoding RFC 3986 murni Rust tanpa ketergantungan crate eksternal.
fn percent_encode(input: &str) -> String {
    let mut out = String::with_capacity(input.len() * 2);
    for &b in input.as_bytes() {
        let is_unreserved = b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~');
        if is_unreserved {
            out.push(b as char);
        } else if b == b' ' {
            out.push('+');
        } else {
            out.push_str(&format!("%{:02X}", b));
        }
    }
    out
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

async fn send_callmebot_whatsapp(
    phone: &str,
    apikey: &str,
    text: &str,
) -> Result<(), ClientError> {
    let client = ALERT_HTTP
        .get_or_init(|| {
            Client::builder()
                .timeout(Duration::from_secs(7))
                .pool_max_idle_per_host(2)
                .pool_idle_timeout(Duration::from_secs(15))
                .user_agent("IndodaxPulse-Alert/1.0")
                .build()
                .unwrap_or_else(|_| Client::new())
        })
        .clone();

    // URL tujuan di-hardcode ketat hanya ke CallMeBot resmi (anti-SSRF)
    let url = format!(
        "https://api.callmebot.com/whatsapp.php?phone={}&text={}&apikey={}",
        phone,
        percent_encode(text),
        apikey
    );

    let resp = client
        .get(&url)
        .send()
        .await
        .map_err(|_| ClientError("Gagal menghubungi gateway WhatsApp".to_string()))?;

    let status = resp.status();
    let body_text = resp.text().await.unwrap_or_default().to_ascii_lowercase();
    if !status.is_success()
        || body_text.contains("apikey is invalid")
        || body_text.contains("phone number is not")
        || body_text.contains("quota exceeded")
    {
        return Err(ClientError(
            "CallMeBot menolak permintaan — pastikan nomor WA & API Key Anda sudah aktif di CallMeBot."
                .to_string(),
        ));
    }

    Ok(())
}

/// Inti pengirim pengingat WhatsApp yang dipakai bersama oleh Mode Pemilik (Env Vars)
/// dan Mode Multi-Pengguna (Stateless Zero-Storage).
pub async fn dispatch_whatsapp_alert(
    raw_phone: &str,
    raw_apikey: &str,
    is_test: bool,
) -> Result<AlertCheckResult, ClientError> {
    let phone = sanitize_phone(raw_phone)
        .ok_or_else(|| ClientError("Format nomor WhatsApp tidak valid (gunakan 628xxx atau 08xxx)".to_string()))?;
    let apikey = sanitize_apikey(raw_apikey)
        .ok_or_else(|| ClientError("Format API Key CallMeBot tidak valid (4–32 huruf/angka)".to_string()))?;

    let now = IndodaxClient::now_unix_secs();
    let phone_hash = hash_key(&phone);

    if is_test {
        if let Ok(mut guard) = TEST_RATE_LIMIT
            .get_or_init(|| Mutex::new(HashMap::new()))
            .lock()
        {
            if let Some(&last_ts) = guard.get(&phone_hash) {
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
            guard.insert(phone_hash, now);
        }

        let test_msg = "[IndodaxPulse - NOTIFIKASI WA AKTIF]\n\
WhatsApp Anda berhasil terhubung dengan aman (tanpa disimpan di database server).\n\
Anda HANYA akan menerima pengingat saat ada koin Indodax lulus ketat 6/6 Gerbang Anti-Minus.\n\
*Tidak pernah meminta OTP, PIN, atau data Indodax Anda.*";

        send_callmebot_whatsapp(&phone, &apikey, test_msg).await?;
        return Ok(AlertCheckResult {
            sent: true,
            sent_count: 1,
            alerted_pairs: vec!["TEST".to_string()],
            skipped_cooldown: 0,
            market_regime: "Test Mode".to_string(),
            message: "Pesan uji berhasil dikirim ke WhatsApp Anda!".to_string(),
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
            let cooldown_key = hash_key(&format!("{}:{}", phone_hash, coin.pair));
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
        "[IndodaxPulse - SARAN BUY 6/6]\nPasar: {} ({}% Hijau)",
        regime, forecast.market_health.indodax_green_pct
    ));

    let mut alerted_pairs: Vec<String> = Vec::new();
    for coin in &fresh_buys {
        alerted_pairs.push(coin.symbol.clone());
        lines.push(format!(
            "\nKoin: {} (Skor {}/100)\nHorizon: {}\nLive: {}\nAntre Limit: {}\nTP 1: {} (+{:.1}%)\nTP 2: {} (+{:.1}%)\nSL Wajib: {} (-{:.1}%)\nBacktest 10H: {}/{} ({}%)",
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
    lines.push("\n*Wajib Limit Order, maks 50% modal/posisi & disiplin SL!*".to_string());

    let message_body = lines.join("\n");
    send_callmebot_whatsapp(&phone, &apikey, &message_body).await?;

    if let Ok(mut guard) = ALERT_COOLDOWN
        .get_or_init(|| Mutex::new(HashMap::new()))
        .lock()
    {
        if guard.len() > 512 {
            guard.clear();
        }
        for coin in &fresh_buys {
            let cooldown_key = hash_key(&format!("{}:{}", phone_hash, coin.pair));
            guard.insert(cooldown_key, now);
        }
    }

    Ok(AlertCheckResult {
        sent: true,
        sent_count: alerted_pairs.len(),
        alerted_pairs,
        skipped_cooldown,
        market_regime: regime,
        message: "Notifikasi Buy 6/6 berhasil dikirim ke WhatsApp Anda.".to_string(),
        checked_at: now,
    })
}

/// Mode 24 Jam Pemilik Situs (membaca nomor & API key dari Vercel Server Environment Variables).
pub async fn run_owner_env_alert_check(is_test: bool) -> Result<AlertCheckResult, ClientError> {
    let raw_phone = std::env::var("CALLMEBOT_PHONE")
        .map_err(|_| ClientError("Konfigurasi server CALLMEBOT_PHONE belum diatur".to_string()))?;
    let raw_apikey = std::env::var("CALLMEBOT_APIKEY")
        .map_err(|_| ClientError("Konfigurasi server CALLMEBOT_APIKEY belum diatur".to_string()))?;

    dispatch_whatsapp_alert(&raw_phone, &raw_apikey, is_test).await
}
