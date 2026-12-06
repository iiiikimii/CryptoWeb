//! Entrypoint Vercel Serverless Function untuk `GET /api/forecast`.
//! Mengembalikan Radar Proyeksi Multi-Timeframe Mendalam (Menit · Jam · Esok Hari H+1)
//! berbasis 100% candlestick resmi 15m, 1H, & 4H dari Indodax.

use rust_engine::forecast::build_forecast_response;
use serde_json::json;
use vercel_runtime::{run, service_fn, Error, Request, Response, ResponseBody};

#[tokio::main]
async fn main() -> Result<(), Error> {
    let service = service_fn(handler);
    run(service).await
}

async fn handler(req: Request) -> Result<Response<ResponseBody>, Error> {
    let method = req.method().as_str();
    if method != "GET" && method != "HEAD" {
        let body = json!({ "error": "Method tidak diizinkan" }).to_string();
        return Ok(Response::builder()
            .status(405)
            .header("Allow", "GET, HEAD")
            .header("Content-Type", "application/json; charset=utf-8")
            .header("X-Content-Type-Options", "nosniff")
            .header("Cache-Control", "no-store")
            .body(ResponseBody::from(body))?);
    }

    match build_forecast_response().await {
        Ok(payload) => {
            let body = serde_json::to_string(&payload)?;
            Ok(Response::builder()
                .status(200)
                .header("Content-Type", "application/json; charset=utf-8")
                .header("X-Content-Type-Options", "nosniff")
                .header("Cache-Control", "s-maxage=60, stale-while-revalidate=120")
                .body(ResponseBody::from(body))?)
        }
        Err(_) => {
            let body = json!({
                "error": "Analisis proyeksi Indodax sedang sibuk, silakan coba beberapa saat lagi"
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
