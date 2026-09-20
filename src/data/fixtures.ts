import type { BrokerAccount, CashSnapshot, PortfolioSnapshot, TransactionRecord } from "../domain/portfolio";
import type { AccountPerformancePoint, AccountPerformanceResponse, HistoryResponse, PerformanceFinality, PerformanceQuality, Quote } from "../api/client";

const updatedAt = new Date(Date.now() - 2 * 60_000).toISOString();

export const demoPortfolio: PortfolioSnapshot = {
  summary: {
    netAssetValue: 1_284_930.45,
    availableCash: 84_020,
    holdingsValue: 1_200_910,
    unrealizedPnl: 249_640,
    unrealizedPnlPercent: 24.18,
    dayPnl: 8_412.2,
    dayPnlPercent: 0.66,
    baseCurrency: "USD",
    updatedAt,
    syncedAccounts: 3,
  },
  allocations: [
    { broker: "ibkr", label: "IBKR", amount: 602_516.51, percentage: 46.89 },
    { broker: "schwab", label: "Schwab", amount: 423_225.45, percentage: 32.94 },
    { broker: "alpaca", label: "Alpaca", amount: 259_188.49, percentage: 20.17 },
  ],
  positions: [
    { symbol: "NVDA", name: "NVIDIA Corp", brokers: ["ibkr", "schwab"], quantity: 940, averageCost: 121.4, currentPrice: 196, marketValue: 184_220, performance: { unrealizedAmount: 70_124, unrealizedPercent: 61.6, dayAmount: 4_332, dayPercent: 2.41 }, portfolioWeight: 14.34, currency: "USD" },
    { symbol: "MSFT", name: "Microsoft Corp", brokers: ["ibkr", "schwab"], quantity: 412, averageCost: 280.45, currentPrice: 346.86, marketValue: 142_905, performance: { unrealizedAmount: 27_359, unrealizedPercent: 23.7, dayAmount: 1_332, dayPercent: 0.94 }, portfolioWeight: 11.12, currency: "USD" },
    { symbol: "AAPL", name: "Apple Inc", brokers: ["ibkr"], quantity: 520, averageCost: 198.1, currentPrice: 228.15, marketValue: 118_640, performance: { unrealizedAmount: 15_626, unrealizedPercent: 15.2, dayAmount: 449, dayPercent: 0.38 }, portfolioWeight: 9.23, currency: "USD" },
    { symbol: "JPM", name: "JPMorgan Chase & Co.", brokers: ["schwab"], quantity: 440, averageCost: 176.5, currentPrice: 218.91, marketValue: 96_320, performance: { unrealizedAmount: 18_660, unrealizedPercent: 24, dayAmount: -289, dayPercent: -0.3 }, portfolioWeight: 7.5, currency: "USD" },
    { symbol: "TSLA", name: "Tesla Inc", brokers: ["alpaca"], quantity: 197, averageCost: 260, currentPrice: 312.08, marketValue: 61_480, performance: { unrealizedAmount: 10_260, unrealizedPercent: 20, dayAmount: -1_163, dayPercent: -1.86 }, portfolioWeight: 4.78, currency: "USD" },
    { symbol: "VOO", name: "Vanguard S&P 500 ETF", brokers: ["ibkr"], quantity: 92, averageCost: 450.2, currentPrice: 548.1, marketValue: 50_425, performance: { unrealizedAmount: 9_007, unrealizedPercent: 21.8, dayAmount: -91, dayPercent: -0.18 }, portfolioWeight: 3.92, currency: "USD" },
    { symbol: "AMZN", name: "Amazon.com Inc", brokers: ["schwab"], quantity: 260, averageCost: 168.4, currentPrice: 205.2, marketValue: 53_352, performance: { unrealizedAmount: 9_568, unrealizedPercent: 21.85, dayAmount: 328, dayPercent: 0.62 }, portfolioWeight: 4.15, currency: "USD" },
    { symbol: "GOOGL", name: "Alphabet Inc", brokers: ["alpaca"], quantity: 310, averageCost: 154.2, currentPrice: 187.4, marketValue: 58_094, performance: { unrealizedAmount: 10_292, unrealizedPercent: 21.53, dayAmount: 154, dayPercent: 0.27 }, portfolioWeight: 4.52, currency: "USD" },
  ],
};

