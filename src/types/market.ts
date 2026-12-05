/**
 * Interface TypeScript yang sinkron 1:1 dengan struct JSON di `rust_engine/src/models.rs`.
 * Jika Anda mengubah field di backend Rust, perbarui juga definisi di file ini.
 */

export type TimeframeOption = '1' | '3' | '5';

export type RsiZone = 'oversold' | 'overbought' | 'neutral';

export type ActivityLevel = 'quiet' | 'normal' | 'busy';

export interface CandlePoint {
  time: number; // UNIX timestamp dalam detik
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface IndicatorPoint {
  time: number;
  value: number;
}

export interface RsiSnapshot {
  value: number | null;
  signal: string;
  zone: RsiZone;
  series: IndicatorPoint[];
}

export interface PriceWall {
  price: number;
  volume: number;
  valueIdr: number;
}

export interface OrderbookAnalysis {
  buyerPressurePct: number;
  sellerPressurePct: number;
  totalBidIdr: number;
  totalAskIdr: number;
  strongestBuyWall: PriceWall | null;
  strongestSellWall: PriceWall | null;
  depthLevelsUsed: number;
}

export interface MarketActivity {
  tradesLast1m: number;
  buyTrades1m: number;
  sellTrades1m: number;
  status: string;
  level: ActivityLevel;
}

export interface MarketResponse {
  pair: string;
  symbol: string;
  timeframe: string;
  lastPrice: number;
  change24hPercent: number;
  high24h: number;
  low24h: number;
  volume24hIdr: number;
  candles: CandlePoint[];
  ema9: IndicatorPoint[];
  ema21: IndicatorPoint[];
  rsi: RsiSnapshot;
  orderbook: OrderbookAnalysis;
  activity: MarketActivity;
  updatedAt: number;
}

export interface ScreenerCoin {
  pair: string;
  symbol: string;
  baseAsset: string;
  name: string;
  lastPrice: number;
  change24hPercent: number;
  volume24hIdr: number;
  high24h: number;
  low24h: number;
}

export interface ScreenerResponse {
  coins: ScreenerCoin[];
  updatedAt: number;
}

export interface CoinOption {
  pair: string;
  symbol: string;
  baseAsset: string;
  name: string;
}

/**
 * Daftar 12 koin IDR paling likuid di Indodax (sinkron dengan `LIQUID_IDR_COINS` di Rust).
 * Urutan & kode pair cocok dengan dropdown header dan tabel Radar Koin Aktif.
 */
export const SUPPORTED_COINS: CoinOption[] = [
  { pair: 'btcidr', symbol: 'BTC/IDR', baseAsset: 'BTC', name: 'Bitcoin' },
  { pair: 'solidr', symbol: 'SOL/IDR', baseAsset: 'SOL', name: 'Solana' },
  { pair: 'xrpidr', symbol: 'XRP/IDR', baseAsset: 'XRP', name: 'XRP' },
  { pair: 'ethidr', symbol: 'ETH/IDR', baseAsset: 'ETH', name: 'Ethereum' },
  { pair: 'dogeidr', symbol: 'DOGE/IDR', baseAsset: 'DOGE', name: 'Dogecoin' },
  { pair: 'pepeidr', symbol: 'PEPE/IDR', baseAsset: 'PEPE', name: 'Pepe' },
  { pair: 'suiidr', symbol: 'SUI/IDR', baseAsset: 'SUI', name: 'Sui' },
  { pair: 'adaidr', symbol: 'ADA/IDR', baseAsset: 'ADA', name: 'Cardano' },
  { pair: 'avaxidr', symbol: 'AVAX/IDR', baseAsset: 'AVAX', name: 'Avalanche' },
  { pair: 'shibidr', symbol: 'SHIB/IDR', baseAsset: 'SHIB', name: 'Shiba Inu' },
  { pair: 'bnbidr', symbol: 'BNB/IDR', baseAsset: 'BNB', name: 'BNB' },
  { pair: 'trxidr', symbol: 'TRX/IDR', baseAsset: 'TRX', name: 'Tron' },
];
