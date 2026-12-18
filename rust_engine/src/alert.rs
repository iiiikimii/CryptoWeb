//! Modul Pengingat Buy & Sesi Pasar Dunia 100% OTOMATIS via Telegram Bot Resmi (< 1 Detik, Gratis, Tanpa Nomor HP).
//!
//! Fitur Utama Realtime & Selalu On (Otomatis Penuh):
//! 1. **Otomatis Sinkron dengan SEMUA Saran Buy di Website:**
//!    - Memantau sekaligus:
//!      (a) **Saran Buy Prioritas (Lulus Ketat 6/6 Gerbang Multi-TF)** dari `forecast`, DAN
//!      (b) **Saran Buy Hari Ini di Web (Skor ≥ 70, Anti Pisau Jatuh)** dari `screener.daily_picks`.
//!    - Begitu muncul koin baru di website, pesan HTML rapi langsung terkirim otomatis ke Telegram (< 1 detik)!
//! 2. **Otomatis Kirim Saat Pasar Dunia Baru OPEN (WIB):**
//!    - Sesi Asia (`07:00 WIB`), Sesi Eropa/London (`14:00 WIB`), & Sesi Amerika/Wall Street + Overlap Emas (`20:30 WIB`).
//!    - Jendela buka 15 menit (`0..=14` menit) + deduplikasi hash satu-arah agar tahan keterlambatan cron GitHub Actions.
//!    - Selalu melampirkan **Top 3 Koin Penguat Buy Live Indodax** (disaring ketat: wajib hijau sehat & volume ≥ Rp 1M).
//! 3. **Format Pesan Telegram HTML Menarik & Enak Dibaca:**
//!    - Harga Rupiah dengan pemisah ribuan (`Rp 1.450.250`), struktur pohon rapi (`├`, `└`), teks tebal, & HTML escape aman.
//! 4. **Keamanan Zero-Database Multi-Pengguna + Mode Owner 24 Jam:**
//!    - Tanpa nomor HP, tanpa database, tanpa log plaintext, rate-limit hash FNV-1a, & teks 100% dari server Indodax.

use crate::build_screener_response;
use crate::forecast::build_forecast_response;
use crate::indodax_client::{ClientError, IndodaxClient};
use crate::models::{parse_value_to_f64, DailyBuyPick, IndodaxSummariesRaw};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

static ALERT_HTTP: OnceLock<Client> = OnceLock::new();
/// Cooldown anti-spam sinyal Buy berbasis HASH SATU-ARAH (bukan Chat ID plaintext!).
static ALERT_COOLDOWN: OnceLock<Mutex<HashMap<u64, i64>>> = OnceLock::new();
/// Cooldown anti-spam notifikasi Sesi Pasar Baru Open — maks 1 pesan per (user, hari WIB, sesi).
static SESSION_OPEN_COOLDOWN: OnceLock<Mutex<HashMap<u64, i64>>> = OnceLock::new();
/// Rate-limit permintaan tes/cek on-demand berbasis HASH SATU-ARAH — maks 1 klik/15 detik per pengguna.
static TEST_RATE_LIMIT: OnceLock<Mutex<HashMap<u64, i64>>> = OnceLock::new();

const GATE6_COOLDOWN_SECS: i64 = 1800; // 30 menit per koin Buy 6/6
const DAILY_PICK_COOLDOWN_SECS: i64 = 2700; // 45 menit per koin Saran Buy Hari Ini
const SESSION_COOLDOWN_SECS: i64 = 7200; // 2 jam (anti duplikat saat jendela buka sesi)
const TEST_COOLDOWN_SECS: i64 = 15; // 15 detik
const DASHBOARD_URL: &str = "https://crypto-web-swart.vercel.app";

