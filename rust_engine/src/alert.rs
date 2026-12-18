//! Modul Pengingat Buy & Sesi Pasar Dunia Instan via Telegram Bot Resmi (< 1 Detik, Gratis, Tanpa Nomor HP).
//!
//! Fitur Utama Realtime & Selalu On:
//! 1. **Notifikasi Sesi Pasar Dunia OPEN + Koin Penguat Buy Live Indodax:**
//!    - Memantau jadwal resmi WIB: Sesi Asia (07:00–15:00), Sesi Eropa/London (14:00–22:00),
//!      Sesi Amerika/Wall Street (20:30–03:00), & Jam Emas Overlap London–NY (20:30–22:00 WIB).
//!    - Setiap kali sesi baru OPEN (dan saat tombol Cek Pasar Open / Pesan Uji dipicu), bot mengirim
//!      daftar pasar yang sedang OPEN beserta Top 3 koin penguat Buy live dari sesi tersebut
//!      (disaring ketat dari data resmi Indodax: wajib hijau sehat, volume >= Rp 1M, spread tipis,
//!      dan menolak koin merah/jebakan volume!).
//! 2. **Notifikasi Sinyal Buy Ketat 6/6 Gerbang Anti-Minus:**
//!    - Selalu melampirkan status Sesi Pasar yang sedang OPEN + koin penguatnya.
//! 3. **Keamanan Zero-Database Multi-Pengguna + Mode Owner 24 Jam:**
//!    - Tidak pernah menyimpan Chat ID / Bot Token di database maupun RAM plaintext (rate-limit hash FNV-1a).
//!    - Teks pesan 100% dibangkitkan server dari data resmi Indodax (anti-phishing / anti-spam).

use crate::forecast::build_forecast_response;
use crate::indodax_client::{ClientError, IndodaxClient};
use crate::models::{parse_value_to_f64, IndodaxSummariesRaw};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

static ALERT_HTTP: OnceLock<Client> = OnceLock::new();
/// Cooldown anti-spam sinyal Buy 6/6 berbasis HASH SATU-ARAH — maks 1 pesan/30 menit per (user, koin).
static ALERT_COOLDOWN: OnceLock<Mutex<HashMap<u64, i64>>> = OnceLock::new();
/// Cooldown anti-spam notifikasi Sesi Pasar Baru Open — maks 1 pesan per (user, hari WIB, sesi).
static SESSION_OPEN_COOLDOWN: OnceLock<Mutex<HashMap<u64, i64>>> = OnceLock::new();
/// Rate-limit tombol Tes / Cek Pasar berbasis HASH SATU-ARAH — maks 1 klik/15 detik per pengguna.
static TEST_RATE_LIMIT: OnceLock<Mutex<HashMap<u64, i64>>> = OnceLock::new();

const ALERT_COOLDOWN_SECS: i64 = 1800; // 30 menit
const SESSION_COOLDOWN_SECS: i64 = 7200; // 2 jam (anti duplikat saat jendela buka sesi)
const TEST_COOLDOWN_SECS: i64 = 15; // 15 detik

struct GlobalSessionDef {
    id: &'static str,
    name: &'static str,
    region: &'static str,
    hours_label: &'static str,
    start_min_wib: u32,
    end_min_wib: u32, // boleh > 1440 bila melewati tengah malam (03:00 WIB = 1620)
    impact_note: &'static str,
    focus_pairs: &'static [&'static str],
}

