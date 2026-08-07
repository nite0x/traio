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
