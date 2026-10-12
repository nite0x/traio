import type { OrderRequest, OrderPreview, OrderConfirmation, TradingAccount, TradingInstrument, OrderQuote } from "./trading";
import type { Activity, ActivityList, ActivityFilters, HistoryCoverage, HistoryAccount, HistoryCapability, HistoryJob, HistoryImport, HistoryIssue, ActivityRevision, HistoryConfig } from "./history";
import { getApiBase, getApiToken, isDesktop } from "../platform";
import { localBrowserApiBase } from "./local-base";

// Desktop builds must use the address published by the sidecar. This also
// handles development sessions that reuse an already-running packaged server
// on a dynamically assigned port. VITE_API_BASE is only a web-mode override.
const configuredBase = isDesktop ? "" : (import.meta.env.VITE_API_BASE ?? "");

let tokenPromise: Promise<string> | undefined;
let basePromise: Promise<string> | undefined;
let csrfTokenValue = "";

async function apiBase(): Promise<string> {
  if (!basePromise) {
    const pending = configuredBase.trim()
      ? Promise.resolve(configuredBase.trim().replace(/\/+$/, ""))
      : getApiBase().then((base) => base.trim().replace(/\/+$/, ""));
    const cached = pending.then((base) => {
      if (import.meta.env.DEV && !isDesktop && typeof window !== "undefined") {
        return localBrowserApiBase(base, window.location.hostname);
      }
      return base;
    }).catch((error) => {
      if (basePromise === cached) basePromise = undefined;
      throw error;
    });
    basePromise = cached;
  }
  return basePromise;
}

async function apiToken(): Promise<string> {
  const configured = import.meta.env.VITE_API_TOKEN;
  if (configured) return configured;
  if (!tokenPromise) {
    const pending = getApiToken();
    const cached = pending.catch((error) => {
      if (tokenPromise === cached) tokenPromise = undefined;
      throw error;
    });
    tokenPromise = cached;
  }
  return tokenPromise;
}

function csrfToken(): string {
  if (csrfTokenValue) return csrfTokenValue;
  if (typeof document === "undefined") return "";
  const entry = document.cookie.split("; ").find((cookie) => cookie.startsWith("traio_csrf="));
  return entry ? decodeURIComponent(entry.slice("traio_csrf=".length)) : "";
}

