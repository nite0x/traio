import { getApiBase, getApiToken, isDesktop } from "../platform";

// Desktop builds must use the address published by the sidecar. This also
// handles development sessions that reuse an already-running packaged server
// on a dynamically assigned port. VITE_API_BASE is only a web-mode override.
const configuredBase = isDesktop ? "" : (import.meta.env.VITE_API_BASE ?? "");

let tokenPromise: Promise<string> | undefined;
let basePromise: Promise<string> | undefined;
let csrfTokenValue = "";

async function apiBase(): Promise<string> {
  if (!basePromise) {
    basePromise = configuredBase.trim()
      ? Promise.resolve(configuredBase.trim().replace(/\/+$/, ""))
      : getApiBase().then((base) => base.trim().replace(/\/+$/, ""));
  }
  return basePromise;
}

async function apiToken(): Promise<string> {
  const configured = import.meta.env.VITE_API_TOKEN;
  if (configured) return configured;
  if (!tokenPromise) tokenPromise = getApiToken();
  return tokenPromise;
}

function csrfToken(): string {
  if (csrfTokenValue) return csrfTokenValue;
  if (typeof document === "undefined") return "";
  const entry = document.cookie.split("; ").find((cookie) => cookie.startsWith("traio_csrf="));
  return entry ? decodeURIComponent(entry.slice("traio_csrf=".length)) : "";
}

