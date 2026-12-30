/**
 * Interface TypeScript yang sinkron 1:1 dengan struct JSON di `rust_engine/src/models.rs`.
 */

export type TimeframeOption = '1' | '3' | '5' | '15';
export type RsiZone = 'oversold' | 'overbought' | 'neutral';
export type ActivityLevel = 'quiet' | 'normal' | 'busy';
export type IndicatorBias = 'bullish' | 'bearish' | 'neutral';

export interface CandlePoint {
  time: number;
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

export interface MacdSnapshot {
  macdLine: number;
  signalLine: number;
  histogram: number;
  trend: IndicatorBias;
  signal: string;
}

export interface BollingerSnapshot {
  upper: number;
  middle: number;
  lower: number;
  bandwidthPct: number;
  percentB: number;
  status: string;
}

export interface StochRsiSnapshot {
  k: number;
  d: number;
  zone: RsiZone;
  signal: string;
}

export interface VwapSnapshot {
  value: number;
  diffPct: number;
  position: 'above' | 'below';
  signal: string;
}

export interface VolumeAnalysis {
  latestVolume: number;
  avgVolume20: number;
  rvol: number;
  status: string;
}

export interface PivotLevels {
  pivot: number;
  s1: number;
  s2: number;
  r1: number;
  r2: number;
}

export interface IndicatorCheck {
  name: string;
  valueText: string;
  bias: IndicatorBias;
  explanation: string;
}

export interface EntryZone {
  label: string;
  price: number;
  allocationPct: number;
  note: string;
}

export interface DeepAnalysis {
  confluenceScore: number;
  confluenceLabel: string;
  ema50Value: number | null;
  atrValue: number;
  atrPct: number;
  macd: MacdSnapshot | null;
  bollinger: BollingerSnapshot | null;
  stochRsi: StochRsiSnapshot | null;
  vwap: VwapSnapshot | null;
  volume: VolumeAnalysis;
  pivots: PivotLevels;
  checks: IndicatorCheck[];
  entryZones: EntryZone[];
  tp1Price: number;
  tp1Pct: number;
  tp2Price: number;
  tp2Pct: number;
  slPrice: number;
  slPct: number;
  riskReward: number;
  strategySteps: string[];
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

export interface WhaleTradeItem {
  time: number;
  side: 'buy' | 'sell';
  price: number;
  amount: number;
  valueIdr: number;
  isWhale: boolean;
}

export interface MarketActivity {
  tradesLast1m: number;
  buyTrades1m: number;
  sellTrades1m: number;
  status: string;
  level: ActivityLevel;
  buyVolumePct?: number;
  sellVolumePct?: number;
  flowLabel?: string;
  flowBias?: IndicatorBias;
  recentBuyIdr?: number;
  recentSellIdr?: number;
  netInflowIdr?: number;
  whaleBuyCount?: number;
  whaleSellCount?: number;
  largestOrderIdr?: number;
  largestOrderSide?: 'buy' | 'sell' | 'none';
  orderDirectionVerdict?: string;
  recentWhaleTrades?: WhaleTradeItem[];
}

export interface TradePlan {
  entryPrice: number;
  takeProfitPrice: number;
  takeProfitPct: number;
  netProfitPct: number;
  stopLossPrice: number;
  stopLossPct: number;
  riskReward: number;
  basis: string;
}

export interface TradeAdvisor {
  action: 'avoid' | 'wait' | 'buy' | 'take_profit';
  actionLabel: string;
  setupType?: string;
  timeframeLabel?: string;
  safetyScore: number;
  orderType: string;
  idealEntryPrice?: number;
  entryDiscountPct?: number;
  realisticTp1Price?: number;
  realisticTp1Pct?: number;
  realisticTp1NetPct?: number;
  realisticTp2Price?: number;
  realisticTp2Pct?: number;
  realisticSlPrice?: number;
  realisticSlPct?: number;
  swingLow?: number;
  swingHigh?: number;
  bullishScenario?: string;
  bearishScenario?: string;
  mtfTrend15m: IndicatorBias;
  mtfSummary: string;
  candlePattern: string;
  candlePatternBias: IndicatorBias;
  btcChange24h: number;
  indodaxGreenPct: number;
  liveSpreadPct: number;
  totalCostPct: number;
  newsSentiment: IndicatorBias;
  newsHeadline: string | null;
  newsNote: string;
  redFlags: string[];
  greenFlags: string[];
  waitCondition: string;
  actionPlan: string[];
  signalCandleTime?: number;
  nextCandleCloseTs?: number;
}

export interface MarketResponse {
  pair: string;
  symbol: string;
  timeframe: string;
  lastPrice: number;
  change24hPercent: number;
  high24h: number;
  low24h: number;
  dropFromHighPct?: number;
  volume24hIdr: number;
  isVolumeTrap?: boolean;
  volumeTrapWarning?: string | null;
  candles: CandlePoint[];
  ema9: IndicatorPoint[];
  ema21: IndicatorPoint[];
  ema50?: IndicatorPoint[];
  rsi: RsiSnapshot;
  orderbook: OrderbookAnalysis;
  activity: MarketActivity;
  tradePlan?: TradePlan;
  deepAnalysis?: DeepAnalysis;
  advisor?: TradeAdvisor;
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
  volume24hBase?: number;
  volumeSharePct?: number;
  dropFromHighPct?: number;
  volumeQuality?: 'healthy_buy' | 'dump_trap' | 'pump_risk' | 'neutral';
  high24h: number;
  low24h: number;
  spreadPct?: number;
  sparkline?: number[];
}

export interface DailyBuyPick {
  pair: string;
  symbol: string;
  baseAsset: string;
  name: string;
  lastPrice: number;
  change24hPercent: number;
  volume24hIdr: number;
  score: number;
  setupLabel: string;
  entryPrice: number;
  takeProfitPrice: number;
  takeProfitPct: number;
  netProfitPct: number;
  stopLossPrice: number;
  stopLossPct: number;
  riskReward: number;
  reason: string;
  sparkline?: number[];
}

export interface ScreenerResponse {
  coins: ScreenerCoin[];
  dailyPicks?: DailyBuyPick[];
  totalCoins?: number;
  totalMarketVolumeIdr?: number;
  updatedAt: number;
}

export interface NewsItem {
  id: string;
  title: string;
  summary: string;
  link: string;
  source: string;
  publishedAt: string;
  publishedTs?: number;
  sentiment: IndicatorBias;
  sentimentLabel: string;
  mentionedCoins: string[];
  primaryPair: string | null;
}

export interface NewsCoinCall {
  pair: string;
  symbol: string;
  baseAsset: string;
  mentions: number;
  bullishCount: number;
  bearishCount: number;
  callType: string;
  headline: string;
  source: string;
  link: string;
}

export interface FearGreedData {
  value: number;
  classification: string;
  labelId: string;
}

export interface NewsResponse {
  fearGreed: FearGreedData | null;
  coinCalls: NewsCoinCall[];
  articles: NewsItem[];
  updatedAt: number;
}

export interface CoinNewsResponse {
  pair: string;
  symbol: string;
  baseAsset: string;
  sentiment: IndicatorBias;
  sentimentLabel: string;
  riskAlert: string | null;
  articles: NewsItem[];
  updatedAt: number;
}

export type ForecastHorizonId = 'short' | 'intraday' | 'tomorrow';

export interface TimeframeSignal {
  label: string;
  bias: IndicatorBias;
  summary: string;
}

export interface MarketHealthSummary {
  btcPriceIdr: number;
  btcChange24h: number;
  btcTrend1h: IndicatorBias;
  btcTrend4h: IndicatorBias;
  btcRsi1h: number;
  indodaxGreenPct: number;
  regimeLabel: string;
  regimeTone: IndicatorBias;
  capitalAdvice: string;
  antiLossNote: string;
}

export type ForecastActionStatus = 'buy' | 'wait' | 'avoid';

export interface ForecastCoin {
  pair: string;
  symbol: string;
  baseAsset: string;
  name: string;
  actionStatus: ForecastActionStatus;
  gatesPassed: number;
  gatesTotal: number;
  failedGates: string[];
  triggerCondition: string;
  horizonId: ForecastHorizonId;
  horizonBadge: string;
  etaLabel: string;
  etaBasis: string;
  confidenceScore: number;
  verdictLabel: string;
  setupType: string;
  lastPrice: number;
  change24hPercent: number;
  relativeStrengthVsBtc: number;
  volume24hIdr: number;
  spreadPct: number;
  buyerPressurePct: number;
  backtestWinRate: number;
  backtestWins: number;
  backtestTrades: number;
  limitEntryPrice: number;
  entryDiscountPct: number;
  tp1Price: number;
  tp1Pct: number;
  tp1NetPct: number;
  tp2Price: number;
  tp2Pct: number;
  tp2NetPct: number;
  slPrice: number;
  slPct: number;
  riskReward: number;
  invalidationRule: string;
  tfSignals: TimeframeSignal[];
  reasons: string[];
  riskWarning: string;
  recommendedChartTf: TimeframeOption;
  sparkline: number[];
}

export interface ForecastResponse {
  marketHealth: MarketHealthSummary;
  actionableBuys: ForecastCoin[];
  watchlistWait: ForecastCoin[];
  candidates: ForecastCoin[];
  scannedPairs: number;
  deepAnalyzedPairs: number;
  updatedAt: number;
}

export interface LiveIndodaxGainer {
  rank: number;
  pair: string;
  symbol: string;
  baseAsset: string;
  name: string;
  lastPrice: number;
  change24hPercent: number;
  high24h: number;
  low24h: number;
  dropFromHighPct: number;
  volume24hIdr: number;
  spreadPct: number;
  isOver20pct: boolean;
  statusTag: string;
}

export interface TopGainerCandidate {
  pair: string;
  symbol: string;
  baseAsset: string;
  name: string;
  actionStatus: 'buy_breakout' | 'watch_breakout';
  badgeLabel: string;
  horizonLabel: string;
  preSurgeStage: 'ignition' | 'coiling' | 'building';
  leadTimeEstimate: string;
  gainerScore: number;
  surge20pctReadiness: number;
  lastPrice: number;
  breakoutTriggerPrice: number;
  change24hPercent: number;
  volume24hIdr: number;
  spreadPct: number;
  rvol15m: number;
  bbBandwidth15m: number;
  isBbSqueeze: boolean;
  upsideHeadroom10dPct: number;
  historicalMax24hSurgePct: number;
  buyFlowPct: number;
  sellFlowPct: number;
  recentBuyIdr: number;
  recentSellIdr: number;
  netInflowIdr: number;
  whaleBuyCount: number;
  largestBuyIdr: number;
  tradesLast5m: number;
  orderbookBidPct: number;
  askOverhead5pctIdr: number;
  askOverhead20pctIdr: number;
  thinAskRatio: number;
  entryLimitPrice: number;
  tp1Price: number;
  tp1Pct: number;
  tp2Price: number;
  tp2Pct: number;
  runnerPrice: number;
  runnerPct: number;
  slPrice: number;
  slPct: number;
  sparkline1h: number[];
  reasons: string[];
  riskNote: string;
}

export interface WhaleSellAlert {
  pair: string;
  symbol: string;
  baseAsset: string;
  name: string;
  lastPrice: number;
  change24hPercent: number;
  volume24hIdr: number;
  sellFlowPct: number;
  netOutflowIdr: number;
  whaleSellCount: number;
  largestSellIdr: number;
  orderbookBidPct: number;
  warningReason: string;
}

export interface TopGainersResponse {
  scannedPairs: number;
  orderflowAnalyzed: number;
  over20pctTodayCount: number;
  buyBreakouts: TopGainerCandidate[];
  earlyRadar: TopGainerCandidate[];
  liveTopGainers: LiveIndodaxGainer[];
  whaleSellAlerts?: WhaleSellAlert[];
  updatedAt: number;
}

export interface CoinOption {
  pair: string;
  symbol: string;
  baseAsset: string;
  name: string;
}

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
