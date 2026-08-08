import type { AlpacaStatus, BrokerSyncStatus, EquityResponse, IBKRStatus, Position, SchwabStatus } from "../api/client";
import type { AggregatedPosition, BrokerAccount, BrokerAllocation, BrokerId, CashSnapshot, PortfolioSnapshot } from "../domain/portfolio";

const brokerMeta: Record<BrokerId, { label: string; account: string }> = {
  ibkr: { label: "Interactive Brokers", account: "IBKR Pro" },
  schwab: { label: "Charles Schwab", account: "Schwab One" },
  alpaca: { label: "Alpaca", account: "Alpaca API" },
  unknown: { label: "聚合账户", account: "聚合账户" },
};

export function brokerFrom(value?: string): BrokerId {
  const normalized = value?.toLowerCase() ?? "";
  if (normalized.includes("ibkr") || normalized.includes("interactive")) return "ibkr";
  if (normalized.includes("schwab")) return "schwab";
  if (normalized.includes("alpaca")) return "alpaca";
  return "unknown";
}

const addMoney = (values: Array<number | null | undefined>) =>
  values.reduce<number>((sum, value) => sum + Math.round((value ?? 0) * 100), 0) / 100;

const percent = (amount: number, total: number) => total ? amount / total * 100 : 0;

export function adaptPortfolio(equity: EquityResponse, rawPositions: Position[]): PortfolioSnapshot {
  const groups = new Map<string, Position[]>();
  rawPositions.forEach((position) => {
    const key = position.symbol.trim().toUpperCase();
    groups.set(key, [...(groups.get(key) ?? []), position]);
  });
  const positionsValue = addMoney(rawPositions.map((position) => position.market_value));
  const holdingsValue = equity.summary.gross_position_value ?? positionsValue;
  const positions: AggregatedPosition[] = [...groups.entries()].map(([symbol, items]) => {
    const marketValue = addMoney(items.map((item) => item.market_value));
    const quantity = items.reduce((sum, item) => sum + item.quantity, 0);
    const costBasis = items.reduce((sum, item) => sum + item.quantity * item.avg_cost, 0);
    const unrealized = addMoney(items.map((item) => item.unrealized_pnl));
    const inferredCost = marketValue - unrealized;
    return {
      symbol,
      name: items.find((item) => item.name)?.name ?? null,
      brokers: [...new Set(items.map((item) => brokerFrom(item.broker ?? item.account)))],
      quantity,
      averageCost: quantity ? costBasis / quantity : null,
      currentPrice: quantity ? marketValue / quantity : null,
      marketValue,
      performance: {
        unrealizedAmount: unrealized,
        unrealizedPercent: inferredCost ? unrealized / inferredCost * 100 : null,
        dayAmount: null,
        dayPercent: null,
      },
      portfolioWeight: percent(marketValue, equity.summary.net_liquidation || holdingsValue),
      currency: items[0]?.currency ?? "USD",
    };
  }).sort((a, b) => b.marketValue - a.marketValue);

  const broker = brokerFrom(equity.summary.broker);
  const allocations: BrokerAllocation[] = equity.summary.net_liquidation == null ? [] : [{
    broker,
    label: brokerMeta[broker].label,
    amount: equity.summary.net_liquidation,
    percentage: 100,
  }];
  const cost = holdingsValue - equity.summary.unrealized_pnl;
  return {
    summary: {
      netAssetValue: equity.summary.net_liquidation,
      availableCash: equity.summary.total_cash_value,
      holdingsValue,
      unrealizedPnl: equity.summary.unrealized_pnl,
      unrealizedPnlPercent: cost ? equity.summary.unrealized_pnl / cost * 100 : null,
      dayPnl: null,
      dayPnlPercent: null,
      baseCurrency: "USD",
      updatedAt: new Date().toISOString(),
      syncedAccounts: null,
    },
    allocations,
    positions,
  };
}

