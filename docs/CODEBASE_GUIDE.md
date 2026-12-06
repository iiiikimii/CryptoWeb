# Dokumentasi Bedah Kode & Arsitektur (`CODEBASE_GUIDE.md`)

Panduan belajar lengkap bagi developer yang ingin membedah arsitektur **Hybrid Rust (Vercel Native Serverless) + React TypeScript + Tailwind CSS** pada **IndodaxPulse**, memahami mengapa 100% data diambil secara eksklusif dari `https://indodax.com`, serta mempelajari rumus matematika seluruh 7 indikator teknikal di Rust.

---

## 1. Diagram Alur Data (100% Sumber Resmi `indodax.com`)

Seluruh endpoint backend Rust berkomunikasi **hanya dengan domain resmi `https://indodax.com`** tanpa ketergantungan API bursa lain maupun data dummy:

```mermaid
flowchart LR
    subgraph Indodax["100% Sumber Resmi https://indodax.com"]
        I1["/tradingview/history_v2<br/>(OHLCV Candlestick)"]
        I2["/api/depth/{pair}<br/>(Orderbook Bid/Ask)"]
        I3["/api/trades/{pair}<br/>(Transaksi Terakhir)"]
        I4["/api/summaries<br/>(430+ Koin IDR & 24h/7d)"]
        I5["/academy/category/berita/feed/<br/>/market-signal/feed/ & /academy/feed/<br/>(Berita Resmi Indodax ID)"]
    end

    subgraph Vercel["Vercel Serverless Rust + Edge CDN"]
        CDN["Edge Cache + Security Headers<br/>market/screener: 1s | news: 15s<br/>CSP, HSTS, X-Frame-Options"]
        API["/api/market.rs<br/>/api/screener.rs<br/>/api/news.rs<br/>(HTTP Handler Tipis)"]
        ENG["rust_engine Library<br/>- tokio::try_join! / join!<br/>- Live Candle Sync<br/>- 7 Indikator f64 + Entry Plan<br/>- Daily Picks + Sparklines<br/>- Indodax Sentiment & News Calls"]
    end

    subgraph Browser["Frontend React + Vite (Desktop, iOS & Android)"]
        HOOKS["useMarketData (1,5s / 3s)<br/>useMarketNews (15s)<br/>useFavorites (localStorage)"]
        UI["4-Tab Modern App Shell<br/>FavoritesBar, SignalSummary,<br/>PriceChart, RsiPanel, DeepAnalysis,<br/>Orderbook, Calc/Paper, NewsHub, CoinRadar"]
    end

    Browser -->|"GET /api/market, /screener, /news"| CDN
    CDN --> API
    API --> ENG
    ENG <-->|"HTTP Paralel (rustls-tls)"| I1
    ENG <-->|"HTTP Paralel (rustls-tls)"| I2
    ENG <-->|"HTTP Paralel (rustls-tls)"| I3
    ENG <-->|"HTTP Paralel (rustls-tls)"| I4
    ENG <-->|"HTTP Paralel (rustls-tls)"| I5
    ENG -->|"JSON Ringkas (camelCase)"| API
    API --> CDN
    CDN --> HOOKS
    HOOKS --> UI
```

---

## 2. Struktur Folder & Tanggung Jawab File (Clean Architecture)

Proyek memisahkan lapisan **HTTP Transport (`/api`)**, **Domain & Matematika (`/rust_engine`)**, **Aset Publik (`/public`)**, dan **UI Presentation (`/src`)**:

