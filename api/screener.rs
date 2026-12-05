//! Entrypoint Vercel Serverless Function untuk `GET /api/screener`.
//! Mengembalikan ringkasan live 12 koin IDR paling likuid di Indodax untuk tabel Radar Koin Aktif.

use rust_engine::build_screener_response;
use serde_json::json;
use vercel_runtime::{run, service_fn, Error, Request, Response, ResponseBody};

#[tokio::main]
async fn main() -> Result<(), Error> {
    let service = service_fn(handler);
    run(service).await
}

async fn handler(_req: Request) -> Result<Response<ResponseBody>, Error> {
    match build_screener_response().await {
        Ok(payload) => {
            let body = serde_json::to_string(&payload)?;
            let response = Response::builder()
                .status(200)
                .header("Content-Type", "application/json; charset=utf-8")
                // Cache CDN Vercel 4 detik + SWR 10 detik -> cepat & aman dari rate-limit Indodax
                .header("Cache-Control", "s-maxage=4, stale-while-revalidate=10")
                .header("Access-Control-Allow-Origin", "*")
                .body(ResponseBody::from(body))?;
            Ok(response)
        }
        Err(err) => {
            let body = json!({
                "error": "Gagal mengambil data screener dari Indodax",
                "detail": err.to_string()
            })
            .to_string();

            let response = Response::builder()
                .status(502)
                .header("Content-Type", "application/json; charset=utf-8")
                .header("Cache-Control", "no-store")
                .header("Access-Control-Allow-Origin", "*")
                .body(ResponseBody::from(body))?;
            Ok(response)
        }
    }
}
