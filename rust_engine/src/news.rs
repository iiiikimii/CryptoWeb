//! Modul Berita Pasar Crypto & Sentimen 100% Resmi dari Indodax (`https://indodax.com`).
//! Menarik 3 feed resmi Indodax + data live `/api/summaries` secara paralel tanpa platform luar:
//! 1. `https://indodax.com/academy/category/berita/feed/` (Indodax Berita — Bahasa Indonesia)
//! 2. `https://indodax.com/academy/category/market-signal/feed/` (Indodax Market Signal)
//! 3. `https://indodax.com/academy/feed/` (Indodax Academy)
//! 4. `https://indodax.com/api/summaries` (Verifikasi koin aktif + Indeks Sentimen Pasar Indodax 0–100)

use crate::indodax_client::{ClientError, IndodaxClient};
use crate::models::{
    parse_value_to_f64, CoinNewsResponse, FearGreedData, IndodaxSummariesRaw, NewsCoinCall,
    NewsItem, NewsResponse,
};
use reqwest::Client;
use std::collections::{HashMap, HashSet};
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

/// Cache memori ringan 30 detik untuk RSS berita Indodax agar tahan rate-limit & hemat CPU.
static NEWS_CACHE: OnceLock<Mutex<Option<(i64, NewsResponse)>>> = OnceLock::new();
/// Cache memori 120 detik per koin untuk pencarian berita khusus koin di `blog.indodax.com`.
static COIN_NEWS_CACHE: OnceLock<Mutex<HashMap<String, (i64, CoinNewsResponse)>>> = OnceLock::new();
static NEWS_HTTP: OnceLock<Client> = OnceLock::new();

/// Kamus koin IDR aktif di Indodax untuk mendeteksi koin yang dibahas pada berita resmi Indodax.
const NEWS_COIN_DICTIONARY: &[(&str, &str, &str, &[&str])] = &[
    ("btcidr", "BTC/IDR", "BTC", &["bitcoin", "btc"]),
    ("ethidr", "ETH/IDR", "ETH", &["ethereum", "ether", "eth"]),
    ("solidr", "SOL/IDR", "SOL", &["solana", "sol"]),
    ("xrpidr", "XRP/IDR", "XRP", &["xrp", "ripple"]),
    ("bnbidr", "BNB/IDR", "BNB", &["bnb", "binance coin"]),
    ("dogeidr", "DOGE/IDR", "DOGE", &["dogecoin", "doge"]),
    ("pepeidr", "PEPE/IDR", "PEPE", &["pepe"]),
    ("adaidr", "ADA/IDR", "ADA", &["cardano", "ada"]),
    ("suiidr", "SUI/IDR", "SUI", &["sui"]),
    ("avaxidr", "AVAX/IDR", "AVAX", &["avalanche", "avax"]),
    ("shibidr", "SHIB/IDR", "SHIB", &["shiba inu", "shib"]),
    ("trxidr", "TRX/IDR", "TRX", &["tron", "trx"]),
    ("tonidr", "TON/IDR", "TON", &["toncoin", "ton"]),
    ("hypeidr", "HYPE/IDR", "HYPE", &["hyperliquid", "hype"]),
    ("linkidr", "LINK/IDR", "LINK", &["chainlink", "link"]),
    ("dotidr", "DOT/IDR", "DOT", &["polkadot", "dot"]),
    ("ltcidr", "LTC/IDR", "LTC", &["litecoin", "ltc"]),
    ("arbidr", "ARB/IDR", "ARB", &["arbitrum", "arb"]),
    ("nearidr", "NEAR/IDR", "NEAR", &["near protocol", "near"]),
    ("aaveidr", "AAVE/IDR", "AAVE", &["aave"]),
    ("uniidr", "UNI/IDR", "UNI", &["uniswap", "uni"]),
    ("strkidr", "STRK/IDR", "STRK", &["starknet", "strk"]),
    ("hbaridr", "HBAR/IDR", "HBAR", &["hedera", "hbar"]),
    ("xlmidr", "XLM/IDR", "XLM", &["stellar", "xlm"]),
];

