# Buku Panduan Pengguna — IndodaxPulse (Crypto Scalping & Market Terminal)

Selamat datang di **IndodaxPulse**! Buku panduan ini dirancang khusus dalam bahasa Indonesia yang sederhana, runtut, dan praktis untuk membantu trader pemula hingga menengah membaca grafik, 7 indikator teknikal, orderbook, saran TP/SL, hingga berita resmi **100% langsung dari Indodax**.

> **Penting:** Seluruh harga, grafik candlestick, orderbook, sentimen pasar, dan berita di website ini bersumber **100% langsung dari `https://indodax.com`** (tanpa data dummy dan tanpa platform bursa lain). Meski begitu, dashboard ini adalah **alat bantu analisis** — keputusan transaksi dan manajemen risiko tetap menjadi tanggung jawab trader.

---

## 1. Mengenal 4 Tab Utama & Koin Favorit di Halaman Awal

Agar layar tetap lega dan nyaman di laptop maupun HP (iOS & Android), tampilan dibagi menjadi **Koin Favorit** di paling atas dan **4 Tab Utama** (di HP berada di bar navigasi bawah agar mudah dijangkau jempol):

1. **Koin Favorit Anda (Bagian Paling Atas):**
   - Deretan kartu koin pilihan Anda lengkap dengan harga live Rupiah, persentase 24 jam, dan **grafik mini (sparkline)**.
   - Klik ikon **Bintang** di kotak pencarian atas, di Saran Buy, atau di tabel Semua Koin untuk menyematkan/menghapus koin favorit (tersimpan otomatis di browser Anda).
2. **Tab 1 — `Chart & Analisis`:**
   - Studio analisis lengkap untuk koin aktif: Harga Live (dengan kilas hijau/merah tiap perubahan harga), Kesimpulan Sinyal + Saran Entry/TP/SL, Grafik Candlestick (`1m`, `3m`, `5m`), Panel Garis RSI(14), **Analisis Teknikal Mendalam 7 Indikator**, Orderbook Translator, serta Dock Tab **Kalkulator Scalping** & **Paper Trading**.
3. **Tab 2 — `Saran Buy Hari Ini`:**
   - Kandidat koin terbaik hari ini yang disaring real-time dari 430+ koin IDR Indodax berdasarkan volume tinggi, spread tipis, dan posisi harga ideal (bukan di pucuk), lengkap dengan **Skor (/100)**, **Entry Live**, **Take Profit (TP)**, **Stop Loss (SL)**, dan **Risk/Reward (R:R)**.
4. **Tab 3 — `Berita & Sesi Pasar`:**
   - **Jadwal Buka/Tutup Sesi Pasar Dunia (WIB Live)** + countdown menuju pembukaan Wall Street (`20:30 WIB`) & Reset Candle Harian (`07:00 WIB`).
   - **Indeks Sentimen Pasar Indodax (0–100)** yang dihitung real-time dari rasio koin hijau vs merah di Indodax.
   - **Calling Koin dari Berita Hari Ini** & **Feed Berita Resmi Indodax** (*Indodax Berita*, *Indodax Market Signal*, *Indodax Academy*) yang auto-update tiap 15 detik.
5. **Tab 4 — `Semua Koin` (430+ Pasar IDR Indodax):**
   - Seluruh pasangan Rupiah di Indodax dengan pencarian instan, filter (*Semua*, *Favorit*, *Top Gainers*, *Top Losers*, *Volume Tertinggi*), tombol bintang Favorit, dan **grafik mini di setiap koin**.

---

## 2. Panduan Warna Garis Grafik & Indikator (Wajib Hafal!)

Banyak pemula bingung membedakan garis di grafik harga dengan garis RSI. Berikut tabel warna resminya di **IndodaxPulse**:

### A. Garis di Grafik Candlestick (Panel Harga Atas)

| Garis | Warna di Grafik | Fungsi & Cara Membacanya |
| :--- | :--- | :--- |
| **EMA 9** | **Biru Langit** (garis penuh) | Penunjuk tren **sangat cepat** (9 candle terakhir). Jika harga & EMA 9 berada di atas EMA 21, momentum jangka pendek sedang naik. |
| **EMA 21** | **Oranye / Kuning Tua** (garis penuh) | Penunjuk tren **menengah** (21 candle). Sering menjadi area pantulan sehat (*pullback*) saat tren naik. |
| **EMA 50** | **Ungu** (garis putus-putus) | Penunjuk **arah tren utama**. Jika **EMA 9 > EMA 21 > EMA 50** (tersusun rapi dari atas ke bawah), tren naik sedang sangat kuat (*Bullish Stack*). |
| **RSI (14)** | **Pink / Magenta** (di bagian bawah chart) | Terintegrasi langsung di area bawah grafik candlestick (sejajar vertikal dengan setiap candle, skala 0–100) dengan garis batas putus-putus **Hijau 30 (Murah/Oversold)** dan **Merah 70 (Mahal/Overbought)**. |
| **TP & SL** | **Hijau & Merah** (garis putus-putus mendatar) | Patokan visual batas atas **Target Profit (TP)** dan batas bawah **Stop Loss (SL)** real-time. |
| **Candle Hijau / Merah** | **Hijau** = Naik, **Merah** = Turun | Pergerakan harga pembukaan, tertinggi, terendah, dan penutupan tiap 1m / 3m / 5m. |

