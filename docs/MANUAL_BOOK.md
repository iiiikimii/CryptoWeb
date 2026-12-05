# Buku Panduan Pengguna — Indodax Crypto Scalping Dashboard

Selamat datang di **Indodax Crypto Scalping Dashboard**! Buku panduan ini ditulis khusus dalam bahasa yang sederhana dan praktis untuk **trader pemula** yang ingin melakukan *scalping* (jual-beli cepat dalam hitungan menit) di pasar Rupiah (IDR) Indodax secara lebih terukur dan disiplin.

> **Penting:** Dashboard ini adalah **alat bantu analisis**, bukan mesin tebak masa depan. Selalu gunakan manajemen risiko dan jangan pernah mempertaruhkan uang kebutuhan harian.

---

## 1. Mengenal Fungsi Setiap Panel di Layar

Dashboard dirancang dalam tampilan **Single-Screen Dark Mode** agar Anda tidak perlu berpindah-pindah tab saat mengambil keputusan cepat:

| Panel | Posisi di Layar | Fungsi Utama |
| :--- | :--- | :--- |
| **Header** | Paling Atas | Memilih pasangan koin (default `SOL/IDR`), melihat harga live Rupiah, perubahan 24 jam, High/Low/Volume 24j, serta memastikan status **"Live via Rust Engine"** berwarna hijau berkedip. |
| **Grafik Candlestick + EMA 9 & 21** | Kiri Atas (65%) | Menampilkan pergerakan harga real-time dalam bentuk candle (hijau = naik, merah = turun) beserta 2 garis tren cepat (`EMA 9` biru & `EMA 21` oranye) dan tombol timeframe **1m, 3m, 5m**. |
| **Panel RSI Pintar** | Kiri Bawah | Menerjemahkan kejenuhan pasar (terlalu murah / terlalu mahal) menjadi angka besar & warna latar otomatis (Hijau / Netral / Merah). |
| **Orderbook Translator** | Kanan Atas | Mengubah angka antrean beli & jual yang rumit di Indodax menjadi *progress bar* tekanan Beli vs Jual, lokasi **Tembok Paus (Support & Resistance)**, dan kecepatan pasar 1 menit terakhir. |
| **Kalkulator Scalping Indodax** | Kanan Bawah | Menghitung otomatis **Harga BEP (Impas)**, **Target Profit (+1,5%)**, dan **Batas Cut Loss (-1,0%)** lengkap dengan perkiraan Rupiah bersih setelah dipotong biaya transaksi + pajak Indodax (`0,51%`). |
| **Radar Koin Aktif** | Paling Bawah | Tabel pantauan 12 koin IDR paling likuid di Indodax. Klik baris koin mana saja untuk langsung mengganti grafik utama! |

---

## 2. Cara Membaca Sinyal Kombinasi RSI + EMA

Kesalahan paling umum pemula adalah **hanya mengandalkan satu indikator**. Di dashboard ini, gabungkan **EMA 9 & 21** (arah tren) dengan **RSI(14)** (titik masuk/keluar):

### A. Memahami Garis EMA 9 (Biru) dan EMA 21 (Oranye)
- **EMA 9 di atas EMA 21 (Tren Naik Pendek):** Pembeli sedang mendominasi jangka pendek. Ketika harga turun sebentar menyentuh area EMA 9/21 lalu memantul hijau, itu sering menjadi area masuk (*buy on dip*).
- **EMA 9 memotong ke atas EMA 21 (*Golden Cross* mini):** Tanda awal momentum naik mulai terbentuk.
- **EMA 9 di bawah EMA 21 (Tren Turun Pendek):** Penjual masih kuat. Hati-hati menangkap pisau jatuh (*catching a falling knife*).

### B. Memahami Warna Panel RSI(14) Pintar
1. **Zona Hijau — RSI `< 30` (`OVERSOLD — Potensi Pantulan Naik`)**
   - Artinya harga baru saja turun tajam sehingga sudah "jenuh jual".
   - **Cara bertindak:** Jangan langsung *all-in* saat candle merah masih panjang. Tunggu 1 candle mulai menahan penurunan (ekor bawah panjang atau muncul candle hijau) di dekat **Tembok Beli (Support)** sebelum masuk.