/// Stablecoin yang dikecualikan dari perhitungan Indeks Sentimen Pasar Indodax.
const STABLE_BASES: &[&str] = &[
    "usdt", "usdc", "idrt", "dai", "busd", "fdusd", "pyusd", "usde", "tusd", "usdd", "usdp",
    "rlusd", "eur", "eurs", "xaut", "paxg",
];

const BULLISH_KEYWORDS: &[&str] = &[
    // Bahasa Indonesia (Indodax Berita & Market Signal)
    "naik", "melonjak", "menguat", "rekor", "tertinggi", "akumulasi", "peluang",
    "positif", "meningkat", "tumbuh", "cuan", "beli", "bullish", "rebound",
    "breakout", "potensi", "reli", "rally", "adopsi", "institusi", "upgrade",
    "kemitraan", "teknologi", "inovasi", "keamanan", "ekspansi", "hijau",
    // Kata serapan Inggris umum di berita Indodax
    "surge", "gain", "high", "etf", "approval", "inflow", "whale", "listing",
];

const BEARISH_KEYWORDS: &[&str] = &[
    // Bahasa Indonesia (Indodax Berita & Market Signal)
    "turun", "anjlok", "koreksi", "melemah", "risiko", "waspada", "tekanan",
    "jatuh", "terancam", "bearish", "merah", "rugi", "jual", "likuidasi",
    "gugatan", "peretasan", "hack", "penurunan", "volatil", "krisis",
    // Kata serapan Inggris umum di berita Indodax
    "crash", "dump", "drop", "plunge", "sell-off", "outflow", "fear", "exploit",
];

/// Orkestrator utama endpoint `GET /api/news` — 100% bersumber langsung dari `https://indodax.com`.
pub async fn build_news_response() -> Result<NewsResponse, ClientError> {
    let now = IndodaxClient::now_unix_secs();
    if let Ok(guard) = NEWS_CACHE.get_or_init(|| Mutex::new(None)).lock() {
        if let Some((ts, cached)) = guard.as_ref() {
            if now - *ts < 25 {
                return Ok(cached.clone());
            }
        }
    }

    let client = shared_news_client();
    let indodax_client = IndodaxClient::new()?;

    // Seluruh sumber paralel 100% berasal dari domain resmi Indodax (blog.indodax.com & indodax.com)
    let (blog_res, pengumuman_res, summaries_res) = tokio::join!(
        fetch_rss_feed(
            &client,
            "Indodax Berita & Outlook",
            "https://blog.indodax.com/feed/"
        ),
        fetch_rss_feed(
            &client,
            "Pengumuman Resmi Indodax",
            "https://blog.indodax.com/category/pengumuman/feed/"
        ),
        indodax_client.fetch_summaries(),
    );

    let (active_indodax_pairs, indodax_sentiment) = match summaries_res {
        Ok(ref summaries) => {
            let pairs: HashSet<String> = summaries
                .tickers
                .keys()
                .filter_map(|k| k.strip_suffix("_idr").map(|b| format!("{}idr", b)))
                .collect();
            let sentiment = compute_indodax_market_sentiment(summaries);
            (pairs, sentiment)
        }
        Err(_) => (HashSet::new(), None),
    };

    let mut articles: Vec<NewsItem> = Vec::new();
    for batch in [blog_res, pengumuman_res] {
        if let Ok(items) = batch {
            articles.extend(items);
        }
    }

    // Urutkan berita dari publikasi terbaru (newest-first)
    articles.sort_by(|a, b| b.published_ts.cmp(&a.published_ts));

    // Hapus duplikat URL/judul antar kategori RSS Indodax
    let mut seen_links: HashSet<String> = HashSet::new();
    let mut seen_titles: HashSet<String> = HashSet::new();
    articles.retain(|item| {
        let link_ok = seen_links.insert(item.link.to_ascii_lowercase());
        let title_ok = seen_titles.insert(item.title.to_ascii_lowercase());
        link_ok && title_ok
    });

    // Verifikasi 100% setiap koin yang disebut berita benar-benar aktif di pasar IDR Indodax
    if !active_indodax_pairs.is_empty() {
        for art in &mut articles {
            art.mentioned_coins.retain(|base| {
                let p = format!("{}idr", base.to_ascii_lowercase());
                active_indodax_pairs.contains(&p)
            });
            art.primary_pair = art
                .mentioned_coins
                .first()
                .map(|b| format!("{}idr", b.to_ascii_lowercase()));
        }
    }

    articles.truncate(24);

    let updated_at = IndodaxClient::now_unix_secs();
    let coin_calls = build_coin_calls(&articles);

    let response = NewsResponse {
        fear_greed: indodax_sentiment,
        coin_calls,
        articles,
        updated_at,
    };

    if let Ok(mut guard) = NEWS_CACHE.get_or_init(|| Mutex::new(None)).lock() {
        *guard = Some((updated_at, response.clone()));
    }

    Ok(response)
}

