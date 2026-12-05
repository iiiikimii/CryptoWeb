# Dokumentasi Bedah Kode & Arsitektur (`CODEBASE_GUIDE.md`)

Dokumen ini disusun sebagai panduan belajar lengkap bagi developer yang ingin memahami bagaimana arsitektur **Hybrid Rust (Vercel Serverless) + React TypeScript** bekerja dari ujung ke ujung, mengapa struktur proyek dibagi dengan pola **Clean Architecture**, serta bagaimana algoritma keuangan (Wilder's RSI, EMA, dan deteksi Whale Wall) ditulis di Rust.

---

## 1. Diagram Alur Data (End-to-End Architecture)

Berikut adalah perjalanan data sejak pengguna membuka browser hingga grafik candlestick dan indikator tampil secara real-time setiap 2 detik:

```mermaid
flowchart LR
    subgraph Indodax["API Publik Indodax"]
        A1["/tradingview/history_v2<br/>(OHLCV Candlestick)"]
        A2["/api/depth/{pair}<br/>(Orderbook Bid/Ask)"]
        A3["/api/trades/{pair}<br/>(Transaksi Terakhir)"]
        A4["/api/summaries<br/>(Harga & Volume 24j)"]
    end

    subgraph Vercel["Vercel Serverless + Edge CDN"]
        CDN["Vercel Edge Cache<br/>s-maxage=1, swr=1"]
        API["api/market.rs &<br/>api/screener.rs<br/>(HTTP Handler Tipis)"]
        ENG["rust_engine Library<br/>- tokio::try_join!<br/>- RSI(14) Wilder f64<br/>- EMA(9) & EMA(21)<br/>- Whale Wall & Pressure"]
    end

    subgraph Browser["Frontend React + Vite (Browser)"]
        HOOK["useMarketData.ts<br/>(Polling 2 dtk + AbortController)"]
        UI["Komponen Single-Screen<br/>PriceChart, RsiPanel,<br/>OrderbookTranslator,<br/>Calculator, CoinRadar"]
    end

    Browser -->|"GET /api/market?pair=solidr&tf=1"| CDN
    CDN -->|"Cache MISS (tiap ~1-2 dtk)"| API
    API --> ENG
    ENG <-->|"HTTP Paralel (rustls-tls)"| A1
    ENG <-->|"HTTP Paralel (rustls-tls)"| A2
    ENG <-->|"HTTP Paralel (rustls-tls)"| A3
    ENG <-->|"HTTP Paralel (rustls-tls)"| A4
    ENG -->|"JSON Ringkas (camelCase)"| API
    API --> CDN
    CDN -->|"JSON + Cache-Control"| HOOK
    HOOK --> UI
```

### Mengapa Menggunakan Arsitektur Hybrid Rust + Vercel CDN Cache?
1. **Menghindari CORS & Beban CPU Browser:** Browser tidak bisa langsung memanggil beberapa endpoint Indodax secara bebas tanpa kendala CORS, dan menghitung ratusan candle + parsing orderbook mentah lebih bersih serta konsisten jika dikerjakan sekali di backend Rust.
2. **Eksekusi Paralel dengan `tokio::try_join!`:** Di `rust_engine/src/lib.rs`, keempat endpoint Indodax (`OHLCV`, `Depth`, `Trades`, `Summaries`) ditarik secara **serentak (concurrent)**, bukan berurutan. Waktu tunggu total sama dengan endpoint paling lambat saja, bukan jumlah keempatnya.
3. **Perlindungan Rate-Limit dengan `Cache-Control: s-maxage=1, stale-while-revalidate=1`:** Jika ada 500 pengguna memantau `SOL/IDR` bersamaan dengan polling tiap 2 detik, Edge CDN Vercel cukup memanggil serverless Rust & API Indodax **1 kali per detik** lalu membagikan hasil JSON ringkas tersebut ke semua pengguna.

---

## 2. Bedah Struktur Folder & Tanggung Jawab Setiap File

Proyek menerapkan **Clean Architecture** — memisahkan *transport layer* (HTTP Vercel), *domain/engine layer* (kalkulasi matematika & API Indodax), dan *presentation layer* (React UI):

### A. Konfigurasi Root
- [`Cargo.toml`](../Cargo.toml) — Mendefinisikan satu library inti (`[lib] name = "rust_engine"`) dan dua target binary serverless (`[[bin]] market` dan `[[bin]] screener`). Menggunakan `reqwest` dengan fitur `rustls-tls` (tanpa OpenSSL C-library) dan `tokio` minimal (`macros`, `rt-multi-thread`) agar proses kompilasi di server Vercel cepat.
- [`vercel.json`](../vercel.json) — Mengatur build frontend Vite (`dist/`), batas durasi fungsi Rust (`api/**/*.rs`), header CDN `Cache-Control`, serta aturan SPA rewrite yang tidak membajak rute `/api/*`.
- [`package.json`](../package.json) — Mengelola dependensi React 18, TypeScript, Tailwind CSS, `lightweight-charts` v4, dan `lucide-react`.

### B. Entrypoint Vercel Serverless (`/api`)
Sesuai aturan Clean Architecture, folder `/api` **tidak boleh berisi rumus matematika**. Ia hanya bertugas membaca HTTP Request, memanggil `rust_engine`, lalu membungkus hasilnya menjadi HTTP Response dengan header yang tepat:
- [`api/market.rs`](../api/market.rs) — Handler `GET /api/market?pair=solidr&tf=1`. Mengurai query string, memanggil `rust_engine::build_market_response`, lalu mengembalikan status `200` (atau `502` jika Indodax gagal dijangkau).
- [`api/screener.rs`](../api/screener.rs) — Handler `GET /api/screener`. Memanggil `rust_engine::build_screener_response` untuk menghasilkan daftar ringkas 12 koin IDR likuid.

### C. Library Inti Rust (`/rust_engine/src`)
- [`rust_engine/src/lib.rs`](../rust_engine/src/lib.rs) — Export seluruh modul, sanitasi input query (`sanitize_pair`, `sanitize_timeframe`), parser query ringan tanpa crate tambahan, dan orkestrator `build_market_response` serta `build_screener_response`.
- [`rust_engine/src/models.rs`](../rust_engine/src/models.rs) — Menyimpan:
  - Daftar konstanta `LIQUID_IDR_COINS` (12 koin likuid).
  - Custom deserializer `deserialize_f64_from_any` & `deserialize_i64_from_any` (karena API Indodax sering mencampur angka JSON dengan string angka seperti `"0.051327"` dan `"1796433745"`).
  - Struct DTO mentah Indodax dan struct DTO respons frontend berformat `camelCase`.
- [`rust_engine/src/indodax_client.rs`](../rust_engine/src/indodax_client.rs) — Pembungkus `reqwest::Client` (timeout 6 detik) untuk 4 endpoint publik Indodax. Pada `fetch_ohlcv`, data ditarik mundur **320 candle** agar pemanasan (*warmup*) RSI Wilder akurat, lalu diurutkan menaik (`sort_by_key`) dan dideduplikasi (`dedup_by_key`) karena TradingView Lightweight Charts mewajibkan timestamp naik secara ketat.
- [`rust_engine/src/indicators.rs`](../rust_engine/src/indicators.rs) — Implementasi murni `calculate_ema` dan `calculate_rsi_wilder` dengan presisi `f64` beserta unit test `#[cfg(test)]`.
- [`rust_engine/src/orderbook.rs`](../rust_engine/src/orderbook.rs) — Implementasi `analyze_orderbook` (tekanan beli/jual + deteksi Whale Wall) dan `analyze_trade_activity` (kecepatan pasar 1 menit terakhir) beserta unit test.

### D. Frontend React + TypeScript (`/src`)
- [`src/types/market.ts`](../src/types/market.ts) — Kontrak tipe TypeScript yang sinkron 1:1 dengan `rust_engine/src/models.rs` + daftar `SUPPORTED_COINS`.
- [`src/utils/formatters.ts`](../src/utils/formatters.ts) — Formatter Rupiah cerdas yang otomatis mendeteksi skala harga (`Rp 853.714.000` untuk BTC vs `Rp 0,051327` untuk PEPE/SHIB), format ringkas (`M`/`Jt`/`Rb`), serta jam WIB (`Asia/Jakarta`).
- [`src/hooks/useMarketData.ts`](../src/hooks/useMarketData.ts) — Custom hook polling rekursif (`setTimeout` setelah request selesai, bukan `setInterval` buta) dengan `AbortController`, timeout 9 detik, serta **cache data terakhir** (memori + `sessionStorage`). Jika API Indodax sedang lambat atau gagal, UI tidak akan kosong/crash melainkan menampilkan data terakhir dengan status `"Menyambungkan ulang..."`.
- [`src/components/common/InfoTooltip.tsx`](../src/components/common/InfoTooltip.tsx) — Komponen tooltip edukasi `?` yang reusable (mendukung hover di desktop & tap di HP), dipasang pada label RSI(14), EMA 9 & 21, Buyer vs Seller Pressure, Tembok Beli/Jual, dan Harga BEP.
- [`src/components/layout/Header.tsx`](../src/components/layout/Header.tsx) — Dropdown koin, ticker live 24j, tombol **"Panduan Pemula"**, dan status indikator `"Live via Rust Engine"` / `"Menyambungkan ulang..."`.
- [`src/components/layout/BeginnerGuideModal.tsx`](../src/components/layout/BeginnerGuideModal.tsx) — Modal panduan ringkas langkah scalping 1-2-3 langsung di dalam aplikasi.
- [`src/components/analysis/SignalSummary.tsx`](../src/components/analysis/SignalSummary.tsx) — Mesin kesimpulan sinyal di sisi frontend yang menggabungkan output Rust (`rsi.value`, `ema9`/`ema21`, `orderbook.buyerPressurePct`, `strongestSellWall`, dan `activity.level`) menjadi status **PELUANG BELI (BUY)**, **SIAP JUAL / TAKE PROFIT**, atau **TUNGGU DULU (WAIT)** + 3 checklist otomatis.
- [`src/components/chart/PriceChart.tsx`](../src/components/chart/PriceChart.tsx) — Integrasi TradingView `lightweight-charts`, `ResizeObserver`, konversi sumbu waktu ke WIB (`+7 jam`), `priceFormat` dinamis, dan overlay EMA 9/21.
- [`src/components/chart/RsiPanel.tsx`](../src/components/chart/RsiPanel.tsx) — Kartu RSI adaptif dengan *gauge bar* 0–30–70–100.
- [`src/components/analysis/OrderbookTranslator.tsx`](../src/components/analysis/OrderbookTranslator.tsx) — Bar tekanan beli/jual, kartu Support & Resistance, dan badge kecepatan transaksi.
- [`src/components/tools/PaperTradingSimulator.tsx`](../src/components/tools/PaperTradingSimulator.tsx) — Simulator Paper Trading (saldo virtual Rp 400.000, simulasi beli/jual potong fee `0,255%` per sisi, posisi berjalan real-time lintas koin via `screener`, riwayat latihan & Win Rate) yang dipersistensikan di `localStorage` (`indodax_paper_trading_v1`).
- [`src/components/tools/ScalpingCalculator.tsx`](../src/components/tools/ScalpingCalculator.tsx) — Kalkulator BEP, TP (+1,5%), SL (-1,0%) bersih setelah fee dengan mode *Auto Live* / *Manual*.
- [`src/components/screener/CoinRadar.tsx`](../src/components/screener/CoinRadar.tsx) — Tabel 12 koin likuid yang interaktif & responsif di layar HP.
- [`src/App.tsx`](../src/App.tsx) — Menyusun seluruh komponen dalam grid responsif 12 kolom (8 kolom kiri ~65%, 4 kolom kanan ~35%, otomatis bertumpuk vertikal di mobile).

---

## 3. Bedah Algoritma Inti di Rust

### A. Rumus RSI(14) Metode Wilder's Smoothing (`rust_engine/src/indicators.rs`)

Mengapa kita **tidak** memakai rata-rata biasa (SMA) untuk RSI? Karena standar TradingView dan mayoritas platform chart menggunakan **Wilder's Running Moving Average (RMA)** yang lebih halus dan konsisten terhadap gejolak candle tunggal.

Langkah-langkah di fungsi `calculate_rsi_wilder`:
1. **Hitung selisih harga penutupan** antara candle ke-$i$ dan candle sebelumnya:
   $$\Delta_i = \text{Close}_i - \text{Close}_{i-1}$$
   $$\text{Gain}_i = \max(\Delta_i, 0), \quad \text{Loss}_i = \max(-\Delta_i, 0)$$
2. **Inisialisasi (periode awal $N = 14$):**
   $$\text{AvgGain}_{14} = \frac{1}{14}\sum_{i=1}^{14}\text{Gain}_i, \quad \text{AvgLoss}_{14} = \frac{1}{14}\sum_{i=1}^{14}\text{Loss}_i$$
3. **Wilder's Smoothing untuk setiap candle berikutnya ($i > 14$):**
   $$\text{AvgGain}_i = \frac{\text{AvgGain}_{i-1} \times (N - 1) + \text{Gain}_i}{N}$$
   $$\text{AvgLoss}_i = \frac{\text{AvgLoss}_{i-1} \times (N - 1) + \text{Loss}_i}{N}$$
4. **Konversi ke skala 0–100:**
   $$\text{RS}_i = \frac{\text{AvgGain}_i}{\text{AvgLoss}_i}, \quad \text{RSI}_i = 100 - \frac{100}{1 + \text{RS}_i}$$
   *(Kasus khusus di kode: jika `avg_loss == 0` dan `avg_gain > 0`, maka RSI = `100.0`; jika keduanya `0`, maka RSI = `50.0` agar tidak pernah menghasilkan `NaN`).*

**Mengapa kita menarik 320 candle di `indodax_client.rs`?**
Karena Wilder's Smoothing bersifat rekursif (bergantung pada nilai sebelumnya). Semakin panjang periode pemanasan (*warmup*, idealnya minimal 10×–20× periode 14), semakin presisi nilai RSI terakhir agar cocok persis dengan tampilan chart TradingView.

### B. Rumus EMA(9) dan EMA(21) (`rust_engine/src/indicators.rs`)

1. Titik awal EMA ke-$N$ dihitung dari rata-rata biasa (SMA) dari $N$ candle pertama.
2. Faktor pembobot (*multiplier*):
   $$k = \frac{2}{N + 1}$$
   - Untuk EMA(9): $k = 2 / 10 = 0{,}20$ (lebih cepat bereaksi terhadap harga baru).
   - Untuk EMA(21): $k = 2 / 22 \approx 0{,}0909$ (lebih halus mengikuti tren).
3. Iterasi setiap candle berikutnya:
   $$\text{EMA}_t = (\text{Close}_t - \text{EMA}_{t-1}) \times k + \text{EMA}_{t-1}$$

### C. Deteksi Whale Wall & Buyer/Seller Pressure (`rust_engine/src/orderbook.rs`)

Endpoint `/api/depth/{pair}` Indodax mengembalikan ratusan level antrean `[harga, volume_koin]`. Di fungsi `analyze_orderbook(&depth, 25)`:

1. Kita hanya mengambil **25 antrean teratas** (`.iter().take(25)`) karena order yang terlalu jauh dari harga pasar jarang memengaruhi pergerakan scalping 1–5 menit.
2. Setiap level antrean dikonversi menjadi **nilai Rupiah murni**:
   $$\text{NilaiIDR} = \text{Harga} \times \text{VolumeKoin}$$
3. **Deteksi Whale Wall (Tembok Paus):**
   - Di sisi **Bid (Beli)**, level dengan `NilaiIDR` terbesar ditandai sebagai `strongest_buy_wall` (**Support**).
   - Di sisi **Ask (Jual)**, level dengan `NilaiIDR` terbesar ditandai sebagai `strongest_sell_wall` (**Resistance**).
4. **Persentase Tekanan Beli vs Jual:**
   $$\text{BuyerPressure\%} = \frac{\sum \text{BidIDR}}{\sum \text{BidIDR} + \sum \text{AskIDR}} \times 100\%$$
   $$\text{SellerPressure\%} = 100\% - \text{BuyerPressure\%}$$

### D. Kecepatan Transaksi 1 Menit Terakhir (`rust_engine/src/orderbook.rs`)

Fungsi `analyze_trade_activity` memfilter seluruh transaksi dari `/api/trades/{pair}` yang memiliki `date >= now_ts - 60`, memisahkan jumlah transaksi beli vs jual, lalu mengklasifikasikannya:
- `0 – 5` transaksi/menit -> `"Sepi"` (`level: "quiet"`)
- `6 – 20` transaksi/menit -> `"Normal"` (`level: "normal"`)
- `> 20` transaksi/menit -> `"Ramai (Cocok Scalping)"` (`level: "busy"`)

### E. Logika Frontend: Signal Summary & Paper Trading Simulator

Kedua fitur edukasi pemula ini berjalan sepenuhnya di sisi Frontend React dengan memanfaatkan JSON ringkas yang sudah dikirim backend Rust (sehingga **tidak menambah satu pun request tambahan** ke Indodax maupun Vercel Serverless):

1. **Kesimpulan Sinyal Otomatis (`src/components/analysis/SignalSummary.tsx`):**
   - **SIAP JUAL / TAKE PROFIT:** Dipicu jika `rsi.value > 68` **atau** jarak harga live ke `strongestSellWall.price` $\le 0{,}8\%$.
   - **PELUANG BELI (BUY):** Dipicu jika `rsi.value < 32`, `buyerPressurePct > 55%`, dan `activity.level !== 'quiet'`.
   - **TUNGGU DULU (WAIT):** Kondisi selain di atas (RSI netral `32–68`, tekanan beli belum dominan, atau pasar sedang `"Sepi"`).
   - **3 Checklist Otomatis:** Mengevaluasi `RSI < 32`, `activity.level !== 'quiet'`, dan ruang profit menuju Resistance $\ge 0{,}8\%$ (melampaui fee round-trip Indodax `0,51%`).

2. **Paper Trading Simulator (`src/components/tools/PaperTradingSimulator.tsx`):**
   - Menyimpan objek `{ balanceIdr, position, history }` pada `window.localStorage` dengan kunci `indodax_paper_trading_v1`.
   - Menggunakan biaya simulasi `PER_SIDE_FEE_RATE = 0.0051 / 2` (`0,255%`) saat **Simulasi Beli** dan **Simulasi Jual**, sehingga PnL latihan mencerminkan kondisi fee riil Indodax.
   - Jika pengguna membuka posisi pada `SOL/IDR` lalu berpindah melihat grafik `BTC/IDR`, harga live `SOL/IDR` untuk kartu *Posisi Berjalan* otomatis diambil dari data polling `/api/screener` agar kalkulasi PnL tidak terhenti.

3. **Ketahanan Error & Caching (`src/hooks/useMarketData.ts`):**
   - Setiap respons `/api/market` yang sukses disimpan ke `Map` memori dan `sessionStorage`.
   - Jika request berikutnya gagal atau melebihi batas waktu (`9 detik`), hook mempertahankan data terakhir dan mengubah `connectionState` menjadi `'reconnecting'` (`"Menyambungkan ulang..."`) tanpa menghapus grafik atau menyebabkan crash.

---

## 4. Panduan Menambah Koin IDR Baru Secara Mandiri

Misalkan Anda ingin menambahkan **Toncoin (`TON/IDR`)** atau **Polygon (`POL/IDR`)** ke Dropdown Header dan Tabel Radar Koin Aktif. Anda hanya perlu memperbarui **2 file**!

### Langkah 1: Pastikan Kode Pair Tersedia di Indodax
Buka `https://indodax.com/api/summaries` di browser, lalu cari kode ticker koin yang diinginkan (contoh: `ton_idr`).
- `ticker_key`: `"ton_idr"`
- `pair`: `"tonidr"` (tanpa garis bawah)
- `symbol`: `"TON/IDR"`
- `base_asset`: `"TON"`

### Langkah 2: Tambahkan di Backend Rust (`rust_engine/src/models.rs`)
Buka `rust_engine/src/models.rs` dan tambahkan 1 baris baru di array `LIQUID_IDR_COINS`:

```rust
pub const LIQUID_IDR_COINS: &[CoinMeta] = &[
    // ... 12 koin yang sudah ada ...
    CoinMeta {
        pair: "tonidr",
        ticker_key: "ton_idr",
        symbol: "TON/IDR",
        base_asset: "TON",
        fallback_name: "Toncoin",
    },
];
```

### Langkah 3: Tambahkan di Frontend TypeScript (`src/types/market.ts`)
Buka `src/types/market.ts` dan tambahkan 1 baris yang sama di array `SUPPORTED_COINS`:

```ts
export const SUPPORTED_COINS: CoinOption[] = [
  // ... 12 koin yang sudah ada ...
  { pair: 'tonidr', symbol: 'TON/IDR', baseAsset: 'TON', name: 'Toncoin' },
];
```

### Langkah 4: Uji & Deploy Ulang
```bash
npm run build
vercel --prod
```
Koin baru akan otomatis muncul di dropdown Header, tabel Radar Koin Aktif, grafik Candlestick + EMA/RSI, Orderbook Translator, hingga Kalkulator Scalping — lengkap dengan penyesuaian presisi desimal Rupiah otomatis!
