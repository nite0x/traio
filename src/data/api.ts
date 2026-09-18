import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';

import type { BrokerKey, Holding, PortfolioView } from '../types';

export const DEFAULT_API_BASE = 'https://traio-app.nite0x.com';
const defaultAPIBase = (process.env.EXPO_PUBLIC_TRAIO_API_BASE ?? DEFAULT_API_BASE).trim().replace(/\/+$/, '');
const defaultAPIToken = (process.env.EXPO_PUBLIC_TRAIO_API_TOKEN ?? '').trim();
const apiBaseStorageKey = 'traio.api.base';
const apiTokenStorageKey = 'traio.api.token';

export interface APIConfiguration {
  baseUrl: string;
  token: string;
}

const configurationListeners = new Set<() => void>();
let configurationPromise: Promise<APIConfiguration> | undefined;

export const isDemoMode = process.env.EXPO_PUBLIC_TRAIO_DEMO_MODE === 'true';
export const isAPIEnabled = !isDemoMode;

function normalizeBaseUrl(value: string): string {
  const normalized = value.trim().replace(/\/+$/, '');
  const parsed = new URL(normalized);
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('服务地址必须使用 http 或 https');
  return normalized;
}

async function readStoredToken(): Promise<string | null> {
  if (Platform.OS === 'web') return AsyncStorage.getItem(apiTokenStorageKey);
  return SecureStore.getItemAsync(apiTokenStorageKey);
}

async function writeStoredToken(token: string): Promise<void> {
  if (Platform.OS === 'web') {
    if (token) await AsyncStorage.setItem(apiTokenStorageKey, token);
    else await AsyncStorage.removeItem(apiTokenStorageKey);
    return;
  }
  if (token) await SecureStore.setItemAsync(apiTokenStorageKey, token);
  else await SecureStore.deleteItemAsync(apiTokenStorageKey);
}

export function getAPIConfiguration(): Promise<APIConfiguration> {
  if (!configurationPromise) {
    configurationPromise = Promise.all([
      AsyncStorage.getItem(apiBaseStorageKey),
      readStoredToken(),
    ]).then(([storedBase, storedToken]) => ({
      baseUrl: normalizeBaseUrl(storedBase || defaultAPIBase),
      token: storedToken ?? defaultAPIToken,
    }));
  }
  return configurationPromise;
}

export async function saveAPIConfiguration(configuration: APIConfiguration): Promise<APIConfiguration> {
  const saved = { baseUrl: normalizeBaseUrl(configuration.baseUrl), token: configuration.token.trim() };
  await Promise.all([
    AsyncStorage.setItem(apiBaseStorageKey, saved.baseUrl),
    writeStoredToken(saved.token),
  ]);
  configurationPromise = Promise.resolve(saved);
  configurationListeners.forEach((listener) => listener());
  return saved;
}

export async function resetAPIConfiguration(): Promise<APIConfiguration> {
  await Promise.all([
    AsyncStorage.removeItem(apiBaseStorageKey),
    writeStoredToken(''),
  ]);
  const reset = { baseUrl: defaultAPIBase, token: defaultAPIToken };
  configurationPromise = Promise.resolve(reset);
  configurationListeners.forEach((listener) => listener());
  return reset;
}

export function subscribeAPIConfiguration(listener: () => void): () => void {
  configurationListeners.add(listener);
  return () => { configurationListeners.delete(listener); };
}

export async function testAPIConfiguration(configuration: APIConfiguration): Promise<void> {
  const baseUrl = normalizeBaseUrl(configuration.baseUrl);
  const response = await fetch(`${baseUrl}/health`);
  if (!response.ok) throw new APIError(response.status, `健康检查失败（${response.status}）`);
}

export class APIError extends Error {
  constructor(public readonly status: number, message: string, public readonly code?: string) {
    super(message);
    this.name = 'APIError';
  }
}

