import type { AlpacaStatus, BrokerConnection, BrokerOrder, BrokerSyncStatus, IBKRManagerGateway, PortfolioAggregatedPosition, PortfolioCashResponse, PortfolioOverviewResponse, SchwabStatus } from "../api/client";
import type { AggregatedPosition, BrokerAccount, BrokerAllocation, BrokerId, CashSnapshot, PortfolioCashBalance, PortfolioSnapshot, PositionLeg, TransactionRecord, TransactionStatus } from "../domain/portfolio";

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

function transactionStatus(status: string): TransactionStatus {
	const normalized = status.trim().toLowerCase();
	if (normalized === "filled") return "filled";
	if (["canceled", "cancelled", "expired"].includes(normalized)) return "cancelled";
	if (["rejected", "suspended"].includes(normalized)) return "rejected";
	return "pending";
}

export function adaptOrders(entries: Array<{ connectionId: number; provider: string; order: BrokerOrder }>): TransactionRecord[] {
	return entries.map(({ connectionId, provider, order }) => {
		const quantity = (order.filled_quantity ?? 0) > 0 ? order.filled_quantity ?? 0 : order.quantity ?? 0;
		const price = [order.average_fill_price, order.limit_price, order.stop_price]
			.find((value): value is number => value != null && value > 0) ?? null;
		const side: TransactionRecord["side"] = order.side?.toLowerCase() === "sell" ? "sell" : "buy";
		return {
			id: `${connectionId}:${order.id}`,
			occurredAt: order.updated_at || order.submitted_at || "",
			symbol: order.symbol || order.instrument_id || "—",
			broker: brokerFrom(provider),
			side,
			quantity,
			price,
			amount: price == null ? null : quantity * price,
			status: transactionStatus(order.status),
			currency: "USD",
		};
	}).sort((a, b) => {
		const left = Date.parse(a.occurredAt);
		const right = Date.parse(b.occurredAt);
		if (!Number.isFinite(left) && !Number.isFinite(right)) return 0;
		if (!Number.isFinite(left)) return 1;
		if (!Number.isFinite(right)) return -1;
		return right - left;
	});
}

const addMoney = (values: Array<number | null | undefined>) =>
  values.reduce<number>((sum, value) => sum + Math.round((value ?? 0) * 100), 0) / 100;

function adaptPositionLeg(leg: PortfolioAggregatedPosition["legs"][number]): PositionLeg {
	const costBasis = leg.quantity * leg.avg_cost;
	return {
		broker: brokerFrom(leg.broker),
		account: leg.account,
		brokerAccountId: leg.broker_account_id,
		connectionId: leg.connection_id,
		instrumentId: leg.instrument_id,
		externalId: leg.external_id,
		symbol: leg.symbol,
		name: leg.name ?? null,
		assetType: leg.asset_type,
		market: leg.market,
		exchange: leg.exchange,
		currency: leg.currency,
		quantity: leg.quantity,
		averageCost: Number.isFinite(leg.avg_cost) ? leg.avg_cost : null,
		currentPrice: Number.isFinite(leg.market_price) ? leg.market_price : null,
		marketValue: leg.market_value,
		performance: {
			unrealizedAmount: leg.unrealized_pnl,
			unrealizedPercent: costBasis === 0 ? null : leg.unrealized_pnl / Math.abs(costBasis) * 100,
			dayAmount: leg.daily_pnl ?? null,
			dayPercent: leg.daily_pnl_pct ?? null,
		},
		syncedAt: leg.synced_at,
	};
}