/// Menghitung persentase koin IDR aktif Indodax yang sedang hijau (0–100) dari `/api/summaries`.
pub fn compute_indodax_green_pct(summaries: &IndodaxSummariesRaw) -> u8 {
    let mut green = 0.0_f64;
    let mut total = 0.0_f64;
    for (ticker_key, ticker) in &summaries.tickers {
        let Some(base) = ticker_key.strip_suffix("_idr") else {
            continue;
        };
        if STABLE_BASES.contains(&base) || ticker.last <= 0.0 || ticker.vol_idr < 10_000_000.0 {
            continue;
        }
        let pair = format!("{}idr", base);
        let p24 = summaries
            .prices_24h
            .get(&pair)
            .map(parse_value_to_f64)
            .unwrap_or(0.0);
        if p24 <= 0.0 {
            continue;
        }
        total += 1.0;
        if ticker.last > p24 {
            green += 1.0;
        }
    }
    if total < 1.0 {
        50
    } else {
        ((green / total) * 100.0).round().clamp(0.0, 100.0) as u8
    }
}

/// Menghitung Indeks Sentimen Pasar (0–100) 100% langsung dari data live seluruh koin IDR
/// di `https://indodax.com/api/summaries` (rasio koin hijau vs merah + rata-rata gerak 24 jam).
fn compute_indodax_market_sentiment(summaries: &IndodaxSummariesRaw) -> Option<FearGreedData> {
    let mut green_count: f64 = 0.0;
    let mut total_count: f64 = 0.0;
    let mut weighted_change_sum: f64 = 0.0;
    let mut weight_sum: f64 = 0.0;

    for (ticker_key, ticker) in &summaries.tickers {
        let Some(base) = ticker_key.strip_suffix("_idr") else {
            continue;
        };
        if STABLE_BASES.contains(&base) || ticker.last <= 0.0 || ticker.vol_idr < 10_000_000.0 {
            continue;
        }
        let pair = format!("{}idr", base);
        let p24 = summaries
            .prices_24h
            .get(&pair)
            .map(parse_value_to_f64)
            .unwrap_or(0.0);
        if p24 <= 0.0 {
            continue;
        }

        let change_pct = ((ticker.last - p24) / p24) * 100.0;
        total_count += 1.0;
        if change_pct > 0.0 {
            green_count += 1.0;
        }

        let w = ticker.vol_idr.sqrt();
        weighted_change_sum += change_pct.clamp(-25.0, 25.0) * w;
        weight_sum += w;
    }

    if total_count < 5.0 {
        return None;
    }

    let green_ratio = green_count / total_count; // 0.0 .. 1.0
    let avg_weighted_change = if weight_sum > 0.0 {
        weighted_change_sum / weight_sum
    } else {
        0.0
    };

    // Gabungkan 65% breadth (proporsi koin hijau Indodax) + 35% momentum rata-rata berbobot volume
    let momentum_component = ((avg_weighted_change + 10.0) / 20.0).clamp(0.0, 1.0);
    let score_f = (green_ratio * 65.0 + momentum_component * 35.0).clamp(5.0, 95.0);
    let value = score_f.round() as u8;
    let green_pct = (green_ratio * 100.0).round() as u8;

    let (classification, label_id) = match value {
        0..=24 => (
            format!("Extreme Fear · {}% Koin Hijau", green_pct),
            "Mayoritas pasar IDR Indodax sedang merah — area diskon, tetap tunggu pantulan teknikal.",
        ),
        25..=44 => (
            format!("Fear / Cemas · {}% Koin Hijau", green_pct),
            "Tekanan jual mendominasi Indodax — selektif pilih koin dengan Support & volume kuat.",
        ),
        45..=55 => (
            format!("Netral · {}% Koin Hijau", green_pct),
            "Kekuatan beli & jual di pasar IDR Indodax seimbang — fokus pada koin bervolume tinggi.",
        ),
        56..=74 => (
            format!("Optimis / Greed · {}% Koin Hijau", green_pct),
            "Mayoritas koin IDR Indodax menghijau — momentum scalping & trend-following sangat sehat.",
        ),
        _ => (
            format!("Extreme Greed · {}% Koin Hijau", green_pct),
            "Euforia kuat di pasar Indodax — hindari FOMO di pucuk dan amankan profit bertahap.",
        ),
    };

    Some(FearGreedData {
        value,
        classification,
        label_id: label_id.to_string(),
    })
}

