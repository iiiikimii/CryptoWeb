//! Modul Pengingat Buy & Sesi Pasar Dunia 100% OTOMATIS via Telegram Bot Resmi (< 1 Detik, Gratis, Tanpa Nomor HP).
//!
//! Prinsip **1 Sumber Kebenaran Tunggal (Single Source of Truth)**:
//! - Bot Telegram HANYA mengirim Bubble **Saran Buy Realtime** jika koin tersebut benar-benar lulus ketat
//!   **6/6 Gerbang Anti-Minus (`forecast.actionable_buys`)** — 100% identik dengan Radar Saran Buy Resmi di Website!
//! - Jika di website tertulis `0 Koin Saran Buy Resmi`, maka Telegram TIDAK AKAN pernah mengirim Saran Buy palsu.
//! - **2 Bubble Terpisah (Tidak Pernah Digabung):**
//!   1. **Bubble Pasar Dunia OPEN:** Otomatis terkirim tepat saat jam buka pasar (`07:00` Asia · `14:00` Eropa/London ·
//!      `20:30` Wall Street/Overlap WIB) lengkap dengan Top 3 Penguat Buy Live Indodax.
//!   2. **Bubble Saran Buy Realtime (6/6 Gerbang):** Otomatis terkirim seketika saat ada koin lulus 6/6 Gerbang di website.
//! - **Keamanan Zero-Database:** Tanpa nomor HP, tanpa database, tanpa log plaintext, rate-limit hash FNV-1a, & HTML escape aman.

use crate::forecast::build_forecast_response;
use crate::gainers::{build_top_gainers_response, TopGainerCandidate, WhaleSellAlert};
use crate::indodax_client::{ClientError, IndodaxClient};
use crate::models::{parse_value_to_f64, ForecastCoin, IndodaxSummariesRaw};
use crate::news::compute_indodax_green_pct;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

static ALERT_HTTP: OnceLock<Client> = OnceLock::new();
/// Cooldown anti-spam sinyal Buy 6/6 berbasis HASH SATU-ARAH (bukan Chat ID plaintext!).
static ALERT_COOLDOWN: OnceLock<Mutex<HashMap<u64, i64>>> = OnceLock::new();
/// Cooldown anti-spam notifikasi Sesi Pasar Baru Open — maks 1 pesan per (user, hari WIB, sesi).
static SESSION_OPEN_COOLDOWN: OnceLock<Mutex<HashMap<u64, i64>>> = OnceLock::new();
/// Cooldown anti-spam notifikasi Sesi Pasar Baru Tutup — maks 1 pesan per (user, hari WIB, sesi).
static SESSION_CLOSE_COOLDOWN: OnceLock<Mutex<HashMap<u64, i64>>> = OnceLock::new();
/// Rate-limit permintaan tes/cek on-demand berbasis HASH SATU-ARAH — maks 1 klik/15 detik per pengguna.
static TEST_RATE_LIMIT: OnceLock<Mutex<HashMap<u64, i64>>> = OnceLock::new();

const GATE6_COOLDOWN_SECS: i64 = 1800; // 30 menit per koin Buy 6/6
const WHALE_COOLDOWN_SECS: i64 = 2700; // 45 menit per koin Whale Order Buy/Sell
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
    close_min_wib: u32, // menit 0..1439 jam tutup resmi WIB
    impact_note: &'static str,
    close_note: &'static str,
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
        close_min_wib: 15 * 60,
        impact_note: "Reset candle harian & arus akumulasi trader Asia",
        close_note: "Arus transaksi sesi Asia berakhir — evaluasi posisi terbuka & ikuti arah sesi Eropa.",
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
        close_min_wib: 22 * 60,
        impact_note: "Lonjakan volume institusi Eropa & breakout tren harian",
        close_note: "Likuiditas Eropa selesai — volatilitas kini sepenuhnya dipimpin sesi Wall Street AS.",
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
        close_min_wib: 3 * 60,
        impact_note: "Volatilitas tertinggi dari dana ETF & pasar saham AS",
        close_note: "Wall Street tutup — masuk Sesi Subuh Tenang (volume tipis, waspadai spread melebar & amankan SL).",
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
        close_min_wib: 22 * 60,
        impact_note: "Likuiditas puncak harian & spread paling tipis untuk scalping",
        close_note: "Jam puncak volume London + NY berakhir — kurangi ukuran scalping & amankan profit.",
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

