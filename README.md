# IndodaxPulse — Crypto Analysis, Scalping & Real-Time News Terminal

Aplikasi web real-time untuk analisis teknikal mendalam, scalping, simulasi paper trading, dan pemantauan berita crypto resmi — **100% bersumber langsung dari `https://indodax.com`** tanpa data dummy dan tanpa API bursa luar.

Dibangun dengan arsitektur **Hybrid Serverless Clean Architecture**:
- **Backend Rust (Vercel Native Serverless Functions):** 3 endpoint super cepat (`/api/market`, `/api/screener`, `/api/news`) yang menarik data live Indodax secara paralel (`tokio::try_join!` / `tokio::join!`), melakukan sinkronisasi *live candle*, menghitung 7 indikator teknikal (`f64`), menyaring Top 6 Saran Buy Harian, dan mengurai berita resmi Indodax.
- **Frontend React + TypeScript + Tailwind CSS (Vite):** Antarmuka modern 4-tab yang responsif untuk Desktop, iOS Safari, dan Android Chrome (lengkap dengan Bottom Navigation Bar & siap *Add to Home Screen*).

---

## Fitur Utama

1. **Seluruh 430+ Koin IDR Indodax + Grafik Mini:** Pencarian instan dari Header (shortcut `/`) maupun tab **Semua Koin**, filter *Favorit / Top Gainers / Top Losers / Volume Tertinggi*, dan mini sparkline chart pada setiap koin.
2. **Koin Favorit di Halaman Awal:** Sematkan koin pilihan Anda dengan 1 klik bintang untuk tampil sebagai deretan kartu live (harga + 24j % + grafik mini) di bagian paling atas halaman awal (`localStorage`).
3. **Grafik Candlestick + 7 Indikator Profesional & Entry Bertahap:**
   - Grafik Candlestick (`1m`, `3m`, `5m`) dengan **EMA 9 (Biru)**, **EMA 21 (Oranye)**, dan **EMA 50 (Ungu putus-putus)**.
   - **Panel Garis RSI(14)** (Hijau `< 30`, Biru `30–70`, Merah `> 70`) lengkap dengan kurva 60 candle terakhir & legenda warna jelas.
   - **Skor Konfluensi (0–100)** dari **RSI(14), EMA 9/21/50, MACD(12,26,9), Bollinger Bands(20,2σ), VWAP, StochRSI, ATR(14), RVOL, & Pivot Classic (`S2–R2`)**, lengkap dengan **Entry Bertahap (40%/60%)**, **TP1**, **TP2**, dan **SL**.
4. **Saran Buy Hari Ini:** Peringkat otomatis koin paling likuid & potensial hari ini di Indodax lengkap dengan Entry Live, Take Profit (+% gross & net setelah fee `0,51%`), Stop Loss, dan rasio Risk/Reward.
5. **Orderbook Translator, Kalkulator Scalping & Paper Trading:** Analisis 25 antrean teratas (Buyer/Seller Pressure & Tembok Support/Resistance), Kalkulator BEP/TP/SL bersih potong fee `0,51%`, serta Simulator Paper Trading saldo virtual Rp 400.000 + Win Rate.
6. **Berita Resmi Indodax & Jam Sesi Pasar Dunia (WIB):** Auto-update tiap 15 detik dari *Indodax Berita*, *Indodax Market Signal*, dan *Indodax Academy*, Sentimen Pasar Indodax (0–100), Calling Koin, serta jam buka/tutup sesi Asia, London, dan Wall Street dalam WIB.
7. **Keamanan & Ketahanan Produksi:** Header keamanan lengkap (`CSP`, `HSTS`, `X-Frame-Options: DENY`, `nosniff`), validasi anti-XSS pada tautan berita, React `ErrorBoundary`, dan fallback cache (`Menyambungkan ulang...`).

---

## Struktur Proyek

