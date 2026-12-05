//! Entrypoint Vercel Serverless Function untuk `GET /api/market?pair=solidr&tf=1`.
//! Sesuai prinsip Clean Architecture, file ini hanya bertugas menangani HTTP Request/Response,
//! sementara seluruh logika bisnis & kalkulasi berada di library `rust_engine`.

use rust_engine::{build_market_response, parse_query_params};
use serde_json::json;
use vercel_runtime::{run, service_fn, Error, Request, Response, ResponseBody};

#[tokio::main]
async fn main() -> Result<(), Error> {
    let service = service_fn(handler);
    run(service).await
}

async fn handler(req: Request) -> Result<Response<ResponseBody>, Error> {
    // 1. Baca query parameter `?pair=solidr&tf=1` dari URI request
    let params = parse_query_params(req.uri().query());
    let pair = params.get("pair").map(String::as_str);
    let tf = params.get("tf").map(String::as_str);

    // 2. Delegasikan seluruh penarikan data & kalkulasi ke `rust_engine`
    match build_market_response(pair, tf).await {
        Ok(payload) => {
            let body = serde_json::to_string(&payload)?;
            let response = Response::builder()
                .status(200)
                .header("Content-Type", "application/json; charset=utf-8")
                // Cache CDN Vercel 1 detik + SWR 1 detik -> aman untuk polling 2 detik & hemat kuota Indodax
                .header("Cache-Control", "s-maxage=1, stale-while-revalidate=1")
                .header("Access-Control-Allow-Origin", "*")
                .body(ResponseBody::from(body))?;
            Ok(response)
        }
        Err(err) => {
            let body = json!({
                "error": "Gagal mengambil data pasar dari Indodax",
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