### B. Garis di Panel RSI(14) (Panel Terpisah Tepat di Bawah Grafik)

> **Catatan Penting:** RSI(14) memiliki skala **0 sampai 100** (bukan harga Rupiah), sehingga ditampilkan pada **panel khusus tepat di bawah grafik candlestick** lengkap dengan grafik garis 60 candle terakhir dan garis batas putus-putus **70 (merah)** & **30 (hijau)**.

| Posisi RSI(14) | Warna Garis & Angka RSI | Arti & Tindakan Disarankan |
| :--- | :--- | :--- |
| **Di bawah 30 (`< 30`)** | **Hijau (Emerald)** | **OVERSOLD (Jenuh Jual)** — Harga sudah turun terlalu dalam dalam waktu singkat. Potensi pantulan naik (*rebound*). Tunggu 1 candle mulai hijau / dukungan Tembok Beli sebelum masuk. |
| **Antara 30 – 70** | **Biru Langit** (angka putih) | **NETRAL** — Kekuatan pembeli dan penjual seimbang. Ikuti arah garis EMA 9/21/50 dan cek tekanan Orderbook. |
| **Di atas 70 (`> 70`)** | **Merah (Rose)** | **OVERBOUGHT (Jenuh Beli)** — Harga sudah naik terlalu cepat dan rawan turun koreksi. **Hindari FOMO membeli di pucuk**; jika sudah pegang posisi, bersiap ambil untung (*Take Profit*). |

---

## 3. Memahami Analisis Mendalam 7 Indikator & Strategi Entry Bertahap

Di bawah panel RSI, terdapat kartu **Analisis Teknikal Mendalam** yang menggabungkan **7 indikator profesional** menjadi satu **Skor Konfluensi (0–100)**:

| No | Indikator | Cara Singkat Membacanya untuk Pemula |
| :---: | :--- | :--- |
| 1 | **RSI (14) Wilder** | `< 32` Bullish (murah/jenuh jual), `> 68` Bearish (mahal/jenuh beli). |
| 2 | **Tren EMA 9 / 21 / 50** | `EMA 9 > 21 > 50` menandakan tren naik terstruktur (*Bullish Stack*). |
| 3 | **MACD (12, 26, 9)** | *Golden Cross* / Histogram positif menguat menandakan dorongan naik baru dimulai. |
| 4 | **Bollinger Bands (20, 2σ)** | Dekat *Lower Band* = area diskon; dekat *Upper Band* = rawan koreksi; *Bollinger Squeeze* (band menyempit) = harga siap meledak! |
| 5 | **VWAP (Harga Wajar)** | Rata-rata harga berbobot volume. Harga di atas VWAP berarti pembeli mengendalikan pasar. |
| 6 | **Stochastic RSI (14,3,3)** | Versi lebih sensitif dari RSI untuk timing detik masuk (`K < 20` cross naik = sinyal cepat beli). |
| 7 | **Orderbook & RVOL** | Membandingkan tekanan Beli vs Jual + apakah volume 3 candle terakhir melonjak dibanding rata-rata 20 candle (`RVOL >= 1,6x` = minat pasar tinggi). |

### Strategi Entry Bertahap (*Scaling-In*) & Multi-Target TP1 / TP2
Daripada langsung memasukkan 100% modal di satu harga (*all-in*), dashboard otomatis menghitungkan rencana yang jauh lebih aman:
- **Entry 1 (Alokasi 40% Modal):** Masuk bertahap di harga live saat sinyal mendukung.
- **Entry 2 (Alokasi 60% Modal — Antre Limit):** Dipasang di harga lebih bawah (tepat di atas Tembok Beli / Lower Bollinger Band) untuk mendapat harga rata-rata lebih murah jika terjadi koreksi singkat.
- **TP 1 (Jual 50% Posisi):** Mengunci cuan bersih melampaui fee Indodax (`0,51%`), lalu geser batas Stop Loss sisa koin ke harga BEP (Impas) agar transaksi bebas risiko!
- **TP 2 (Target Lanjutan 50%):** Membiarkan setengah sisa posisi mengejar profit lebih besar.
- **Stop Loss Ketat (Berbasis ATR 14):** Batas rugi terukur sesuai tingkat gejolak asli koin tersebut.