```text
indodax-scalping-dashboard/
├── api/                          # Entrypoint Vercel Serverless Functions (Rust)
│   ├── market.rs                 # GET /api/market?pair=solidr&tf=1 (Cache CDN 1s)
│   ├── screener.rs               # GET /api/screener (430+ koin IDR + Saran Buy Harian)
│   └── news.rs                   # GET /api/news (Berita resmi Indodax + Sentimen, Cache 15s)
├── public/
│   └── images/logo.jpg           # Logo brand & favicon teroptimasi
├── rust_engine/src/              # Library inti Rust (Clean Architecture)
│   ├── lib.rs                    # Orkestrator, live candle sync, daily picks, sparklines
│   ├── models.rs                 # Struct DTO Indodax & Frontend JSON
│   ├── indodax_client.rs         # HTTP client async (reqwest + rustls-tls) ke indodax.com
│   ├── indicators.rs             # 7 indikator teknikal f64 + Skor Konfluensi + Entry Plan
│   ├── orderbook.rs              # Analisis 25 level depth & kecepatan transaksi 1m
│   └── news.rs                   # Parser RSS resmi Indodax + Sentimen Pasar Indodax
├── src/                          # Frontend React + TypeScript + Tailwind CSS
│   ├── components/
│   │   ├── analysis/             # SignalSummary, DeepAnalysisPanel, DailyBuyPicks, OrderbookTranslator
│   │   ├── chart/                # PriceChart (EMA 9/21/50), RsiPanel (Garis RSI + Legenda)
│   │   ├── common/               # InfoTooltip, Sparkline, TokenAvatar, ErrorBoundary
│   │   ├── layout/               # Header (Search 430+ koin + Logo), BeginnerGuideModal
│   │   ├── news/                 # MarketNewsHub (Sesi WIB, Sentimen, Calling, Berita Indodax)
│   │   ├── screener/             # FavoritesBar, CoinRadar (430+ koin + grafik mini)
│   │   └── tools/                # ScalpingCalculator, PaperTradingSimulator
│   ├── hooks/                    # useMarketData (1.5s/3s), useMarketNews (15s), useFavorites
│   ├── types/market.ts
│   ├── utils/formatters.ts
│   ├── App.tsx
│   └── main.tsx
├── docs/
│   ├── MANUAL_BOOK.md            # Buku panduan trader pemula (warna garis, indikator, contoh Rp 400rb)
│   └── CODEBASE_GUIDE.md         # Bedah arsitektur, rumus 7 indikator & panduan belajar kode
├── Cargo.toml
├── vercel.json
└── package.json
```

---

## Cara Menjalankan Lokal & Deploy ke Vercel

### Prasyarat
- **Node.js 18+** & **npm**
- **Rust & Cargo** ([rustup.rs](https://rustup.rs/)) & **Vercel CLI** (`npm i -g vercel`) — hanya diperlukan jika ingin menjalankan backend Rust di localhost.

### Jalankan Lokal
```bash
cd indodax-scalping-dashboard
npm install
vercel dev
```
Atau jalankan Frontend lokal yang tersambung ke API Vercel yang sudah live:
```powershell
$env:VITE_API_PROXY="https://<domain-vercel-anda>.vercel.app"
npm run dev
```

### Deploy ke Vercel
- **Via GitHub (Otomatis):** Push ke repositori GitHub lalu impor di [vercel.com/new](https://vercel.com/new) (Framework Preset: `Vite`, Root Directory: `./`).
- **Via CLI:**
  ```bash
  vercel --prod
  ```

---

## Dokumentasi Belajar
- **[Buku Panduan Trader (`docs/MANUAL_BOOK.md`)](docs/MANUAL_BOOK.md)** — Penjelasan warna garis grafik (EMA 9/21/50 & RSI 14), 7 indikator, Orderbook, jam sesi pasar WIB, dan simulasi modal Rp 400.000.
- **[Bedah Kode & Arsitektur (`docs/CODEBASE_GUIDE.md`)](docs/CODEBASE_GUIDE.md)** — Diagram alur data 100% Indodax, penjelasan setiap file Rust & React, dan bedah rumus matematika indikator.
