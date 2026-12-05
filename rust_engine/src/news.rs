//! Modul Berita Pasar Crypto Real-Time & "Calling Koin dari Berita Hari Ini".
//! Menarik feed resmi Indodax Academy (`https://indodax.com/academy/feed/`) bersama
//! Cointelegraph, Decrypt, dan CryptoNews, serta memverifikasi setiap koin terhadap
//! daftar pasar aktif `https://indodax.com/api/summaries` agar 100% koin valid di Indodax.

use crate::indodax_client::{ClientError, IndodaxClient};
use crate::models::{FearGreedData, NewsCoinCall, NewsItem, NewsResponse};
use reqwest::Client;
use serde::Deserialize;
use std::collections::{HashMap, HashSet};
use std::time::Duration;

/// Kamus koin IDR aktif di Indodax (seluruhnya terverifikasi terhadap `/api/summaries`).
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

const BULLISH_KEYWORDS: &[&str] = &[
    // Bahasa Inggris
    "surge", "surges", "rally", "rallies", "bullish", "breakout", "soar", "soars",
    "jump", "jumps", "gain", "gains", "high", "record", "etf", "approval", "approved",
    "adoption", "partnership", "upgrade", "launch", "launches", "inflow", "inflows",
    "buy", "buying", "accumulation", "accumulate", "rebound", "recovery", "boom",
    "listing", "institutional", "whale", "milestone", "outperforms", "upward",
    // Bahasa Indonesia (Indodax Academy)
    "naik", "melonjak", "menguat", "rekor", "tertinggi", "akumulasi", "peluang",
    "positif", "meningkat", "tumbuh", "cuan", "beli",
];

const BEARISH_KEYWORDS: &[&str] = &[
    // Bahasa Inggris
    "crash", "crashes", "dump", "dumps", "plunge", "plunges", "drop", "drops",
    "bearish", "sell-off", "selloff", "hack", "hacked", "exploit", "lawsuit",
    "sec", "ban", "banned", "outflow", "outflows", "liquidation", "liquidations",
    "fear", "slump", "decline", "falls", "falling", "warning", "risk", "scam",
    "fraud", "bankruptcy", "collapse", "downward", "tumbles", "sinks",
    // Bahasa Indonesia (Indodax Academy)
    "turun", "anjlok", "koreksi", "melemah", "risiko", "waspada", "tekanan", "jatuh",
];

#[derive(Debug, Deserialize)]
struct FngApiResponse {
    #[serde(default)]
    data: Vec<FngEntry>,
}

#[derive(Debug, Deserialize)]
struct FngEntry {
    #[serde(default)]
    value: String,
    #[serde(default)]
    value_classification: String,
}

/// Orkestrator utama endpoint `GET /api/news`.
pub async fn build_news_response() -> Result<NewsResponse, ClientError> {
    let client = Client::builder()
        .timeout(Duration::from_secs(6))
        .user_agent("Mozilla/5.0 (compatible; IndodaxPulse/1.0)")
        .build()
        .map_err(|e| ClientError(format!("Gagal membuat HTTP client berita: {}", e)))?;

    let indodax_client = IndodaxClient::new()?;

    let (idx_news_res, ct_res, dec_res, cn_res, fng_res, summaries_res) = tokio::join!(
        fetch_rss_feed(&client, "Indodax Academy", "https://indodax.com/academy/feed/"),
        fetch_rss_feed(&client, "Cointelegraph", "https://cointelegraph.com/rss"),
        fetch_rss_feed(&client, "Decrypt", "https://decrypt.co/feed"),
        fetch_rss_feed(&client, "CryptoNews", "https://cryptonews.com/news/feed/"),
        fetch_fear_greed(&client),
        indodax_client.fetch_summaries(),
    );

    // Kumpulkan daftar pair `*_idr` yang BENAR-BENAR aktif di Indodax saat ini
    let active_indodax_pairs: HashSet<String> = summaries_res
        .map(|s| {
            s.tickers
                .keys()
                .filter_map(|k| k.strip_suffix("_idr").map(|b| format!("{}idr", b)))
                .collect()
        })
        .unwrap_or_default();

    let mut articles: Vec<NewsItem> = Vec::new();
    for batch in [idx_news_res, ct_res, dec_res, cn_res] {
        if let Ok(items) = batch {
            articles.extend(items);
        }
    }

    // Urutkan seluruh berita dari waktu publikasi TERBARU (real-time newest-first)
    articles.sort_by(|a, b| b.published_ts.cmp(&a.published_ts));

    // Hapus duplikat judul persis agar berita selalu segar & beragam
    let mut seen_titles: HashSet<String> = HashSet::new();
    articles.retain(|item| {
        let key = item.title.to_ascii_lowercase();
        seen_titles.insert(key)
    });

    // Pastikan setiap koin yang ditautkan pada berita & coin_calls benar-benar aktif di Indodax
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

    articles.truncate(26);

    let coin_calls = build_coin_calls(&articles);
    let fear_greed = fng_res.ok().flatten();
    let updated_at = IndodaxClient::now_unix_secs();

    Ok(NewsResponse {
        fear_greed,
        coin_calls,
        articles,
        updated_at,
    })
}