const GLOBAL_SESSIONS: &[GlobalSessionDef] = &[
    GlobalSessionDef {
        id: "asia",
        name: "Sesi Asia",
        region: "Tokyo · Singapura · Jakarta",
        hours_label: "07:00–15:00 WIB",
        start_min_wib: 7 * 60,
        end_min_wib: 15 * 60,
        impact_note: "Akumulasi awal & arus likuiditas trader Asia",
        focus_pairs: &[
            "btcidr", "ethidr", "xrpidr", "bnbidr", "solidr", "trxidr", "tonidr", "suiidr",
            "dogeidr", "adaidr",
        ],
    },
    GlobalSessionDef {
        id: "london",
        name: "Sesi Eropa (London)",
        region: "London · Frankfurt",
        hours_label: "14:00–22:00 WIB",
        start_min_wib: 14 * 60,
        end_min_wib: 22 * 60,
        impact_note: "Lonjakan volume institusi Eropa & breakout tren",
        focus_pairs: &[
            "btcidr", "ethidr", "solidr", "xrpidr", "linkidr", "adaidr", "avaxidr", "arbidr",
            "bnbidr", "suiidr",
        ],
    },
    GlobalSessionDef {
        id: "ny",
        name: "Sesi Amerika (Wall Street)",
        region: "New York · Arus ETF BTC/ETH",
        hours_label: "20:30–03:00 WIB",
        start_min_wib: 20 * 60 + 30,
        end_min_wib: 27 * 60,
        impact_note: "Volatilitas tertinggi dari dana ETF & pasar AS",
        focus_pairs: &[
            "btcidr", "ethidr", "solidr", "xrpidr", "dogeidr", "avaxidr", "linkidr", "suiidr",
            "hbaridr", "ltcidr",
        ],
    },
    GlobalSessionDef {
        id: "overlap",
        name: "Jam Emas Overlap",
        region: "London + New York Bersamaan",
        hours_label: "20:30–22:00 WIB",
        start_min_wib: 20 * 60 + 30,
        end_min_wib: 22 * 60,
        impact_note: "Likuiditas puncak harian & spread paling tipis untuk scalping",
        focus_pairs: &[
            "btcidr", "ethidr", "solidr", "xrpidr", "dogeidr", "bnbidr", "suiidr", "pepeidr",
        ],
    },
];

