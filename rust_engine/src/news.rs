//! Modul Berita Pasar Crypto & Sentimen 100% Resmi dari Indodax (`https://indodax.com`).
//! Menarik 3 feed resmi Indodax + data live `/api/summaries` secara paralel tanpa platform luar:
//! 1. `https://indodax.com/academy/category/berita/feed/` (Indodax Berita — Bahasa Indonesia)
//! 2. `https://indodax.com/academy/category/market-signal/feed/` (Indodax Market Signal)
//! 3. `https://indodax.com/academy/feed/` (Indodax Academy)
//! 4. `https://indodax.com/api/summaries` (Verifikasi koin aktif + Indeks Sentimen Pasar Indodax 0–100)

use crate::indodax_client::{ClientError, IndodaxClient};
use crate::models::{
    parse_value_to_f64, FearGreedData, IndodaxSummariesRaw, NewsCoinCall, NewsItem, NewsResponse,
};
use reqwest::Client;
use std::collections::{HashMap, HashSet};
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

/// Cache memori ringan 120 detik untuk berita Indodax agar `/api/market` tidak berulang kali
/// mengunduh RSS pada setiap polling 1,5 detik.
static NEWS_CACHE: OnceLock<Mutex<Option<(i64, Vec<NewsItem>)>>> = OnceLock::new();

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
    let client = Client::builder()
        .timeout(Duration::from_secs(6))
        .user_agent("Mozilla/5.0 (compatible; IndodaxPulse/1.0)")
        .build()
        .map_err(|e| ClientError(format!("Gagal membuat HTTP client berita Indodax: {}", e)))?;

    let indodax_client = IndodaxClient::new()?;

    // Seluruh 4 sumber paralel 100% berasal dari domain resmi https://indodax.com
    let (berita_res, signal_res, academy_res, summaries_res) = tokio::join!(
        fetch_rss_feed(
            &client,
            "Indodax Berita",
            "https://indodax.com/academy/category/berita/feed/"
        ),
        fetch_rss_feed(
            &client,
            "Indodax Market Signal",
            "https://indodax.com/academy/category/market-signal/feed/"
        ),
        fetch_rss_feed(
            &client,
            "Indodax Academy",
            "https://indodax.com/academy/feed/"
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
    for batch in [berita_res, signal_res, academy_res] {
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

    // Simpan ke cache memori agar `/api/market` dapat membaca sentimen berita koin secara instan
    let updated_at = IndodaxClient::now_unix_secs();
    if let Ok(mut guard) = NEWS_CACHE.get_or_init(|| Mutex::new(None)).lock() {
        *guard = Some((updated_at, articles.clone()));
    }

    let coin_calls = build_coin_calls(&articles);

    Ok(NewsResponse {
        fear_greed: indodax_sentiment,
        coin_calls,
        articles,
        updated_at,
    })
}

/// Mengambil sentimen berita resmi Indodax terbaru untuk satu koin tertentu (misal `"solidr"`)
/// menggunakan cache 120 detik + timeout pendek 2,5 detik agar tidak memperlambat `/api/market`.
pub async fn get_coin_news_sentiment(pair_lower: &str) -> (String, Option<String>) {
    let now = IndodaxClient::now_unix_secs();
    let cached_articles = NEWS_CACHE
        .get_or_init(|| Mutex::new(None))
        .lock()
        .ok()
        .and_then(|g| {
            g.as_ref()
                .filter(|(ts, _)| now - *ts < 120)
                .map(|(_, list)| list.clone())
        });

    let articles = if let Some(list) = cached_articles {
        list
    } else {
        let Ok(client) = Client::builder()
            .timeout(Duration::from_millis(2500))
            .user_agent("Mozilla/5.0 (compatible; IndodaxPulse/1.0)")
            .build()
        else {
            return ("neutral".to_string(), None);
        };

        let (berita_res, signal_res) = tokio::join!(
            fetch_rss_feed(
                &client,
                "Indodax Berita",
                "https://indodax.com/academy/category/berita/feed/"
            ),
            fetch_rss_feed(
                &client,
                "Indodax Market Signal",
                "https://indodax.com/academy/category/market-signal/feed/"
            ),
        );

        let mut fresh = Vec::new();
        if let Ok(b) = berita_res {
            fresh.extend(b);
        }
        if let Ok(s) = signal_res {
            fresh.extend(s);
        }
        fresh.sort_by(|a, b| b.published_ts.cmp(&a.published_ts));

        if !fresh.is_empty() {
            if let Ok(mut guard) = NEWS_CACHE.get_or_init(|| Mutex::new(None)).lock() {
                *guard = Some((now, fresh.clone()));
            }
        }
        fresh
    };

    let base_upper = pair_lower.trim_end_matches("idr").to_ascii_uppercase();
    let mut bull = 0usize;
    let mut bear = 0usize;
    let mut headline: Option<String> = None;

    for art in &articles {
        if art.mentioned_coins.iter().any(|c| c == &base_upper) {
            if headline.is_none() {
                headline = Some(art.title.clone());
            }
            if art.sentiment == "bullish" {
                bull += 1;
            } else if art.sentiment == "bearish" {
                bear += 1;
                // Prioritaskan menampilkan headline bernada peringatan bila ada
                headline = Some(art.title.clone());
            }
        }
    }

    let sentiment = if bear > bull {
        "bearish"
    } else if bull > bear {
        "bullish"
    } else {
        "neutral"
    };

    (sentiment.to_string(), headline)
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

    Ok(parse_rss_items(&xml, source, 12))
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

fn is_safe_http_url(url: &str) -> bool {
    let lower = url.trim().to_ascii_lowercase();
    (lower.starts_with("https://") || lower.starts_with("http://")) && url.len() <= 2048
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
