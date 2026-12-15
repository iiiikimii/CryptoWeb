//! Entrypoint Vercel Serverless Function untuk `GET /api/news`.
//! Mendukung 2 mode resmi 100% dari domain Indodax (`blog.indodax.com` & `indodax.com`):
//! 1. `GET /api/news` -> Hub Berita Resmi Indodax + Sentimen Pasar + Calling Koin
//! 2. `GET /api/news?pair=edenidr&name=OpenEden` -> Berita & Pengumuman Resmi Khusus 1 Koin

use rust_engine::news::{build_coin_news_response, build_news_response};
use rust_engine::{parse_query_params, sanitize_pair};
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

    let params = parse_query_params(req.uri().query());
    if let Some(raw_pair) = params.get("pair") {
        let pair_lower = sanitize_pair(Some(raw_pair.as_str()));
        let coin_name = params.get("name").map(String::as_str);

        return match build_coin_news_response(&pair_lower, coin_name).await {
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
                    "error": "Berita koin Indodax sedang sibuk, silakan coba beberapa saat lagi"
                })
                .to_string();

                Ok(Response::builder()
                    .status(502)
                    .header("Content-Type", "application/json; charset=utf-8")
                    .header("X-Content-Type-Options", "nosniff")
                    .header("Cache-Control", "no-store")
                    .body(ResponseBody::from(body))?)
            }
        };
    }

    match build_news_response().await {
        Ok(payload) => {
            let body = serde_json::to_string(&payload)?;
            Ok(Response::builder()
                .status(200)
                .header("Content-Type", "application/json; charset=utf-8")
                .header("X-Content-Type-Options", "nosniff")
                .header("Cache-Control", "s-maxage=30, stale-while-revalidate=60")
                .body(ResponseBody::from(body))?)
        }
        Err(_) => {
            let body = json!({
                "error": "Berita Indodax sedang sibuk, silakan coba beberapa saat lagi"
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