2. **Zona Netral — RSI `30 – 70` (`NETRAL — Tunggu Momentum`)**
   - Artinya kekuatan pembeli dan penjual relatif seimbang.
   - **Cara bertindak:** Ikuti arah EMA. Jika `EMA 9 > EMA 21` dan RSI memantul naik dari area 45–50, tren naik cenderung berlanjut.
3. **Zona Merah — RSI `> 70` (`OVERBOUGHT — Rawan Turun / Waktunya Jual`)**
   - Artinya harga sudah melonjak terlalu cepat dalam waktu singkat ("jenuh beli").
   - **Cara bertindak:** **DILARANG FOMO (ikut beli di pucuk)!** Jika Anda sudah punya posisi dari bawah, inilah saat ideal untuk memasang jual / mengamankan profit.

### C. Timeframe Mana yang Dipilih? (`1m`, `3m`, `5m`)
- **1m (1 Menit):** Paling sensitif dan cepat, cocok untuk mencari detik masuk (*entry*) yang presisi saat pasar ramai.
- **3m (3 Menit):** Seimbang antara kecepatan dan ketenangan — paling ramah bagi pemula karena sinyal palsu (*noise*) lebih sedikit dibanding 1m.
- **5m (5 Menit):** Cocok untuk mengecek arah tren utama sebelum turun ke 1m/3m untuk eksekusi.

---

## 3. Cara Membaca Orderbook Translator

Orderbook di aplikasi exchange biasanya penuh angka berkedip cepat yang bikin pusing. **Orderbook Translator** sudah meringkas **25 antrean teratas** menjadi 3 hal mudah:

### 1. Bar Tekanan Beli (Hijau) vs Tekanan Jual (Merah)
- Dihitung dari **total nilai Rupiah** yang antre beli (*Bid*) dibanding antre jual (*Ask*).
- **Hijau > 60%:** Uang yang antre ingin membeli jauh lebih besar dari yang ingin menjual -> dukungan harga relatif kuat.
- **Merah > 60%:** Banyak penjual mengantre di atas harga sekarang -> harga cenderung berat untuk naik cepat.

### 2. Tembok Beli (Support) & Tembok Jual (Resistance)
- **Tembok Beli Terkuat (Support):** Harga di mana ada "Paus" (pemilik modal besar) memasang antrean beli terbesar. Harga sering memantul naik jika mendekati tembok ini.
  - *Tips Pemula:* Pasang antrean beli sedikit di atas harga Tembok Beli (misal 1–2 tick di atasnya), dan jadikan area di bawah tembok ini sebagai patokan *Cut Loss* jika tembok sampai jebol.
- **Tembok Jual Terkuat (Resistance):** Harga di mana ada antrean jual raksasa yang menahan kenaikan harga.
  - *Tips Pemula:* Pasang target jual (*Take Profit*) sedikit **di bawah** Tembok Jual agar order Anda tereksekusi duluan sebelum harga tertahan dan berbalik turun!

### 3. Badge Kecepatan Transaksi (1 Menit Terakhir)
- **Sepi (`<= 5` transaksi/menit):** Pasar sedang lesu. Hindari scalping di koin ini karena order sulit laku dan selisih harga beli-jual (*spread*) biasanya lebar.
- **Normal (`6 – 20` transaksi/menit):** Likuiditas wajar, cocok untuk scalping santai di timeframe 3m–5m.
- **Ramai (Cocok Scalping) (`> 20` transaksi/menit):** Perputaran uang cepat! Sangat ideal untuk scalping karena order masuk dan keluar mudah langsung tereksekusi.

---

## 4. Panduan Memakai Kalkulator Scalping (Contoh Modal Rp 400.000)

Di Indodax, setiap transaksi **beli** dan **jual** dikenakan biaya transaksi (*trading fee*) serta pajak kripto (PPN/PPh). Jika menggunakan order instan (*Taker*), total biaya pulang-pergi (*round-trip*: Beli + Jual + Pajak) berada di kisaran **`0,51%`**.