struct GlobalSessionDef {
    id: &'static str,
    emoji: &'static str,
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
        emoji: "🌏",
        name: "Sesi Asia",
        region: "Tokyo · Singapura · Jakarta",
        hours_label: "07:00–15:00 WIB",
        start_min_wib: 7 * 60,
        end_min_wib: 15 * 60,
        impact_note: "Reset candle harian & arus akumulasi trader Asia",
        focus_pairs: &[
            "btcidr", "ethidr", "xrpidr", "bnbidr", "solidr", "trxidr", "tonidr", "suiidr",
            "dogeidr", "adaidr",
        ],
    },
    GlobalSessionDef {
        id: "london",
        emoji: "🇪🇺",
        name: "Sesi Eropa (London)",
        region: "London · Frankfurt",
        hours_label: "14:00–22:00 WIB",
        start_min_wib: 14 * 60,
        end_min_wib: 22 * 60,
        impact_note: "Lonjakan volume institusi Eropa & breakout tren harian",
        focus_pairs: &[
            "btcidr", "ethidr", "solidr", "xrpidr", "linkidr", "adaidr", "avaxidr", "arbidr",
            "bnbidr", "suiidr",
        ],
    },
    GlobalSessionDef {
        id: "ny",
        emoji: "🇺🇸",
        name: "Sesi Amerika (Wall Street)",
        region: "New York · Arus ETF BTC/ETH",
        hours_label: "20:30–03:00 WIB",
        start_min_wib: 20 * 60 + 30,
        end_min_wib: 27 * 60,
        impact_note: "Volatilitas tertinggi dari dana ETF & pasar saham AS",
        focus_pairs: &[
            "btcidr", "ethidr", "solidr", "xrpidr", "dogeidr", "avaxidr", "linkidr", "suiidr",
            "hbaridr", "ltcidr",
        ],
    },
    GlobalSessionDef {
        id: "overlap",
        emoji: "⚡",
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

/// Escape aman karakter HTML Telegram (`&`, `<`, `>`) agar pesan dinamis 100% aman dari parse error/injeksi.
fn escape_html(input: &str) -> String {
    let mut out = String::with_capacity(input.len() + 8);
    for ch in input.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            _ => out.push(ch),
        }
    }
    out
}

/// Memformat angka integer dengan pemisah ribuan titik ala Indonesia (`1450250` -> `"1.450.250"`).
fn format_thousands_dot(n: u64) -> String {
    let s = n.to_string();
    let len = s.len();
    let mut out = String::with_capacity(len + len / 3);
    for (idx, ch) in s.chars().enumerate() {
        if idx > 0 && (len - idx) % 3 == 0 {
            out.push('.');
        }
        out.push(ch);
    }
    out
}

/// Format harga Rupiah enak dibaca (`Rp 1.450.250`, `Rp 45,50`, atau `Rp 0,045210`).
fn format_idr_pretty(price: f64) -> String {
    if !price.is_finite() || price <= 0.0 {
        return "Rp 0".to_string();
    }
    if price < 1.0 {
        format!("Rp {:.6}", price).replace('.', ",")
    } else if price < 100.0 {
        format!("Rp {:.2}", price).replace('.', ",")
    } else {
        let rounded = price.round().max(0.0) as u64;
        format!("Rp {}", format_thousands_dot(rounded))
    }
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

/// Jendela 15 menit (0–14 menit setelah jam buka WIB) agar tahan keterlambatan cron GitHub Actions.
fn is_session_just_opened(s: &GlobalSessionDef, minutes_of_day: u32) -> bool {
    minutes_of_day >= s.start_min_wib && minutes_of_day <= s.start_min_wib + 14
}

fn active_sessions_wib(minutes_of_day: u32) -> Vec<&'static GlobalSessionDef> {
    GLOBAL_SESSIONS
        .iter()
        .filter(|s| is_session_open_wib(s, minutes_of_day))
        .collect()
}

/// Menyaring Top 3 koin penguat Buy dari sesi pasar yang sedang OPEN berdasarkan data LIVE Indodax.
/// Wajib hijau sehat (+0.2% s/d +12%), volume ≥ Rp 1 Miliar, spread tipis ≤ 0.45%, & bukan jebakan dump!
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
        if !(0.2..=12.0).contains(&change_24h_pct) {
            continue;
        }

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

