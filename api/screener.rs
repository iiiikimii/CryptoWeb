//! Entrypoint Vercel Serverless Function untuk `GET /api/screener`.
//! Mengembalikan seluruh pasar IDR Indodax + Top 6 Saran Buy Harian secara aman.

use rust_engine::build_screener_response;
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

    match build_screener_response().await {
        Ok(payload) => {
            let body = serde_json::to_string(&payload)?;
            Ok(Response::builder()
                .status(200)
                .header("Content-Type", "application/json; charset=utf-8")
                .header("X-Content-Type-Options", "nosniff")
                .header("Cache-Control", "s-maxage=4, stale-while-revalidate=10")
                .body(ResponseBody::from(body))?)
        }
        Err(_) => {
            let body = json!({
                "error": "Daftar pasar Indodax sedang sibuk, silakan coba beberapa saat lagi"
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