async fn fetch_rss_feed(
    client: &Client,
    source: &str,
    url: &str,
) -> Result<Vec<NewsItem>, ClientError> {
    let xml = client
        .get(url)
        .send()
        .await
        .map_err(|e| ClientError(format!("Gagal mengambil RSS {}: {}", source, e)))?
        .error_for_status()
        .map_err(|e| ClientError(format!("Status error RSS {}: {}", source, e)))?
        .text()
        .await
        .map_err(|e| ClientError(format!("Gagal membaca teks RSS {}: {}", source, e)))?;

    // Batasi ukuran XML maksimal 512 KB untuk mencegah lonjakan memori (DoS guard)
    let bounded_xml = if xml.len() > 512 * 1024 {
        let mut end = 512 * 1024;
        while end > 0 && !xml.is_char_boundary(end) {
            end -= 1;
        }
        &xml[..end]
    } else {
        &xml
    };

    Ok(parse_rss_items(bounded_xml, source, 12))
}

fn parse_rss_items(xml: &str, source: &str, max_items: usize) -> Vec<NewsItem> {
    let mut items = Vec::new();
    let mut rest = xml;

    while items.len() < max_items {
        let Some(start) = rest.find("<item") else {
            break;
        };
        let after_open = &rest[start..];
        let Some(tag_end) = after_open.find('>') else {
            break;
        };
        let content_start = &after_open[tag_end + 1..];
        let Some(end) = content_start.find("</item>") else {
            break;
        };
        let item_body = &content_start[..end];
        rest = &content_start[end + 7..];

        let title = clean_xml_text(&extract_tag(item_body, "title").unwrap_or_default());
        let link = clean_xml_text(&extract_tag(item_body, "link").unwrap_or_default());
        let pub_date = clean_xml_text(&extract_tag(item_body, "pubDate").unwrap_or_default());
        let raw_desc = extract_tag(item_body, "description").unwrap_or_default();
        let summary = truncate_chars(&clean_xml_text(&raw_desc), 195);

        if title.is_empty() || !is_safe_http_url(&link) {
            continue;
        }

        let published_ts = parse_rfc2822_timestamp(&pub_date);
        let combined = format!("{} {}", title, summary);
        let (mentioned_coins, primary_pair) = detect_mentioned_coins(&combined);
        let (sentiment, sentiment_label) = classify_sentiment(&combined);

        let id = format!(
            "{}-{}",
            source.to_ascii_lowercase().replace(' ', "-"),
            items.len()
        );
        items.push(NewsItem {
            id,
            title,
            summary,
            link,
            source: source.to_string(),
            published_at: pub_date,
            published_ts,
            sentiment,
            sentiment_label,
            mentioned_coins,
            primary_pair,
        });
    }

    items
}