export const demoCash: CashSnapshot = {
  availableCash: 84_020,
  baseCurrencyCash: 63_020,
  foreignCurrencyUsd: 21_000,
  cashToNetAssetPercent: 6.54,
  baseCurrency: "USD",
  updatedAt,
  allocations: [
    { broker: "ibkr", label: "Interactive Brokers", amount: 48_200, percentage: 57.37 },
    { broker: "schwab", label: "Charles Schwab", amount: 12_940, percentage: 15.4 },
    { broker: "alpaca", label: "Alpaca", amount: 22_880, percentage: 27.23 },
  ],
  balances: [
    { currency: "USD", currencyName: "美元", originalTotal: 63_020, convertedUsd: 63_020, exchangeRate: 1, balances: { ibkr: 32_000, schwab: 12_140, alpaca: 18_880 }, percentage: 75 },
    { currency: "HKD", currencyName: "港币", originalTotal: 140_000, convertedUsd: 17_920, exchangeRate: 7.8124, balances: { ibkr: 140_000 }, percentage: 21.33 },
    { currency: "EUR", currencyName: "欧元", originalTotal: 3_450, convertedUsd: 3_080, exchangeRate: 1.1201, balances: { ibkr: 2_650, schwab: 800 }, percentage: 3.67 },
  ],
};

export const demoBrokerAccounts: BrokerAccount[] = [
  { id: "ibkr-pro", broker: "ibkr", accountName: "IBKR Pro", brokerName: "Interactive Brokers", assets: 598_300, percentage: 46.56, availableCash: 48_200, positionCount: 5, permission: "读写", status: "connected", statusLabel: "正常", syncedAt: updatedAt, connectionMethod: "Gateway + 本地 API", accountType: "经纪账户", accountId: "U1234567", maskedAccountId: "U•••4567", supportedCurrencies: ["USD", "HKD", "EUR"], detail: "Gateway 已认证并保持自动同步" },
  { id: "schwab-one", broker: "schwab", accountName: "Schwab One", brokerName: "Charles Schwab", assets: 427_100, percentage: 33.24, availableCash: 12_940, positionCount: 4, permission: "只读", status: "connected", statusLabel: "正常", syncedAt: updatedAt, connectionMethod: "OAuth", accountType: "Brokerage", accountId: "8124-9301", maskedAccountId: "•••• 9301", supportedCurrencies: ["USD"], detail: "行情连接已建立" },
  { id: "alpaca-api", broker: "alpaca", accountName: "Alpaca API", brokerName: "Alpaca", assets: 259_530.45, percentage: 20.2, availableCash: 22_880, positionCount: 2, permission: "交易已启用", status: "attention", statusLabel: "凭证 30 天后到期", syncedAt: updatedAt, connectionMethod: "API Key", accountType: "Paper Trading", accountId: "PA3091", maskedAccountId: "•••• 3091", supportedCurrencies: ["USD"], detail: "请在凭证到期前更新密钥" },
];

export const demoTransactions: TransactionRecord[] = [
  { id: "t-1005", occurredAt: "2026-08-07T08:44:00Z", symbol: "NVDA", broker: "ibkr", side: "buy", quantity: 20, price: 194.2, amount: 3_884, status: "filled", currency: "USD" },
  { id: "t-1004", occurredAt: "2026-08-06T15:21:00Z", symbol: "TSLA", broker: "alpaca", side: "sell", quantity: 12, price: 309.8, amount: 3_717.6, status: "filled", currency: "USD" },
  { id: "t-1003", occurredAt: "2026-08-05T14:02:00Z", symbol: "MSFT", broker: "schwab", side: "buy", quantity: 8, price: 343.75, amount: 2_750, status: "filled", currency: "USD" },
  { id: "t-1002", occurredAt: "2026-08-04T10:18:00Z", symbol: "VOO", broker: "ibkr", side: "buy", quantity: 4, price: 545.5, amount: 2_182, status: "cancelled", currency: "USD" },
];

export function demoQuote(symbol: string): Quote {
  const position = demoPortfolio.positions.find((item) => item.symbol === symbol.toUpperCase());
  const last = position?.currentPrice ?? 100;
  const change = position?.performance.dayAmount != null && position.quantity
    ? position.performance.dayAmount / position.quantity
    : 0;
  return {
    symbol: symbol.toUpperCase(),
    last,
    change,
    change_pct: position?.performance.dayPercent ?? 0,
    bid: last - 0.05,
    ask: last + 0.05,
    volume: 31_482_700,
    high: last * 1.018,
    low: last * 0.982,
    delayed: false,
    source: "broker",
    status: "estimated",
    as_of: Math.floor(Date.now() / 1000),
    currency: "USD",
  };
}