function csrfToken(): string {
  if (typeof document === 'undefined') return '';
  const entry = document.cookie.split('; ').find((cookie) => cookie.startsWith('traio_csrf='));
  return entry ? decodeURIComponent(entry.slice('traio_csrf='.length)) : '';
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const configuration = await getAPIConfiguration();
  const method = (init?.method ?? 'GET').toUpperCase();
  const csrf = !['GET', 'HEAD', 'OPTIONS'].includes(method) ? csrfToken() : '';
  const response = await fetch(`${configuration.baseUrl}${path}`, {
    ...init,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(path !== '/health' && configuration.token ? { Authorization: `Bearer ${configuration.token}` } : {}),
      ...(csrf ? { 'X-CSRF-Token': csrf } : {}),
      ...init?.headers,
    },
  });
  if (!response.ok) {
    const body = await response.text();
    let message = body || `请求失败（${response.status}）`;
    let code: string | undefined;
    try {
      const parsed = JSON.parse(body) as { error?: string; code?: string };
      if (parsed.error) message = parsed.error;
      code = parsed.code ?? (parsed.error?.startsWith('history_') ? parsed.error : undefined);
    } catch {
      // Keep a plain-text backend error intact.
    }
    throw new APIError(response.status, message, code);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export type AuthRole = 'owner' | 'admin' | 'member' | 'viewer';
export type AuthMode = 'local' | 'oidc' | 'password' | 'disabled-dev';

export interface AuthPrincipal {
  user_id: number;
  workspace_id: number;
  email?: string;
  name?: string;
  role: AuthRole;
  source: 'local' | 'oidc' | 'password' | 'disabled-dev';
  permissions?: string[];
}

export interface WorkspaceMember {
  user_id: number;
  workspace_id: number;
  email: string;
  name: string;
  role: AuthRole;
}

export interface WatchlistGroup { id: number; name: string }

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

export interface PositionLeg {
  broker: string;
  account: string;
  quantity: number;
  avg_cost: number;
  market_value: number;
  unrealized_pnl: number;
}

export interface AggregatedPosition {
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
  legs: PositionLeg[];
  synced_at?: string;
}

export interface PortfolioSummary {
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

export interface PortfolioOverviewResponse {
  summary: PortfolioSummary;
  allocations: Array<{ broker: string; amount: number; percentage: number }>;
  warnings: string[];
}

export interface PortfolioCashResponse {
  summary: PortfolioSummary;
  cash_balances: Array<{
    broker: string;
    account: string;
    currency: string;
    total: number;
    settled: number;
    exchange_rate: number;
    is_base_currency: boolean;
    synced_at: string;
  }>;
  warnings: string[];
}

export interface BrokerProvider {
  code: string;
  name: string;
  display_name: string;
  capabilities: string[];
  config: Record<string, unknown>;
  configured_secret_keys: string[];
}

export interface BrokerConnection {
  id: number;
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
  status: string;
  last_authenticated_at?: string;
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

export interface BrokerSyncStatus {
  connection_id: number;
  account_id?: number;
  broker: string;
  account?: string;
  data_type: 'accounts' | 'account_details' | 'cash_balances' | 'positions' | 'daily_performance';
  synced_at: string;
  last_attempt_at: string;
  last_error?: string;
  item_count: number;
}

export interface BrokerAccount {
  id: number;
  broker: string;
  provider_account_id: string;
  display_name: string;
  masked_account_number?: string;
  status: string;
  base_currency: string;
  synced_at: string;
}

export interface ActivityLeg {
  instrument_id?: number | null;
  symbol?: string;
  kind?: string;
  component?: string;
  currency?: string | null;
  quantity_delta?: string | null;
  cash_delta?: string | null;
  effective_date?: string | null;
  settlement_date?: string | null;
}

export interface ActivityFill {
  side?: string;
  quantity?: string | null;
  price?: string | null;
  price_currency?: string | null;
  multiplier?: string | null;
  execution_id?: string | null;
  order_id?: string | null;
}

export interface ActivitySource {
  raw_record_id?: string;
  source: string;
  namespace: string;
  key: string;
  role: string;
  match_method?: string;
}

export interface AccountActivity {
  id: string;
  account_id: number;
  provider: string;
  provider_account_id: string;
  type: string;
  subtype?: string | null;
  status: string;
  booking_status: string;
  description?: string | null;
  trade_date?: string | null;
  settlement_date?: string | null;
  occurred_at?: string | null;
  revision: number;
  legs: ActivityLeg[];
  fill?: ActivityFill | null;
  cash_effects_by_currency: Record<string, string>;
  warnings: string[];
  sources?: ActivitySource[];
}

export type ActivityRevision = AccountActivity;

export interface ActivityRevisionPage {
  items: ActivityRevision[];
}

export interface TransactionHistoryQuery {
  account_ids?: number[];
  provider?: string;
  instrument_id?: number;
  types?: string[];
  from?: string;
  to?: string;
  status?: string;
  currency?: string;
  cursor?: string;
  limit?: number;
}

export interface TransactionHistoryPage {
  items: AccountActivity[];
  next_cursor?: string | null;
  coverage: HistoryCoverageItem[];
  warnings: string[];
  as_of: string;
}

export interface HistoryAccount {
  id: number;
  provider: string;
  provider_account_id: string;
  name: string;
  archived_at?: string | null;
}

export interface HistoryCoverageItem {
  account_id?: number;
  provider?: string;
  source_channel?: string;
  data_type?: string;
  scope_key?: string;
  from_date?: string | null;
  to_date?: string | null;
  from?: string | null;
  to?: string | null;
  fetch_status?: string;
  normalize_status?: string;
  reconcile_status?: string;
  last_checked_at?: string | null;
  warning?: string;
  [key: string]: unknown;
}

export interface HistoryCapability {
  account_id?: number;
  provider?: string;
  supported?: boolean;
  available?: boolean;
  configured?: boolean;
  supported_types?: string[];
  sources?: string[];
  granularity?: string;
  backfill_support?: string | boolean;
  reason?: string;
  message?: string;
  [key: string]: unknown;
}

export interface TransactionHistoryCoverage {
  items: HistoryCoverageItem[];
  capabilities: HistoryCapability[];
  accounts: HistoryAccount[];
  warnings?: string[];
}

export interface TransactionHistorySyncRequest {
  account_ids?: number[];
  connection_id?: number;
  source?: 'gateway' | 'flex';
  from?: string;
  to?: string;
}

export interface TransactionHistoryJob {
  id?: string;
  job_id?: string;
  status: string;
  counts?: Record<string, number>;
  error?: string | null;
}

function transactionHistoryPath(query: TransactionHistoryQuery = {}): string {
  const params = new URLSearchParams();
  if (query.account_ids?.length) params.set('account_ids', query.account_ids.join(','));
  if (query.provider) params.set('provider', query.provider);
  if (query.instrument_id != null) params.set('instrument_id', String(query.instrument_id));
  if (query.types?.length) params.set('types', query.types.join(','));
  if (query.from) params.set('from', query.from);
  if (query.to) params.set('to', query.to);
  if (query.status) params.set('status', query.status);
  if (query.currency) params.set('currency', query.currency);
  if (query.cursor) params.set('cursor', query.cursor);
  if (query.limit != null) params.set('limit', String(query.limit));
  const search = params.toString();
  return `/api/v1/transactions${search ? `?${search}` : ''}`;
}

export interface Settings { [key: string]: unknown }

export interface MobileSecuritySettings {
  bio: boolean;
  trade: boolean;
  alert: boolean;
  hide: boolean;
}

export interface HistoryResponse {
  symbol: string;
  conid: number;
  period: string;
  bar: string;
  candles: Array<{ time: number; open: number; high: number; low: number; close: number; volume: number }>;
}

export interface NewsArticle {
  headline: string;
  summary: string;
  url: string;
  source: string;
  datetime: number;
}

export interface EquityResponse {
  points: Array<{ time: string; value: number; currency: string; source: string }>;
  summary: {
    net_liquidation: number;
    unrealized_pnl: number;
    realized_pnl: number;
    total_cash_value: number;
    gross_position_value: number;
    buying_power: number;
    broker: string;
  };
  warning?: string;
}

export interface SchwabStatus {
  authenticated: boolean;
  stream: { connected: boolean; symbols: number; error?: string };
}

export interface AlpacaStatus {
  configured: boolean;
  account_id?: string;
  equity?: number;
  currency?: string;
  error?: string;
}

export interface IBKRStatus {
  running: boolean;
  authenticated: boolean;
  account: string;
  session_age_seconds: number;
  state: string;
  last_error?: string;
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
  lifecycle: 'managed' | 'persistent';
  enabled: boolean;
}

export type IBKRGatewayInput = Omit<IBKRGateway, 'id'>;

export interface IBKRGatewayDefaults {
  runtime_dir: string;
  gateway_root: string;
  gateway_dir: string;
  gateway_port: number;
  gateway_url: string;
  lifecycle: 'managed' | 'persistent';
}

export interface IBKRGatewayStatus extends IBKRStatus {
  lifecycle: 'managed' | 'persistent';
  login_mode: string;
  login_url?: string;
  auth_message?: string;
}

export const api = {
  health: () => request<{ status: string; service?: string }>('/health'),
  auth: {
    mode: () => request<{ mode: AuthMode }>('/auth/mode'),
    loginUrl: async (returnTo = '/') => `${(await getAPIConfiguration()).baseUrl}/auth/login?return_to=${encodeURIComponent(returnTo)}`,
    me: () => request<AuthPrincipal>('/auth/me'),
    passwordLogin: (username: string, password: string, returnTo = '/') => request<void>('/auth/password/login', {
      method: 'POST', body: JSON.stringify({ username, password, return_to: returnTo }),
    }),
    logout: () => request<void>('/auth/logout', { method: 'POST' }),
    members: () => request<WorkspaceMember[]>('/api/v1/workspace/members'),
    inviteMember: (email: string, role: Exclude<AuthRole, 'owner'>) => request<void>('/api/v1/workspace/invites', {
      method: 'POST', body: JSON.stringify({ email, role }),
    }),
    updateMemberRole: (userId: number, role: AuthRole) => request<void>(`/api/v1/workspace/members/${userId}`, {
      method: 'PUT', body: JSON.stringify({ role }),
    }),
    removeMember: (userId: number) => request<void>(`/api/v1/workspace/members/${userId}`, { method: 'DELETE' }),
  },
  watchlist: {
    groups: () => request<WatchlistGroup[]>('/api/v1/watchlist/groups'),
    items: (groupId: number) => request<WatchlistItem[]>(`/api/v1/watchlist/groups/${groupId}/items`),
    upsert: (groupId: number, item: Omit<WatchlistItem, 'id' | 'group_id'>) => request<WatchlistItem>(`/api/v1/watchlist/groups/${groupId}/items`, {
      method: 'POST', body: JSON.stringify(item),
    }),
    delete: (groupId: number, symbol: string) => request<void>(`/api/v1/watchlist/groups/${groupId}/items/${encodeURIComponent(symbol)}`, { method: 'DELETE' }),
  },
  quotes: {
    byConIds: (conids: number[]) => request<Quote[]>(`/api/v1/quotes?conids=${conids.join(',')}`),
    bySymbols: (symbols: string[]) => request<Quote[]>(`/api/v1/quotes/symbols?symbols=${encodeURIComponent(symbols.join(','))}`),
    bySymbol: (symbol: string) => request<Quote>(`/api/v1/quotes/${encodeURIComponent(symbol)}`),
    history: (symbol: string, period = '1m', bar = '') => request<HistoryResponse>(`/api/v1/quotes/${encodeURIComponent(symbol)}/history?period=${encodeURIComponent(period)}${bar ? `&bar=${encodeURIComponent(bar)}` : ''}`),
  },
  quoteStream: async (symbols: string[]) => {
    const configuration = await getAPIConfiguration();
    return {
      url: `${configuration.baseUrl.replace(/^http/, 'ws')}/api/v1/ws?symbols=${encodeURIComponent(symbols.join(','))}`,
      protocols: configuration.token ? ['traio', configuration.token] : ['traio'],
    };
  },
  instruments: {
    search: (query: string) => request<WatchlistItem[]>(`/api/v1/instruments/search?q=${encodeURIComponent(query)}`),
  },
  portfolio: {
    overview: () => request<PortfolioOverviewResponse>('/api/v1/portfolio/overview'),
    positions: () => request<AggregatedPosition[]>('/api/v1/portfolio/positions'),
    position: (positionId: string) => request<AggregatedPosition>(`/api/v1/portfolio/positions/${encodeURIComponent(positionId)}`),
    cash: () => request<PortfolioCashResponse>('/api/v1/portfolio/cash'),
    sync: () => request<{ status: 'synced' }>('/api/v1/portfolio/sync', { method: 'POST' }),
    syncStatus: () => request<BrokerSyncStatus[]>('/api/v1/portfolio/sync-status'),
  },
  transactions: {
    list: (query?: TransactionHistoryQuery, signal?: AbortSignal) => request<TransactionHistoryPage>(transactionHistoryPath(query), { signal }),
    detail: (activityId: string, signal?: AbortSignal) => request<AccountActivity>(`/api/v1/transactions/${encodeURIComponent(activityId)}`, { signal }),
    revisions: (activityId: string, signal?: AbortSignal) => request<ActivityRevisionPage>(`/api/v1/transactions/${encodeURIComponent(activityId)}/revisions`, { signal }),
    coverage: (signal?: AbortSignal) => request<TransactionHistoryCoverage>('/api/v1/transaction-history/coverage', { signal }),
    sync: (input: TransactionHistorySyncRequest = {}) => request<TransactionHistoryJob>('/api/v1/transaction-history/sync', {
      method: 'POST', body: JSON.stringify(input),
    }),
    job: (jobId: string, signal?: AbortSignal) => request<TransactionHistoryJob>(`/api/v1/transaction-history/jobs/${encodeURIComponent(jobId)}`, { signal }),
  },
  brokers: {
    providers: () => request<BrokerProvider[]>('/api/v1/brokers'),
    updateProvider: (code: string, config: Record<string, unknown>, secrets: Record<string, string>) => request<BrokerProvider>(`/api/v1/brokers/${encodeURIComponent(code)}`, {
      method: 'PUT', body: JSON.stringify({ config, secrets }),
    }),
    connections: (provider?: string) => request<BrokerConnection[]>(`/api/v1/broker-connections${provider ? `?provider=${encodeURIComponent(provider)}` : ''}`),
    connection: (connectionId: number) => request<BrokerConnection>(`/api/v1/broker-connections/${connectionId}`),
    accounts: () => request<BrokerAccount[]>('/api/v1/broker-accounts'),
    connectionAccounts: (connectionId: number) => request<BrokerAccount[]>(`/api/v1/broker-connections/${connectionId}/accounts`),
    createConnection: (provider: string, input: BrokerConnectionInput) => request<BrokerConnection>(`/api/v1/brokers/${encodeURIComponent(provider)}/connections`, {
      method: 'POST', body: JSON.stringify(input),
    }),
    updateConnection: (connectionId: number, input: BrokerConnectionInput) => request<BrokerConnection>(`/api/v1/broker-connections/${connectionId}`, {
      method: 'PUT', body: JSON.stringify(input),
    }),
    loginConnection: (connectionId: number) => request<BrokerLoginAction>(`/api/v1/broker-connections/${connectionId}/login`, {
      method: 'POST', body: JSON.stringify({}),
    }),
    connectionAuthStatus: (connectionId: number) => request<BrokerLoginAction>(`/api/v1/broker-connections/${connectionId}/auth/status`),
    exchangeOAuthCode: (connectionId: number, callbackUrl: string) => request<void>(`/api/v1/broker-connections/${connectionId}/oauth/exchange`, {
      method: 'POST', body: JSON.stringify({ callback_url: callbackUrl }),
    }),
    syncConnection: (connectionId: number) => request<{ status: 'synced'; connection_id: number }>(`/api/v1/broker-connections/${connectionId}/sync`, { method: 'POST' }),
    deleteImpact: (connectionId: number) => request<Record<string, unknown>>(`/api/v1/broker-connections/${connectionId}/delete-impact`),
    deleteConnection: (connectionId: number, confirm = false) => request<void>(`/api/v1/broker-connections/${connectionId}?confirm=${confirm}`, { method: 'DELETE' }),
  },
  equity: () => request<EquityResponse>('/api/v1/account/equity'),
  news: (symbol: string) => request<NewsArticle[]>(`/api/v1/news/${encodeURIComponent(symbol)}`),
  orders: {
    place: (order: Record<string, unknown>) => request<Record<string, unknown>>('/api/v1/orders', {
      method: 'POST', body: JSON.stringify(order),
    }),
  },
  schwab: {
    status: () => request<SchwabStatus>('/api/v1/schwab/status'),
    oauthUrl: () => request<{ url: string }>('/api/v1/schwab/oauth/url'),
    exchange: (callbackUrl: string) => request<{ status: string }>('/api/v1/schwab/oauth/exchange', {
      method: 'POST', body: JSON.stringify({ callback_url: callbackUrl }),
    }),
  },
  alpaca: {
    status: () => request<AlpacaStatus>('/api/v1/alpaca/status'),
  },
  ibkr: {
    status: () => request<IBKRStatus>('/api/v1/ibkr/gateway/status'),
    loginUrl: async () => `${(await getAPIConfiguration()).baseUrl}/api/v1/ibkr/gateway/login`,
    start: () => request<{ status: string }>('/api/v1/ibkr/gateway/start', { method: 'POST' }),
    stop: () => request<{ status: string }>('/api/v1/ibkr/gateway/stop', { method: 'POST' }),
    reconnect: () => request<{ status: string }>('/api/v1/ibkr/gateway/reconnect', { method: 'POST' }),
    upgrade: () => request<{ status: string }>('/api/v1/ibkr/gateway/upgrade', { method: 'POST' }),
    rollback: () => request<{ status: string }>('/api/v1/ibkr/gateway/rollback', { method: 'POST' }),
    gateways: {
      list: () => request<IBKRGateway[]>('/api/v1/ibkr/gateways'),
      defaults: (gatewayKey: string) => request<IBKRGatewayDefaults>(`/api/v1/ibkr/gateways/defaults?gateway_key=${encodeURIComponent(gatewayKey)}`),
      create: (input: IBKRGatewayInput) => request<IBKRGateway>('/api/v1/ibkr/gateways', { method: 'POST', body: JSON.stringify(input) }),
      update: (gatewayId: number, input: IBKRGatewayInput) => request<IBKRGateway>(`/api/v1/ibkr/gateways/${gatewayId}`, { method: 'PUT', body: JSON.stringify(input) }),
      delete: (gatewayId: number, deleteFiles: boolean) => request<void>(`/api/v1/ibkr/gateways/${gatewayId}?delete_files=${deleteFiles}`, { method: 'DELETE' }),
      status: (gatewayId: number) => request<IBKRGatewayStatus>(`/api/v1/ibkr/gateways/${gatewayId}/status`),
      loginUrl: async (gatewayId: number) => `${(await getAPIConfiguration()).baseUrl}/api/v1/ibkr/gateways/${gatewayId}/login`,
      start: (gatewayId: number) => request<{ status: string }>(`/api/v1/ibkr/gateways/${gatewayId}/start`, { method: 'POST' }),
      stop: (gatewayId: number, keepSession: boolean) => request<{ status: string; session_preserved: boolean }>(`/api/v1/ibkr/gateways/${gatewayId}/stop?keep_session=${keepSession}`, { method: 'POST' }),
      reconnect: (gatewayId: number) => request<{ status: string }>(`/api/v1/ibkr/gateways/${gatewayId}/reconnect`, { method: 'POST' }),
      upgrade: (gatewayId: number) => request<{ status: string }>(`/api/v1/ibkr/gateways/${gatewayId}/upgrade`, { method: 'POST' }),
      rollback: (gatewayId: number) => request<{ status: string }>(`/api/v1/ibkr/gateways/${gatewayId}/rollback`, { method: 'POST' }),
    },
  },
  settings: {
    get: () => request<Settings>('/api/v1/settings'),
    put: async (settings: Settings) => (await request<{ settings: Settings }>('/api/v1/settings', {
      method: 'PUT', body: JSON.stringify(settings),
    })).settings,
    defaults: () => request<Settings>('/api/v1/settings/defaults'),
  },
  server: {
    status: () => request<{ uptime_seconds: number; api_url: string }>('/api/v1/server/status'),
    shutdown: () => request<void>('/api/v1/server/shutdown', { method: 'POST' }),
  },
};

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

export function holdingFrom(position: AggregatedPosition): Holding {
  const currency = position.currency || 'USD';
  return {
    id: position.position_id,
    instrumentId: position.instrument_id,
    market: position.market,
    costBasis: money(position.cost_basis, currency),
    ticker: position.symbol,
    name: position.name ?? position.symbol,
    value: money(position.market_value, currency),
    qty: position.quantity,
    day: percent(position.daily_pnl_percent),
    dailyPnL: money(position.daily_pnl ?? 0, currency, true),
    syncedAt: position.synced_at,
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

function adaptPortfolio(overview: PortfolioOverviewResponse, positions: AggregatedPosition[], cash: PortfolioCashResponse): PortfolioView {
  const currency = overview.summary.base_currency || 'USD';
  const cashByCurrency = new Map<string, number>();
  const cashByBroker = new Map<BrokerKey, number>();
  cash.cash_balances.forEach((balance) => {
    cashByCurrency.set(balance.currency, (cashByCurrency.get(balance.currency) ?? 0) + balance.total);
    const broker = brokerName(balance.broker);
    cashByBroker.set(broker, (cashByBroker.get(broker) ?? 0) + balance.total * balance.exchange_rate);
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
    warnings: [...overview.warnings, ...cash.warnings],
    allocations: overview.allocations.map((allocation) => ({
      broker: brokerName(allocation.broker), amount: money(allocation.amount, currency), percentage: allocation.percentage,
    })),
    cashByCurrency: [...cashByCurrency].map(([cashCurrency, total]) => ({ currency: cashCurrency, total: money(total, cashCurrency) })),
    cashByBroker: [...cashByBroker].map(([broker, total]) => ({ broker, total: money(total, currency) })),
    holdings: positions.map(holdingFrom),
  };
}

function errorMessage(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

export function useAuthAPI() {
  const [mode, setMode] = useState<AuthMode | null>(null);
  const [principal, setPrincipal] = useState<AuthPrincipal | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [configurationVersion, setConfigurationVersion] = useState(0);

  const refresh = useCallback(async () => {
    if (!isAPIEnabled) {
      setMode('disabled-dev');
      setPrincipal({
        user_id: 0,
        workspace_id: 0,
        name: 'Demo',
        role: 'viewer',
        source: 'disabled-dev',
        permissions: ['view'],
      });
      setError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const modeResult = await api.auth.mode();
      setMode(modeResult.mode);
      try {
        setPrincipal(await api.auth.me());
        setError(null);
      } catch (reason) {
        setPrincipal(null);
        if (!(reason instanceof APIError) || reason.status !== 401) throw reason;
        setError(null);
      }
    } catch (reason) {
      setPrincipal(null);
      setError(errorMessage(reason));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => subscribeAPIConfiguration(() => setConfigurationVersion((version) => version + 1)), []);
  useEffect(() => { void refresh(); }, [configurationVersion, refresh]);

  const login = useCallback(async (username: string, password: string) => {
    setLoading(true);
    try {
      await api.auth.passwordLogin(username.trim(), password);
      setPrincipal(await api.auth.me());
      setError(null);
    } catch (reason) {
      setError(errorMessage(reason));
      throw reason;
    } finally {
      setLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    await api.auth.logout();
    setPrincipal(null);
  }, []);

  return { mode, principal, loading, error, refresh, login, logout };
}

export function usePortfolioAPI() {
  const [data, setData] = useState<PortfolioView | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [configurationVersion, setConfigurationVersion] = useState(0);

  const refresh = useCallback(async (sync = false) => {
    if (!isAPIEnabled) return;
    setRefreshing(true);
    try {
      if (sync) await api.portfolio.sync();
      const [overview, positions, cash] = await Promise.all([
        api.portfolio.overview(), api.portfolio.positions(), api.portfolio.cash(),
      ]);
      setData(adaptPortfolio(overview, positions, cash));
      setError(null);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => subscribeAPIConfiguration(() => setConfigurationVersion((version) => version + 1)), []);
  useEffect(() => { void refresh(false); }, [configurationVersion, refresh]);
  return { data, enabled: isAPIEnabled, error, refreshing, refresh: () => refresh(true) };
}

const defaultMobileSecurity: MobileSecuritySettings = { bio: true, trade: true, alert: false, hide: false };

function readMobileSecurity(settings: Settings): MobileSecuritySettings {
  const stored = (settings.mobile_security ?? {}) as Partial<MobileSecuritySettings>;
  return { ...defaultMobileSecurity, ...stored };
}

export function useSettingsAPI() {
  const [connections, setConnections] = useState<BrokerConnection[]>([]);
  const [syncStatus, setSyncStatus] = useState<BrokerSyncStatus[]>([]);
  const [settings, setSettings] = useState<Settings>({});
  const [security, setSecurity] = useState(defaultMobileSecurity);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [configurationVersion, setConfigurationVersion] = useState(0);

  const refresh = useCallback(async () => {
    if (!isAPIEnabled) return;
    setLoading(true);
    try {
      const [nextConnections, nextStatus, nextSettings] = await Promise.all([
        api.brokers.connections(), api.portfolio.syncStatus(), api.settings.get(),
      ]);
      setConnections(nextConnections);
      setSyncStatus(nextStatus);
      setSettings(nextSettings);
      setSecurity(readMobileSecurity(nextSettings));
      setError(null);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => subscribeAPIConfiguration(() => setConfigurationVersion((version) => version + 1)), []);
  useEffect(() => { void refresh(); }, [configurationVersion, refresh]);

  const updateSecurity = useCallback(async (key: keyof MobileSecuritySettings, value: boolean) => {
    const previous = security;
    const next = { ...security, [key]: value };
    setSecurity(next);
    if (!isAPIEnabled) return;
    try {
      const saved = await api.settings.put({ ...settings, mobile_security: next });
      setSettings(saved);
      setSecurity(readMobileSecurity(saved));
      setError(null);
    } catch (reason) {
      setSecurity(previous);
      setError(errorMessage(reason));
      throw reason;
    }
  }, [security, settings]);

  const syncConnection = useCallback(async (connectionId: number) => {
    await api.brokers.syncConnection(connectionId);
    await refresh();
  }, [refresh]);

  return { connections, syncStatus, security, loading, error, refresh, updateSecurity, syncConnection };
}
