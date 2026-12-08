export type BrokerId = "ibkr" | "schwab" | "alpaca" | "unknown";

export interface MarketQuoteInfo {
  source: string;
  status?: "official" | "provisional" | "estimated";
  asOf?: number;
  delayed: boolean;
}

export interface PositionPerformance {
  unrealizedAmount: number | null;
  unrealizedPercent: number | null;
  dayAmount: number | null;
  dayPercent: number | null;
  dayQuote?: MarketQuoteInfo;
}

export interface PositionLeg {
	broker: BrokerId;
	account: string;
	brokerAccountId?: number;
	connectionId?: number;
	instrumentId?: number;
	externalId?: string;
	symbol: string;
	name: string | null;
	assetType?: string;
	market?: string;
	exchange?: string;
	currency: string;
	quantity: number;
	averageCost: number | null;
	currentPrice: number | null;
	marketValue: number;
	performance: PositionPerformance;
	syncedAt?: string;
}

export interface AggregatedPosition {
	id?: string;
	instrumentId?: number;
	instrumentIds?: number[];
	symbol: string;
  name: string | null;
  brokers: BrokerId[];
  quantity: number;
  averageCost: number | null;
  currentPrice: number | null;
  marketValue: number;
  performance: PositionPerformance;
  portfolioWeight: number;
	currency: string;
	account?: string | null;
  assetType?: string;
	market?: string;
	legs?: PositionLeg[];
  quote?: MarketQuoteInfo;
}

export interface BrokerAllocation {
  broker: BrokerId;
  label: string;
  amount: number;
  percentage: number;
}

export interface PortfolioSummary {
  netAssetValue: number | null;
  availableCash: number | null;
  holdingsValue: number | null;
  unrealizedPnl: number | null;
  unrealizedPnlPercent: number | null;
  dayPnl: number | null;
  dayPnlPercent: number | null;
  baseCurrency: string;
  updatedAt: string | null;
  syncedAccounts: number | null;
}

export interface PortfolioSnapshot {
  summary: PortfolioSummary;
  allocations: BrokerAllocation[];
  positions: AggregatedPosition[];
	cashBalances?: PortfolioCashBalance[];
	warnings?: string[];
}

export interface PortfolioCashBalance {
	broker: BrokerId;
	account: string;
	currency: string;
	total: number;
	settled: number;
	exchangeRate: number | null;
	isBaseCurrency: boolean;
	syncedAt: string;
}

export interface CashBalance {
  currency: string;
  currencyName: string;
  originalTotal: number;
  convertedUsd: number;
  exchangeRate: number | null;
  balances: Partial<Record<BrokerId, number>>;
  percentage: number;
}

export interface CashSnapshot {
  availableCash: number | null;
  baseCurrencyCash: number | null;
  foreignCurrencyUsd: number | null;
  cashToNetAssetPercent: number | null;
  allocations: BrokerAllocation[];
  balances: CashBalance[];
  updatedAt: string | null;
  baseCurrency: string;
	warnings?: string[];
}

export type BrokerConnectionState = "connected" | "attention" | "disconnected";

export interface BrokerAccount {
  id: string;
  connectionId?: number | null;
  connectionKey?: string | null;
  broker: BrokerId;
  accountName: string;
  brokerName: string;
  assets: number | null;
  percentage: number | null;
  availableCash: number | null;
  positionCount: number | null;
  permission: string | null;
  status: BrokerConnectionState;
  statusLabel: string;
  syncedAt: string | null;
  connectionMethod: string | null;
  accountType: string | null;
  environment?: string | null;
  enabled?: boolean;
  accountId: string | null;
  maskedAccountId: string | null;
  supportedCurrencies: string[];
  detail: string | null;
}

export type TransactionStatus = "filled" | "pending" | "cancelled" | "rejected";

export interface TransactionRecord {
  id: string;
  occurredAt: string;
  symbol: string;
  broker: BrokerId;
  side: "buy" | "sell";
  quantity: number;
  price: number | null;
  amount: number | null;
  status: TransactionStatus;
  currency: string;
}