struct SessionCoinBooster {
    symbol: String,
    last_price: f64,
    change_24h_pct: f64,
    vol_billion_idr: f64,
    spread_pct: f64,
    score: f64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TelegramAlertRequest {
    #[serde(default)]
    pub chat_id: String,
    /// Opsional: jika dikosongkan, server otomatis menggunakan `TELEGRAM_BOT_TOKEN` resmi situs.
    #[serde(default)]
    pub bot_token: String,
    /// Hanya menerima `"status"`, `"test"`, `"signal"`, atau `"session"`. Server menolak teks kustom.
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
    pub open_sessions: Vec<String>,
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

/// Validasi ketat Telegram Bot Token format `@BotFather` (`<angka>:<alfanumerik_->`) untuk mencegah SSRF.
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

/// Mengonversi Unix timestamp UTC ke komponen waktu WIB (UTC+7): `(wib_day, hour, minute, minutes_of_day)`.
fn wib_clock_from_unix(unix_secs: i64) -> (i64, u32, u32, u32) {
    let wib_secs = unix_secs + 7 * 3600;
    let wib_day = wib_secs.div_euclid(86_400);
    let sec_of_day = wib_secs.rem_euclid(86_400);
    let hour = (sec_of_day / 3600) as u32;
    let minute = ((sec_of_day % 3600) / 60) as u32;
    (wib_day, hour, minute, hour * 60 + minute)
}

fn is_session_open_wib(s: &GlobalSessionDef, minutes_of_day: u32) -> bool {
    if s.end_min_wib <= 1440 {
        minutes_of_day >= s.start_min_wib && minutes_of_day < s.end_min_wib
    } else {
        let wrapped_end = s.end_min_wib - 1440;
        minutes_of_day >= s.start_min_wib || minutes_of_day < wrapped_end
    }
}

/// Mengecek apakah sesi baru saja OPEN dalam 9 menit terakhir (sinkron dengan cron 5 menit GitHub Actions).
fn is_session_just_opened(s: &GlobalSessionDef, minutes_of_day: u32) -> bool {
    minutes_of_day >= s.start_min_wib && minutes_of_day <= s.start_min_wib + 9
}

fn active_sessions_wib(minutes_of_day: u32) -> Vec<&'static GlobalSessionDef> {
    GLOBAL_SESSIONS
        .iter()
        .filter(|s| is_session_open_wib(s, minutes_of_day))
        .collect()
}

/// Menyaring Top 3 koin penguat Buy dari sesi pasar yang sedang OPEN berdasarkan data LIVE Indodax.
/// Wajib hijau sehat (+0.2% s/d +12%), volume >= Rp 1 Miliar, spread tipis <= 0.45%, & bukan jebakan dump!
fn compute_session_coin_boosters(
    open_sessions: &[&GlobalSessionDef],
    summaries: &IndodaxSummariesRaw,
) -> Vec<SessionCoinBooster> {
    let mut focus_set: Vec<&'static str> = Vec::new();
    for s in open_sessions {
        for &p in s.focus_pairs {
            if !focus_set.contains(&p) {
                focus_set.push(p);
            }
        }
    }
    if focus_set.is_empty() {
        // Sesi subuh tenang (03:00–07:00 WIB): hanya fokus koin utama paling likuid
        focus_set.extend_from_slice(&["btcidr", "ethidr", "solidr", "xrpidr", "bnbidr"]);
    }

    let mut boosters: Vec<SessionCoinBooster> = Vec::new();
    for pair in focus_set {
        let base = pair.trim_end_matches("idr");
        let ticker_key = format!("{}_idr", base);
        let Some(ticker) = summaries.tickers.get(&ticker_key) else {
            continue;
        };
        if ticker.last <= 0.0 || !ticker.last.is_finite() || ticker.vol_idr < 1_000_000_000.0 {
            continue;
        }
        let p24 = summaries
            .prices_24h
            .get(pair)
            .map(parse_value_to_f64)
            .unwrap_or(0.0);
        if p24 <= 0.0 {
            continue;
        }

        let change_24h_pct = ((ticker.last - p24) / p24) * 100.0;
        // Tolak koin merah (anti pisau jatuh / dump) dan tolak koin pucuk ekstrem (> +12%)
        if !(0.2..=12.0).contains(&change_24h_pct) {
            continue;
        }

        // Tolak koin yang jatuh terlalu dalam dari High 24j (anti jebakan volume jual)
        if ticker.high > 0.0 && ticker.last < ticker.high {
            let drop_from_high = ((ticker.last - ticker.high) / ticker.high) * 100.0;
            if drop_from_high <= -8.0 {
                continue;
            }
        }

        let spread_pct = if ticker.buy > 0.0 && ticker.sell > ticker.buy {
            ((ticker.sell - ticker.buy) / ticker.last) * 100.0
        } else {
            0.0
        };
        if spread_pct > 0.45 {
            continue;
        }

        let vol_billion = ticker.vol_idr / 1_000_000_000.0;
        let score = change_24h_pct * 3.0 + vol_billion.min(80.0) * 0.45 - spread_pct * 10.0;

        boosters.push(SessionCoinBooster {
            symbol: format!("{}/IDR", base.to_ascii_uppercase()),
            last_price: ticker.last,
            change_24h_pct,
            vol_billion_idr: vol_billion,
            spread_pct,
            score,
        });
    }

    boosters.sort_by(|a, b| b.score.total_cmp(&a.score));
    boosters.truncate(3);
    boosters
}

/// Merangkai blok teks Pasar Dunia yang Sedang OPEN + Penguat Buy Live Indodax untuk pesan Telegram.
fn format_open_sessions_block(
    now_unix: i64,
    open_sessions: &[&GlobalSessionDef],
    boosters: &[SessionCoinBooster],
) -> String {
    let (_, wib_h, wib_m, _) = wib_clock_from_unix(now_unix);
    let mut lines: Vec<String> = Vec::new();
    lines.push(format!(
        "PASAR DUNIA OPEN ({:02}:{:02} WIB):",
        wib_h, wib_m
    ));

    if open_sessions.is_empty() {
        lines.push("- Sesi Subuh Tenang (03:00–07:00 WIB) — Pasar saham global tutup, likuiditas crypto tipis (wajib ekstra selektif).".to_string());
    } else {
        for s in open_sessions {
            lines.push(format!(
                "- {} [OPEN] ({} | {})\n  Efek: {}",
                s.name, s.hours_label, s.region, s.impact_note
            ));
        }
    }

    lines.push("\nPENGUAT BUY LIVE DARI PASAR INI (Data Resmi Indodax):".to_string());
    if boosters.is_empty() {
        lines.push(
            "- 0 koin penguat hijau sehat saat ini (pasar sedang merah/konsolidasi — JANGAN FOMO, tunggu koin lulus 6/6 Gerbang!)."
                .to_string(),
        );
    } else {
        for b in boosters {
            lines.push(format!(
                "- {} | {} (+{:.2}%) | Vol Rp {:.1}M | Spread {:.2}%",
                b.symbol,
                format_idr_plain(b.last_price),
                b.change_24h_pct,
                b.vol_billion_idr,
                b.spread_pct
            ));
        }
        lines.push(
            "*Koin penguat = likuiditas & tren hijau sehat di sesi ini; entry paling aman tetap tunggu konfirmasi 6/6 Gerbang + Limit Order.*"
                .to_string(),
        );
    }

    lines.join("\n")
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

/// Mode pengiriman notifikasi Telegram yang diizinkan server (100% tanpa teks kustom pengguna).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TelegramDispatchMode {
    /// Pesan uji koneksi + snapshot live Pasar Dunia OPEN & Penguat Buy saat ini.
    Test,
    /// Snapshot instan Pasar Dunia yang sedang OPEN + Penguat Buy live Indodax (on-demand).
    SessionSnapshot,
    /// Pemantauan realtime otomatis (kirim jika ada Sesi Pasar BARU OPEN dan/atau Koin Buy 6/6 baru).
    RealtimeSignal,
}

/// Inti pengirim pengingat Telegram Bot (< 1 detik) untuk Mode Multi-Pengguna & Mode Pemilik 24 Jam.
pub async fn dispatch_telegram_alert(
    raw_chat_id: &str,
    raw_bot_token_opt: Option<&str>,
    mode: TelegramDispatchMode,
) -> Result<AlertCheckResult, ClientError> {
    let chat_id = sanitize_telegram_chat_id(raw_chat_id).ok_or_else(|| {
        ClientError(
            "Format Chat ID Telegram tidak valid (harus angka 5–20 digit, contoh: 123456789)."
                .to_string(),
        )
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
    let (wib_day, _, _, minutes_of_day) = wib_clock_from_unix(now);
    let open_sessions = active_sessions_wib(minutes_of_day);
    let open_session_names: Vec<String> = open_sessions
        .iter()
        .map(|s| s.name.to_string())
        .collect();

    // Rate-limit 15 detik untuk permintaan on-demand (`Test` / `SessionSnapshot`)
    if matches!(
        mode,
        TelegramDispatchMode::Test | TelegramDispatchMode::SessionSnapshot
    ) {
        if let Ok(mut guard) = TEST_RATE_LIMIT
            .get_or_init(|| Mutex::new(HashMap::new()))
            .lock()
        {
            if let Some(&last_ts) = guard.get(&chat_hash) {
                let elapsed = now - last_ts;
                if elapsed < TEST_COOLDOWN_SECS {
                    return Err(ClientError(format!(
                        "Tunggu {} detik lagi sebelum mengirim permintaan berikutnya (anti-spam).",
                        TEST_COOLDOWN_SECS - elapsed
                    )));
                }
            }
            if guard.len() > 256 {
                guard.clear();
            }
            guard.insert(chat_hash, now);
        }

        let indodax_client = IndodaxClient::new()?;
        let summaries = indodax_client.fetch_summaries().await.unwrap_or_default();
        let boosters = compute_session_coin_boosters(&open_sessions, &summaries);
        let session_block = format_open_sessions_block(now, &open_sessions, &boosters);

        let msg = if mode == TelegramDispatchMode::Test {
            format!(
                "IndodaxPulse — TELEGRAM BOT REALTIME AKTIF (< 1 Detik)\n\
                ====================================\n\
                Telegram Anda terhubung aman (tanpa nomor HP & Zero-Database).\n\
                Bot selalu ON memantau:\n\
                1) Pembukaan Sesi Pasar Dunia (Asia 07:00 · Eropa 14:00 · AS/Overlap 20:30 WIB)\n\
                2) Sinyal Buy Ketat 6/6 Gerbang Anti-Minus Indodax\n\n\
                {}\n\n\
                *Tidak pernah meminta OTP, PIN, atau akses akun Indodax Anda.*",
                session_block
            )
        } else {
            format!(
                "IndodaxPulse — STATUS PASAR OPEN & PENGUAT BUY LIVE\n\
                ====================================\n\
                {}",
                session_block
            )
        };

        send_telegram_message(&bot_token, &chat_id, &msg).await?;
        let alerted_pairs = if mode == TelegramDispatchMode::Test {
            vec!["TEST".to_string()]
        } else {
            boosters.iter().map(|b| b.symbol.clone()).collect()
        };
        return Ok(AlertCheckResult {
            sent: true,
            sent_count: 1,
            alerted_pairs,
            open_sessions: open_session_names,
            skipped_cooldown: 0,
            market_regime: if mode == TelegramDispatchMode::Test {
                "Test + Live Session".to_string()
            } else {
                "Live Session Snapshot".to_string()
            },
            message: if mode == TelegramDispatchMode::Test {
                "Pesan uji & info Pasar Open live berhasil dikirim ke Telegram Anda!".to_string()
            } else {
                "Info Pasar Dunia OPEN & koin penguat Buy berhasil dikirim ke Telegram Anda!"
                    .to_string()
            },
            checked_at: now,
        });
    }

    // Mode RealtimeSignal: jalankan analisis proyeksi 6/6 + summaries live Indodax secara paralel
    let indodax_client = IndodaxClient::new()?;
    let (forecast_res, summaries_res) =
        tokio::join!(build_forecast_response(), indodax_client.fetch_summaries());

    let forecast = forecast_res?;
    let summaries = summaries_res.unwrap_or_default();
    let regime = forecast.market_health.regime_label.clone();
    let boosters = compute_session_coin_boosters(&open_sessions, &summaries);

    // 1. Cek apakah ada Sesi Pasar Dunia yang BARU SAJA OPEN (07:00, 14:00, 20:30 WIB)
    let mut newly_opened_sessions: Vec<&GlobalSessionDef> = Vec::new();
    if let Ok(guard) = SESSION_OPEN_COOLDOWN
        .get_or_init(|| Mutex::new(HashMap::new()))
        .lock()
    {
        for s in &open_sessions {
            if !is_session_just_opened(s, minutes_of_day) {
                continue;
            }
            let sess_key = hash_key(&format!("{}:{}:{}", chat_hash, wib_day, s.id));
            if let Some(&last_ts) = guard.get(&sess_key) {
                if now - last_ts < SESSION_COOLDOWN_SECS {
                    continue;
                }
            }
            newly_opened_sessions.push(*s);
        }
    }

    // 2. Cek apakah ada koin baru yang lulus ketat 6/6 Gerbang Anti-Minus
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

    if fresh_buys.is_empty() && newly_opened_sessions.is_empty() {
        let msg = if forecast.actionable_buys.is_empty() {
            "0 koin lulus 6/6 Gerbang & belum ada pergantian sesi pasar baru — tidak ada spam dikirim."
                .to_string()
        } else {
            "Koin lulus 6/6 masih dalam masa cooldown anti-spam 30 menit.".to_string()
        };
        return Ok(AlertCheckResult {
            sent: false,
            sent_count: 0,
            alerted_pairs: Vec::new(),
            open_sessions: open_session_names,
            skipped_cooldown,
            market_regime: regime,
            message: msg,
            checked_at: now,
        });
    }

    // Susun pesan gabungan rapi (anti double-spam jika Sesi Open & Sinyal Buy muncul bersamaan)
    let mut lines: Vec<String> = Vec::new();
    let mut alerted_pairs: Vec<String> = Vec::new();

    if !newly_opened_sessions.is_empty() && !fresh_buys.is_empty() {
        lines.push(format!(
            "IndodaxPulse — PASAR OPEN + SARAN BUY 6/6\nKondisi Indodax: {} ({}% Hijau)",
            regime, forecast.market_health.indodax_green_pct
        ));
    } else if !newly_opened_sessions.is_empty() {
        let opened_names: Vec<&str> = newly_opened_sessions.iter().map(|s| s.name).collect();
        lines.push(format!(
            "IndodaxPulse — ALARM PASAR OPEN: {}\nKondisi Indodax: {} ({}% Hijau)",
            opened_names.join(" + "),
            regime,
            forecast.market_health.indodax_green_pct
        ));
    } else {
        lines.push(format!(
            "IndodaxPulse — SARAN BUY 6/6 GERBANG\nKondisi Indodax: {} ({}% Hijau)",
            regime, forecast.market_health.indodax_green_pct
        ));
    }

    // Lampirkan blok Sesi Pasar yang sedang OPEN + Koin Penguat Buy Live
    lines.push(String::new());
    lines.push(format_open_sessions_block(now, &open_sessions, &boosters));

    // Lampirkan detail koin lulus ketat 6/6 Gerbang (jika ada)
    if !fresh_buys.is_empty() {
        fresh_buys.truncate(2);
        lines.push("\n=== SINYAL BUY KETAT 6/6 GERBANG ===".to_string());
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
    } else {
        for s in &newly_opened_sessions {
            alerted_pairs.push(format!("OPEN:{}", s.id.to_ascii_uppercase()));
        }
    }

    let message_body = lines.join("\n");
    send_telegram_message(&bot_token, &chat_id, &message_body).await?;

    // Catat cooldown berbasis HASH SATU-ARAH (zero plaintext Chat ID)
    if !fresh_buys.is_empty() {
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
    }

    if !newly_opened_sessions.is_empty() {
        if let Ok(mut guard) = SESSION_OPEN_COOLDOWN
            .get_or_init(|| Mutex::new(HashMap::new()))
            .lock()
        {
            if guard.len() > 512 {
                guard.clear();
            }
            for s in &newly_opened_sessions {
                let sess_key = hash_key(&format!("{}:{}:{}", chat_hash, wib_day, s.id));
                guard.insert(sess_key, now);
            }
        }
    }

    Ok(AlertCheckResult {
        sent: true,
        sent_count: alerted_pairs.len().max(1),
        alerted_pairs,
        open_sessions: open_session_names,
        skipped_cooldown,
        market_regime: regime,
        message: "Notifikasi realtime Telegram (Pasar Open / Buy 6/6) berhasil dikirim!".to_string(),
        checked_at: now,
    })
}

/// Mode 24 Jam Pemilik Situs (membaca `TELEGRAM_BOT_TOKEN` & `TELEGRAM_CHAT_ID` dari Vercel Env Vars).
pub async fn run_owner_env_alert_check(
    mode: TelegramDispatchMode,
) -> Result<AlertCheckResult, ClientError> {
    let raw_token = std::env::var("TELEGRAM_BOT_TOKEN").map_err(|_| {
        ClientError("Konfigurasi server TELEGRAM_BOT_TOKEN belum diatur di Vercel.".to_string())
    })?;
    let raw_chat_id = std::env::var("TELEGRAM_CHAT_ID").map_err(|_| {
        ClientError("Konfigurasi server TELEGRAM_CHAT_ID belum diatur di Vercel.".to_string())
    })?;

    dispatch_telegram_alert(&raw_chat_id, Some(&raw_token), mode).await
}