export class APIError extends Error {
  constructor(public readonly status: number, message: string) {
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
      "Content-Type": "application/json",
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
    try {
      const parsed = JSON.parse(body) as { error?: string };
      if (parsed.error) message = parsed.error;
    } catch {
      // Keep the plain-text response when the server did not return JSON.
    }
    throw new APIError(res.status, message);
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

export interface IBKRStatus {
  running: boolean;
  authenticated: boolean;
  account: string;
  session_age_seconds: number;
  state: string;
  last_error?: string;
  state_updated_at?: string;
  installed_version?: string;
  pinned_version?: string;
  install_verified: boolean;
  rollback_available: boolean;
}

export interface IBKRGateway {
  id: number;
  gateway_key: string;
  name: string;
  gateway_url: string;
  gateway_dir: string;
  gateway_port: number;
  lifecycle: "managed" | "persistent";
  enabled: boolean;
}

export type IBKRGatewayInput = Omit<IBKRGateway, "id">;

export interface IBKRGatewayDefaults {
  runtime_dir: string;
  gateway_root: string;
  gateway_dir: string;
  gateway_port: number;
  gateway_url: string;
  lifecycle: "managed" | "persistent";
}

export interface IBKRGatewayStatus extends IBKRStatus {
  lifecycle: "managed" | "persistent";
  login_mode: string;
  login_url?: string;
  auth_message?: string;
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

export interface BrokerOrder {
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

export type BrokerSyncDataType =
  | "accounts"
  | "account_details"
  | "cash_balances"
  | "positions"
  | "daily_performance";

export interface BrokerSyncStatus {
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
  conid: number;
  period: string;
  bar: string;
  candles: Candle[];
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
      request<Quote>(`/api/v1/quotes/${symbol}`),
    history: (symbol: string, period = "1m", bar = "") =>
      request<HistoryResponse>(
        `/api/v1/quotes/${encodeURIComponent(symbol)}/history?period=${period}${bar ? `&bar=${bar}` : ""}`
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

  instruments: {
    search: (q: string) =>
      request<WatchlistItem[]>(`/api/v1/instruments/search?q=${encodeURIComponent(q)}`),
  },

  portfolio: {
    overview: () => request<PortfolioOverviewResponse>("/api/v1/portfolio/overview"),
    positions: () => request<PortfolioAggregatedPosition[]>("/api/v1/portfolio/positions"),
    cash: () => request<PortfolioCashResponse>("/api/v1/portfolio/cash"),
  },

  brokers: {
    sync: () =>
      request<{ status: "synced" }>("/api/v1/portfolio/sync", {
        method: "POST",
      }),
    status: () =>
      request<BrokerSyncStatus[]>("/api/v1/portfolio/sync-status"),
    connections: (provider?: string) =>
      request<BrokerConnection[]>(`/api/v1/broker-connections${provider ? `?provider=${encodeURIComponent(provider)}` : ""}`),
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
    syncConnection: (connectionId: number) =>
      request<{ status: "synced"; connection_id: number }>(`/api/v1/broker-connections/${connectionId}/sync`, {
        method: "POST",
      }),
  },

  orders: {
    list: ({ connectionId, accountId, status = "all", limit = 200 }: ListOrdersParams) => {
      const params = new URLSearchParams({
        connection_id: String(connectionId),
        status,
        limit: String(limit),
      });
      if (accountId) params.set("account_id", accountId);
      return request<BrokerOrder[]>(`/api/v1/orders?${params.toString()}`);
    },
  },

  equity: () => request<EquityResponse>("/api/v1/account/equity"),

  news: (symbol: string) =>
    request<NewsArticle[]>(`/api/v1/news/${symbol}`),

  ibkr: {
    status: () => request<IBKRStatus>("/api/v1/ibkr/gateway/status"),
    loginUrl: async () => `${await apiBase()}/api/v1/ibkr/gateway/login`,
    start: () =>
      request<{ status: string }>("/api/v1/ibkr/gateway/start", { method: "POST" }),
    stop: () =>
      request<{ status: string }>("/api/v1/ibkr/gateway/stop", { method: "POST" }),
    reconnect: () =>
      request<{ status: string }>("/api/v1/ibkr/gateway/reconnect", { method: "POST" }),
    upgrade: () =>
      request<{ status: string }>("/api/v1/ibkr/gateway/upgrade", { method: "POST" }),
    rollback: () =>
      request<{ status: string }>("/api/v1/ibkr/gateway/rollback", { method: "POST" }),
    gateways: {
      list: () => request<IBKRGateway[]>("/api/v1/ibkr/gateways"),
      defaults: (gatewayKey: string) =>
        request<IBKRGatewayDefaults>(`/api/v1/ibkr/gateways/defaults?gateway_key=${encodeURIComponent(gatewayKey)}`),
      create: (input: IBKRGatewayInput) =>
        request<IBKRGateway>("/api/v1/ibkr/gateways", {
          method: "POST",
          body: JSON.stringify(input),
        }),
      update: (gatewayId: number, input: IBKRGatewayInput) =>
        request<IBKRGateway>(`/api/v1/ibkr/gateways/${gatewayId}`, {
          method: "PUT",
          body: JSON.stringify(input),
        }),
      delete: (gatewayId: number, deleteFiles: boolean) =>
        request<void>(`/api/v1/ibkr/gateways/${gatewayId}?delete_files=${deleteFiles}`, { method: "DELETE" }),
      status: (gatewayId: number) =>
        request<IBKRGatewayStatus>(`/api/v1/ibkr/gateways/${gatewayId}/status`),
      start: (gatewayId: number) =>
        request<{ status: string }>(`/api/v1/ibkr/gateways/${gatewayId}/start`, { method: "POST" }),
      stop: (gatewayId: number, keepSession: boolean) =>
        request<{ status: string; session_preserved: boolean }>(`/api/v1/ibkr/gateways/${gatewayId}/stop?keep_session=${keepSession}`, { method: "POST" }),
      reconnect: (gatewayId: number) =>
        request<{ status: string }>(`/api/v1/ibkr/gateways/${gatewayId}/reconnect`, { method: "POST" }),
      upgrade: (gatewayId: number) =>
        request<{ status: string }>(`/api/v1/ibkr/gateways/${gatewayId}/upgrade`, { method: "POST" }),
      rollback: (gatewayId: number) =>
        request<{ status: string }>(`/api/v1/ibkr/gateways/${gatewayId}/rollback`, { method: "POST" }),
    },
  },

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