/// Merangkai blok HTML rapi & enak dibaca untuk Pasar Dunia OPEN + Top 3 Penguat Buy Live Indodax.
fn format_open_sessions_html(
    open_sessions: &[&GlobalSessionDef],
    boosters: &[SessionCoinBooster],
) -> String {
    let mut lines: Vec<String> = Vec::new();
    lines.push("🌐 <b>Pasar Dunia Sedang OPEN:</b>".to_string());

    if open_sessions.is_empty() {
        lines.push(
            "• 🌙 <b>Sesi Subuh Tenang</b> (03:00–07:00 WIB)\n  <i>Pasar saham global tutup, volume crypto tipis — ekstra selektif.</i>"
                .to_string(),
        );
    } else {
        for s in open_sessions {
            lines.push(format!(
                "• {} <b>{}</b> (<code>{}</code>)\n  <i>{} — {}</i>",
                s.emoji,
                escape_html(s.name),
                escape_html(s.hours_label),
                escape_html(s.region),
                escape_html(s.impact_note)
            ));
        }
    }

    lines.push("\n⚡ <b>Penguat Buy Live dari Pasar Ini (Indodax):</b>".to_string());
    if boosters.is_empty() {
        lines.push(
            "• 🛡️ <i>0 koin penguat hijau sehat saat ini (pasar sedang merah/konsolidasi — jangan FOMO, tunggu pantulan!).</i>"
                .to_string(),
        );
    } else {
        for b in boosters {
            lines.push(format!(
                "• 🟢 <b>{}</b> — <code>{}</code> (<b>+{:.2}%</b>)\n  <i>Vol Rp {:.1}M · Spread {:.2}%</i>",
                escape_html(&b.symbol),
                format_idr_pretty(b.last_price),
                b.change_24h_pct,
                b.vol_billion_idr,
                b.spread_pct
            ));
        }
    }

    lines.join("\n")
}

/// Merangkai blok HTML rapi untuk koin Saran Buy Hari Ini yang muncul di website.
fn format_daily_picks_html(picks: &[DailyBuyPick]) -> String {
    let mut lines: Vec<String> = Vec::new();
    lines.push("🎯 <b>SARAN BUY HARI INI DI WEB (Skor ≥ 70)</b>".to_string());
    for pick in picks {
        lines.push(format!(
            "\n🔥 <b>{}</b> — Skor <b>{}/100</b> (<i>{}</i>)\n\
            ├ Harga Live  : <code>{}</code> ({:+.2}%)\n\
            ├ 🎯 Antre Limit : <code>{}</code>\n\
            ├ 💰 Target TP   : <code>{}</code> (<b>+{:.1}%</b> · Net +{:.1}%)\n\
            ├ 🛡️ Stop Loss  : <code>{}</code> (<b>-{:.1}%</b> · R:R 1:{:.2})\n\
            └ 📝 <i>{}</i>",
            escape_html(&pick.symbol),
            pick.score,
            escape_html(&pick.setup_label),
            format_idr_pretty(pick.last_price),
            pick.change_24h_percent,
            format_idr_pretty(pick.entry_price),
            format_idr_pretty(pick.take_profit_price),
            pick.take_profit_pct,
            pick.net_profit_pct,
            format_idr_pretty(pick.stop_loss_price),
            pick.stop_loss_pct,
            pick.risk_reward,
            escape_html(&pick.reason)
        ));
    }
    lines.join("\n")
}