---

## 4. Cara Membaca Orderbook Translator & Jam Sesi Pasar (WIB)

### A. Orderbook Translator (25 Antrean Teratas Indodax)
- **Tekanan Beli (Hijau) vs Jual (Merah):** Dihitung dari **total nilai Rupiah** (`harga × jumlah koin`). Hijau > 55–60% berarti dukungan pembeli lebih tebal.
- **Tembok Beli (Support):** Antrean beli terbesar (lantai penahan). Bagus untuk patokan area beli / batas bawah.
- **Tembok Jual (Resistance):** Antrean jual terbesar (atap penghalang). Pasang Take Profit sedikit di bawah Tembok Jual agar order cepat laku.
- **Kecepatan 1 Menit:** Pilih koin berstatus **Normal** (`6–20 trx/mnt`) atau **Ramai (Cocok Scalping)** (`> 20 trx/mnt`). Hindari yang **Sepi**.

### B. Jam Buka & Tutup Sesi Pasar Crypto (WIB)
Pasar crypto buka **24 jam sehari, 7 hari seminggu**, tetapi waktu terbaik untuk scalping mengikuti jam buka bursa utama dunia (dapat dipantau live di tab **`Berita & Sesi Pasar`**):
- **07:00 WIB:** Reset Candle Harian Global (*Daily Close*) & pembukaan **Sesi Asia** (`07:00–15:00 WIB`).
- **14:00 – 22:00 WIB:** **Sesi Eropa (London)** — likuiditas mulai membesar.
- **20:30 – 03:00 WIB:** **Sesi Amerika (Wall Street)** — volatilitas tertinggi harian karena perdagangan ETF & rilis data ekonomi AS.
- **20:30 – 22:00 WIB (Jam Emas Overlap):** London & New York aktif bersamaan — volume paling ramai & spread paling tipis untuk scalping.

---

## 5. Panduan Kalkulator Scalping & Paper Trading (Contoh Modal Rp 400.000)

Di Indodax, biaya transaksi pulang-pergi (*Beli + Jual + Pajak*) untuk order instan (*Taker*) berada di kisaran **`0,51%`**. Artinya kenaikan `0,4%` sebenarnya masih rugi setelah dipotong fee!

### Contoh Nyata: Scalping `SOL/IDR` Modal Rp 400.000 di Harga Rp 1.075.000
Masukkan `Modal = 400000`, `Harga Beli = 1075000` (otomatis terisi selama mode **Auto Live** aktif), dan `Fee+Pajak = 0.51`:

| Metrik | Harga | Estimasi Bersih (Modal Rp 400.000) | Keterangan |
| :--- | :--- | :--- | :--- |
| **Estimasi Koin** | — | `~0,3711 SOL` | Jumlah bersih masuk saldo setelah potong fee beli. |
| **Harga BEP (Impas)** | **Rp 1.080.496** | **Rp 0 (Impas)** | Jual di atas harga ini baru benar-benar cuan. |
| **Target Profit (+1,5%)** | **Rp 1.091.125** | **+Rp 3.930** (`+0,98%` bersih) | Saldo kembali menjadi **Rp 403.930** bersih. |
| **Batas Cut Loss (-1,0%)** | **Rp 1.064.250** | **-Rp 6.020** (`-1,50%` bersih) | Batas rugi terkendali agar modal tidak nyangkut. |

### Latihan Tanpa Risiko di Tab `Paper Trading`
Sebelum memakai uang asli di aplikasi Indodax:
1. Klik tab **Paper Trading** di samping Kalkulator (saldo virtual awal **Rp 400.000**, tersimpan otomatis di browser).
2. Klik **"Simulasi Beli Sekarang"** pada koin yang sedang dianalisis (otomatis potong simulasi fee beli `0,255%`).
3. Pantau kartu **Posisi Aktif** (Harga Beli, Harga Live real-time, dan Profit/Rugi bersih), lalu klik **"Simulasi Jual Sekarang"** untuk mencatat ke **Riwayat Latihan** & melihat **Win Rate** Anda.
4. Klik **Reset Saldo** kapan saja jika ingin mengulang latihan dari Rp 400.000.

> **Tips:** Jika lupa arti istilah **RSI(14)**, **EMA 9 & 21**, **Buyer vs Seller Pressure**, **Tembok Beli/Jual**, atau **Harga BEP**, cukup klik/sentuh ikon tanda tanya **`?`** di samping istilah tersebut atau tekan tombol **Panduan** di bagian atas layar!

---

## 6. Kenapa Scalping Sering Minus & Cara Memakai Filter Anti-Minus (6 Gerbang)

Jika saat mencoba trading sendiri hasilnya sering minus, hampir selalu penyebabnya adalah salah satu dari **5 jebakan klasik di Indodax** berikut — dan semuanya kini dicek otomatis oleh kartu **Filter Anti-Minus** di bagian atas tab `Chart & Analisis`:

1. **Jebakan Biaya Awal (Spread + Fee 0,51%):**
   - Jika Anda memakai *Market/Instant Buy* pada koin dengan spread `0,35%`, begitu order masuk Anda langsung **minus `-0,86%`** (`0,35% spread + 0,51% fee`).
   - **Solusi:** Wajib gunakan **Limit Order (Maker)** antre di sisi Bid, dan jangan scalping koin dengan spread `> 0,30%`.
2. **Menangkap Pisau Jatuh (*Falling Knife*):**
   - RSI `< 30` **BUKAN** alasan otomatis untuk beli jika candle masih merah panjang beruntun dan tren 15 menit sedang turun keras.
   - **Solusi:** Filter Anti-Minus kini mengecek **Tren Besar 15 Menit (MTF)** dan **Pola Candlestick** (*Hammer*, *Bullish Engulfing*, *3 Candle Merah Beruntun*). Tunggu candle hijau konfirmasi + RSI mulai melengkung naik!
3. **Melawan Arah Bitcoin (BTC/IDR) & Pasar Indodax:**
   - Saat `BTC/IDR` turun `-3%` lebih dan koin hijau di Indodax `< 30%`, hampir semua altcoin akan terseret turun.
   - **Solusi:** Jika Filter Anti-Minus menampilkan status merah **`JANGAN MASUK — RISIKO MINUS TINGGI`**, tahan saldo Rupiah Anda — **tidak entry adalah cara terbaik melindungi modal**.
4. **Mengabaikan Berita Negatif Koin:**
   - Filter Anti-Minus otomatis memeriksa feed **Indodax Berita** & **Indodax Market Signal**. Jika ada headline negatif/waspada pada koin tersebut, sistem langsung memblokir sinyal beli.
5. **Terjebak Noise Timeframe 1 Menit:**
   - Di `1m`, pergerakan kecil sering terlihat seperti breakout padahal hanya gejolak 0,3% yang tidak cukup menutup fee `0,51%`.
   - **Solusi:** Gunakan **timeframe `5m`** untuk eksekusi, cocokkan dengan **Tren 15m** di Filter Anti-Minus, dan latih dulu di **Paper Trading** sampai **Win Rate > 60%** sebelum memakai uang sungguhan!

---

## 7. Radar Koin Potensi Naik (Menit · Jam · Esok Hari H+1)

Di tab **`Proyeksi & Saran Buy`**, kini tersedia fitur **Radar Koin Potensi Naik Multi-Timeframe** yang ditenagai endpoint Rust **`/api/forecast`**:

1. **100% Data Candlestick Resmi Indodax (`15m`, `1 Jam`, `4 Jam`):**
   - Backend menyaring 430+ koin IDR dari `/api/summaries` (wajib likuid ≥ Rp 750 Juta, spread ≤ 0,70%, bukan stablecoin, dan tidak sedang di pucuk > 86%), lalu menarik candlestick resmi `history_v2` **15 Menit** dan **1 Jam (240 candle = 10 hari penuh)** serta menggabungkannya secara presisi menjadi candlestick **4 Jam (4H)**.
   - Seluruh kalkulasi hanya menggunakan **candle yang sudah tutup (*closed candles*)** agar sinyal tidak berubah-ubah secara acak.
2. **Cara Menghitung Estimasi Waktu (Berapa Menit / Jam / Esok Hari):**
   - Estimasi waktu tidak ditebak secara acak, melainkan dihitung matematis dari **jarak target TP 1 dibagi volatilitas riil ATR Indodax** pada timeframe terkait:
     - **⚡ Cepat (`30–90 Menit`)**: Berbasis momentum & pantulan `15m` + ATR 15m.
     - **⏱️ Intraday (`2–8 Jam`)**: Berbasis MACD, Bollinger Squeeze/Diskon `1H` + ATR 1H.
     - **🌅 Esok Hari (`12–24 Jam / H+1`)**: Berbasis struktur **Higher-Low `4H`** + ruang kenaikan 10 hari + ATR 4H.
3. **Protokol Anti-Rugi Wajib pada Setiap Kartu Koin:**
   - Cek dulu **Barometer Kesehatan Pasar Indodax (BTC 1H & 4H + % Koin Hijau)** di bagian atas untuk mengetahui porsi modal aman hari itu.
   - Selalu antre di **1. Antre Limit Beli** (di bawah harga live), pasang antrean jual di **2. TP 1 (Amankan)** untuk mengunci cuan bersih di atas fee `0,51%`, sisakan sebagian ke **3. TP 2 (Esok Hari)**, dan disiplin keluar jika **Syarat Batal / Cut Loss Wajib** tertembus.


