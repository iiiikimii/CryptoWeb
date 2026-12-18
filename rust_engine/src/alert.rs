//! Modul Pengingat Buy WhatsApp via CallMeBot yang Dikeraskan Keamanannya (100% Server-Side).
//!
//! Arsitektur Keamanan Anti-Hacker:
//! 1. Nomor WhatsApp (`CALLMEBOT_PHONE`), API Key (`CALLMEBOT_APIKEY`), dan token rahasia
//!    (`ALERT_CRON_SECRET`) HANYA dibaca dari Vercel Server Environment Variables —
//!    TIDAK PERNAH ditulis di GitHub, TIDAK PERNAH dikirim ke browser/React, & TIDAK bocor di respon error.
//! 2. Verifikasi token menggunakan perbandingan constant-time (`constant_time_eq`) untuk mencegah timing attack.
//! 3. Validasi ketat digit nomor WA (`8..=16` angka) & API key alfanumerik (`4..=32`) serta URL tujuan
//!    di-hardcode eksklusif ke `https://api.callmebot.com/whatsapp.php` (anti-SSRF).
//! 4. Cooldown anti-spam 30 menit per koin dan HANYA mengirim sinyal yang benar-benar lolos 6/6 Gerbang Anti-Minus.

use crate::forecast::build_forecast_response;
use crate::indodax_client::{ClientError, IndodaxClient};
use reqwest::Client;
use serde::Serialize;
use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

static ALERT_HTTP: OnceLock<Client> = OnceLock::new();
/// Cooldown 30 menit (1.800 detik) per pair agar tidak mengirim pesan berulang untuk koin yang sama.
static ALERT_COOLDOWN: OnceLock<Mutex<HashMap<String, i64>>> = OnceLock::new();

const ALERT_COOLDOWN_SECS: i64 = 1800;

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

/// Validasi format nomor WhatsApp (hanya digit internasional tanpa `+`, misal `6281234567890`).
fn sanitize_phone(raw: &str) -> Option<String> {
    let digits: String = raw.chars().filter(|c| c.is_ascii_digit()).collect();
    if (8..=16).contains(&digits.len()) {
        Some(digits)
    } else {
        None
    }
}

/// Validasi ketat API key CallMeBot (hanya alfanumerik aman).
fn sanitize_apikey(raw: &str) -> Option<String> {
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

    let url = format!(
        "https://api.callmebot.com/whatsapp.php?phone={}&text={}&apikey={}",
        phone,
        percent_encode(text),
        apikey
    );

    client
        .get(&url)
        .send()
        .await
        .map_err(|_| ClientError("Gagal menghubungi gateway notifikasi".to_string()))?
        .error_for_status()
        .map_err(|_| ClientError("Gateway notifikasi menolak permintaan".to_string()))?;

    Ok(())
}

/// Memeriksa sinyal Buy 6/6 Gerbang Indodax dan mengirim notifikasi WhatsApp secara aman
/// bila ada koin yang benar-benar lolos seluruh 6 gerbang anti-minus (atau pesan uji saat `is_test == true`).
pub async fn run_whatsapp_alert_check(is_test: bool) -> Result<AlertCheckResult, ClientError> {
    let raw_phone = std::env::var("CALLMEBOT_PHONE")
        .map_err(|_| ClientError("Konfigurasi server CALLMEBOT_PHONE belum diatur".to_string()))?;
    let raw_apikey = std::env::var("CALLMEBOT_APIKEY")
        .map_err(|_| ClientError("Konfigurasi server CALLMEBOT_APIKEY belum diatur".to_string()))?;

    let phone = sanitize_phone(&raw_phone)
        .ok_or_else(|| ClientError("Format CALLMEBOT_PHONE tidak valid".to_string()))?;
    let apikey = sanitize_apikey(&raw_apikey)
        .ok_or_else(|| ClientError("Format CALLMEBOT_APIKEY tidak valid".to_string()))?;

    let now = IndodaxClient::now_unix_secs();

    if is_test {
        let test_msg = "[IndodaxPulse - UJI KONEKSI BERHASIL]\n\
Notifikasi WhatsApp Anda aktif dan terhubung aman lewat server Vercel.\n\
Anda HANYA akan menerima pesan saat ada koin Indodax yang lulus ketat 6/6 Gerbang Anti-Minus.\n\
*Tidak pernah membagikan data pribadi/saldo.*";
        send_callmebot_whatsapp(&phone, &apikey, test_msg).await?;
        return Ok(AlertCheckResult {
            sent: true,
            sent_count: 1,
            alerted_pairs: vec!["TEST".to_string()],
            skipped_cooldown: 0,
            market_regime: "Test Mode".to_string(),
            message: "Pesan uji berhasil dikirim ke WhatsApp terdaftar.".to_string(),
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
            if let Some(&last_sent) = guard.get(&coin.pair) {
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

    // Batasi maksimal 2 koin terbaik dalam 1 pesan WA agar ringkas & cepat dibaca di HP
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
        if guard.len() > 64 {
            guard.clear();
        }
        for coin in &fresh_buys {
            guard.insert(coin.pair.clone(), now);
        }
    }

    Ok(AlertCheckResult {
        sent: true,
        sent_count: alerted_pairs.len(),
        alerted_pairs,
        skipped_cooldown,
        market_regime: regime,
        message: "Notifikasi Buy 6/6 berhasil dikirim ke WhatsApp.".to_string(),
        checked_at: now,
    })
}
