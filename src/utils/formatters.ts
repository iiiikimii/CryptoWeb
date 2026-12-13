/**
 * Utilitas pemformatan mata uang Rupiah (IDR), persentase, volume koin, dan waktu WIB.
 * Didesain khusus untuk menangani rentang harga ekstrem di Indodax:
 * dari Bitcoin (Rp 850.000.000+) hingga koin receh seperti PEPE / SHIB (Rp 0,051327).
 */

/**
 * Menentukan jumlah angka desimal yang tepat berdasarkan skala harga koin.
 */
export function getPricePrecision(price: number): { precision: number; minMove: number } {
  const abs = Math.abs(price);
  if (abs === 0) return { precision: 0, minMove: 1 };
  if (abs < 0.01) return { precision: 7, minMove: 0.0000001 };
  if (abs < 1) return { precision: 6, minMove: 0.000001 };
  if (abs < 10) return { precision: 4, minMove: 0.0001 };
  if (abs < 100) return { precision: 2, minMove: 0.01 };
  return { precision: 0, minMove: 1 };
}

/**
 * Memformat harga aset dalam Rupiah dengan presisi otomatis.
 * Contoh:
 * - 853714000  -> "Rp 853.714.000"
 * - 1074477    -> "Rp 1.074.477"
 * - 0.051327   -> "Rp 0,051327"
 */
export function formatIdrPrice(price: number, withPrefix = true): string {
  if (!Number.isFinite(price)) return withPrefix ? 'Rp 0' : '0';

  const { precision } = getPricePrecision(price);
  const formatted = new Intl.NumberFormat('id-ID', {
    minimumFractionDigits: precision > 0 ? Math.min(precision, 2) : 0,
    maximumFractionDigits: precision,
  }).format(price);

  return withPrefix ? `Rp ${formatted}` : formatted;
}

/**
 * Memformat nilai nominal Rupiah murni (modal, profit/loss, nilai total order)
 * selalu bulat ke Rupiah terdekat agar mudah dibaca trader.
 */
export function formatIdrAmount(amount: number, showSign = false): string {
  if (!Number.isFinite(amount)) return 'Rp 0';
  const sign = showSign && amount > 0 ? '+' : amount < 0 ? '-' : '';
  const absFormatted = new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 0,
  }).format(Math.round(Math.abs(amount)));

  return `${sign}Rp ${absFormatted}`;
}

/**
 * Memformat nilai Rupiah besar secara ringkas (Miliar / Juta / Ribu) untuk Volume 24j & Whale Wall.
 * Contoh: 168_039_078_297 -> "Rp 168,04 M"
 */
export function formatCompactIdr(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return 'Rp 0';
  const abs = Math.abs(value);

  if (abs >= 1_000_000_000_000) {
    return `Rp ${(value / 1_000_000_000_000).toFixed(2).replace('.', ',')} T`;
  }
  if (abs >= 1_000_000_000) {
    return `Rp ${(value / 1_000_000_000).toFixed(2).replace('.', ',')} M`;
  }
  if (abs >= 1_000_000) {
    return `Rp ${(value / 1_000_000).toFixed(2).replace('.', ',')} Jt`;
  }
  if (abs >= 1_000) {
    return `Rp ${(value / 1_000).toFixed(1).replace('.', ',')} Rb`;
  }
  return formatIdrAmount(value);
}

/**
 * Memformat persentase dengan tanda + atau - dan 2 angka di belakang koma.
 */
export function formatPercent(value: number): string {
  if (!Number.isFinite(value)) return '0,00%';
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(2).replace('.', ',')}%`;
}

/**
 * Memformat jumlah koin (misal hasil estimasi beli di kalkulator atau volume tembok orderbook).
 */
export function formatCoinVolume(volume: number): string {
  if (!Number.isFinite(volume) || volume === 0) return '0';
  const abs = Math.abs(volume);
  if (abs >= 1_000_000_000_000) {
    return `${(volume / 1_000_000_000_000).toFixed(2).replace('.', ',')} T`;
  }
  if (abs >= 1_000_000_000) {
    return `${(volume / 1_000_000_000).toFixed(2).replace('.', ',')} M`;
  }
  if (abs >= 1_000_000) {
    return `${(volume / 1_000_000).toFixed(2).replace('.', ',')} Jt`;
  }
  if (abs >= 1_000) {
    return new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(volume);
  }
  if (abs >= 1) {
    return new Intl.NumberFormat('id-ID', { maximumFractionDigits: 4 }).format(volume);
  }
  return new Intl.NumberFormat('id-ID', { maximumFractionDigits: 6 }).format(volume);
}

/**
 * Memformat UNIX timestamp detik menjadi jam lokal WIB (HH:mm:ss).
 */
export function formatWibTime(unixSecs: number | null): string {
  if (!unixSecs) return '--:--:--';
  return new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    timeZone: 'Asia/Jakarta',
  }).format(new Date(unixSecs * 1000));
}
