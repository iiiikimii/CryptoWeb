//! Entrypoint Vercel Serverless Function untuk `GET /api/market?pair=solidr&tf=1`.
//! Keamanan: hanya menerima method GET/HEAD, sanitasi query ketat di `rust_engine`,
//! tanpa wildcard CORS, dan tidak membocorkan detail error internal ke publik.

use rust_engine::{build_market_response, parse_query_params};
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
    let pair = params.get("pair").map(String::as_str);
    let tf = params.get("tf").map(String::as_str);

    match build_market_response(pair, tf).await {
        Ok(payload) => {
            let body = serde_json::to_string(&payload)?;
            Ok(Response::builder()
                .status(200)
                .header("Content-Type", "application/json; charset=utf-8")
                .header("X-Content-Type-Options", "nosniff")
                .header("Cache-Control", "s-maxage=2, stale-while-revalidate=6")
                .body(ResponseBody::from(body))?)
        }
        Err(_) => {
            let body = json!({
                "error": "Data pasar Indodax sedang sibuk, silakan coba beberapa saat lagi"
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