function adaptAggregatedPositions(positions: PortfolioAggregatedPosition[]): AggregatedPosition[] {
	return positions.map((position) => ({
		id: position.position_id,
		instrumentId: position.instrument_id,
		instrumentIds: position.instrument_ids ?? [position.instrument_id],
		assetType: position.asset_type,
		market: position.market,
		symbol: position.symbol,
		name: position.name ?? null,
		brokers: position.brokers.map((broker) => brokerFrom(broker)),
		quantity: position.quantity,
		averageCost: position.average_cost,
		currentPrice: position.market_price,
		marketValue: position.market_value,
		performance: {
			unrealizedAmount: position.unrealized_pnl,
			unrealizedPercent: position.unrealized_pnl_percent ?? null,
			dayAmount: position.daily_pnl ?? null,
			dayPercent: position.daily_pnl_percent ?? null,
		},
		portfolioWeight: position.portfolio_weight,
		currency: position.currency,
		account: position.legs.length === 1 ? position.legs[0].account : null,
		legs: position.legs.map(adaptPositionLeg),
	}));
}

export function adaptPortfolio(
	overview: PortfolioOverviewResponse,
	positions: PortfolioAggregatedPosition[],
	cash: PortfolioCashResponse,
): PortfolioSnapshot {
	const summary = overview.summary;
	const allocations: BrokerAllocation[] = overview.allocations.map((allocation) => {
		const broker = brokerFrom(allocation.broker);
		return { broker, label: brokerMeta[broker].label, amount: allocation.amount, percentage: allocation.percentage };
	});
	const cashBalances: PortfolioCashBalance[] = cash.cash_balances.map((balance) => ({
		broker: brokerFrom(balance.broker),
		account: balance.account,
		currency: balance.currency.toUpperCase(),
		total: balance.total,
		settled: balance.settled,
		exchangeRate: balance.exchange_rate > 0 ? balance.exchange_rate : null,
		isBaseCurrency: balance.is_base_currency,
		syncedAt: balance.synced_at,
	}));
	return {
		summary: {
			netAssetValue: summary.net_asset_value,
			availableCash: summary.available_cash,
			holdingsValue: summary.holdings_value,
			unrealizedPnl: summary.unrealized_pnl,
			unrealizedPnlPercent: summary.unrealized_pnl_percent ?? null,
			dayPnl: summary.daily_pnl,
			dayPnlPercent: summary.daily_pnl_percent ?? null,
			baseCurrency: summary.base_currency,
			updatedAt: summary.updated_at ?? null,
			syncedAccounts: summary.synced_accounts,
		},
		allocations,
		positions: adaptAggregatedPositions(positions),
		cashBalances,
		warnings: [...new Set([...overview.warnings, ...cash.warnings])],
	};
}

export function adaptCash(snapshot: PortfolioSnapshot): CashSnapshot {
	const availableCash = snapshot.summary.availableCash;
	const baseCurrency = snapshot.summary.baseCurrency;
	const raw = snapshot.cashBalances ?? [];
	const converted = (balance: PortfolioCashBalance) => {
		if (balance.isBaseCurrency || balance.currency === baseCurrency) return balance.total;
		return balance.exchangeRate ? balance.total / balance.exchangeRate : null;
	};
	const brokerTotals = new Map<BrokerId, number>();
	raw.forEach((balance) => {
		const value = converted(balance);
		if (value != null) brokerTotals.set(balance.broker, (brokerTotals.get(balance.broker) ?? 0) + value);
	});
	const allocations = [...brokerTotals.entries()].map(([broker, amount]) => ({
		broker,
		label: brokerMeta[broker].label,
		amount,
		percentage: availableCash ? amount / availableCash * 100 : 0,
	})).sort((a, b) => b.amount - a.amount);
	const byCurrency = new Map<string, PortfolioCashBalance[]>();
	raw.forEach((balance) => byCurrency.set(balance.currency, [...(byCurrency.get(balance.currency) ?? []), balance]));
	const currencyNames: Record<string, string> = { USD: "美元", HKD: "港币", EUR: "欧元", GBP: "英镑", JPY: "日元", CAD: "加元", AUD: "澳元" };
	const balances = [...byCurrency.entries()].map(([currency, items]) => {
		const originalTotal = addMoney(items.map((item) => item.total));
		const convertedValues = items.map(converted).filter((value): value is number => value != null);
		const convertedBase = addMoney(convertedValues);
		const byBroker: Partial<Record<BrokerId, number>> = {};
		items.forEach((item) => { byBroker[item.broker] = addMoney([byBroker[item.broker], item.total]); });
		return {
			currency,
			currencyName: currencyNames[currency] ?? currency,
			originalTotal,
			convertedUsd: convertedBase,
			exchangeRate: items.find((item) => item.exchangeRate != null)?.exchangeRate ?? null,
			balances: byBroker,
			percentage: availableCash ? convertedBase / availableCash * 100 : 0,
		};
	}).sort((a, b) => b.convertedUsd - a.convertedUsd);
	const baseCurrencyCash = addMoney(raw.filter((item) => item.isBaseCurrency || item.currency === baseCurrency).map((item) => item.total));
	const foreignCurrencyUsd = addMoney(raw.filter((item) => !item.isBaseCurrency && item.currency !== baseCurrency).map((item) => converted(item)));
	return {
		availableCash,
		baseCurrencyCash,
		foreignCurrencyUsd,
		cashToNetAssetPercent: availableCash != null && snapshot.summary.netAssetValue
			? availableCash / snapshot.summary.netAssetValue * 100
			: null,
		allocations,
		balances,
		updatedAt: snapshot.summary.updatedAt,
		baseCurrency,
		warnings: snapshot.warnings,
	};
}