Banyak pemula mengira jika harga naik `0,4%` mereka sudah untung — padahal setelah dipotong fee `0,51%`, mereka sebenarnya masih **rugi**! Di sinilah **Kalkulator Scalping Indodax** menyelamatkan modal Anda.

### Contoh Praktik Nyata: Scalping `SOL/IDR` dengan Modal Rp 400.000

Misalkan Anda melihat `SOL/IDR` di grafik sedang menarik:
- RSI(14) menyentuh **28,5** (Hijau / Oversold) dan mulai muncul candle pantulan.
- Orderbook menunjukkan Tekanan Beli **64%** dan badge kecepatan **"Ramai (Cocok Scalping)"**.
- Harga live `SOL/IDR` saat ini adalah **Rp 1.075.000**.

Masukkan angka di panel **Kalkulator Scalping Indodax**:
1. **Modal (Rp):** `400000` (sudah terisi otomatis secara default).
2. **Harga Beli (Rp):** `1075000` (otomatis terisi harga live selama tombol **Auto Live** menyala; Anda juga bisa mengetik angka manual jika ingin merencanakan antrean *Limit Order*).
3. **Total Fee + Pajak (%):** `0.51` (sudah terisi default `0,51%` — ubah sesuai tier fee akun Anda jika menggunakan *Maker Order*).

#### Hasil Perhitungan Otomatis Kalkulator:

| Metrik | Harga Target | Estimasi Hasil Bersih (Modal Rp 400.000) | Arti Bagi Trader |
| :--- | :--- | :--- | :--- |
| **Estimasi Aset Didapat** | — | `~0,3711 SOL` | Jumlah SOL yang masuk ke dompet setelah potong fee beli (`~0,255%`). |
| **Harga BEP (Titik Impas)** | **Rp 1.080.496** | **Rp 0 (Impas)** | Harga harus naik sedikit di atas Rp 1.080.496 dulu baru Anda mulai benar-benar cuan! |
| **Target Profit (+1,5%)** | **Rp 1.091.125** | **+Rp 3.930** (`+0,98%` bersih) | Jika Anda jual di Rp 1.091.125, uang kembali menjadi **Rp 403.930** bersih masuk saldo. |
| **Batas Cut Loss (-1,0%)** | **Rp 1.064.250** | **-Rp 6.020** (`-1,50%` bersih) | Jika skenario meleset dan harga turun ke Rp 1.064.250, segera jual agar rugi terkendali di ~Rp 6.020 (tidak nyangkut puluhan persen). |

> **Tips Emas Scalping Modal Kecil (Rp 400.000):**
> - Karena fee *round-trip* ~0,51%, targetkan kenaikan minimal **+1,5% hingga +2,0%** (jangan scalping mengejar +0,6% karena habis dimakan fee!).
> - Jika memungkinkan, gunakan **Limit Order (Maker)** saat antre beli/jual di Indodax karena biaya Maker lebih rendah dibandingkan Market/Instant Order (Taker), lalu sesuaikan kolom `Total Fee+Pajak (%)` di kalkulator.

---

## 5. Checklist Cepat Sebelum Klik Beli di Indodax

Sebelum melakukan transaksi di aplikasi Indodax, pastikan minimal **3 dari 4 syarat** ini terpenuhi di dashboard:

- [ ] **Kecepatan Pasar:** Badge di Orderbook Translator berstatus **Normal** atau **Ramai (Cocok Scalping)** (hindari yang **Sepi**).
- [ ] **Posisi RSI:** RSI(14) di bawah 35 (Oversold) atau memantul sehat di area 40–55 saat EMA 9 di atas EMA 21 (bukan di atas 70 / Overbought!).
- [ ] **Dukungan Orderbook:** Tekanan Beli (Hijau) kuat atau harga berada tepat di atas **Tembok Beli (Support)**, dan jarak menuju **Tembok Jual (Resistance)** masih lebih besar dari target +1,5%.
- [ ] **Rencana Matang:** Anda sudah mencatat **Harga Target Profit** dan **Harga Cut Loss** dari Kalkulator Scalping *sebelum* menekan tombol beli.

*Selamat belajar dan selalu utamakan disiplin manajemen risiko!*
