# Indodax Crypto Scalping Dashboard (Hybrid Rust + React)

Dashboard web **real-time** untuk membantu trader memantau dan menganalisis peluang scalping pasangan **IDR di Indodax** secara cepat dalam satu layar (*Single-Screen Dark Mode*).

Aplikasi ini menggunakan arsitektur **Hybrid Serverless** dengan prinsip **Clean Architecture**:
- **Backend Engine (Rust di Vercel Serverless Functions):** Menarik data live dari API publik Indodax secara paralel (`tokio::try_join!`), menghitung **RSI(14) Wilder's Smoothing**, **EMA(9)**, **EMA(21)**, analisis **Orderbook 25 antrean teratas (Whale Wall & Buyer/Seller Pressure)**, serta **Kecepatan Transaksi 1 menit terakhir** dengan presisi `f64` tanpa data dummy.
- **Frontend (React + TypeScript + Tailwind CSS + Vite):** Menampilkan grafik candlestick **TradingView Lightweight Charts**, panel RSI pintar berbahasa Indonesia, Orderbook Translator, Kalkulator Scalping Indodax (otomatis menghitung BEP, TP, SL bersih setelah fee), dan Radar 12 Koin IDR Likuid.

---

## Fitur Utama

1. **Grafik Candlestick Real-Time + EMA 9 & EMA 21** — Mendukung pergantian timeframe cepat (`1m`, `3m`, `5m`) serta penyesuaian presisi desimal otomatis (akurat untuk koin besar seperti BTC hingga koin receh seperti PEPE & SHIB).
2. **Panel RSI(14) Pintar** — Menggunakan metode Wilder's Smoothing di Rust dengan pewarnaan otomatis: Hijau (`< 30` Oversold), Merah (`> 70` Overbought), dan Netral (`30–70`).
3. **Orderbook Translator** — Mengubah 25 level antrean Bid/Ask Indodax menjadi *progress bar* Tekanan Beli vs Jual, kartu Tembok Beli (Support) & Tembok Jual (Resistance) terkuat, serta badge kecepatan pasar (`Sepi`, `Normal`, `Ramai`).
4. **Kalkulator Scalping Indodax** — Menghitung Harga BEP (Impas), Target Profit (`+1,5%`), dan Batas Cut Loss (`-1,0%`) lengkap dengan estimasi Rupiah bersih setelah potongan fee beli + jual + pajak (`0,51%`).
5. **Radar Koin Aktif** — Memantau 12 koin IDR paling likuid di Indodax (`BTC`, `SOL`, `XRP`, `ETH`, `DOGE`, `PEPE`, `SUI`, `ADA`, `AVAX`, `SHIB`, `BNB`, `TRX`) yang bisa diklik langsung untuk berpindah grafik.
6. **Hemat Kuota Vercel & Anti Rate-Limit Indodax** — Setiap endpoint Rust mengirim header `Cache-Control: s-maxage=1, stale-while-revalidate=1`, sehingga meskipun banyak pengguna melakukan polling tiap 2 detik, Edge CDN Vercel menyatukan permintaan dan melindungi kuota API.

---

## Teknologi yang Digunakan

| Lapisan | Teknologi |
| :--- | :--- |
| **Backend Serverless** | Rust (Edition 2021), `vercel_runtime` v2, `tokio`, `reqwest` (`rustls-tls`), `serde`, `serde_json` |
| **Frontend UI** | React 18, TypeScript, Vite 6, Tailwind CSS 3, `lucide-react` |
| **Grafik Keuangan** | `lightweight-charts` v4 (TradingView) |
| **Hosting & CDN** | Vercel (Native Rust Runtime + Static Edge CDN) |

---

## Struktur Proyek (Clean Architecture)

```text
indodax-scalping-dashboard/
├── api/                          # Entrypoint Vercel Serverless Functions (Hanya handler HTTP)
│   ├── market.rs                 # Endpoint GET /api/market?pair=solidr&tf=1
│   └── screener.rs               # Endpoint GET /api/screener
├── rust_engine/                  # Library inti Rust (Logika bisnis & API client terpisah)
│   └── src/
│       ├── lib.rs                # Export modul utama & orkestrator endpoint
│       ├── models.rs             # Struct JSON (Indodax & Frontend) + daftar 12 koin
│       ├── indodax_client.rs     # Fetcher HTTP asinkron ke API publik Indodax
│       ├── indicators.rs         # Algoritma RSI(14) Wilder's Smoothing & EMA(9, 21)
│       └── orderbook.rs          # Kalkulasi Buyer/Seller Pressure, Whale Wall & Kecepatan Pasar
├── src/                          # Frontend React + TypeScript
│   ├── components/
│   │   ├── layout/Header.tsx
│   │   ├── chart/PriceChart.tsx
│   │   ├── chart/RsiPanel.tsx
│   │   ├── analysis/OrderbookTranslator.tsx
│   │   ├── tools/ScalpingCalculator.tsx
│   │   └── screener/CoinRadar.tsx
│   ├── hooks/useMarketData.ts    # Polling 2 detik + AbortController + error handling
│   ├── types/market.ts           # Interface TypeScript sinkron dengan models.rs
│   ├── utils/formatters.ts       # Formatter Rupiah (presisi BTC s/d PEPE/SHIB)
│   ├── App.tsx
│   └── main.tsx
├── docs/
│   ├── MANUAL_BOOK.md            # Buku panduan pengguna untuk trader pemula
│   └── CODEBASE_GUIDE.md         # Dokumentasi bedah kode & arsitektur untuk belajar
├── Cargo.toml
├── vercel.json
├── package.json
└── README.md
```