### A. Konfigurasi & Aset Root
- [`Cargo.toml`](../Cargo.toml) — Mendefinisikan `[lib] name = "rust_engine"` dan 4 binary serverless (`api/market.rs`, `api/screener.rs`, `api/news.rs`, `api/forecast.rs`) dengan crate ringan (`reqwest` fitur `rustls-tls`, `tokio` minimal, `serde`, `serde_json`, `vercel_runtime = "2"`).
- [`vercel.json`](../vercel.json) — Mengatur build Vite (`dist/`), batas durasi fungsi Rust (`maxDuration: 10`), header keamanan produksi (`CSP`, `HSTS`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`), serta aturan CDN `Cache-Control` (`1s` untuk harga/screener, `15s` untuk berita).
- [`public/images/logo.jpg`](../public/images/logo.jpg) — Logo brand teroptimasi (512×512, ~34 KB) untuk Header, Footer, Favicon, dan ikon *Add to Home Screen* iOS/Android.

### B. Entrypoint Serverless Rust (`/api`)
Setiap file di `/api` sangat tipis — hanya mengurai HTTP request, memanggil `rust_engine`, lalu mengembalikan `Response<ResponseBody>`:
- [`api/market.rs`](../api/market.rs) — `GET /api/market?pair=solidr&tf=1` (Cache CDN `s-maxage=1, stale-while-revalidate=1`).
- [`api/screener.rs`](../api/screener.rs) — `GET /api/screener` (mengembalikan seluruh 430+ koin IDR + Top 6 Saran Buy Harian).
- [`api/news.rs`](../api/news.rs) — `GET /api/news` (Cache CDN `s-maxage=30, stale-while-revalidate=60`).
- [`api/forecast.rs`](../api/forecast.rs) — `GET /api/forecast` (Radar Proyeksi Multi-Timeframe 15m/1H/4H & Esok Hari H+1, Cache CDN `s-maxage=60, stale-while-revalidate=120`).

### C. Library Inti Rust (`/rust_engine/src`)
- [`rust_engine/src/forecast.rs`](../rust_engine/src/forecast.rs) — Mesin proyeksi multi-timeframe (menit, jam, esok hari H+1) berbasis OHLCV resmi Indodax `15m` & `1H` (240 candle) + agregasi `4H`, deteksi Higher-Low, penyelarasan BTC/IDR, estimasi waktu berbasis ATR riil, dan cache memori 55 detik.
- [`rust_engine/src/models.rs`](../rust_engine/src/models.rs) — Seluruh struct DTO Indodax (dengan custom deserializer fleksibel angka/string) dan struct JSON respons frontend (`MarketResponse`, `DeepAnalysis`, `ScreenerResponse`, `DailyBuyPick`, `NewsResponse`, `NewsCoinCall`, `FearGreedData`).
- [`rust_engine/src/indodax_client.rs`](../rust_engine/src/indodax_client.rs) — Fetcher HTTP (`reqwest` + `rustls-tls`, timeout 6 detik) ke 4 endpoint resmi `https://indodax.com`, termasuk pengurutan menaik & deduplikasi timestamp candle.
- [`rust_engine/src/indicators.rs`](../rust_engine/src/indicators.rs) — Implementasi murni `f64` untuk seluruh 7 indikator teknikal + mesin skor konfluensi 0–100 + generator zona Entry Bertahap (40%/60%), TP1, TP2, SL (ATR), dan Classic Pivot Points (`S2`, `S1`, `P`, `R1`, `R2`).
- [`rust_engine/src/orderbook.rs`](../rust_engine/src/orderbook.rs) — Analisis 25 antrean Bid/Ask berbasis Rupiah (`harga × volume`), deteksi Whale Wall (Support/Resistance terkuat), dan kecepatan transaksi 1 menit terakhir.
- [`rust_engine/src/news.rs`](../rust_engine/src/news.rs) — Parser RSS murni Rust (tanpa crate XML tambahan) untuk 3 feed resmi Indodax (`Indodax Berita`, `Indodax Market Signal`, `Indodax Academy`), parser tanggal RFC-2822 (pengurutan *newest-first*), validasi ketat URL `http(s)://` anti-XSS, verifikasi koin terhadap `/api/summaries`, serta kalkulator **Indeks Sentimen Pasar Indodax (0–100)**.
- [`rust_engine/src/lib.rs`](../rust_engine/src/lib.rs) — Sanitasi input ketat (`sanitize_pair` maks 20 karakter alfanumerik), sinkronisasi live ticker ke candle aktif terakhir (*live candle sync*), generator kurva `sparkline` 7-titik deterministik, sistem skor **Saran Buy Hari Ini**, dan orkestrator paralel `tokio::try_join!`.

### D. Frontend React + TypeScript (`/src`)
- **Hooks:**
  - [`src/hooks/useMarketData.ts`](../src/hooks/useMarketData.ts) — Polling cepat **1,5 detik** (`/api/market`) & **3 detik** (`/api/screener`), jeda otomatis saat tab di-background + wake instan (`visibilitychange` & `online`), serta fallback cache memori + `sessionStorage` (`reconnecting` tanpa blank screen).
  - [`src/hooks/useMarketNews.ts`](../src/hooks/useMarketNews.ts) — Polling berita resmi Indodax tiap **30 detik** + cache `sessionStorage`.
  - [`src/hooks/useMarketForecast.ts`](../src/hooks/useMarketForecast.ts) — Polling proyeksi multi-timeframe `/api/forecast` tiap **60 detik** + validasi skema `sessionStorage`.
  - [`src/hooks/useFavorites.ts`](../src/hooks/useFavorites.ts) — Menyimpan daftar Koin Favorit di `localStorage` (`indodax_favorite_coins_v1`).
- **Komponen UI Reusable & Proteksi:**
  - [`src/components/common/ErrorBoundary.tsx`](../src/components/common/ErrorBoundary.tsx) — Penjaga anti-crash / anti-layar-kosong.
  - [`src/components/common/InfoTooltip.tsx`](../src/components/common/InfoTooltip.tsx) — Tooltip `?` edukatif (hover desktop & tap mobile).
  - [`src/components/common/Sparkline.tsx`](../src/components/common/Sparkline.tsx) — Grafik mini SVG Bezier halus untuk setiap koin.
  - [`src/components/common/TokenAvatar.tsx`](../src/components/common/TokenAvatar.tsx) — Avatar identitas visual koin.
- **Komponen Fitur Utama:**
  - [`src/components/layout/Header.tsx`](../src/components/layout/Header.tsx) & [`BeginnerGuideModal.tsx`](../src/components/layout/BeginnerGuideModal.tsx) — Header dengan logo `logo.jpg`, Search Bar 430+ koin (shortcut `/`), dan modal panduan 1-2-3.
  - [`src/components/screener/FavoritesBar.tsx`](../src/components/screener/FavoritesBar.tsx) — Kartu Koin Favorit di bagian paling atas halaman awal lengkap dengan grafik mini.
  - [`src/components/analysis/SignalSummary.tsx`](../src/components/analysis/SignalSummary.tsx) — Hero koin aktif, kilas harga live hijau/merah, verdict (`PELUANG BELI` / `SIAP JUAL` / `TUNGGU DULU`), 3 checklist, dan TP/SL real-time.
  - [`src/components/chart/PriceChart.tsx`](../src/components/chart/PriceChart.tsx) — Candlestick `lightweight-charts` (`attributionLogo: false`, `vertTouchDrag: false` agar bebas scroll-trap di HP) + garis **EMA 9 (Biru)**, **EMA 21 (Oranye)**, dan **EMA 50 (Ungu putus-putus)**.
  - [`src/components/chart/RsiPanel.tsx`](../src/components/chart/RsiPanel.tsx) — Panel RSI(14) dengan grafik garis SVG 60 candle terakhir, batas putus-putus 30 & 70, serta legenda warna garis (**Hijau `< 30`**, **Biru `30–70`**, **Merah `> 70`**).
  - [`src/components/analysis/DeepAnalysisPanel.tsx`](../src/components/analysis/DeepAnalysisPanel.tsx) — Skor Konfluensi (0–100), Entry Bertahap (40%/60%), TP1/TP2/SL, rincian 7 indikator, dan peta Pivot `S2–R2`.
  - [`src/components/analysis/ForecastRadar.tsx`](../src/components/analysis/ForecastRadar.tsx) — Radar Proyeksi Multi-Timeframe (Menit · Jam · Esok Hari H+1) dengan Barometer BTC/Pasar, filter horizon, matriks 15m/1H/4H, & rencana Limit/TP1/TP2/SL anti-rugi.
  - [`src/components/analysis/DailyBuyPicks.tsx`](../src/components/analysis/DailyBuyPicks.tsx) — Kartu Top 6 Saran Buy Hari Ini dengan grafik mini & TP/SL.
  - [`src/components/analysis/OrderbookTranslator.tsx`](../src/components/analysis/OrderbookTranslator.tsx) — Bar tekanan beli/jual, Tembok Support/Resistance, & kecepatan 1 menit.
  - [`src/components/tools/ScalpingCalculator.tsx`](../src/components/tools/ScalpingCalculator.tsx) & [`PaperTradingSimulator.tsx`](../src/components/tools/PaperTradingSimulator.tsx) — Dock tab Kalkulator BEP/TP/SL & Simulator Paper Trading Rp 400.000 (`localStorage`).
  - [`src/components/news/MarketNewsHub.tsx`](../src/components/news/MarketNewsHub.tsx) — Jam Sesi Pasar Dunia WIB live, Sentimen Pasar Indodax, Calling Koin, & Feed Berita Resmi Indodax.
  - [`src/components/screener/CoinRadar.tsx`](../src/components/screener/CoinRadar.tsx) — Tabel eksplorasi 430+ koin IDR Indodax dengan grafik mini di tiap baris.

---

## 3. Bedah Rumus Matematika di Rust (`rust_engine/src/`)

### A. RSI(14) Wilder's Smoothing (`indicators.rs`)
1. $\Delta_i = \text{Close}_i - \text{Close}_{i-1}$, $\text{Gain}_i = \max(\Delta_i, 0)$, $\text{Loss}_i = \max(-\Delta_i, 0)$.
2. Rata-rata awal ($N = 14$): $\text{AvgGain}_{14} = \frac{1}{14}\sum_{i=1}^{14}\text{Gain}_i$, $\text{AvgLoss}_{14} = \frac{1}{14}\sum_{i=1}^{14}\text{Loss}_i$.
3. Smoothing Wilder untuk $i > 14$:
   $$\text{AvgGain}_i = \frac{\text{AvgGain}_{i-1}(N-1) + \text{Gain}_i}{N}, \quad \text{AvgLoss}_i = \frac{\text{AvgLoss}_{i-1}(N-1) + \text{Loss}_i}{N}$$
4. $\text{RS}_i = \frac{\text{AvgGain}_i}{\text{AvgLoss}_i}$, $\text{RSI}_i = 100 - \frac{100}{1 + \text{RS}_i}$.

### B. EMA(9), EMA(21), EMA(50) & MACD(12, 26, 9) (`indicators.rs`)
- Multiplier EMA: $k = \frac{2}{N + 1}$, lalu $\text{EMA}_t = (\text{Close}_t - \text{EMA}_{t-1}) \cdot k + \text{EMA}_{t-1}$.
- MACD: $\text{MACD} = \text{EMA}_{12} - \text{EMA}_{26}$, $\text{Signal} = \text{EMA}_9(\text{MACD})$, $\text{Histogram} = \text{MACD} - \text{Signal}$.

### C. Bollinger Bands(20, 2σ), VWAP, ATR(14) & Pivot Points (`indicators.rs`)
- **Bollinger Bands:** $\text{Middle} = \text{SMA}_{20}$, $\text{Upper} = \text{Middle} + 2\sigma$, $\text{Lower} = \text{Middle} - 2\sigma$.
- **VWAP (60 candle):** $\text{VWAP} = \frac{\sum (\frac{H+L+C}{3} \times \text{Vol})}{\sum \text{Vol}}$.
- **ATR(14):** Rata-rata dari $\text{TR}_i = \max(H_i - L_i, |H_i - C_{i-1}|, |L_i - C_{i-1}|)$ — digunakan otomatis untuk menyesuaikan jarak Stop Loss & Take Profit tiap koin agar tidak terlalu sempit pada koin volatil.
- **Classic Pivot:** $P = \frac{H_{24}+L_{24}+C}{3}$, $R_1 = 2P - L_{24}$, $S_1 = 2P - H_{24}$, $R_2 = P + (H_{24}-L_{24})$, $S_2 = P - (H_{24}-L_{24})$.

### D. Indeks Sentimen Pasar Indodax (`news.rs`)
Dihitung 100% dari `/api/summaries` seluruh koin IDR aktif (non-stablecoin, volume $\ge$ Rp 10 Juta):
$$\text{Sentimen} = 65 \times \left(\frac{\text{Jumlah Koin Hijau}}{\text{Total Koin Aktif}}\right) + 35 \times \text{clamp}\left(\frac{\overline{\Delta_{24j,\text{berbobot vol}}} + 10}{20}, 0, 1\right)$$

### E. Whale Wall & Buyer/Seller Pressure (`orderbook.rs`)
Mengambil 25 antrean teratas Bid dan Ask, mengalikan `harga × volume_koin` menjadi nilai Rupiah murni, lalu mencari nilai Rupiah terbesar di Bid sebagai **Support (Tembok Beli)** dan di Ask sebagai **Resistance (Tembok Jual)**.

---

## 4. Cara Menyesuaikan atau Mengembangkan Sendiri

### A. Menambah Koin Baru ke Radar Berita Indodax
Seluruh **430+ koin IDR Indodax** sudah otomatis muncul di Search Bar, Watchlist Favorit, Saran Buy Hari Ini, dan Tabel Semua Koin tanpa perlu edit kode manual.
Jika ingin menambah kata kunci deteksi koin baru di **Calling Koin dari Berita**, cukup tambahkan 1 baris di `NEWS_COIN_DICTIONARY` pada [`rust_engine/src/news.rs`](../rust_engine/src/news.rs) — kode akan otomatis memverifikasi apakah pair tersebut aktif di Indodax `/api/summaries`.

### B. Mengubah Kecepatan Polling Real-Time
- Ubah `MARKET_POLL_INTERVAL_MS` (`1500`) dan `SCREENER_POLL_INTERVAL_MS` (`3000`) di [`src/hooks/useMarketData.ts`](../src/hooks/useMarketData.ts).
- Ubah `NEWS_POLL_MS` (`15000`) di [`src/hooks/useMarketNews.ts`](../src/hooks/useMarketNews.ts) dan sesuaikan `s-maxage` di [`vercel.json`](../vercel.json).

### C. Optimasi Mobile iOS & Android yang Diterapkan
- `viewport-fit=cover` + `.safe-top` / `.safe-bottom` di `index.html` & `src/index.css` untuk layar poni (*notch*) iPhone dan bar gestur Android.
- Font input `text-[16px] sm:text-sm` untuk mencegah *auto-zoom* pada Safari iOS.
- `handleScroll: { vertTouchDrag: false }` di `PriceChart.tsx` agar halaman di HP tetap lancar di-scroll melewati grafik.
- Bottom Navigation Bar tetap (`md:hidden`) di `App.tsx` untuk kenyamanan navigasi satu tangan.
