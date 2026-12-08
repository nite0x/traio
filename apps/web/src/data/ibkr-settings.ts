import type { BrokerConnection, BrokerSyncStatus, ConnectedBrokerAccount } from "../api/client";
import type { HistoryCoverage } from "../api/history";

export const isFlex = (connection: BrokerConnection) => connection.config.connection_type === "flex";
export const hasReport = (connection: BrokerConnection) => isFlex(connection) || Boolean(connection.config.flex_activity_query_id || connection.config.flex_query_id);
export const activeJob = (status: string) => ["queued", "running", "retry_wait"].includes(status);
export const accountLabel = (account: ConnectedBrokerAccount) => `投资账户 · 尾号 ${account.provider_account_id.slice(-4)}`;

export function ibkrManagementURL(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(value.trim());
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash || !["/", "/manager", "/manager/"].includes(url.pathname)) return null;
    return `${url.origin}/manager/`;
  } catch {
    return null;
  }
}

export function mergeIBKRAccounts(groups: ConnectedBrokerAccount[][]): ConnectedBrokerAccount[] {
  const accounts = new Map<number, ConnectedBrokerAccount>();
  for (const group of groups) for (const account of group) {
    const existing = accounts.get(account.id);
    accounts.set(account.id, { ...account, connection_ids: [...new Set([...(existing?.connection_ids ?? []), ...account.connection_ids])] });
  }
  return [...accounts.values()];
}

export function updateTime(value?: string): string {
  if (!value || value.startsWith("0001")) return "尚未更新";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "更新时间未知";
  return `${date.toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false })} 已更新`;
}

export function snapshotStatus(account: ConnectedBrokerAccount, connections: BrokerConnection[], statuses: BrokerSyncStatus[]) {
  const sources = connections.filter((c) => c.enabled && account.connection_ids.includes(c.id));
  const gateway = sources.filter((c) => !isFlex(c));
  const sourceIDs = new Set((gateway.length ? gateway : sources).map((c) => c.id));
  const rows = statuses.filter((s) => sourceIDs.has(s.connection_id) && (!s.account || s.account === account.provider_account_id));
  const resources = ["cash_balances", "positions"].map((type) => rows.filter((s) => s.data_type === type).sort((a,b) => b.last_attempt_at.localeCompare(a.last_attempt_at))[0]);
  const timestamps = resources.map((s) => s?.synced_at).filter((s): s is string => !!s && !s.startsWith("0001"));
  const error = rows.some((s) => !!s.last_error);
  const ready = resources.every((s) => !!s?.synced_at && !s.synced_at.startsWith("0001"));
  return { ready, error, label: error ? "更新未完成" : ready ? updateTime(timestamps.sort()[0]) : "等待首次更新" };
}

export function reportStatus(accountID: number, coverage: HistoryCoverage[]) {
  const accountCoverage = coverage.filter((c) => c.account_id === accountID && (c.data_type === "activities" || c.activity_type) && (!c.scope_key || c.scope_key === "account"));
  const rows = accountCoverage.filter((c) => ["flex", "xml"].includes(c.source ?? c.source_channel ?? ""));
  const complete = rows.filter((c) => c.fetch_status === "complete" && (c.normalize_status ?? c.normalization_status) === "complete");
  const issue = rows.some((c) => [c.fetch_status, c.normalize_status ?? c.normalization_status, c.reconcile_status ?? c.reconciliation_status].some((s) => s && ["failed", "partial", "conflict", "mismatch"].includes(s)) || !!c.warnings?.length);
  const latest = complete.map((c) => c.to || c.to_date || "").sort().slice(-1)[0];
  return { ready: !!latest, issue, label: issue ? "部分数据待核对" : latest ? `已获取至 ${latest}` : accountCoverage.some((c) => (c.source ?? c.source_channel) === "gateway") ? "仅有近期成交" : "尚无已确认历史", detail: latest ? `最近报表覆盖至 ${latest}` : "配置报表后自动补充历史记录" };
}

export function connectionError(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  if (/401|unauthorized/i.test(text)) return "连接认证未通过，请检查凭据或重新登录。";
  if (/1003/.test(text)) return "IBKR 暂未提供该周期的报表，请检查报表日期设置。";
  if (/1012/.test(text)) return "报表 Token 已过期，请更新凭据。";
  if (/invalid_flex|1025/.test(text)) return "报表编号或凭据无效，请核对后重试。";
  return "更新未完成，请检查连接设置后重试。";
}
