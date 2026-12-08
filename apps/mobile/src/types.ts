export type Tab = 'overview' | 'holdings' | 'transactions' | 'settings';

export type Route = Tab | 'position' | 'cash';

export type BrokerKey = 'Interactive Brokers' | 'Charles Schwab' | 'Alpaca';

export interface HoldingLeg {
  broker: BrokerKey;
  qty: number;
  avg: string;
  value: string;
  ret: string;
}

export interface Holding {
	id?: string;
	instrumentId?: number;
  market?: string;
  costBasis?: string;
  dailyPnL?: string;
  syncedAt?: string;
  ticker: string;
  name: string;
  value: string;
  qty: number;
  day: string;
  avg: string;
  price: string;
  weight: string;
  pnl: string;
  pnlPct: string;
  brokers: BrokerKey[];
  legs: HoldingLeg[];
}

export interface PortfolioAllocationView {
  broker: BrokerKey;
  amount: string;
  percentage: number;
}

export interface PortfolioView {
  currency: string;
  netAssetValue: string;
  dailyPnL: string;
  dailyPnLPercent: string;
  availableCash: string;
  unrealizedPnL: string;
  unrealizedPnLPercent: string;
  updatedAt?: string;
  warnings: string[];
  allocations: PortfolioAllocationView[];
  cashByCurrency: Array<{ currency: string; total: string }>;
  cashByBroker: Array<{ broker: BrokerKey; total: string }>;
  holdings: Holding[];
}

export interface Transaction {
  date: string;
  type: string;
  badge: string;
  color: string;
  tint: string;
  ticker: string;
  meta: string;
  line1: string;
  line2: string;
}