interface BrokerInputs {
  schwab?: SchwabStatus;
  alpaca?: AlpacaStatus;
  ibkrGateways?: IBKRManagerGateway[];
  sync: BrokerSyncStatus[];
  connections?: BrokerConnection[];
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

function connectionMethodLabel(authType: string, fallback: string | null) {
  switch (authType.trim().toLowerCase()) {
    case "oauth": return "OAuth";
    case "api_key":
    case "apikey": return "API Key";
    case "interactive": return "Gateway 登录";
    default: return authType ? authType.replace(/_/g, " ") : fallback;
  }
}

export function adaptBrokerAccounts({ schwab, alpaca, ibkrGateways, sync, connections, portfolio }: BrokerInputs): BrokerAccount[] {
  const net = portfolio?.summary.netAssetValue ?? null;
  const positionCount = (broker: BrokerId) => portfolio?.positions.filter((position) => position.brokers.includes(broker)).length ?? null;
  const fromAllocation = (broker: BrokerId) => portfolio?.allocations.find((item) => item.broker === broker);
  const cashFor = (broker: BrokerId) => portfolio?.cashBalances?.filter((balance) => balance.broker === broker) ?? [];
  const availableCashFor = (broker: BrokerId) => {
    const balances = cashFor(broker);
    if (!balances.length) return null;
    return addMoney(balances.map((balance) => {
      if (balance.isBaseCurrency || balance.currency === portfolio?.summary.baseCurrency) return balance.total;
      return balance.exchangeRate ? balance.total / balance.exchangeRate : null;
    }));
  };
  const accountIdsFor = (broker: BrokerId) => [...new Set([
    ...cashFor(broker).map((balance) => balance.account),
    ...sync.filter((item) => brokerFrom(item.broker) === broker).map((item) => item.account),
    ...(portfolio?.positions
      .filter((position) => position.brokers.includes(broker))
      .map((position) => position.account) ?? []),
  ].filter((account): account is string => Boolean(account?.trim())))];
  const joinedAccountIdsFor = (broker: BrokerId) => accountIdsFor(broker).join(" · ") || null;
  const maskAccountIds = (value: string | null) => value
    ? value.split(" · ").map((account) => `•••• ${account.slice(-4)}`).join(" · ")
    : null;
  const currenciesFor = (broker: BrokerId) => [...new Set(cashFor(broker).map((balance) => balance.currency.toUpperCase()))];
  const accounts: BrokerAccount[] = [];
  if (schwab) {
    const allocation = fromAllocation("schwab");
    const accountId = joinedAccountIdsFor("schwab");
    accounts.push({ id: "schwab", broker: "schwab", accountName: "Schwab One", brokerName: brokerMeta.schwab.label, assets: allocation?.amount ?? null, percentage: allocation?.percentage ?? null, availableCash: availableCashFor("schwab"), positionCount: positionCount("schwab"), permission: null, status: schwab.authenticated ? "connected" : "attention", statusLabel: schwab.authenticated ? "正常" : "未认证", syncedAt: latestSync(sync, "schwab"), connectionMethod: "OAuth", accountType: null, accountId, maskedAccountId: maskAccountIds(accountId), supportedCurrencies: currenciesFor("schwab"), detail: schwab.stream.error ?? null });
  }
  if (alpaca) {
    const allocation = fromAllocation("alpaca");
    const assets = alpaca.equity ?? allocation?.amount ?? null;
    const accountId = alpaca.account_id || null;
    accounts.push({ id: "alpaca", broker: "alpaca", accountName: "Alpaca API", brokerName: brokerMeta.alpaca.label, assets, percentage: assets != null && net ? assets / net * 100 : allocation?.percentage ?? null, availableCash: null, positionCount: positionCount("alpaca"), permission: null, status: alpaca.configured ? "connected" : "attention", statusLabel: alpaca.configured ? "正常" : "未配置", syncedAt: latestSync(sync, "alpaca"), connectionMethod: "API Key", accountType: null, accountId, maskedAccountId: maskAccountIds(accountId), supportedCurrencies: alpaca.currency ? [alpaca.currency] : [], detail: alpaca.error ?? null });
  }
  if (connections == null) return accounts;

  return connections.flatMap((connection) => {
    const broker = brokerFrom(connection.provider_code);
    if (broker === "unknown") return [];
    const template = accounts.find((account) => account.broker === broker);
    const enabled = connection.enabled;
    const connected = enabled && connection.status.toLowerCase() === "connected";
    const managerGatewayID = typeof connection.config.gateway_id === "string" ? connection.config.gateway_id : "";
    const managerGateway = broker === "ibkr" ? ibkrGateways?.find((gateway) => gateway.id === managerGatewayID) : undefined;
    const managerAuthenticated = enabled && managerGateway?.status.authenticated === true;
    const identifier = connection.provider_user_id || connection.username || managerGateway?.status.account || template?.accountId || "";
    const method = connectionMethodLabel(connection.auth_type, template?.connectionMethod ?? null);
    const connectionSync = sync.filter((item) => item.connection_id === connection.id);
    const failedSync = connectionSync
      .filter((item) => item.last_error)
      .sort((left, right) => left.last_attempt_at.localeCompare(right.last_attempt_at));
    const syncError = failedSync[failedSync.length - 1]?.last_error;
    const syncedAt = latestSync(connectionSync.length ? connectionSync : sync, broker) ?? connection.last_authenticated_at ?? template?.syncedAt ?? null;

    return [{
      id: String(connection.id),
      connectionId: connection.id,
      connectionKey: connection.connection_key,
      broker,
      accountName: connection.name || template?.accountName || brokerMeta[broker].account,
      brokerName: brokerMeta[broker].label,
      assets: template?.assets ?? null,
      percentage: template?.percentage ?? null,
      availableCash: template?.availableCash ?? null,
      positionCount: template?.positionCount ?? null,
      permission: template?.permission ?? null,
      status: connected ? "connected" : enabled ? "attention" : "disconnected",
      statusLabel: connected ? "连接正常" : enabled ? (managerAuthenticated ? "已登录，待同步" : "需要认证") : "已停用",
      syncedAt,
      connectionMethod: method,
      accountType: template?.accountType ?? null,
      environment: connection.environment || null,
      enabled,
      accountId: identifier || null,
      maskedAccountId: maskAccountIds(identifier || null),
      supportedCurrencies: template?.supportedCurrencies ?? [],
      detail: syncError || (managerAuthenticated && !connected ? "Gateway 已认证，正在等待账户与持仓完成首次同步" : template?.detail ?? null),
    } satisfies BrokerAccount];
  });
}