async fn send_telegram_message_html(
    bot_token: &str,
    chat_id: &str,
    html_text: &str,
) -> Result<(), ClientError> {
    let client = ALERT_HTTP
        .get_or_init(|| {
            Client::builder()
                .timeout(Duration::from_secs(6))
                .pool_max_idle_per_host(4)
                .pool_idle_timeout(Duration::from_secs(20))
                .user_agent("IndodaxPulse-TelegramAlert/2.0")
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
            "text": html_text,
            "parse_mode": "HTML",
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
    /// Pesan uji koneksi + snapshot live Pasar Dunia OPEN, Penguat Buy, & Saran Buy aktif saat ini.
    Test,
    /// Snapshot instan Pasar Dunia OPEN + Penguat Buy live Indodax.
    SessionSnapshot,
    /// Pemantauan 100% OTOMATIS (kirim saat Sesi Pasar BARU OPEN, Koin Buy 6/6 baru, atau Saran Buy Web baru).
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
    let (wib_day, wib_h, wib_m, minutes_of_day) = wib_clock_from_unix(now);
    let open_sessions = active_sessions_wib(minutes_of_day);
    let open_session_names: Vec<String> = open_sessions
        .iter()
        .map(|s| s.name.to_string())
        .collect();

    // Mode On-Demand (`Test` / `SessionSnapshot`) dengan rate-limit 15 detik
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
        let (summaries_res, screener_res) =
            tokio::join!(indodax_client.fetch_summaries(), build_screener_response());
        let summaries = summaries_res.unwrap_or_default();
        let boosters = compute_session_coin_boosters(&open_sessions, &summaries);
        let session_html = format_open_sessions_html(&open_sessions, &boosters);

        let mut top_picks: Vec<DailyBuyPick> = screener_res
            .map(|s| s.daily_picks)
            .unwrap_or_default();
        top_picks.truncate(2);

        // Bubble 1: Khusus Status Pasar Dunia OPEN + Penguat Buy Live (TIDAK dicampur kartu Saran Buy)
        let session_bubble = if mode == TelegramDispatchMode::Test {
            format!(
                "✅ <b>INDODAXPULSE — BOT REALTIME AKTIF!</b>\n\
                <i>⏰ {:02}:{:02} WIB · Instan &lt; 1 Detik · 2 Bubble Terpisah</i>\n\
                ━━━━━━━━━━━━━━━━━━\n\n\
                {}\n\n\
                ━━━━━━━━━━━━━━━━━━\n\
                🤖 <i>Pasar Open &amp; Saran Buy selalu dikirim otomatis sebagai <b>bubble terpisah</b>.</i>\n\
                🛡️ <i>Bot tidak pernah meminta OTP, PIN, atau akses akun Indodax Anda.</i>",
                wib_h, wib_m, session_html
            )
        } else {
            format!(
                "📡 <b>PASAR DUNIA OPEN &amp; PENGUAT BUY LIVE</b>\n\
                <i>⏰ {:02}:{:02} WIB · 100% Data Resmi Indodax</i>\n\
                ━━━━━━━━━━━━━━━━━━\n\n\
                {}\n\n\
                ━━━━━━━━━━━━━━━━━━\n\
                🔗 <a href=\"{}\">Buka Dashboard IndodaxPulse</a>",
                wib_h, wib_m, session_html, DASHBOARD_URL
            )
        };

        send_telegram_message_html(&bot_token, &chat_id, &session_bubble).await?;

        // Bubble 2 (terpisah!) bila sedang ada Saran Buy aktif di web saat mode Test
        if mode == TelegramDispatchMode::Test && !top_picks.is_empty() {
            let active_session_tag = if open_session_names.is_empty() {
                "Subuh Tenang".to_string()
            } else {
                open_session_names.join(" + ")
            };
            let buy_preview_bubble = format!(
                "🎯 <b>SARAN BUY AKTIF DI WEB SAAT INI</b>\n\
                <i>⏰ {:02}:{:02} WIB · Sesi Aktif: {}</i>\n\
                ━━━━━━━━━━━━━━━━━━\n\n\
                {}\n\n\
                ━━━━━━━━━━━━━━━━━━\n\
                ⚠️ <i>Wajib <b>Limit Order</b>, maks 50% modal/posisi &amp; disiplin SL!</i>\n\
                🔗 <a href=\"{}\">Buka Chart &amp; Eksekusi Sekarang</a>",
                wib_h,
                wib_m,
                escape_html(&active_session_tag),
                format_daily_picks_html(&top_picks),
                DASHBOARD_URL
            );
            send_telegram_message_html(&bot_token, &chat_id, &buy_preview_bubble).await?;
        }

        let alerted_pairs = if mode == TelegramDispatchMode::Test {
            vec!["TEST".to_string()]
        } else {
            boosters.iter().map(|b| b.symbol.clone()).collect()
        };
        return Ok(AlertCheckResult {
            sent: true,
            sent_count: if mode == TelegramDispatchMode::Test && !top_picks.is_empty() {
                2
            } else {
                1
            },
            alerted_pairs,
            open_sessions: open_session_names,
            skipped_cooldown: 0,
            market_regime: "Live Snapshot".to_string(),
            message: "Telegram aktif! Pasar Open & Saran Buy otomatis dikirim terpisah dalam < 1 detik."
                .to_string(),
            checked_at: now,
        });
    }

    // Mode 100% OTOMATIS (`RealtimeSignal`): pantau 3 pemicu secara paralel!
    let indodax_client = IndodaxClient::new()?;
    let (forecast_res, screener_res, summaries_res) = tokio::join!(
        build_forecast_response(),
        build_screener_response(),
        indodax_client.fetch_summaries()
    );

    let forecast = forecast_res?;
    let summaries = summaries_res.unwrap_or_default();
    let screener_picks = screener_res
        .map(|s| s.daily_picks)
        .unwrap_or_default();
    let regime = forecast.market_health.regime_label.clone();
    let boosters = compute_session_coin_boosters(&open_sessions, &summaries);

    // 1. Cek Sesi Pasar Dunia yang BARU SAJA OPEN (07:00, 14:00, 20:30 WIB — jendela 15 menit)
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

    // 2. Cek koin baru lulus ketat 6/6 Gerbang Multi-TF (`forecast.actionable_buys`)
    let mut fresh_buys = Vec::new();
    let mut skipped_cooldown = 0usize;
    if let Ok(guard) = ALERT_COOLDOWN
        .get_or_init(|| Mutex::new(HashMap::new()))
        .lock()
    {
        for coin in &forecast.actionable_buys {
            let cooldown_key = hash_key(&format!("{}:g6:{}", chat_hash, coin.pair));
            if let Some(&last_sent) = guard.get(&cooldown_key) {
                if now - last_sent < GATE6_COOLDOWN_SECS {
                    skipped_cooldown += 1;
                    continue;
                }
            }
            fresh_buys.push(coin.clone());
        }
    }

    // 3. Cek koin baru di "Saran Buy Hari Ini" di website (`screener.daily_picks`)
    let mut fresh_daily_picks: Vec<DailyBuyPick> = Vec::new();
    if let Ok(guard) = ALERT_COOLDOWN
        .get_or_init(|| Mutex::new(HashMap::new()))
        .lock()
    {
        for pick in &screener_picks {
            // Hindari duplikat bila koin yang sama sudah masuk daftar 6/6 Gerbang
            if fresh_buys.iter().any(|c| c.pair == pick.pair) {
                continue;
            }
            let cooldown_key = hash_key(&format!("{}:pick:{}", chat_hash, pick.pair));
            if let Some(&last_sent) = guard.get(&cooldown_key) {
                if now - last_sent < DAILY_PICK_COOLDOWN_SECS {
                    skipped_cooldown += 1;
                    continue;
                }
            }
            fresh_daily_picks.push(pick.clone());
        }
    }

    if fresh_buys.is_empty() && fresh_daily_picks.is_empty() && newly_opened_sessions.is_empty() {
        return Ok(AlertCheckResult {
            sent: false,
            sent_count: 0,
            alerted_pairs: Vec::new(),
            open_sessions: open_session_names,
            skipped_cooldown,
            market_regime: regime,
            message: "Belum ada sinyal Buy baru atau pergantian jam buka sesi pasar — standby otomatis."
                .to_string(),
            checked_at: now,
        });
    }

    // Kirim sebagai 2 BUBBLE TERPISAH agar rapi, fokus, & tidak tercampur!
    fresh_buys.truncate(2);
    fresh_daily_picks.truncate(2);

    let mut alerted_pairs: Vec<String> = Vec::new();
    let mut bubbles_sent: usize = 0;

    // BUBBLE 1: Khusus ALARM PASAR DUNIA OPEN + Top 3 Penguat Buy Live dari Pasar Ini
    if !newly_opened_sessions.is_empty() {
        let primary = newly_opened_sessions[0];
        let joined: Vec<&str> = newly_opened_sessions.iter().map(|s| s.name).collect();
        let session_bubble = format!(
            "{} <b>{} RESMI OPEN!</b>\n\
            <i>⏰ {:02}:{:02} WIB · Sentimen Indodax: {} ({}% Hijau)</i>\n\
            ━━━━━━━━━━━━━━━━━━\n\n\
            {}\n\n\
            ━━━━━━━━━━━━━━━━━━\n\
            💡 <i>Sesi baru dibuka — pantau arus likuiditas &amp; tunggu sinyal Buy otomatis di bubble terpisah.</i>\n\
            🔗 <a href=\"{}\">Buka Dashboard IndodaxPulse</a>",
            primary.emoji,
            escape_html(&joined.join(" + ").to_ascii_uppercase()),
            wib_h,
            wib_m,
            escape_html(&regime),
            forecast.market_health.indodax_green_pct,
            format_open_sessions_html(&open_sessions, &boosters),
            DASHBOARD_URL
        );

        send_telegram_message_html(&bot_token, &chat_id, &session_bubble).await?;
        bubbles_sent += 1;

        for s in &newly_opened_sessions {
            alerted_pairs.push(format!("OPEN:{}", s.id.to_ascii_uppercase()));
        }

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

    // BUBBLE 2: Khusus SARAN BUY REALTIME (Fokus Entry Limit, TP, SL — Tanpa Blok Panjang Sesi Pasar!)
    if !fresh_buys.is_empty() || !fresh_daily_picks.is_empty() {
        let active_session_tag = if open_session_names.is_empty() {
            "Subuh Tenang".to_string()
        } else {
            open_session_names.join(" + ")
        };

        let buy_header = if !fresh_buys.is_empty() {
            "🚀 <b>SINYAL BUY REALTIME — PRIORITAS 6/6</b>"
        } else {
            "🎯 <b>SARAN BUY REALTIME — INDODAX</b>"
        };

        let mut buy_sections: Vec<String> = Vec::new();
        buy_sections.push(format!(
            "{}\n<i>⏰ {:02}:{:02} WIB · Sesi Aktif: {} · {}% Hijau</i>\n━━━━━━━━━━━━━━━━━━",
            buy_header,
            wib_h,
            wib_m,
            escape_html(&active_session_tag),
            forecast.market_health.indodax_green_pct
        ));

        if !fresh_buys.is_empty() {
            let mut g6_lines: Vec<String> = Vec::new();
            g6_lines.push("💎 <b>LULUS KETAT 6/6 GERBANG ANTI-MINUS</b>".to_string());
            for coin in &fresh_buys {
                alerted_pairs.push(coin.symbol.clone());
                g6_lines.push(format!(
                    "\n🚀 <b>{}</b> — Skor <b>{}/100</b> (<i>{}</i>)\n\
                    ├ Harga Live   : <code>{}</code>\n\
                    ├ 🎯 Antre Limit : <code>{}</code>\n\
                    ├ 💰 Target TP 1 : <code>{}</code> (<b>+{:.1}%</b>)\n\
                    ├ 🏁 Target TP 2 : <code>{}</code> (<b>+{:.1}%</b>)\n\
                    ├ 🛡️ Stop Loss  : <code>{}</code> (<b>-{:.1}%</b>)\n\
                    └ 📊 Backtest 10H: <b>{}/{} Win ({}%)</b>",
                    escape_html(&coin.symbol),
                    coin.confidence_score,
                    escape_html(&coin.eta_label),
                    format_idr_pretty(coin.last_price),
                    format_idr_pretty(coin.limit_entry_price),
                    format_idr_pretty(coin.tp1_price),
                    coin.tp1_pct,
                    format_idr_pretty(coin.tp2_price),
                    coin.tp2_pct,
                    format_idr_pretty(coin.sl_price),
                    coin.sl_pct,
                    coin.backtest_wins,
                    coin.backtest_trades,
                    coin.backtest_win_rate
                ));
            }
            buy_sections.push(g6_lines.join("\n"));
        }

        if !fresh_daily_picks.is_empty() {
            for pick in &fresh_daily_picks {
                alerted_pairs.push(pick.symbol.clone());
            }
            buy_sections.push(format_daily_picks_html(&fresh_daily_picks));
        }

        buy_sections.push(format!(
            "━━━━━━━━━━━━━━━━━━\n\
            ⚠️ <i>Wajib pakai <b>Limit Order</b>, maks 50% modal/posisi &amp; disiplin pasang SL!</i>\n\
            🔗 <a href=\"{}\">Buka Chart &amp; Eksekusi di IndodaxPulse</a>",
            DASHBOARD_URL
        ));

        let buy_bubble = buy_sections.join("\n\n");
        send_telegram_message_html(&bot_token, &chat_id, &buy_bubble).await?;
        bubbles_sent += 1;

        if let Ok(mut guard) = ALERT_COOLDOWN
            .get_or_init(|| Mutex::new(HashMap::new()))
            .lock()
        {
            if guard.len() > 512 {
                guard.clear();
            }
            for coin in &fresh_buys {
                let k = hash_key(&format!("{}:g6:{}", chat_hash, coin.pair));
                guard.insert(k, now);
            }
            for pick in &fresh_daily_picks {
                let k = hash_key(&format!("{}:pick:{}", chat_hash, pick.pair));
                guard.insert(k, now);
            }
        }
    }

    Ok(AlertCheckResult {
        sent: bubbles_sent > 0,
        sent_count: bubbles_sent,
        alerted_pairs,
        open_sessions: open_session_names,
        skipped_cooldown,
        market_regime: regime,
        message: if bubbles_sent >= 2 {
            "2 bubble terpisah (Pasar Open & Saran Buy Realtime) berhasil dikirim ke Telegram!"
                .to_string()
        } else {
            "Notifikasi realtime Telegram berhasil dikirim!".to_string()
        },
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