/// Validasi ketat: tautan berita hanya boleh berasal dari domain resmi Indodax
/// (`https://indodax.com/` atau `https://blog.indodax.com/`) — anti-XSS & anti-open-redirect.
fn is_safe_http_url(url: &str) -> bool {
    let lower = url.trim().to_ascii_lowercase();
    (lower.starts_with("https://indodax.com/")
        || lower.starts_with("https://www.indodax.com/")
        || lower.starts_with("https://blog.indodax.com/"))
        && url.len() <= 2048
}

fn shared_news_client() -> Client {
    NEWS_HTTP
        .get_or_init(|| {
            Client::builder()
                .timeout(Duration::from_secs(7))
                .pool_max_idle_per_host(4)
                .pool_idle_timeout(Duration::from_secs(15))
                .user_agent("IndodaxPulse/1.0")
                .build()
                .unwrap_or_else(|_| Client::new())
        })
        .clone()
}

fn sanitize_search_term(raw: &str) -> String {
    raw.chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == ' ' || *c == '-')
        .take(32)
        .collect::<String>()
        .trim()
        .to_ascii_lowercase()
}

fn text_matches_coin(text: &str, base_lower: &str, coin_name_lower: &str) -> bool {
    let (lower, token_strings) = tokenize_lower(text);
    let tokens: Vec<&str> = token_strings.iter().map(String::as_str).collect();

    if !coin_name_lower.is_empty()
        && coin_name_lower.len() >= 4
        && contains_keyword(&lower, &tokens, coin_name_lower)
    {
        return true;
    }
    let paren = format!("({})", base_lower);
    if lower.contains(&paren) {
        return true;
    }
    if base_lower.len() >= 3 && contains_keyword(&lower, &tokens, base_lower) {
        return true;
    }
    false
}

