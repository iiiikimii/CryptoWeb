//! Entrypoint Vercel Serverless Function untuk `POST /api/alert` (Telegram Bot Instan < 1 Detik).
//! Mendukung 2 jalur aman tanpa database:
//! 1. **Jalur Cron 24 Jam Pemilik (`Authorization: Bearer <ALERT_CRON_SECRET>`)**:
//!    Membaca `TELEGRAM_BOT_TOKEN` & `TELEGRAM_CHAT_ID` dari Vercel Env Vars (verifikasi constant-time).
//!    Otomatis mengirim notifikasi saat Sesi Pasar Dunia OPEN + Koin Penguat Buy & Sinyal Buy 6/6.
//! 2. **Jalur Multi-Pengguna di Website (`POST` JSON `{ chatId, botToken?, mode }`)**:
//!    - Wajib Same-Origin (`Origin` cocok dengan `Host`, anti-CSRF & anti-abuse situs luar)
//!    - Tanpa nomor HP, Zero-Storage, Zero-Log, & ukuran body dibatasi ketat (`<= 512` byte)
//!    - Teks pesan 100% dibangkitkan server dari data resmi Indodax (anti-phishing / anti-spam)

use http_body_util::BodyExt;
use rust_engine::alert::{
    constant_time_eq, dispatch_telegram_alert, get_server_bot_status, run_owner_env_alert_check,
    TelegramAlertRequest, TelegramDispatchMode,
};
use rust_engine::parse_query_params;
use serde_json::json;
use vercel_runtime::{run, service_fn, Error, Request, Response, ResponseBody};

#[tokio::main]
async fn main() -> Result<(), Error> {
    let service = service_fn(handler);
    run(service).await
}

fn json_response(status: u16, body: String) -> Result<Response<ResponseBody>, Error> {
    Ok(Response::builder()
        .status(status)
        .header("Content-Type", "application/json; charset=utf-8")
        .header("X-Content-Type-Options", "nosniff")
        .header("Cache-Control", "no-store")
        .body(ResponseBody::from(body))?)
}

/// Memastikan permintaan browser datang dari domain website ini sendiri (Same-Origin Protection).
fn is_same_origin(req: &Request) -> bool {
    let host = req
        .headers()
        .get("x-forwarded-host")
        .or_else(|| req.headers().get("host"))
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.split(',').next())
        .map(|s| s.trim().to_ascii_lowercase())
        .unwrap_or_default();

    if host.is_empty() {
        return false;
    }

    let origin = req
        .headers()
        .get("origin")
        .and_then(|v| v.to_str().ok())
        .map(|s| s.trim().to_ascii_lowercase());

    match origin {
        Some(orig) => {
            let stripped = orig
                .strip_prefix("https://")
                .or_else(|| orig.strip_prefix("http://"))
                .unwrap_or("");
            stripped == host
        }
        None => false,
    }
}

async fn handler(req: Request) -> Result<Response<ResponseBody>, Error> {
    if req.method().as_str() != "POST" {
        return Ok(Response::builder()
            .status(405)
            .header("Allow", "POST")
            .header("Content-Type", "application/json; charset=utf-8")
            .header("X-Content-Type-Options", "nosniff")
            .header("Cache-Control", "no-store")
            .body(ResponseBody::from(
                json!({ "error": "Hanya menerima method POST" }).to_string(),
            ))?);
    }

    // JALUR 1: Cron 24 Jam Pemilik Situs dengan Header `Authorization: Bearer <ALERT_CRON_SECRET>`
    let auth_secret = req
        .headers()
        .get("authorization")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.strip_prefix("Bearer ").or_else(|| s.strip_prefix("bearer ")))
        .or_else(|| req.headers().get("x-alert-secret").and_then(|v| v.to_str().ok()))
        .map(str::trim);

    if let Some(provided) = auth_secret {
        if !provided.is_empty() {
            let expected = std::env::var("ALERT_CRON_SECRET").unwrap_or_default();
            if expected.trim().len() < 12 || !constant_time_eq(provided, expected.trim()) {
                return json_response(
                    401,
                    json!({ "error": "Token rahasia tidak valid (Unauthorized)" }).to_string(),
                );
            }
            let params = parse_query_params(req.uri().query());
            let mode = if params.get("test").map(|v| v == "1").unwrap_or(false) {
                TelegramDispatchMode::Test
            } else if params.get("session").map(|v| v == "1").unwrap_or(false) {
                TelegramDispatchMode::SessionSnapshot
            } else {
                TelegramDispatchMode::RealtimeSignal
            };
            return match run_owner_env_alert_check(mode).await {
                Ok(res) => json_response(200, serde_json::to_string(&res)?),
                Err(e) => json_response(502, json!({ "error": e.0 }).to_string()),
            };
        }
    }

    // JALUR 2: Multi-Pengguna Telegram Bot Langsung di Website (Zero-Storage Relay)
    if !is_same_origin(&req) {
        return json_response(
            403,
            json!({ "error": "Permintaan lintas domain ditolak demi keamanan" }).to_string(),
        );
    }

    if let Some(len_val) = req
        .headers()
        .get("content-length")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.trim().parse::<usize>().ok())
    {
        if len_val == 0 || len_val > 1024 {
            return json_response(
                413,
                json!({ "error": "Ukuran payload terlalu besar" }).to_string(),
            );
        }
    }

    let body_bytes = match req.into_body().collect().await {
        Ok(collected) => collected.to_bytes(),
        Err(_) => {
            return json_response(
                400,
                json!({ "error": "Gagal membaca payload permintaan" }).to_string(),
            );
        }
    };

    if body_bytes.is_empty() || body_bytes.len() > 512 {
        return json_response(
            400,
            json!({ "error": "Ukuran payload tidak valid" }).to_string(),
        );
    }

    let payload: TelegramAlertRequest = match serde_json::from_slice(&body_bytes) {
        Ok(parsed) => parsed,
        Err(_) => {
            return json_response(
                400,
                json!({ "error": "Format JSON tidak valid" }).to_string(),
            );
        }
    };

    if payload.mode.eq_ignore_ascii_case("status") {
        let status = get_server_bot_status();
        return json_response(200, serde_json::to_string(&status)?);
    }

    let mode = if payload.mode.eq_ignore_ascii_case("test") {
        TelegramDispatchMode::Test
    } else if payload.mode.eq_ignore_ascii_case("session") {
        TelegramDispatchMode::SessionSnapshot
    } else if payload.mode.eq_ignore_ascii_case("signal") {
        TelegramDispatchMode::RealtimeSignal
    } else {
        return json_response(
            400,
            json!({ "error": "Mode notifikasi tidak dikenal" }).to_string(),
        );
    };

    let token_opt = if payload.bot_token.trim().is_empty() {
        None
    } else {
        Some(payload.bot_token.as_str())
    };

    match dispatch_telegram_alert(&payload.chat_id, token_opt, mode).await {
        Ok(res) => json_response(200, serde_json::to_string(&res)?),
        Err(e) => {
            let status = if e.0.contains("Tunggu ") { 429 } else { 400 };
            json_response(status, json!({ "error": e.0 }).to_string())
        }
    }
}
