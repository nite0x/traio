import { useCallback, useEffect, useState } from 'react';

import type { BrokerKey, Holding, PortfolioView } from '../types';

interface PositionLeg {
  broker: string;
  account: string;
  quantity: number;
  avg_cost: number;
  market_value: number;
  unrealized_pnl: number;
}

interface AggregatedPosition {
  position_id: string;
  instrument_id: number;
  symbol: string;
  name?: string;
  currency: string;
  quantity: number;
  average_cost: number;
  market_price: number;
  market_value: number;
  portfolio_weight: number;
  unrealized_pnl: number;
  unrealized_pnl_percent?: number;
  daily_pnl?: number;
  daily_pnl_percent?: number;
  brokers: string[];
  legs: PositionLeg[];
}

interface PortfolioSummary {
  net_asset_value: number;
  available_cash: number;
  unrealized_pnl: number;
  unrealized_pnl_percent?: number;
  daily_pnl: number;
  daily_pnl_percent?: number;
  base_currency: string;
  updated_at?: string;
}

interface PortfolioOverviewResponse {
  summary: PortfolioSummary;
  allocations: Array<{ broker: string; amount: number; percentage: number }>;
  warnings: string[];
}

interface PortfolioCashResponse {
  summary: PortfolioSummary;
  cash_balances: Array<{
    broker: string;
    currency: string;
    total: number;
  }>;
  warnings: string[];
}

const apiBase = (process.env.EXPO_PUBLIC_TRAIO_API_BASE ?? '').trim().replace(/\/+$/, '');
const apiToken = (process.env.EXPO_PUBLIC_TRAIO_API_TOKEN ?? '').trim();

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${apiBase}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(apiToken ? { Authorization: `Bearer ${apiToken}` } : {}),
      ...init?.headers,
    },
  });
  if (!response.ok) throw new Error(`${response.status} ${await response.text()}`);
  return response.json() as Promise<T>;
}

function brokerName(value: string): BrokerKey {
  const normalized = value.toLowerCase();
  if (normalized.includes('schwab')) return 'Charles Schwab';
  if (normalized.includes('alpaca')) return 'Alpaca';
  return 'Interactive Brokers';
}

function money(value: number, currency = 'USD', signed = false): string {
  const formatted = new Intl.NumberFormat('en-US', {
    style: 'currency', currency, maximumFractionDigits: 2,
  }).format(Math.abs(value));
  return `${signed ? value >= 0 ? '+' : '-' : value < 0 ? '-' : ''}${formatted}`;
}

function percent(value?: number): string {
  if (value == null) return '—';
  return `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`;
}

function holdingFrom(position: AggregatedPosition): Holding {
  const currency = position.currency || 'USD';
  return {
    id: position.position_id,
    instrumentId: position.instrument_id,
    ticker: position.symbol,
    name: position.name ?? position.symbol,
    value: money(position.market_value, currency),
    qty: position.quantity,
    day: percent(position.daily_pnl_percent),
    avg: money(position.average_cost, currency),
    price: money(position.market_price, currency),
    weight: `${position.portfolio_weight.toFixed(2)}%`,
    pnl: money(position.unrealized_pnl, currency, true),
    pnlPct: percent(position.unrealized_pnl_percent),
    brokers: position.brokers.map(brokerName),
    legs: position.legs.map((leg) => {
      const cost = leg.quantity * leg.avg_cost;
      return {
        broker: brokerName(leg.broker), qty: leg.quantity,
        avg: money(leg.avg_cost, currency), value: money(leg.market_value, currency),
        ret: percent(cost ? leg.unrealized_pnl / cost * 100 : undefined),
      };
    }),
  };
}

function adaptPortfolio(
  overview: PortfolioOverviewResponse,
  positions: AggregatedPosition[],
  cash: PortfolioCashResponse,
): PortfolioView {
  const currency = overview.summary.base_currency || 'USD';
  const cashByCurrency = new Map<string, number>();
  const cashByBroker = new Map<BrokerKey, number>();
  cash.cash_balances.forEach((balance) => {
    cashByCurrency.set(balance.currency, (cashByCurrency.get(balance.currency) ?? 0) + balance.total);
    const broker = brokerName(balance.broker);
    cashByBroker.set(broker, (cashByBroker.get(broker) ?? 0) + balance.total);
  });
  return {
    currency,
    netAssetValue: money(overview.summary.net_asset_value, currency),
    dailyPnL: money(overview.summary.daily_pnl, currency, true),
    dailyPnLPercent: percent(overview.summary.daily_pnl_percent),
    availableCash: money(overview.summary.available_cash, currency),
    unrealizedPnL: money(overview.summary.unrealized_pnl, currency, true),
    unrealizedPnLPercent: percent(overview.summary.unrealized_pnl_percent),
    updatedAt: overview.summary.updated_at,
    allocations: overview.allocations.map((allocation) => ({
      broker: brokerName(allocation.broker), amount: money(allocation.amount, currency),
      percentage: allocation.percentage,
    })),
    cashByCurrency: [...cashByCurrency].map(([cashCurrency, total]) => ({
      currency: cashCurrency, total: money(total, cashCurrency),
    })),
    cashByBroker: [...cashByBroker].map(([broker, total]) => ({ broker, total: money(total, currency) })),
    holdings: positions.map(holdingFrom),
  };
}

export function usePortfolioAPI() {
  const [data, setData] = useState<PortfolioView | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const enabled = apiBase !== '';

  const refresh = useCallback(async (sync = false) => {
    if (!enabled) return;
    setRefreshing(true);
    try {
      if (sync) await request('/api/v1/portfolio/sync', { method: 'POST' });
      const [overview, positions, cash] = await Promise.all([
        request<PortfolioOverviewResponse>('/api/v1/portfolio/overview'),
        request<AggregatedPosition[]>('/api/v1/portfolio/positions'),
        request<PortfolioCashResponse>('/api/v1/portfolio/cash'),
      ]);
      setData(adaptPortfolio(overview, positions, cash));
      setError(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setRefreshing(false);
    }
  }, [enabled]);

  useEffect(() => { void refresh(false); }, [refresh]);
  return { data, enabled, error, refreshing, refresh: () => refresh(true) };
}