/// Mengambil Berita & Pengumuman Resmi Indodax KHUSUS untuk 1 koin tertentu (semua 400+ koin IDR).
/// Memanfaatkan pencarian RSS resmi `https://blog.indodax.com/?s={query}&feed=rss2` + cache 120 detik.
pub async fn build_coin_news_response(
    pair_lower: &str,
    raw_coin_name: Option<&str>,
) -> Result<CoinNewsResponse, ClientError> {
    let now = IndodaxClient::now_unix_secs();
    if let Ok(guard) = COIN_NEWS_CACHE
        .get_or_init(|| Mutex::new(HashMap::new()))
        .lock()
    {
        if let Some((ts, cached)) = guard.get(pair_lower) {
            if now - *ts < 120 {
                return Ok(cached.clone());
            }
        }
    }

    let base_lower = pair_lower.trim_end_matches("idr");
    let base_upper = base_lower.to_ascii_uppercase();
    let symbol = format!("{}/IDR", base_upper);
    let coin_name_clean = raw_coin_name
        .map(sanitize_search_term)
        .unwrap_or_default();

    let client = shared_news_client();

    let primary_q = if !coin_name_clean.is_empty() && coin_name_clean != base_lower {
        coin_name_clean.replace(' ', "+")
    } else {
        base_lower.to_string()
    };
    let primary_url = format!("https://blog.indodax.com/?s={}&feed=rss2", primary_q);
    let secondary_url = if primary_q != base_lower && base_lower.len() >= 3 {
        Some(format!("https://blog.indodax.com/?s={}&feed=rss2", base_lower))
    } else {
        None
    };

    let (res1, res2, general_res) = tokio::join!(
        fetch_rss_feed(&client, "Indodax Blog", &primary_url),
        async {
            match secondary_url {
                Some(ref u) => fetch_rss_feed(&client, "Indodax Blog", u).await,
                None => Ok(Vec::new()),
            }
        },
        fetch_rss_feed(
            &client,
            "Pengumuman Indodax",
            "https://blog.indodax.com/category/pengumuman/feed/"
        ),
    );

    let mut matched: Vec<NewsItem> = Vec::new();
    for batch in [res1, res2, general_res] {
        if let Ok(items) = batch {
            for item in items {
                let hay = format!("{} {}", item.title, item.summary);
                if text_matches_coin(&hay, base_lower, &coin_name_clean) {
                    matched.push(item);
                }
            }
        }
    }

    matched.sort_by(|a, b| b.published_ts.cmp(&a.published_ts));
    let mut seen_links: HashSet<String> = HashSet::new();
    matched.retain(|item| seen_links.insert(item.link.to_ascii_lowercase()));
    matched.truncate(8);

    // Analisis sentimen + deteksi peringatan keras (Delisting / Maintenance / Listing Baru Volatil)
    let mut bull = 0usize;
    let mut bear = 0usize;
    let mut risk_alert: Option<String> = None;

    for art in &matched {
        let lower = format!("{} {}", art.title, art.summary).to_ascii_lowercase();
        if lower.contains("delist")
            || lower.contains("suspend")
            || lower.contains("special treatment")
            || lower.contains("penghentian")
            || lower.contains("migrasi")
            || lower.contains("maintenance")
        {
            risk_alert = Some(format!(
                "PERINGATAN PENGUMUMAN RESMI INDODAX: \"{}\" — cek detailnya sebelum transaksi!",
                art.title
            ));
            bear += 2;
        } else if lower.contains("listing di indodax") && risk_alert.is_none() {
            risk_alert = Some(format!(
                "Koin berstatus Listing Baru Indodax (\"{}\") — koin baru listing sangat rawan pompa lalu banting ekstrem (pump & dump). Wajib disiplin SL ketat!",
                art.title
            ));
        }

        if art.sentiment == "bullish" {
            bull += 1;
        } else if art.sentiment == "bearish" {
            bear += 1;
        }
    }

    let (sentiment, sentiment_label) = if bear > bull {
        ("bearish".to_string(), "Waspada / Negatif".to_string())
    } else if bull > bear {
        ("bullish".to_string(), "Katalis Positif".to_string())
    } else if matched.is_empty() {
        (
            "neutral".to_string(),
            "Tidak Ada Berita Khusus di Indodax".to_string(),
        )
    } else {
        ("neutral".to_string(), "Netral / Informatif".to_string())
    };

    let response = CoinNewsResponse {
        pair: pair_lower.to_string(),
        symbol,
        base_asset: base_upper,
        sentiment,
        sentiment_label,
        risk_alert,
        articles: matched,
        updated_at: now,
    };

    if let Ok(mut guard) = COIN_NEWS_CACHE
        .get_or_init(|| Mutex::new(HashMap::new()))
        .lock()
    {
        if guard.len() > 100 {
            guard.clear();
        }
        guard.insert(pair_lower.to_string(), (now, response.clone()));
    }

    Ok(response)
}

