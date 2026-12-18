//! Entrypoint Vercel Serverless Function untuk `GET/POST /api/alert`.
//! Dilindungi token rahasia server (`ALERT_CRON_SECRET`) dengan perbandingan constant-time
//! agar tidak bisa dipicu sembarang orang di internet (anti-spam & anti-penyalahgunaan).

use rust_engine::alert::{constant_time_eq, run_whatsapp_alert_check};
use rust_engine::parse_query_params;
use serde_json::json;
use vercel_runtime::{run, service_fn, Error, Request, Response, ResponseBody};

#[tokio::main]
async fn main() -> Result<(), Error> {
    let service = service_fn(handler);
    run(service).await
}

async fn handler(req: Request) -> Result<Response<ResponseBody>, Error> {
    let method = req.method().as_str();
    if method != "GET" && method != "POST" {
        let body = json!({ "error": "Method tidak diizinkan" }).to_string();
        return Ok(Response::builder()
            .status(405)
            .header("Allow", "GET, POST")
            .header("Content-Type", "application/json; charset=utf-8")
            .header("X-Content-Type-Options", "nosniff")
            .header("Cache-Control", "no-store")
            .body(ResponseBody::from(body))?);
    }

    // Wajib: ALERT_CRON_SECRET harus terpasang di Vercel Environment Variables
    let expected_secret = match std::env::var("ALERT_CRON_SECRET") {
        Ok(s) if s.trim().len() >= 12 => s.trim().to_string(),
        _ => {
            let body = json!({
                "error": "Endpoint notifikasi belum diaktifkan (ALERT_CRON_SECRET belum diatur di Vercel)"
            })
            .to_string();
            return Ok(Response::builder()
                .status(503)
                .header("Content-Type", "application/json; charset=utf-8")
                .header("X-Content-Type-Options", "nosniff")
                .header("Cache-Control", "no-store")
                .body(ResponseBody::from(body))?);
        }
    };

    // Baca token rahasia HANYA dari HTTP Header (Authorization: Bearer ... atau X-Alert-Secret)
    // Tidak menerima secret lewat URL query agar tidak pernah tercatat di log server/proxy!
    let provided_secret = req
        .headers()
        .get("authorization")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.strip_prefix("Bearer ").or_else(|| s.strip_prefix("bearer ")))
        .or_else(|| req.headers().get("x-alert-secret").and_then(|v| v.to_str().ok()))
        .map(str::trim)
        .unwrap_or("");

    if !constant_time_eq(provided_secret, &expected_secret) {
        let body = json!({ "error": "Akses ditolak (Unauthorized)" }).to_string();
        return Ok(Response::builder()
            .status(401)
            .header("Content-Type", "application/json; charset=utf-8")
            .header("X-Content-Type-Options", "nosniff")
            .header("Cache-Control", "no-store")
            .body(ResponseBody::from(body))?);
    }

    let params = parse_query_params(req.uri().query());
    let is_test = params.get("test").map(|v| v == "1").unwrap_or(false);

    match run_whatsapp_alert_check(is_test).await {
        Ok(result) => {
            let body = serde_json::to_string(&result)?;
            Ok(Response::builder()
                .status(200)
                .header("Content-Type", "application/json; charset=utf-8")
                .header("X-Content-Type-Options", "nosniff")
                .header("Cache-Control", "no-store")
                .body(ResponseBody::from(body))?)
        }
        Err(_) => {
            let body = json!({
                "error": "Gagal memproses notifikasi WhatsApp. Periksa konfigurasi Environment Variables di Vercel."
            })
            .to_string();
            Ok(Response::builder()
                .status(502)
                .header("Content-Type", "application/json; charset=utf-8")
                .header("X-Content-Type-Options", "nosniff")
                .header("Cache-Control", "no-store")
                .body(ResponseBody::from(body))?)
        }
    }
}