async fn fetch_fear_greed(client: &Client) -> Result<Option<FearGreedData>, ClientError> {
    let res = client
        .get("https://api.alternative.me/fng/?limit=1")
        .send()
        .await
        .map_err(|e| ClientError(format!("Gagal ambil Fear & Greed: {}", e)))?
        .error_for_status()
        .map_err(|e| ClientError(format!("Status error Fear & Greed: {}", e)))?
        .json::<FngApiResponse>()
        .await
        .map_err(|e| ClientError(format!("Parse error Fear & Greed: {}", e)))?;

    let Some(entry) = res.data.into_iter().next() else {
        return Ok(None);
    };

    let value: u8 = entry.value.trim().parse().unwrap_or(50);
    let label_id = match value {
        0..=24 => "Ketakutan Ekstrem (Area Diskon / Hati-hati)",
        25..=44 => "Cemas / Fear (Investor Mulai Berhati-hati)",
        45..=55 => "Netral (Pasar Seimbang)",
        56..=74 => "Optimis / Greed (Momentum Naik Aktif)",
        _ => "Serakah Ekstrem (Rawan Koreksi / Ambil Untung)",
    }
    .to_string();

    Ok(Some(FearGreedData {
        value,
        classification: entry.value_classification,
        label_id,
    }))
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

    Ok(parse_rss_items(&xml, source, 10))
}

/// Parser RSS ringan murni Rust (tanpa crate XML berat) untuk mengekstrak `<item>`.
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
        let summary = truncate_chars(&clean_xml_text(&raw_desc), 190);

        if title.is_empty() || !is_safe_http_url(&link) {
            continue;
        }

        let published_ts = parse_rfc2822_timestamp(&pub_date);
        let combined = format!("{} {}", title, summary);
        let (mentioned_coins, primary_pair) = detect_mentioned_coins(&combined);
        let (sentiment, sentiment_label) = classify_sentiment(&combined);

        let id = format!("{}-{}", source.to_ascii_lowercase(), items.len());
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

/// Validasi ketat URL eksternal agar hanya menerima protokol `https://` atau `http://` (anti-XSS).
fn is_safe_http_url(url: &str) -> bool {
    let lower = url.trim().to_ascii_lowercase();
    (lower.starts_with("https://") || lower.starts_with("http://")) && url.len() <= 2048
}

/// Parser ringan timestamp RFC-2822 (contoh: `"Sat, 05 Dec 2026 02:30:00 +0000"`) ke UNIX detik
/// tanpa menambah dependency crate waktu agar build Vercel tetap cepat.
fn parse_rfc2822_timestamp(raw: &str) -> i64 {
    let parts: Vec<&str> = raw.split_whitespace().collect();
    if parts.len() < 5 {
        return 0;
    }
    // Deteksi apakah elemen pertama nama hari ("Sat,") atau langsung tanggal ("05")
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

    // Hitung hari sejak 1970-01-01 (algoritma Howard Hinnant)
    let y = year - if month <= 2 { 1 } else { 0 };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = y - era * 400;
    let m_adj = if month > 2 { month - 3 } else { month + 9 };
    let doy = (153 * m_adj + 2) / 5 + day - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    let days = era * 146097 + doe - 719468;

    let mut utc_secs = days * 86400 + hour * 3600 + minute * 60 + second;

    // Sesuaikan offset timezone (misal "+0700" atau "-0500")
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
    // 1. Lepas pembungkus CDATA jika ada
    let trimmed = raw.trim();
    let without_cdata = trimmed
        .strip_prefix("<![CDATA[")
        .and_then(|s| s.strip_suffix("]]>"))
        .unwrap_or(trimmed);

    // 2. Dekode entitas HTML umum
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

    // 3. Hapus tag HTML tersisa (misal <p>, <img>, <a ...>)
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

    // 4. Rapikan spasi ganda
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
        ("neutral".to_string(), "Info Pasar".to_string())
    }
}

/// Mengagregasi berita yang menyebut koin tertentu menjadi kartu "Calling Koin dari Berita Hari Ini".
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
                // Prioritaskan headline bullish sebagai pemicu utama calling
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

    // Urutkan: koin dengan katalis positif terbanyak & sorotan berita paling banyak di paling atas
    calls.sort_by(|a, b| {
        b.bullish_count
            .cmp(&a.bullish_count)
            .then_with(|| b.mentions.cmp(&a.mentions))
    });
    calls.truncate(8);
    calls
}