fn parse_rfc2822_timestamp(raw: &str) -> i64 {
    let parts: Vec<&str> = raw.split_whitespace().collect();
    if parts.len() < 5 {
        return 0;
    }
    let offset = if parts[0].ends_with(',') { 1 } else { 0 };
    if parts.len() < offset + 4 {
        return 0;
    }
    let day: i64 = parts[offset].parse().unwrap_or(0);
    let month: i64 = match parts[offset + 1].to_ascii_lowercase().as_str() {
        "jan" => 1,
        "feb" => 2,
        "mar" => 3,
        "apr" => 4,
        "may" => 5,
        "jun" => 6,
        "jul" => 7,
        "aug" => 8,
        "sep" => 9,
        "oct" => 10,
        "nov" => 11,
        "dec" => 12,
        _ => return 0,
    };
    let year: i64 = parts[offset + 2].parse().unwrap_or(0);
    let time_parts: Vec<&str> = parts[offset + 3].split(':').collect();
    if time_parts.len() < 2 || day <= 0 || year < 2000 {
        return 0;
    }
    let hour: i64 = time_parts[0].parse().unwrap_or(0);
    let minute: i64 = time_parts[1].parse().unwrap_or(0);
    let second: i64 = time_parts.get(2).and_then(|s| s.parse().ok()).unwrap_or(0);

    let y = year - if month <= 2 { 1 } else { 0 };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = y - era * 400;
    let m_adj = if month > 2 { month - 3 } else { month + 9 };
    let doy = (153 * m_adj + 2) / 5 + day - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    let days = era * 146097 + doe - 719468;

    let mut utc_secs = days * 86400 + hour * 3600 + minute * 60 + second;

    if let Some(tz) = parts.get(offset + 4) {
        if tz.len() == 5 && (tz.starts_with('+') || tz.starts_with('-')) {
            let sign: i64 = if tz.starts_with('+') { 1 } else { -1 };
            let tz_h: i64 = tz[1..3].parse().unwrap_or(0);
            let tz_m: i64 = tz[3..5].parse().unwrap_or(0);
            utc_secs -= sign * (tz_h * 3600 + tz_m * 60);
        }
    }

    utc_secs
}

fn extract_tag(block: &str, tag: &str) -> Option<String> {
    let open = format!("<{}", tag);
    let close = format!("</{}>", tag);
    let start_idx = block.find(&open)?;
    let after_open = &block[start_idx + open.len()..];
    let gt_idx = after_open.find('>')?;
    let body = &after_open[gt_idx + 1..];
    let end_idx = body.find(&close)?;
    Some(body[..end_idx].to_string())
}

