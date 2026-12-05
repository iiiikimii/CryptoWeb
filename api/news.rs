//! Entrypoint Vercel Serverless Function untuk `GET /api/news`.
//! Mengembalikan berita crypto real-time (Cointelegraph, Decrypt, CryptoNews),
//! indeks Fear & Greed global, serta "Calling Koin dari Berita Hari Ini".

use rust_engine::news::build_news_response;
use serde_json::json;
use vercel_runtime::{run, service_fn, Error, Request, Response, ResponseBody};

#[tokio::main]
async fn main() -> Result<(), Error> {
    let service = service_fn(handler);
    run(service).await
}

async fn handler(_req: Request) -> Result<Response<ResponseBody>, Error> {
    match build_news_response().await {
        Ok(payload) => {
            let body = serde_json::to_string(&payload)?;
            let response = Response::builder()
                .status(200)
                .header("Content-Type", "application/json; charset=utf-8")
                // Cache CDN 30 detik + SWR 60 detik agar berita selalu segar & bebas timeout
                .header("Cache-Control", "s-maxage=30, stale-while-revalidate=60")
                .header("Access-Control-Allow-Origin", "*")
                .body(ResponseBody::from(body))?;
            Ok(response)
        }
        Err(err) => {
            let body = json!({
                "error": "Gagal memuat berita crypto real-time",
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