/// Jendela 25 menit (0–25 menit setelah jam buka WIB) agar tetap masuk walau cron GitHub Actions antre.
fn is_session_just_opened(s: &GlobalSessionDef, minutes_of_day: u32) -> bool {
    minutes_of_day >= s.start_min_wib && minutes_of_day <= s.start_min_wib + 25
}

/// Jendela 25 menit (0–25 menit setelah jam tutup WIB: 15:00 Asia, 22:00 Eropa/Overlap, 03:00 AS).
fn is_session_just_closed(s: &GlobalSessionDef, minutes_of_day: u32) -> bool {
    minutes_of_day >= s.close_min_wib && minutes_of_day <= s.close_min_wib + 25
}

fn active_sessions_wib(minutes_of_day: u32) -> Vec<&'static GlobalSessionDef> {
    GLOBAL_SESSIONS
        .iter()
        .filter(|s| is_session_open_wib(s, minutes_of_day))
        .collect()
}

/// Menyaring Top 3 koin penguat likuiditas dari sesi pasar yang sedang OPEN berdasarkan data LIVE Indodax.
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

/// Merangkai Bubble 2 khusus SARAN BUY RESMI 6/6 GERBANG (100% identik dengan Radar Website!).
fn format_official_buy_bubble_html(
    wib_h: u32,
    wib_m: u32,
    open_session_names: &[String],
    green_pct: u8,
    buys: &[ForecastCoin],
) -> String {
    let active_session_tag = if open_session_names.is_empty() {
        "Subuh Tenang".to_string()
    } else {
        open_session_names.join(" + ")
    };

    let mut sections: Vec<String> = Vec::new();
    sections.push(format!(
        "🚀 <b>SARAN BUY RESMI — LULUS 6/6 GERBANG</b>\n\
        <i>⏰ {:02}:{:02} WIB · Sesi Aktif: {} · {}% Hijau</i>\n\
        ━━━━━━━━━━━━━━━━━━",
        wib_h,
        wib_m,
        escape_html(&active_session_tag),
        green_pct
    ));

    let mut coin_blocks: Vec<String> = Vec::new();
    for coin in buys {
        coin_blocks.push(format!(
            "💎 <b>{}</b> — Skor <b>{}/100</b> (<i>{}</i>)\n\
            ├ Harga Live   : <code>{}</code> ({:+.2}%)\n\
            ├ 🎯 Antre Limit : <code>{}</code>\n\
            ├ 💰 Target TP 1 : <code>{}</code> (<b>+{:.1}%</b>)\n\
            ├ 🏁 Target TP 2 : <code>{}</code> (<b>+{:.1}%</b>)\n\
            ├ 🛡️ Stop Loss  : <code>{}</code> (<b>-{:.1}%</b>)\n\
            └ 📊 Backtest 10H: <b>{}/{} Win ({}%)</b>",
            escape_html(&coin.symbol),
            coin.confidence_score,
            escape_html(&coin.eta_label),
            format_idr_pretty(coin.last_price),
            coin.change_24h_percent,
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
    sections.push(coin_blocks.join("\n\n"));

    sections.push(format!(
        "━━━━━━━━━━━━━━━━━━\n\
        ⚠️ <i>Wajib pakai <b>Limit Order</b>, maks 50% modal/posisi &amp; disiplin pasang SL!</i>\n\
        🔗 <a href=\"{}\">Buka Chart &amp; Kunci Posisi di IndodaxPulse</a>",
        DASHBOARD_URL
    ));

    sections.join("\n\n")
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
                .user_agent("IndodaxPulse-TelegramAlert/2.1")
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
    /// Pesan uji koneksi + snapshot live Pasar Dunia OPEN (dan Bubble 2 hanya bila ada Saran Buy 6/6 aktif di web).
    Test,
    /// Snapshot instan Pasar Dunia OPEN + Penguat Buy live Indodax.
    SessionSnapshot,
    /// Pemantauan 100% OTOMATIS (Bubble 1 saat Pasar OPEN, Bubble 2 HANYA bila ada koin lulus 6/6 di web).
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
        let (summaries_res, forecast_res) =
            tokio::join!(indodax_client.fetch_summaries(), build_forecast_response());
        let summaries = summaries_res.unwrap_or_default();
        let boosters = compute_session_coin_boosters(&open_sessions, &summaries);
        let session_html = format_open_sessions_html(&open_sessions, &boosters);

        let official_buys: Vec<ForecastCoin> = forecast_res
            .as_ref()
            .map(|f| f.actionable_buys.iter().take(2).cloned().collect())
            .unwrap_or_default();
        let green_pct = forecast_res
            .as_ref()
            .map(|f| f.market_health.indodax_green_pct)
            .unwrap_or(50);

        // Bubble 1: Khusus Konfirmasi + Pasar Dunia OPEN (TIDAK dicampur kartu Saran Buy)
        let session_bubble = if mode == TelegramDispatchMode::Test {
            let buy_status_note = if official_buys.is_empty() {
                "Saat ini <b>0 koin</b> lulus ketat 6/6 Gerbang di website — bot otomatis standby &amp; langsung mengirim bubble Buy begitu ada koin lolos."
            } else {
                "Saat ini ada koin lulus 6/6 Gerbang di website — detailnya dikirim di bubble terpisah di bawah ini."
            };
            format!(
                "✅ <b>INDODAXPULSE — BOT REALTIME AKTIF!</b>\n\
                <i>⏰ {:02}:{:02} WIB · Instan &lt; 1 Detik · 100% Sinkron Website</i>\n\
                ━━━━━━━━━━━━━━━━━━\n\n\
                {}\n\n\
                ━━━━━━━━━━━━━━━━━━\n\
                🤖 <i>{}</i>\n\
                🛡️ <i>Bot tidak pernah meminta OTP, PIN, atau akses akun Indodax Anda.</i>",
                wib_h, wib_m, session_html, buy_status_note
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

        // Bubble 2 (HANYA dikirim jika benar-benar ada koin lulus 6/6 Gerbang di website!)
        let mut sent_count = 1usize;
        if mode == TelegramDispatchMode::Test && !official_buys.is_empty() {
            let buy_bubble = format_official_buy_bubble_html(
                wib_h,
                wib_m,
                &open_session_names,
                green_pct,
                &official_buys,
            );
            send_telegram_message_html(&bot_token, &chat_id, &buy_bubble).await?;
            sent_count = 2;
        }

        let alerted_pairs = if mode == TelegramDispatchMode::Test {
            vec!["TEST".to_string()]
        } else {
            boosters.iter().map(|b| b.symbol.clone()).collect()
        };
        return Ok(AlertCheckResult {
            sent: true,
            sent_count,
            alerted_pairs,
            open_sessions: open_session_names,
            skipped_cooldown: 0,
            market_regime: "Live Snapshot".to_string(),
            message: "Telegram aktif! 100% sinkron dengan Radar Saran Buy 6/6 di website."
                .to_string(),
            checked_at: now,
        });
    }

    // Mode 100% OTOMATIS (`RealtimeSignal`):
    // PENTING: Notifikasi Pasar Open/Close TIDAK BOLEH gagal hanya karena scan forecast/gainers lambat!
    // Jalankan paralel dengan batas timeout aman agar anti-504 Vercel.
    let indodax_client = IndodaxClient::new()?;
    let (forecast_timed, gainers_timed, summaries_res) = tokio::join!(
        tokio::time::timeout(Duration::from_secs(7), build_forecast_response()),
        tokio::time::timeout(Duration::from_secs(5), build_top_gainers_response()),
        indodax_client.fetch_summaries()
    );

    let forecast_opt = forecast_timed.ok().and_then(|r| r.ok());
    let gainers_opt = gainers_timed.ok().and_then(|r| r.ok());
    let summaries = summaries_res.unwrap_or_default();
    let green_pct = forecast_opt
        .as_ref()
        .map(|f| f.market_health.indodax_green_pct)
        .unwrap_or_else(|| compute_indodax_green_pct(&summaries));
    let regime = forecast_opt
        .as_ref()
        .map(|f| f.market_health.regime_label.clone())
        .unwrap_or_else(|| {
            if green_pct >= 55 {
                "Pasar Hijau Aktif".to_string()
            } else if green_pct < 35 {
                "Pasar Merah (Waspada)".to_string()
            } else {
                "Pasar Selektif / Konsolidasi".to_string()
            }
        });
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

    // 1b. Cek Sesi Pasar Dunia yang BARU SAJA TUTUP (15:00 Asia, 22:00 Eropa/Overlap, 03:00 AS WIB)
    let mut newly_closed_sessions: Vec<&GlobalSessionDef> = Vec::new();
    if let Ok(guard) = SESSION_CLOSE_COOLDOWN
        .get_or_init(|| Mutex::new(HashMap::new()))
        .lock()
    {
        for s in GLOBAL_SESSIONS {
            if !is_session_just_closed(s, minutes_of_day) {
                continue;
            }
            let sess_key = hash_key(&format!("{}:{}:close:{}", chat_hash, wib_day, s.id));
            if let Some(&last_ts) = guard.get(&sess_key) {
                if now - last_ts < SESSION_COOLDOWN_SECS {
                    continue;
                }
            }
            newly_closed_sessions.push(s);
        }
    }

    // 2. Cek koin baru lulus ketat 6/6 Gerbang Anti-Minus (`forecast.actionable_buys`)
    let mut fresh_buys: Vec<ForecastCoin> = Vec::new();
    let mut skipped_cooldown = 0usize;
    if let Some(ref forecast) = forecast_opt {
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
    }

    // 3. Cek Transaksi Order Besar Paus BELI (Potensi Naik) & Paus JUAL (Waspada Turun!)
    let mut fresh_whale_buys: Vec<TopGainerCandidate> = Vec::new();
    let mut fresh_whale_sells: Vec<WhaleSellAlert> = Vec::new();
    if let Some(ref g) = gainers_opt {
        if let Ok(guard) = ALERT_COOLDOWN
            .get_or_init(|| Mutex::new(HashMap::new()))
            .lock()
        {
            for wb in &g.buy_breakouts {
                if wb.buy_flow_pct < 62.0 {
                    continue;
                }
                let key = hash_key(&format!("{}:wbuy:{}", chat_hash, wb.pair));
                if let Some(&last_sent) = guard.get(&key) {
                    if now - last_sent < WHALE_COOLDOWN_SECS {
                        skipped_cooldown += 1;
                        continue;
                    }
                }
                fresh_whale_buys.push(wb.clone());
            }

            for ws in &g.whale_sell_alerts {
                if ws.sell_flow_pct < 66.0 {
                    continue;
                }
                let key = hash_key(&format!("{}:wsell:{}", chat_hash, ws.pair));
                if let Some(&last_sent) = guard.get(&key) {
                    if now - last_sent < WHALE_COOLDOWN_SECS {
                        skipped_cooldown += 1;
                        continue;
                    }
                }
                fresh_whale_sells.push(ws.clone());
            }
        }
    }

    if fresh_buys.is_empty()
        && newly_opened_sessions.is_empty()
        && newly_closed_sessions.is_empty()
        && fresh_whale_buys.is_empty()
        && fresh_whale_sells.is_empty()
    {
        return Ok(AlertCheckResult {
            sent: false,
            sent_count: 0,
            alerted_pairs: Vec::new(),
            open_sessions: open_session_names,
            skipped_cooldown,
            market_regime: regime,
            message: "0 sinyal Buy 6/6, 0 order paus baru & belum ada jam buka/tutup sesi — standby."
                .to_string(),
            checked_at: now,
        });
    }

    // Kirim sebagai 2 BUBBLE TERPISAH agar rapi, fokus, & 100% sinkron dengan website!
    fresh_buys.truncate(2);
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
            💡 <i>Sesi baru dibuka — sinyal Buy resmi hanya dikirim di bubble terpisah jika ada koin lulus 6/6 Gerbang di website.</i>\n\
            🔗 <a href=\"{}\">Buka Dashboard IndodaxPulse</a>",
            primary.emoji,
            escape_html(&joined.join(" + ").to_ascii_uppercase()),
            wib_h,
            wib_m,
            escape_html(&regime),
            green_pct,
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

    // BUBBLE 1B: Khusus ALARM PASAR DUNIA TUTUP (Terpisah dari Bubble Open & Saran Buy!)
    if !newly_closed_sessions.is_empty() {
        let joined: Vec<&str> = newly_closed_sessions.iter().map(|s| s.name).collect();
        let mut closed_lines: Vec<String> = Vec::new();
        for s in &newly_closed_sessions {
            closed_lines.push(format!(
                "• {} <b>{}</b> (<code>{}</code>)\n  <i>{}</i>",
                s.emoji,
                escape_html(s.name),
                escape_html(s.hours_label),
                escape_html(s.close_note)
            ));
        }

        let remaining_open_lines = if open_sessions.is_empty() {
            "• 🌙 <b>Sesi Subuh Tenang</b> (<code>03:00–07:00 WIB</code>) — Semua sesi pasar saham dunia tutup, likuiditas crypto tipis."
                .to_string()
        } else {
            open_sessions
                .iter()
                .map(|s| {
                    format!(
                        "• {} <b>{}</b> masih OPEN (<code>{}</code>)",
                        s.emoji,
                        escape_html(s.name),
                        escape_html(s.hours_label)
                    )
                })
                .collect::<Vec<String>>()
                .join("\n")
        };

        let close_bubble = format!(
            "🔔 <b>{} RESMI TUTUP!</b>\n\
            <i>⏰ {:02}:{:02} WIB · Sentimen Indodax: {} ({}% Hijau)</i>\n\
            ━━━━━━━━━━━━━━━━━━\n\n\
            🛑 <b>Sesi yang Baru Ditutup:</b>\n\
            {}\n\n\
            🌐 <b>Status Pasar Saat Ini:</b>\n\
            {}\n\n\
            ━━━━━━━━━━━━━━━━━━\n\
            🛡️ <i>Evaluasi posisi terbuka Anda — amankan profit atau geser SL ke titik impas (BEP) sebelum volume berubah.</i>\n\
            🔗 <a href=\"{}\">Buka Dashboard IndodaxPulse</a>",
            escape_html(&joined.join(" + ").to_ascii_uppercase()),
            wib_h,
            wib_m,
            escape_html(&regime),
            green_pct,
            closed_lines.join("\n"),
            remaining_open_lines,
            DASHBOARD_URL
        );

        send_telegram_message_html(&bot_token, &chat_id, &close_bubble).await?;
        bubbles_sent += 1;

        for s in &newly_closed_sessions {
            alerted_pairs.push(format!("CLOSE:{}", s.id.to_ascii_uppercase()));
        }

        if let Ok(mut guard) = SESSION_CLOSE_COOLDOWN
            .get_or_init(|| Mutex::new(HashMap::new()))
            .lock()
        {
            if guard.len() > 512 {
                guard.clear();
            }
            for s in &newly_closed_sessions {
                let sess_key = hash_key(&format!("{}:{}:close:{}", chat_hash, wib_day, s.id));
                guard.insert(sess_key, now);
            }
        }
    }

    // BUBBLE 2: Khusus SARAN BUY RESMI 6/6 GERBANG (100% identik dengan website!)
    if !fresh_buys.is_empty() {
        for coin in &fresh_buys {
            alerted_pairs.push(coin.symbol.clone());
        }

        let buy_bubble = format_official_buy_bubble_html(
            wib_h,
            wib_m,
            &open_session_names,
            green_pct,
            &fresh_buys,
        );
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
        }
    }

    // BUBBLE 3A: Khusus PRE-SURGE +20% & ORDER PAUS BELI BESAR (DETEKSI DINI SEBELUM MELEDAK!)
    if !fresh_whale_buys.is_empty() {
        fresh_whale_buys.truncate(2);
        let mut wb_blocks: Vec<String> = Vec::new();
        for wb in &fresh_whale_buys {
            alerted_pairs.push(format!("WBUY:{}", wb.symbol));
            wb_blocks.push(format!(
                "🚀 <b>{}</b> — Kesiapan +20%: <b>{}/100</b>\n\
                ├ ⏱️ Estimasi   : <i>{}</i>\n\
                ├ Harga Live   : <code>{}</code> ({:+.2}% · Trigger <code>{}</code>)\n\
                ├ 📈 Order Flow : <b>{:.1}% BELI</b> (Inflow +Rp {:.1} Jt · RVOL 15m <b>{:.2}x</b>)\n\
                ├ 🐳 Order Paus : <b>{}x order besar</b> (Terbesar Rp {:.1} Jt)\n\
                ├ 🎯 Antre Limit: <code>{}</code>\n\
                ├ 💰 TP 1 / TP 2: <code>{}</code> (+{:.1}%) / <code>{}</code> (+{:.1}%)\n\
                ├ 🏆 Target +20%: <code>{}</code> (<b>+{:.1}%</b>)\n\
                └ 🛡️ SL Wajib  : <code>{}</code> (-{:.1}%)",
                escape_html(&wb.symbol),
                wb.surge_20pct_readiness,
                escape_html(&wb.lead_time_estimate),
                format_idr_pretty(wb.last_price),
                wb.change_24h_percent,
                format_idr_pretty(wb.breakout_trigger_price),
                wb.buy_flow_pct,
                wb.net_inflow_idr / 1_000_000.0,
                wb.rvol_15m,
                wb.whale_buy_count.max(1),
                wb.largest_buy_idr / 1_000_000.0,
                format_idr_pretty(wb.entry_limit_price),
                format_idr_pretty(wb.tp1_price),
                wb.tp1_pct,
                format_idr_pretty(wb.tp2_price),
                wb.tp2_pct,
                format_idr_pretty(wb.runner_price),
                wb.runner_pct,
                format_idr_pretty(wb.sl_price),
                wb.sl_pct
            ));
        }

        let wbuy_bubble = format!(
            "🚀 <b>DETEKSI DINI CALON TOP GAINER (+20%+)</b>\n\
            <i>⏰ {:02}:{:02} WIB · Pre-Surge Radar &amp; Order Paus Live Indodax</i>\n\
            ━━━━━━━━━━━━━━━━━━\n\n\
            {}\n\n\
            ━━━━━━━━━━━━━━━━━━\n\
            ⚠️ <i>Jual 40% di TP 1 lalu geser SL ke harga beli (BEP) agar bebas risiko saat mengejar +20%+!</i>\n\
            🔗 <a href=\"{}\">Buka Radar Top Gainer (+20%) di IndodaxPulse</a>",
            wib_h,
            wib_m,
            wb_blocks.join("\n\n"),
            DASHBOARD_URL
        );
        send_telegram_message_html(&bot_token, &chat_id, &wbuy_bubble).await?;
        bubbles_sent += 1;

        if let Ok(mut guard) = ALERT_COOLDOWN
            .get_or_init(|| Mutex::new(HashMap::new()))
            .lock()
        {
            if guard.len() > 512 {
                guard.clear();
            }
            for wb in &fresh_whale_buys {
                let k = hash_key(&format!("{}:wbuy:{}", chat_hash, wb.pair));
                guard.insert(k, now);
            }
        }
    }

    // BUBBLE 3B: Khusus ORDER PAUS JUAL BESAR / DUMP (WASPADA POTENSI TURUN!)
    if !fresh_whale_sells.is_empty() {
        fresh_whale_sells.truncate(2);
        let mut ws_blocks: Vec<String> = Vec::new();
        for ws in &fresh_whale_sells {
            alerted_pairs.push(format!("WSELL:{}", ws.symbol));
            ws_blocks.push(format!(
                "🚨 <b>{}</b> ({:+.2}% 24j)\n\
                ├ Harga Live   : <code>{}</code>\n\
                ├ 📉 Arus Order : <b>{:.1}% JUAL Agresif</b> (Outflow -Rp {:.1} Jt)\n\
                ├ 🐳 Jual Paus  : <b>{}x order besar</b> (Terbesar Rp {:.1} Jt)\n\
                └ 🛡️ Status    : <b>WASPADA TURUN — JANGAN FOMO / AMANKAN POSISI!</b>",
                escape_html(&ws.symbol),
                ws.change_24h_percent,
                format_idr_pretty(ws.last_price),
                ws.sell_flow_pct,
                ws.net_outflow_idr / 1_000_000.0,
                ws.whale_sell_count.max(1),
                ws.largest_sell_idr / 1_000_000.0
            ));
        }

        let wsell_bubble = format!(
            "🚨 <b>ALARM ORDER PAUS JUAL BESAR — WASPADA TURUN!</b>\n\
            <i>⏰ {:02}:{:02} WIB · Detektor Distribusi &amp; Jebakan Volume Indodax</i>\n\
            ━━━━━━━━━━━━━━━━━━\n\n\
            {}\n\n\
            ━━━━━━━━━━━━━━━━━━\n\
            🛡️ <i>Paus terdeteksi buang barang — hindari entry beli sampai arus beli balik dominan!</i>\n\
            🔗 <a href=\"{}\">Pantau Orderbook Live di IndodaxPulse</a>",
            wib_h,
            wib_m,
            ws_blocks.join("\n\n"),
            DASHBOARD_URL
        );
        send_telegram_message_html(&bot_token, &chat_id, &wsell_bubble).await?;
        bubbles_sent += 1;

        if let Ok(mut guard) = ALERT_COOLDOWN
            .get_or_init(|| Mutex::new(HashMap::new()))
            .lock()
        {
            if guard.len() > 512 {
                guard.clear();
            }
            for ws in &fresh_whale_sells {
                let k = hash_key(&format!("{}:wsell:{}", chat_hash, ws.pair));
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
            "2 bubble terpisah (Pasar Open & Saran Buy Resmi 6/6) berhasil dikirim ke Telegram!"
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