export function demoHistory(symbol: string, count = 72): HistoryResponse {
  const quote = demoQuote(symbol);
  const seed = [...symbol].reduce((sum, char) => sum + char.charCodeAt(0), 0);
  const start = Math.floor(Date.now() / 1000) - count * 86_400;
  const candles = Array.from({ length: count }, (_, index) => {
    const trend = (index - count) * quote.last * 0.0018;
    const wave = Math.sin((index + seed) * 0.43) * quote.last * 0.018;
    const close = quote.last + trend + wave;
    const open = close - Math.sin((index + seed) * 0.77) * quote.last * 0.008;
    return {
      time: start + index * 86_400,
      open,
      close,
      high: Math.max(open, close) * 1.009,
      low: Math.min(open, close) * 0.991,
      volume: 18_000_000 + ((index * 7919 + seed * 101) % 20_000_000),
    };
  });
  return {
    symbol: symbol.toUpperCase(), conid: 0, period: "demo", bar: "1d", candles,
    source: "tiingo", status: "official", delayed: false,
    as_of: new Date().toISOString(),
    coverage: { status: "complete", available_points: candles.length, expected_points: candles.length },
    attribution: "Data sourced by Tiingo",
  };
}

function demoPerformancePoint(
  date: string,
  values: [number, number, number, number, number, number, number],
  quality: PerformanceQuality,
  finality: PerformanceFinality,
  sourceMix: string[],
): AccountPerformancePoint {
  const [totalValue, cashValue, holdingsValue, externalCashFlow, dailyPnL, dailyReturn, cumulativeTWR] = values;
  return {
    date,
    total_value: String(totalValue),
    cash_value: String(cashValue),
    holdings_value: String(holdingsValue),
    external_cash_flow: String(externalCashFlow),
    daily_pnl: String(dailyPnL),
    daily_return: String(dailyReturn),
    cumulative_twr: String(cumulativeTWR),
    quality,
    finality,
    missing_prices: [],
    missing_fx: [],
    missing_cost_basis: [],
    source_mix: sourceMix,
    calculation_version: "demo-v1",
  };
}

export const demoPerformance: AccountPerformanceResponse = {
  account_id: 1,
  base_currency: "USD",
  retention_mode: "transient",
  as_of: new Date().toISOString(),
  coverage: {
    status: "complete",
    requested_from: "2026-09-12",
    requested_to: "2026-09-20",
    activity_from: "2026-09-12",
    activity_to: "2026-09-20",
    activity_windows: [{ source: "demo", from: "2026-09-12", to: "2026-09-20", fetch_status: "complete", normalize_status: "complete", reconcile_status: "passed" }],
    recalculated_from: "2026-09-12",
  },
  calculation_version: "demo-v1",
  activity_generation: 1,
  points: [
    demoPerformancePoint("2026-09-12", [1248800, 83200, 1165600, 0, 0, 0, 0], "official", "eod", ["tiingo"]),
    demoPerformancePoint("2026-09-14", [1254310, 82900, 1171410, 0, 5510, 0.0044, 0.0044], "official", "eod", ["tiingo"]),
    demoPerformancePoint("2026-09-15", [1261090, 86100, 1174990, 3000, 3780, 0.003, 0.0074], "official", "eod", ["tiingo"]),
    demoPerformancePoint("2026-09-16", [1257760, 85420, 1172340, 0, -3330, -0.0026, 0.0048], "official", "eod", ["tiingo"]),
    demoPerformancePoint("2026-09-17", [1270220, 85000, 1185220, 0, 12460, 0.0099, 0.0147], "official", "eod", ["tiingo"]),
    demoPerformancePoint("2026-09-18", [1276518, 84420, 1192098, 0, 6298, 0.005, 0.0198], "official", "eod", ["tiingo"]),
    demoPerformancePoint("2026-09-20", [1284930.45, 84020, 1200910.45, 0, 8412.2, 0.0066, 0.0265], "estimated", "intraday", ["broker"]),
  ],
};