export class APIError extends Error {
  constructor(public readonly status: number, message: string, public readonly path?: string, public readonly code?: string) {
    super(message);
    this.name = "APIError";
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const base = await apiBase();
  const token = path === "/health" ? "" : await apiToken();
  const res = await fetch(`${base}${path}`, {
    ...init,
    credentials: "include",
    headers: {
      ...(init?.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.method && !["GET", "HEAD", "OPTIONS"].includes(init.method.toUpperCase()) && csrfToken()
        ? { "X-CSRF-Token": csrfToken() }
        : {}),
      ...init?.headers,
    },
  });
  const responseCSRFToken = res.headers.get("X-CSRF-Token")?.trim();
  if (responseCSRFToken) csrfTokenValue = responseCSRFToken;
  if (!res.ok) {
    const body = await res.text();
    if (res.status === 401 && typeof window !== "undefined" && path !== "/auth/me") {
      csrfTokenValue = "";
      window.dispatchEvent(new Event("traio:unauthorized"));
    }
    let message = body || `请求失败（${res.status}）`;
    let code: string | undefined;
    try {
      const parsed = JSON.parse(body) as { error?: string; code?: string };
      code = parsed.code;
      if (parsed.error) message = parsed.error;
    } catch {
      // Keep the plain-text response when the server did not return JSON.
    }
    throw new APIError(res.status, message, path, code);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export async function authLoginURL(returnTo = "/"): Promise<string> {
  const base = await apiBase();
  return `${base}/auth/login?return_to=${encodeURIComponent(returnTo)}`;
}

// ── Types ──────────────────────────────────────────────────────────────────

export interface WatchlistGroup {
  id: number;
  name: string;
}

export type AuthRole = "owner" | "admin" | "member" | "viewer";

export interface AuthPrincipal {
  user_id: number;
  workspace_id: number;
  email?: string;
  name?: string;
  role: AuthRole;
  source: "local" | "oidc" | "password" | "disabled-dev";
}

export interface WorkspaceMember {
  user_id: number;
  workspace_id: number;
  email: string;
  name: string;
  role: AuthRole;
}

export interface WatchlistItem {
  id: number;
  group_id: number;
  symbol: string;
  conid: number;
  name: string;
  sec_type: string;
  exchange: string;
  currency: string;
  tags: string;
  notes: string;
}

export interface Quote {
  symbol: string;
  last: number;
  change: number;
  change_pct: number;
  bid: number;
  ask: number;
  volume: number;
  high: number;
  low: number;
  delayed?: boolean;
  source?: string;
  status?: MarketDataQuality;
  currency?: string;
  as_of?: number;
  market_state?: string;
  week_52_high?: number;
  week_52_low?: number;
}

export interface SchwabStatus {
  available: boolean;
  authenticated: boolean;
  stream: {
    connected: boolean;
    symbols: number;
    error?: string;
  };
}

export interface SchwabConfig {
  redirect_uri: string;
  client_id_configured: boolean;
  client_secret_configured: boolean;
  connection_id?: number;
  connection_enabled: boolean;
  available: boolean;
}

export interface SaveSchwabConfig {
  client_id: string;
  client_secret: string;
  redirect_uri: string;
}

export interface Position {
	broker_account_id?: number;
	connection_id?: number;
	instrument_id?: number;
	external_id?: string;
	asset_type?: string;
	market?: string;
	exchange?: string;
  symbol: string;
	name?: string;
  conid: number;
  quantity: number;
  avg_cost: number;
  market_price: number;
  market_value: number;
  unrealized_pnl: number;
  realized_pnl: number;
  currency: string;
  account: string;
  broker?: string;
  daily_pnl?: number;
  daily_pnl_pct?: number;
	synced_at?: string;
}

export interface PortfolioAggregatedPosition {
	position_id: string;
	instrument_id: number;
	instrument_ids?: number[];
	asset_type: string;
	market: string;
	symbol: string;
	name?: string;
	currency: string;
	quantity: number;
	average_cost: number;
	cost_basis: number;
	market_price: number;
	market_value: number;
	portfolio_weight: number;
	unrealized_pnl: number;
	unrealized_pnl_percent?: number;
	realized_pnl: number;
	daily_pnl?: number;
	daily_pnl_percent?: number;
	brokers: string[];
	legs: Position[];
	synced_at?: string;
}

export interface PortfolioSnapshotSummary {
  net_asset_value: number;
  available_cash: number;
  holdings_value: number;
  unrealized_pnl: number;
  unrealized_pnl_percent?: number;
  daily_pnl: number;
  daily_pnl_percent?: number;
  base_currency: string;
  updated_at?: string;
  synced_accounts: number;
}

export interface PortfolioSnapshotAllocation {
  broker: string;
  amount: number;
  percentage: number;
}

export interface PortfolioCashBalance {
  broker: string;
  account: string;
  currency: string;
  total: number;
  settled: number;
  exchange_rate: number;
  is_base_currency: boolean;
  synced_at: string;
}

export interface PortfolioOverviewResponse {
  summary: PortfolioSnapshotSummary;
  allocations: PortfolioSnapshotAllocation[];
  warnings: string[];
}

export interface PortfolioCashResponse {
  summary: PortfolioSnapshotSummary;
  cash_balances: PortfolioCashBalance[];
  warnings: string[];
}

export interface EquityPoint {
  time: string;
  value: number;
  currency: string;
  source: string;
}

export interface AccountSummary {
  net_liquidation: number;
  unrealized_pnl: number;
  realized_pnl: number;
  total_cash_value: number;
  gross_position_value: number;
  buying_power: number;
  broker: string;
}

export interface EquityResponse {
  points: EquityPoint[];
  summary: AccountSummary;
  warning?: string;
}

export interface BrokerProvider {
  code: string;
  name: string;
  display_name: string;
  capabilities: string[];
  config: Record<string, unknown>;
  configured_secret_keys: string[];
}

export interface IBKRManagerHealth {
  status: "ok" | string;
}

export interface IBKRManagerGatewayStatus {
  running: boolean;
  authenticated: boolean;
  account: string;
  lifecycle: string;
  session_age_seconds: number;
  login_mode: string;
  login_url?: string;
  auth_message?: string;
  state: string;
  last_error?: string;
  state_updated_at?: string;
  installed_version?: string;
  pinned_version?: string;
  install_verified: boolean;
  rollback_available: boolean;
}

export interface IBKRManagerGateway {
  id: string;
  auto_start: boolean;
  proxy_listen_addr?: string;
  proxy_url?: string;
  proxy_listening: boolean;
  proxy_token_configured: boolean;
  status: IBKRManagerGatewayStatus;
}

export interface BrokerConnection {
  id: number;
  provider_id: number;
  provider_code: string;
  connection_key: string;
  name: string;
  provider_user_id?: string;
  username?: string;
  environment: string;
  auth_type: string;
  config: Record<string, unknown>;
  configured_secret_keys: string[];
  enabled: boolean;
  status: "connected" | "disconnected" | string;
  last_authenticated_at?: string;
}

export interface BrokerConnectionAccountImpact {
  account_id: number;
  provider_account_id: string;
  remaining_connections: number;
}

export interface ConnectedBrokerAccount {
  id: number;
  broker: string;
  provider_account_id: string;
  connection_ids: number[];
  primary_connection_id?: number;
  masked_account_number?: string;
  display_name: string;
  account_type: string;
  status: string;
  synced_at: string;
}

export interface BrokerConnectionDeleteImpact {
  connection_id: number;
  shared_accounts: BrokerConnectionAccountImpact[];
  orphan_accounts: BrokerConnectionAccountImpact[];
}

export interface BrokerOrder {
  currency?: string;
  confirmation?: OrderConfirmation;
  id: string;
  client_order_id?: string;
  account_id: string;
  symbol?: string;
  instrument_id?: string;
  asset_class?: string;
  side?: string;
  order_type?: string;
  quantity?: number;
  filled_quantity?: number;
  limit_price?: number;
  stop_price?: number;
  average_fill_price?: number;
  time_in_force?: string;
  status: string;
  submitted_at?: string;
  updated_at?: string;
  raw_status?: string;
}

export interface ListOrdersParams {
  fresh?: boolean;
  connectionId: number;
  accountId?: string;
  status?: string;
  limit?: number;
}

export interface BrokerConnectionInput {
  connection_key: string;
  name: string;
  provider_user_id?: string;
  username?: string;
  environment: string;
  auth_type: string;
  config: Record<string, unknown>;
  secrets: Record<string, string>;
  enabled: boolean;
}

export interface BrokerLoginAction {
  url?: string;
  authenticated: boolean;
  account_id?: string;
}

export interface AlpacaStatus {
  available: boolean;
  configured: boolean;
  authenticated?: boolean;
  account_id?: string;
  equity?: number;
  currency?: string;
  error?: string;
}

export interface AlpacaConfig {
  base_url: string;
  api_key_configured: boolean;
  api_secret_configured: boolean;
  connection_id?: number;
  connection_enabled: boolean;
  available: boolean;
}

export interface SaveAlpacaConfig {
  api_key: string;
  api_secret: string;
  base_url: string;
}

export type MarketDataQuality = "official" | "provisional" | "estimated";
export type MarketDataCoverageStatus = "complete" | "normalized" | "partial" | "unknown";

export interface MarketDataCoverage {
  status: MarketDataCoverageStatus;
  from?: string;
  to?: string;
  expected_points?: number;
  available_points?: number;
  missing_prices?: string[];
  missing_fx?: string[];
}

export interface TiingoConfig {
  scope: string;
  available: boolean;
  token_configured: boolean;
  enabled: boolean;
  base_url: string;
  license_mode: "transient" | "licensed_persistence";
  last_verified_at?: string;
}

export interface SaveTiingoConfig {
  // Omit api_token to preserve the saved credential. The API never returns it.
  api_token?: string;
  base_url?: string;
  enabled?: boolean;
  license_mode?: "transient" | "licensed_persistence";
}

export interface TiingoTestResult {
  connected: boolean;
  status: "connected" | "not_configured" | "unauthorized" | "rate_limited" | "unavailable";
  checked_at?: string;
  error_code?: string;
}

export type BrokerSyncDataType =
  | "accounts"
  | "account_details"
  | "cash_balances"
  | "positions"
  | "daily_performance";

export interface BrokerSyncStatus {
  connection_id: number;
  broker: string;
  account?: string;
  data_type: BrokerSyncDataType;
  synced_at: string;
  last_attempt_at: string;
  last_error?: string;
  item_count: number;
}

export interface Settings {
  [key: string]: unknown;
}

export interface NewsArticle {
  headline: string;
  summary: string;
  url: string;
  source: string;
  datetime: number;
}

export interface Candle {
  time: number;   // Unix seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface HistoryResponse {
  symbol: string;
  conid?: number;
  source?: string;
  status?: MarketDataQuality;
  delayed?: boolean;
  as_of?: string | number;
  coverage?: MarketDataCoverage;
  attribution?: string;
  warnings?: string[];
  period: string;
  bar: string;
  candles: Candle[];
}

export type DecimalString = string;
export type PerformanceFinality = "eod" | "intraday";
export type PerformanceQuality = "official" | "partial" | "estimated";

export interface PerformanceCoverageWindow {
  source: string;
  from: string;
  to: string;
  fetch_status: string;
  normalize_status: string;
  reconcile_status: string;
}

export interface PerformanceCoverage {
  status: MarketDataCoverageStatus;
  requested_from: string;
  requested_to: string;
  activity_from?: string;
  activity_to?: string;
  activity_windows: PerformanceCoverageWindow[];
  recalculated_from: string;
}

export interface AccountPerformancePoint {
  date: string;
  total_value: DecimalString | null;
  cash_value: DecimalString | null;
  holdings_value: DecimalString | null;
  external_cash_flow: DecimalString | null;
  daily_pnl: DecimalString | null;
  daily_return: DecimalString | null; // decimal ratio: "0.012" = 1.2%
  cumulative_twr: DecimalString | null;
  quality: PerformanceQuality;
  finality: PerformanceFinality;
  missing_prices: string[];
  missing_fx: string[];
  missing_cost_basis: string[];
  source_mix: string[];
  calculation_version: string;
}

export interface AccountPerformanceResponse {
  account_id: number;
  base_currency: string;
  retention_mode: "transient" | "licensed_persistence";
  as_of: string;
  points: AccountPerformancePoint[];
  coverage: PerformanceCoverage;
  calculation_version: string;
  activity_generation: number;
}

// ── API calls ─────────────────────────────────────────────────────────────

export const api = {
  health: () => request<{ status: string }>("/health"),

  auth: {
    mode: () => request<{ mode: "local" | "oidc" | "password" | "disabled-dev" }>("/auth/mode"),
    me: () => request<AuthPrincipal>("/auth/me"),
    passwordLogin: (username: string, password: string, returnTo = "/") =>
      request<void>("/auth/password/login", {
        method: "POST",
        body: JSON.stringify({ username, password, return_to: returnTo }),
      }),
    logout: async () => {
      await request<void>("/auth/logout", { method: "POST" });
      csrfTokenValue = "";
    },
    members: () => request<WorkspaceMember[]>("/api/v1/workspace/members"),
    inviteMember: (email: string, role: Exclude<AuthRole, "owner">) =>
      request<void>("/api/v1/workspace/invites", {
        method: "POST",
        body: JSON.stringify({ email, role }),
      }),
    updateMemberRole: (userId: number, role: AuthRole) =>
      request<void>(`/api/v1/workspace/members/${userId}`, {
        method: "PUT",
        body: JSON.stringify({ role }),
      }),
    removeMember: (userId: number) =>
      request<void>(`/api/v1/workspace/members/${userId}`, { method: "DELETE" }),
  },

  watchlist: {
    groups: () => request<WatchlistGroup[]>("/api/v1/watchlist/groups"),
    items: (groupId: number) =>
      request<WatchlistItem[]>(`/api/v1/watchlist/groups/${groupId}/items`),
    upsert: (groupId: number, item: Omit<WatchlistItem, "id" | "group_id">) =>
      request<WatchlistItem>(`/api/v1/watchlist/groups/${groupId}/items`, {
        method: "POST",
        body: JSON.stringify(item),
      }),
    delete: (groupId: number, symbol: string) =>
      request<void>(`/api/v1/watchlist/groups/${groupId}/items/${symbol}`, {
        method: "DELETE",
      }),
  },

  quotes: {
    byConIds: (conids: number[]) =>
      request<Quote[]>(`/api/v1/quotes?conids=${conids.join(",")}`),
    bySymbols: (symbols: string[]) =>
      request<Quote[]>(
        `/api/v1/quotes/symbols?symbols=${encodeURIComponent(symbols.join(","))}`
      ),
    bySymbol: (symbol: string) =>
      request<Quote>(`/api/v1/quotes/${encodeURIComponent(symbol)}`),
    history: (symbol: string, period = "1m", bar = "", options: { refresh?: boolean; signal?: AbortSignal } = {}) =>
      request<HistoryResponse>(
        `/api/v1/quotes/${encodeURIComponent(symbol)}/history?period=${encodeURIComponent(period)}${bar ? `&bar=${encodeURIComponent(bar)}` : ""}${options.refresh ? "&refresh=1" : ""}`,
        { signal: options.signal, cache: "no-store" }
      ),
  },

  quoteStream: async (symbols: string[]) => {
    const base = (await apiBase()).replace(/^http/, "ws");
    const token = await apiToken();
    return {
      url: `${base}/api/v1/ws?symbols=${encodeURIComponent(symbols.join(","))}`,
      protocols: token ? ["traio", token] : ["traio"],
    };
  },

  schwab: {
    config: () => request<SchwabConfig>("/api/v1/schwab/config"),
    saveConfig: (input: SaveSchwabConfig) =>
      request<SchwabConfig>("/api/v1/schwab/config", {
        method: "PUT",
        body: JSON.stringify(input),
      }),
    status: () => request<SchwabStatus>("/api/v1/schwab/status"),
    oauthUrl: () => request<{ url: string }>("/api/v1/schwab/oauth/url"),
    exchange: (callbackUrl: string) =>
      request<{ status: string }>("/api/v1/schwab/oauth/exchange", {
        method: "POST",
        body: JSON.stringify({ callback_url: callbackUrl }),
      }),
  },

  alpaca: {
    config: () => request<AlpacaConfig>("/api/v1/alpaca/config"),
    saveConfig: (input: SaveAlpacaConfig) =>
      request<AlpacaConfig>("/api/v1/alpaca/config", {
        method: "PUT",
        body: JSON.stringify(input),
      }),
    status: () => request<AlpacaStatus>("/api/v1/alpaca/status"),
  },

  marketData: {
    tiingo: {
      config: () => request<TiingoConfig>("/api/v1/market-data/providers/tiingo"),
      saveConfig: (input: SaveTiingoConfig) =>
        request<TiingoConfig>("/api/v1/market-data/providers/tiingo", {
          method: "PUT",
          body: JSON.stringify(input),
        }),
      test: (input: SaveTiingoConfig = {}) =>
        request<TiingoTestResult>("/api/v1/market-data/providers/tiingo/test", {
          method: "POST",
          body: JSON.stringify(input),
        }),
      remove: () => request<void>("/api/v1/market-data/providers/tiingo", { method: "DELETE" }),
    },
  },

  instruments: {
    search: (q: string) =>
      request<WatchlistItem[]>(`/api/v1/instruments/search?q=${encodeURIComponent(q)}`),
  },

  portfolio: {
    overview: () => request<PortfolioOverviewResponse>("/api/v1/portfolio/overview"),
    positions: () => request<PortfolioAggregatedPosition[]>("/api/v1/portfolio/positions"),
    cash: () => request<PortfolioCashResponse>("/api/v1/portfolio/cash"),
  },

  performance: {
    daily: (accountId: number, query: { from?: string; to?: string; base_currency?: string } = {}, signal?: AbortSignal) => {
      const params = new URLSearchParams();
      Object.entries(query).forEach(([key, value]) => { if (value) params.set(key, value); });
      const suffix = params.size ? `?${params}` : "";
      return request<AccountPerformanceResponse>(
        `/api/v1/performance/accounts/${accountId}/daily${suffix}`,
        { signal, cache: "no-store" },
      );
    },
    recalculate: (accountId: number, query: { from?: string; to?: string; base_currency?: string } = {}) => {
      const params = new URLSearchParams();
      Object.entries(query).forEach(([key, value]) => { if (value) params.set(key, value); });
      const suffix = params.size ? `?${params}` : "";
      return request<AccountPerformanceResponse>(
        `/api/v1/performance/accounts/${accountId}/recalculate${suffix}`,
        { method: "POST" },
      );
    },
  },

  brokers: {
    providers: () => request<BrokerProvider[]>("/api/v1/brokers"),
    updateProvider: (code: string, config: Record<string, unknown>, secrets: Record<string, string> | null) =>
      request<BrokerProvider>(`/api/v1/brokers/${encodeURIComponent(code)}`, {
        method: "PUT",
        body: JSON.stringify({ config, secrets }),
      }),
    ibkrManager: {
      health: () => request<IBKRManagerHealth>("/api/v1/brokers/IBKR/manager/health"),
      gateways: () => request<IBKRManagerGateway[]>("/api/v1/brokers/IBKR/manager/gateways"),
      gatewayStatus: (gatewayId: string) =>
        request<IBKRManagerGatewayStatus>(`/api/v1/brokers/IBKR/manager/gateways/${encodeURIComponent(gatewayId)}/status`),
    },
    sync: () =>
      request<{ status: "synced" }>("/api/v1/portfolio/sync", {
        method: "POST",
      }),
    status: () =>
      request<BrokerSyncStatus[]>("/api/v1/portfolio/sync-status"),
    connections: (provider?: string) =>
      request<BrokerConnection[]>(`/api/v1/broker-connections${provider ? `?provider=${encodeURIComponent(provider)}` : ""}`),
    connectionAccounts: (id: number) =>
      request<ConnectedBrokerAccount[]>(`/api/v1/broker-connections/${id}/accounts`),
    createConnection: (provider: string, input: BrokerConnectionInput) =>
      request<BrokerConnection>(`/api/v1/brokers/${encodeURIComponent(provider)}/connections`, {
        method: "POST",
        body: JSON.stringify(input),
      }),
    loginConnection: (connectionId: number) =>
      request<BrokerLoginAction>(`/api/v1/broker-connections/${connectionId}/login`, {
        method: "POST",
        body: JSON.stringify({}),
      }),
    connectionAuthStatus: (connectionId: number) =>
      request<BrokerLoginAction>(`/api/v1/broker-connections/${connectionId}/auth/status`),
    connectionDeleteImpact: (connectionId: number) =>
      request<BrokerConnectionDeleteImpact>(`/api/v1/broker-connections/${connectionId}/delete-impact`),
    deleteConnection: (connectionId: number, confirm = false) =>
      request<void>(`/api/v1/broker-connections/${connectionId}${confirm ? "?confirm=true" : ""}`, {
        method: "DELETE",
      }),
    syncConnection: (connectionId: number) =>
      request<{ status: "synced"; connection_id: number }>(`/api/v1/broker-connections/${connectionId}/sync`, {
        method: "POST",
      }),
  },

  history: {
    list: (filters: ActivityFilters = {}, signal?: AbortSignal) => {
      const params = new URLSearchParams();
      Object.entries(filters).forEach(([key, value]) => { if (value !== undefined && value !== "") params.set(key, String(value)); });
      return request<ActivityList>(`/api/v1/transactions?${params}`, { signal });
    },
    detail: (id: string) => request<Activity>(`/api/v1/transactions/${encodeURIComponent(id)}`),
    revisions: (id: string) => request<{ items: ActivityRevision[] }>(`/api/v1/transactions/${encodeURIComponent(id)}/revisions`),
    coverage: () => request<{ items: HistoryCoverage[]; capabilities: HistoryCapability[] }>("/api/v1/transaction-history/coverage"),
    accounts: () => request<{ items: HistoryAccount[] }>("/api/v1/transaction-history/accounts"),
    issues: () => request<{ items: HistoryIssue[] }>("/api/v1/transaction-history/issues"),
    sync: (input: { account_ids?: number[]; connection_id?: number; source?: string; from?: string; to?: string }) => request<{ job_id: string; status: string }>("/api/v1/transaction-history/sync", { method: "POST", body: JSON.stringify(input) }),
    job: (id: string) => request<HistoryJob>(`/api/v1/transaction-history/jobs/${encodeURIComponent(id)}`),
    preview: (file: File) => { const body = new FormData(); body.append("file", file); return request<HistoryImport>("/api/v1/transaction-history/imports", { method: "POST", body }); },
    import: (id: string) => request<HistoryImport>(`/api/v1/transaction-history/imports/${encodeURIComponent(id)}`),
    commit: (id: string) => request<{ job_id: string; status: string }>(`/api/v1/transaction-history/imports/${encodeURIComponent(id)}/commit`, { method: "POST" }),
    resolve: (id: string, input: { action: string; target_activity_id?: string }) => request<void>(`/api/v1/transaction-history/issues/${encodeURIComponent(id)}/resolve`, { method: "POST", body: JSON.stringify(input) }),
    saveConfig: (id: number, input: Partial<HistoryConfig>) => request<BrokerConnection>(`/api/v1/broker-connections/${id}/history-config`, { method: "PUT", body: JSON.stringify(input) }),
  },

  trading: {
    accounts: (connectionId: number) => request<TradingAccount[]>(`/api/v1/trading/accounts?connection_id=${connectionId}`),
    search: (connectionId: number, q: string) => request<TradingInstrument[]>(`/api/v1/trading/instruments?connection_id=${connectionId}&q=${encodeURIComponent(q)}`),
    instrument: (connectionId: number, conid: number) => request<TradingInstrument>(`/api/v1/trading/instruments/${conid}?connection_id=${connectionId}`),
    quote: (connectionId: number, conid: number) => request<OrderQuote>(`/api/v1/trading/instruments/${conid}/quote?connection_id=${connectionId}`),
  },
  orders: {
    attempt: (connectionId: number, accountId: string, clientOrderId: string) => request<{ request: Omit<OrderRequest, "connection_id">; order: BrokerOrder; error?: string; code?: string }>(`/api/v1/orders/attempts/${encodeURIComponent(clientOrderId)}?connection_id=${connectionId}&account_id=${encodeURIComponent(accountId)}`),
    preview: (input: OrderRequest) => request<OrderPreview>("/api/v1/orders/preview", { method: "POST", body: JSON.stringify(input) }),
    place: (input: OrderRequest) => request<BrokerOrder>("/api/v1/orders", { method: "POST", body: JSON.stringify(input) }),
    reply: (connectionId: number, accountId: string, replyId: string, confirmed: boolean) => request<BrokerOrder>(`/api/v1/orders/reply/${encodeURIComponent(replyId)}`, { method: "POST", body: JSON.stringify({ connection_id: connectionId, account_id: accountId, confirmed }) }),
    get: (connectionId: number, accountId: string, orderId: string) => request<BrokerOrder>(`/api/v1/orders/${encodeURIComponent(orderId)}?connection_id=${connectionId}&account_id=${encodeURIComponent(accountId)}`),
    cancel: (connectionId: number, accountId: string, orderId: string) => request<void>(`/api/v1/orders/${encodeURIComponent(orderId)}?connection_id=${connectionId}&account_id=${encodeURIComponent(accountId)}`, { method: "DELETE" }),
    list: ({ connectionId, accountId, status = "all", limit = 200, fresh = false }: ListOrdersParams) => {
      const params = new URLSearchParams({
        connection_id: String(connectionId),
        status,
        limit: String(limit),
      });
      if (accountId) params.set("account_id", accountId);
      if (fresh) params.set("refresh", "1");
      return request<BrokerOrder[]>(`/api/v1/orders?${params.toString()}`);
    },
  },

  equity: () => request<EquityResponse>("/api/v1/account/equity"),

  news: (symbol: string) =>
    request<NewsArticle[]>(`/api/v1/news/${symbol}`),

  settings: {
    get: () => request<Settings>("/api/v1/settings"),
    put: async (s: Settings) => {
      const result = await request<{ settings: Settings }>("/api/v1/settings", {
        method: "PUT",
        body: JSON.stringify(s),
      });
      return result.settings;
    },
    defaults: () => request<Settings>("/api/v1/settings/defaults"),
  },

  server: {
    status: () => request<{ uptime_seconds: number; api_url: string }>("/api/v1/server/status"),
    shutdown: () =>
      request<void>("/api/v1/server/shutdown", { method: "POST" }),
  },
};