export function adaptCash(snapshot: PortfolioSnapshot): CashSnapshot {
  const availableCash = snapshot.summary.availableCash;
  const broker = snapshot.allocations[0]?.broker ?? "unknown";
  const allocations = availableCash == null ? [] : [{
    broker,
    label: brokerMeta[broker].label,
    amount: availableCash,
    percentage: 100,
  }];
  return {
    availableCash,
    baseCurrencyCash: availableCash,
    foreignCurrencyUsd: null,
    cashToNetAssetPercent: availableCash != null && snapshot.summary.netAssetValue
      ? availableCash / snapshot.summary.netAssetValue * 100
      : null,
    allocations,
    balances: availableCash == null ? [] : [{
      currency: snapshot.summary.baseCurrency,
      currencyName: "基准币种",
      originalTotal: availableCash,
      convertedUsd: availableCash,
      exchangeRate: 1,
      balances: { [broker]: availableCash },
      percentage: 100,
    }],
    updatedAt: snapshot.summary.updatedAt,
    baseCurrency: snapshot.summary.baseCurrency,
  };
}

interface BrokerInputs {
  ibkr?: IBKRStatus;
  schwab?: SchwabStatus;
  alpaca?: AlpacaStatus;
  sync: BrokerSyncStatus[];
  portfolio?: PortfolioSnapshot;
}

function latestSync(sync: BrokerSyncStatus[], broker: BrokerId) {
  const dates = sync
    .filter((item) => brokerFrom(item.broker) === broker)
    .map((item) => item.synced_at)
    .filter(Boolean)
    .sort();
  return dates[dates.length - 1] ?? null;
}

export function adaptBrokerAccounts({ ibkr, schwab, alpaca, sync, portfolio }: BrokerInputs): BrokerAccount[] {
  const net = portfolio?.summary.netAssetValue ?? null;
  const positionCount = (broker: BrokerId) => portfolio?.positions.filter((position) => position.brokers.includes(broker)).length ?? null;
  const fromAllocation = (broker: BrokerId) => portfolio?.allocations.find((item) => item.broker === broker);
  const accounts: BrokerAccount[] = [];
  if (ibkr) {
    const allocation = fromAllocation("ibkr");
    accounts.push({ id: "ibkr", broker: "ibkr", accountName: "IBKR Pro", brokerName: brokerMeta.ibkr.label, assets: allocation?.amount ?? null, percentage: allocation?.percentage ?? null, availableCash: portfolio?.summary.availableCash ?? null, positionCount: positionCount("ibkr"), permission: null, status: ibkr.running && ibkr.authenticated ? "connected" : ibkr.running ? "attention" : "disconnected", statusLabel: ibkr.running && ibkr.authenticated ? "正常" : ibkr.running ? "等待认证" : "已停止", syncedAt: latestSync(sync, "ibkr") ?? ibkr.state_updated_at ?? null, connectionMethod: "Gateway + 本地 API", accountType: null, maskedAccountId: ibkr.account ? `•••• ${ibkr.account.slice(-4)}` : null, supportedCurrencies: [], detail: ibkr.last_error ?? null });
  }
  if (schwab) {
    const allocation = fromAllocation("schwab");
    accounts.push({ id: "schwab", broker: "schwab", accountName: "Schwab One", brokerName: brokerMeta.schwab.label, assets: allocation?.amount ?? null, percentage: allocation?.percentage ?? null, availableCash: null, positionCount: positionCount("schwab"), permission: null, status: schwab.authenticated ? "connected" : "attention", statusLabel: schwab.authenticated ? "正常" : "未认证", syncedAt: latestSync(sync, "schwab"), connectionMethod: "OAuth", accountType: null, maskedAccountId: null, supportedCurrencies: [], detail: schwab.stream.error ?? null });
  }
  if (alpaca) {
    const allocation = fromAllocation("alpaca");
    const assets = alpaca.equity ?? allocation?.amount ?? null;
    accounts.push({ id: "alpaca", broker: "alpaca", accountName: "Alpaca API", brokerName: brokerMeta.alpaca.label, assets, percentage: assets != null && net ? assets / net * 100 : allocation?.percentage ?? null, availableCash: null, positionCount: positionCount("alpaca"), permission: null, status: alpaca.configured ? "connected" : "attention", statusLabel: alpaca.configured ? "正常" : "未配置", syncedAt: latestSync(sync, "alpaca"), connectionMethod: "API Key", accountType: null, maskedAccountId: alpaca.account_id ? `•••• ${alpaca.account_id.slice(-4)}` : null, supportedCurrencies: alpaca.currency ? [alpaca.currency] : [], detail: alpaca.error ?? null });
  }
  return accounts;
}