---

## Prasyarat Instalasi Lokal

Pastikan 3 alat berikut sudah terpasang di komputer Anda:

1. **Node.js** (versi 18 LTS atau lebih baru) & **npm** — [nodejs.org](https://nodejs.org/)
2. **Rust & Cargo** (versi 1.75+ via `rustup`) — [rustup.rs](https://rustup.rs/)
   - Di Windows: jalankan installer `rustup-init.exe` lalu buka ulang terminal.
   - Verifikasi: `rustc --version` dan `cargo --version`.
3. **Vercel CLI** (untuk menjalankan fungsi Serverless Rust + Vite bersamaan secara lokal):
   ```bash
   npm install -g vercel
   ```

---

## Cara Menjalankan di Komputer Lokal

1. **Masuk ke direktori proyek dan pasang dependensi Frontend:**
   ```bash
   cd indodax-scalping-dashboard
   npm install
   ```

2. **(Opsional) Jalankan unit test algoritma indikator & orderbook Rust:**
   ```bash
   cargo test
   ```

3. **Jalankan Frontend + Backend Rust sekaligus menggunakan Vercel CLI:**
   ```bash
   vercel dev
   ```
   > Saat pertama kali menjalankan `vercel dev`, Anda akan diminta login ke akun Vercel dan menautkan proyek (*Link to existing project? N*). Setelah itu, Vercel CLI akan mengompilasi `api/market.rs` & `api/screener.rs` dan membuka aplikasi di `http://localhost:3000`.

4. **Uji endpoint API Rust secara langsung di browser atau terminal:**
   - `http://localhost:3000/api/market?pair=solidr&tf=1`
   - `http://localhost:3000/api/screener`

5. **Uji build produksi Frontend (tanpa error TypeScript):**
   ```bash
   npm run build
   ```

---

## Panduan Deploy ke Vercel (Produksi)

Proyek ini telah dikonfigurasi menggunakan **Vercel Native Rust Runtime** (`vercel_runtime = "2"` di `Cargo.toml` dan konfigurasi `functions` di `vercel.json`) serta `reqwest` dengan `rustls-tls` agar build di server Vercel cepat dan bebas error OpenSSL.

### Cara 1: Deploy Langsung via CLI (Tercepat)
```bash
# Login ke Vercel (jika belum)
vercel login

# Deploy ke URL produksi
vercel --prod
```

### Cara 2: Deploy Otomatis via GitHub
1. Push folder `indodax-scalping-dashboard` ke repositori GitHub Anda.
2. Buka [vercel.com/new](https://vercel.com/new) dan pilih repositori tersebut.
3. Biarkan **Framework Preset** pada `Vite`, lalu klik **Deploy**.
4. Vercel akan otomatis:
   - Membangun frontend React (`npm run build` -> `dist/`).
   - Mendeteksi `api/market.rs` dan `api/screener.rs` berdasarkan `Cargo.toml` lalu mengompilasinya menjadi serverless binary Rust.
   - Menerapkan header CDN `Cache-Control: s-maxage=1, stale-while-revalidate=1`.

---

## Dokumentasi Lanjutan

- **[Buku Panduan Trader Pemula (`docs/MANUAL_BOOK.md`)](docs/MANUAL_BOOK.md)** — Pelajari cara membaca sinyal RSI + EMA, Orderbook Translator, dan simulasi nyata Kalkulator Scalping dengan modal Rp 400.000.
- **[Dokumentasi Bedah Kode & Arsitektur (`docs/CODEBASE_GUIDE.md`)](docs/CODEBASE_GUIDE.md)** — Pelajari alur data Indodax -> Rust -> React, bedah rumus Wilder's RSI & Whale Wall di Rust, serta tutorial menambah koin IDR baru secara mandiri.