fn clean_xml_text(raw: &str) -> String {
    let trimmed = raw.trim();
    let without_cdata = trimmed
        .strip_prefix("<![CDATA[")
        .and_then(|s| s.strip_suffix("]]>"))
        .unwrap_or(trimmed);

    let decoded = without_cdata
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&#8217;", "'")
        .replace("&#8216;", "'")
        .replace("&#8220;", "\"")
        .replace("&#8221;", "\"")
        .replace("&#8211;", "-")
        .replace("&#8212;", "-")
        .replace("&nbsp;", " ");

    let mut plain = String::with_capacity(decoded.len());
    let mut in_tag = false;
    for ch in decoded.chars() {
        match ch {
            '<' => in_tag = true,
            '>' => {
                in_tag = false;
                plain.push(' ');
            }
            _ if !in_tag => plain.push(ch),
            _ => {}
        }
    }

    plain.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn truncate_chars(text: &str, max_chars: usize) -> String {
    if text.chars().count() <= max_chars {
        return text.to_string();
    }
    let clipped: String = text.chars().take(max_chars).collect();
    format!("{}...", clipped.trim_end())
}

fn contains_keyword(lower: &str, tokens: &[&str], kw: &str) -> bool {
    if kw.contains(' ') {
        lower.contains(kw)
    } else {
        tokens.contains(&kw)
    }
}

fn tokenize_lower(text: &str) -> (String, Vec<String>) {
    let lower = text.to_ascii_lowercase();
    let tokens: Vec<String> = lower
        .split(|c: char| !c.is_ascii_alphanumeric())
        .filter(|t| !t.is_empty())
        .map(String::from)
        .collect();
    (lower, tokens)
}

fn detect_mentioned_coins(text: &str) -> (Vec<String>, Option<String>) {
    let (lower, token_strings) = tokenize_lower(text);
    let tokens: Vec<&str> = token_strings.iter().map(String::as_str).collect();

    let mut mentioned = Vec::new();
    let mut primary_pair = None;

    for &(pair, _symbol, base, keywords) in NEWS_COIN_DICTIONARY {
        if keywords.iter().any(|&kw| contains_keyword(&lower, &tokens, kw)) {
            mentioned.push(base.to_string());
            if primary_pair.is_none() {
                primary_pair = Some(pair.to_string());
            }
        }
    }

    (mentioned, primary_pair)
}

fn classify_sentiment(text: &str) -> (String, String) {
    let (lower, token_strings) = tokenize_lower(text);
    let tokens: Vec<&str> = token_strings.iter().map(String::as_str).collect();

    let bull_hits = BULLISH_KEYWORDS
        .iter()
        .filter(|&&kw| contains_keyword(&lower, &tokens, kw))
        .count();
    let bear_hits = BEARISH_KEYWORDS
        .iter()
        .filter(|&&kw| contains_keyword(&lower, &tokens, kw))
        .count();

    if bull_hits > bear_hits {
        ("bullish".to_string(), "Katalis Positif".to_string())
    } else if bear_hits > bull_hits {
        ("bearish".to_string(), "Sentimen Hati-hati".to_string())
    } else {
        ("neutral".to_string(), "Info Indodax".to_string())
    }
}

fn build_coin_calls(articles: &[NewsItem]) -> Vec<NewsCoinCall> {
    struct Acc {
        pair: String,
        symbol: String,
        base_asset: String,
        mentions: usize,
        bullish_count: usize,
        bearish_count: usize,
        headline: String,
        source: String,
        link: String,
    }

    let mut map: HashMap<String, Acc> = HashMap::new();

    for art in articles {
        for base in &art.mentioned_coins {
            let Some(&(pair, symbol, _, _)) = NEWS_COIN_DICTIONARY
                .iter()
                .find(|&&(_, _, b, _)| b == base.as_str())
            else {
                continue;
            };

            let entry = map.entry(pair.to_string()).or_insert_with(|| Acc {
                pair: pair.to_string(),
                symbol: symbol.to_string(),
                base_asset: base.clone(),
                mentions: 0,
                bullish_count: 0,
                bearish_count: 0,
                headline: art.title.clone(),
                source: art.source.clone(),
                link: art.link.clone(),
            });

            entry.mentions += 1;
            if art.sentiment == "bullish" {
                if entry.bullish_count == 0 {
                    entry.headline = art.title.clone();
                    entry.source = art.source.clone();
                    entry.link = art.link.clone();
                }
                entry.bullish_count += 1;
            } else if art.sentiment == "bearish" {
                entry.bearish_count += 1;
            }
        }
    }

    let mut calls: Vec<NewsCoinCall> = map
        .into_values()
        .map(|a| {
            let call_type = if a.bullish_count > a.bearish_count {
                "POTENSI NAIK"
            } else if a.bearish_count > a.bullish_count {
                "WASPADA"
            } else {
                "PANTAU KETAT"
            }
            .to_string();

            NewsCoinCall {
                pair: a.pair,
                symbol: a.symbol,
                base_asset: a.base_asset,
                mentions: a.mentions,
                bullish_count: a.bullish_count,
                bearish_count: a.bearish_count,
                call_type,
                headline: a.headline,
                source: a.source,
                link: a.link,
            }
        })
        .collect();

    calls.sort_by(|a, b| {
        b.bullish_count
            .cmp(&a.bullish_count)
            .then_with(|| b.mentions.cmp(&a.mentions))
    });
    calls.truncate(8);
    calls
}
