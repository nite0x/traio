import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { RefreshCw, X } from "lucide-react";
import { APIError, api } from "../api/client";
import type { Activity, ActivityFilters } from "../api/history";
import { useAuth } from "../auth/AuthContext";
import { useTransactions } from "../data/queries";
import { activityDate, activityLabels, formatExact, historyLabel } from "../data/history";
import { isDemoMode } from "../platform";
import ActivityTotalCost from "../components/ActivityTotalCost";
import { DataTable, DataWarnings, EmptyState, ErrorState, LoadingState, PageHeader, StatusIndicator } from "../components/design-system";
import { HistoryManagement, HistoryCoveragePanel } from "./TransactionHistoryPanels";
import "./v2-pages.css";
import "./TransactionsPage.css";

export default function TransactionsPage() {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const [filters, setFilters] = useState<ActivityFilters>(() => {
    const account = searchParams.get("account_ids");
    return account && /^\d+(,\d+)*$/.test(account) ? { account_ids: account } : {};
  });
  const [selected, setSelected] = useState<Activity | null>(null);
  const [source, setSource] = useState("gateway");
  const [connectionID, setConnectionID] = useState("");
  const [jobID, setJobID] = useState("");
  const transactions = useTransactions(filters);
  const accounts = useQuery({ queryKey: ["transaction-history", "accounts"], queryFn: api.history.accounts, enabled: !isDemoMode });
  const coverage = useQuery({ queryKey: ["transaction-history", "coverage"], queryFn: api.history.coverage, enabled: !isDemoMode });
  const connections = useQuery({ queryKey: ["broker-connections", "history-sync"], queryFn: () => api.brokers.connections(), enabled: !isDemoMode });
  const job = useQuery({ queryKey: ["transaction-history", "job", jobID], queryFn: () => api.history.job(jobID), enabled: !!jobID,
    refetchInterval: (query) => ["queued", "running", "retry_wait"].includes(query.state.data?.status ?? "queued") ? 2000 : false });
  const previousJob = useRef("");
  useEffect(() => {
    if (!job.data || ["queued", "running", "retry_wait"].includes(job.data.status) || previousJob.current === job.data.id) return;
    previousJob.current = job.data.id;
    void queryClient.resetQueries({ queryKey: ["transactions"] });
    void queryClient.invalidateQueries({ queryKey: ["transaction-history", "coverage"] });
    void queryClient.invalidateQueries({ queryKey: ["transaction-history", "issues"] });
  }, [job.data, queryClient]);
  const selectedAccount = accounts.data?.items.find((item) => String(item.id) === filters.account_ids);
  const eligibleConnections = (connections.data ?? []).filter((connection) => connection.enabled && ["IBKR", "SCHWAB", "ALPACA"].includes(connection.provider_code.toUpperCase()) && (!selectedAccount || selectedAccount.provider.toUpperCase() === connection.provider_code.toUpperCase()));
  const effectiveConnectionID = eligibleConnections.some((connection) => String(connection.id) === connectionID) ? connectionID : eligibleConnections.length === 1 ? String(eligibleConnections[0].id) : "";
  const selectedConnection = eligibleConnections.find((connection) => String(connection.id) === effectiveConnectionID);
  const provider = selectedConnection?.provider_code.toUpperCase();
  const effectiveSource = provider === "SCHWAB" ? "schwab" : provider === "ALPACA" ? "alpaca" : source;
  const sync = useMutation({ mutationFn: () => api.history.sync({ source: effectiveSource, ...(effectiveConnectionID ? { connection_id: Number(effectiveConnectionID) } : {}), ...(filters.account_ids ? { account_ids: filters.account_ids.split(",").map(Number) } : {}), ...(filters.from ? { from: filters.from } : {}), ...(filters.to ? { to: filters.to } : {}) }), onSuccess: (result) => setJobID(result.job_id) });
  const autoSync = useMutation({ mutationFn: () => api.history.saveConfig(Number(effectiveConnectionID), { activity_history_enabled: selectedConnection?.config.activity_history_enabled !== true }), onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ["broker-connections", "history-sync"] }); } });
  const updateFilter = (key: keyof ActivityFilters, value: string) => setFilters((current) => ({ ...current, [key]: value || undefined }));
  const rows = transactions.data?.pages.flatMap((page) => page.items) ?? [];
  const stale = transactions.error instanceof APIError && (transactions.error.code === "history_cursor_stale" || transactions.error.message.includes("history_cursor_stale"));
  const refresh = () => { void queryClient.resetQueries({ queryKey: ["transactions"] }); };
  const busy = sync.isPending || !!jobID && ["queued", "running", "retry_wait"].includes(job.data?.status ?? "queued");

  return <div className="page v2-page history-page">
    <PageHeader title="交易与资金流水" subtitle="实际成交与账户活动 · 保留原币金额" actions={<div className="history-actions">
      <button className="button-v2" onClick={refresh} disabled={transactions.isFetching}><RefreshCw size={14} />刷新列表</button>
    </div>} />
    <section className="page-section">
      <div className="history-filters">
        <label>账户<select value={filters.account_ids ?? ""} onChange={(e) => updateFilter("account_ids", e.target.value)}><option value="">全部账户（含归档）</option>{(isDemoMode ? [{ id: 1, provider: "IBKR", provider_account_id: "演示账户" }] : accounts.data?.items ?? []).map((a) => <option key={a.id} value={a.id}>{a.provider} · {a.provider_account_id}{"archived_at" in a && a.archived_at ? "（已归档）" : ""}</option>)}</select></label>
        <label>类型<select value={filters.types ?? ""} onChange={(e) => updateFilter("types", e.target.value)}><option value="">全部活动</option>{Object.entries(activityLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label>状态<select value={filters.status ?? ""} onChange={(e) => updateFilter("status", e.target.value)}><option value="">全部状态</option>{["effective", "voided", "needs_review", "unsupported"].map((value) => <option key={value} value={value}>{historyLabel(value)}</option>)}</select></label>
        <label>原币<input aria-label="原币代码" value={filters.currency ?? ""} placeholder="USD / HKD" maxLength={8} onChange={(e) => updateFilter("currency", e.target.value.toUpperCase())} /></label>
        <label>开始日期<input type="date" value={filters.from ?? ""} max={filters.to} onChange={(e) => updateFilter("from", e.target.value)} /></label>
        <label>结束日期<input type="date" value={filters.to ?? ""} min={filters.from} onChange={(e) => updateFilter("to", e.target.value)} /></label>
      </div>
      {accounts.isError && <DataWarnings warnings={["账户选项读取失败；已有流水仍可查询。"]} />}
      <DataWarnings warnings={transactions.data?.pages[0]?.warnings} />
      {stale ? <div className="history-notice" role="alert">历史已更新，分页快照已失效。<button className="text-button" onClick={refresh}>刷新至第一页</button></div> : transactions.isError ? <ErrorState error={transactions.error} onRetry={() => void transactions.refetch()} /> : null}
      {transactions.isPending ? <LoadingState label="正在读取账户活动…" /> : rows.length ? <DataTable className="history-table">
        <thead><tr><th>日期 / 时间</th><th>活动</th><th>账户</th><th>数量</th><th>总成本</th><th>原币净现金影响</th><th>状态</th><th><span className="history-sr-only">操作</span></th></tr></thead>
        <tbody>{rows.map((item) => <tr key={item.id}>
          <td className="tabular">{activityDate(item)}</td><td><b>{activityLabels[item.type] ?? item.type}</b><small>{item.description || item.legs?.find((leg) => leg.symbol)?.symbol || "—"}</small></td>
          <td>{item.provider}<small>{item.provider_account_id || `账户 ${item.account_id}`}</small></td>
          <td className="tabular">{item.fill ? formatExact(item.fill.quantity) : item.legs?.filter((leg) => leg.quantity_delta).map((leg, i) => <small key={i}>{leg.symbol || `资产 ${leg.instrument_id ?? "未知"}`} {formatExact(leg.quantity_delta)}</small>)}</td>
          <td className="tabular"><ActivityTotalCost activity={item} /></td>
          <td className="tabular"><CashEffects activity={item} /></td>
          <td><StatusIndicator state={item.status === "effective" && item.booking_status === "booked" ? "positive" : item.status === "voided" ? "neutral" : "warning"} label={historyLabel(item.status)} /><small>{historyLabel(item.booking_status)}</small></td>
          <td><button className="text-button" onClick={() => setSelected(item)} aria-label={`查看${item.description || activityLabels[item.type] || "活动"}详情`}>详情</button></td>
        </tr>)}</tbody>
      </DataTable> : !transactions.isError ? <EmptyState title="暂无账户活动" description="当前范围内尚无已保存的活动。请查看历史覆盖，或发起同步；空列表不代表历史已完整。" /> : null}
      {transactions.hasNextPage && !stale && <button className="button-v2 history-more" disabled={transactions.isFetchingNextPage} onClick={() => void transactions.fetchNextPage()}>{transactions.isFetchingNextPage ? "正在加载…" : "加载更多"}</button>}
      {rows.length > 0 && <p className="history-muted">已显示 {rows.length} 条 · 各币种独立显示，未跨币种汇总。</p>}
    </section>
    {!isDemoMode && <section className="page-section">
      <h2>历史同步</h2>
      <p className="history-muted">列表刷新只读取已保存数据。同步会获取券商记录；筛选的账户和日期用于本次同步范围。</p>
      {auth.can("broker.sync") && <div className="history-actions"><label>券商连接<select value={effectiveConnectionID} onChange={(e) => setConnectionID(e.target.value)} disabled={connections.isPending}><option value="">{eligibleConnections.length > 1 ? "请选择连接" : "无可用连接"}</option>{eligibleConnections.map((connection) => <option key={connection.id} value={connection.id}>{connection.provider_code} · {connection.name || connection.connection_key} · #{connection.id}</option>)}</select></label><label>数据源<select value={effectiveSource} onChange={(e) => setSource(e.target.value)} disabled={provider !== "IBKR"}><option value={provider === "SCHWAB" ? "schwab" : provider === "ALPACA" ? "alpaca" : "gateway"}>{provider === "SCHWAB" ? "Schwab 账户流水" : provider === "ALPACA" ? "Alpaca 账户活动" : "Gateway 近期成交"}</option>{provider === "IBKR" && <option value="flex">Flex 活动报表</option>}</select></label><button className="button-v2 button-v2--primary" disabled={busy || !effectiveConnectionID || !!filters.from && !!filters.to && filters.from > filters.to} onClick={() => sync.mutate()}>{busy ? "任务处理中…" : "同步所选范围"}</button></div>}
      {auth.can("broker.manage") && (provider === "SCHWAB" || provider === "ALPACA") && <div className="history-actions"><label><input type="checkbox" checked={selectedConnection?.config.activity_history_enabled === true} disabled={autoSync.isPending} onChange={() => autoSync.mutate()} /> 每天自动补充最近 7 天流水</label>{autoSync.isError && <span role="alert">自动同步设置保存失败</span>}</div>}
      {connections.isError && <DataWarnings warnings={["券商连接读取失败，无法确定同步目标。"]} />}
      {sync.isError && <ErrorState error={sync.error} />}
      {job.isError && <ErrorState error={job.error} onRetry={() => void job.refetch()} />}
      {job.data && <div className="history-notice" role="status">同步任务：{historyLabel(job.data.status)}{Object.entries(job.data.counts ?? {}).map(([key, value]) => <span key={key}> · {key} {value}</span>)}{(job.data.error || job.data.error_message) && <p>{job.data.error || job.data.error_message}</p>}</div>}
      {coverage.isError ? <ErrorState error={coverage.error} onRetry={() => void coverage.refetch()} /> : <HistoryCoveragePanel items={transactions.data?.pages[0]?.coverage ?? []} capabilities={coverage.data?.capabilities ?? []} />}
    </section>}
    {!isDemoMode && <HistoryManagement onJob={setJobID} onInspect={setSelected} />}
    {selected && <ActivityDetail initial={selected} onClose={() => setSelected(null)} />}
  </div>;
}

export function CashEffects({ activity }: { activity: Activity }) {
  const entries = Object.entries(activity.cash_effects_by_currency ?? {});
  return entries.length ? <>{entries.map(([currency, amount]) => <div key={currency}>{formatExact(amount)} <span className="history-muted">{currency}</span></div>)}</> : <span className="history-muted">{activity.status === "unsupported" || activity.status === "needs_review" ? "尚未确认" : "无现金变动"}</span>;
}

function ActivityDetail({ initial, onClose }: { initial: Activity; onClose(): void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [copied, setCopied] = useState(false);
  const detail = useQuery({ queryKey: ["transaction-history", "detail", initial.id], queryFn: () => api.history.detail(initial.id), enabled: !isDemoMode });
  const revisions = useQuery({ queryKey: ["transaction-history", "revisions", initial.id], queryFn: () => api.history.revisions(initial.id), enabled: !isDemoMode });
  useEffect(() => { const element = dialog.current; element?.showModal(); return () => element?.close(); }, []);
  const item = detail.data ?? initial;
  return <dialog ref={dialog} className="history-dialog" aria-labelledby="activity-detail-title" onCancel={onClose} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="history-dialog-heading"><h2 id="activity-detail-title">{activityLabels[item.type] ?? item.type}</h2><button className="button-v2" onClick={onClose} aria-label="关闭详情"><X size={16} /></button></div>
    <p>{item.description}</p><p className="history-muted">{item.provider} · {item.provider_account_id} · 版本 {item.revision} · {historyLabel(item.status)} / {historyLabel(item.booking_status)}</p>
    <p className="history-activity-id"><span>活动 ID：<code>{item.id}</code></span><button className="text-button" onClick={() => void navigator.clipboard.writeText(item.id).then(() => setCopied(true))}>{copied ? "已复制" : "复制 ID"}</button></p>
    {detail.isError && <ErrorState error={detail.error} onRetry={() => void detail.refetch()} />}
    <DataWarnings warnings={item.warnings} />
    <dl className="history-detail-meta"><div><dt>成交日</dt><dd>{item.trade_date || "未知"}</dd></div><div><dt>结算日</dt><dd>{item.settlement_date || "未知"}</dd></div><div><dt>发生时间</dt><dd>{item.occurred_at || "仅提供日期"}</dd></div><div><dt>来源时区</dt><dd>{item.source_timezone || "未提供"}</dd></div></dl>
    <h3>总成本</h3><ActivityTotalCost activity={item} />
    <h3>原币净现金影响</h3><CashEffects activity={item} />
    {item.fill && <p className="tabular">{item.fill.side === "buy" ? "买入" : item.fill.side === "sell" ? "卖出" : item.fill.side} {formatExact(item.fill.quantity)} · 成交价 {formatExact(item.fill.price)} {item.fill.price_currency} · 合约乘数 {formatExact(item.fill.multiplier)}<br /><span className="history-muted">成交 ID：{item.fill.execution_id || "未提供"} · 订单 ID：{item.fill.order_id || "未提供"}</span></p>}
    <h3>资产变动明细</h3><DataTable><thead><tr><th>明细</th><th>资产 / 币种</th><th>数量变化</th><th>现金变化</th></tr></thead><tbody>{(item.legs ?? []).map((leg, index) => <tr key={index}><td>{({ principal: "本金", commission: "佣金", tax: "税款", fee: "费用", dividend: "分红", income: "收入" } as Record<string, string>)[leg.component] ?? leg.component}</td><td>{leg.symbol || leg.currency || `资产 ${leg.instrument_id ?? "未知"}`}</td><td>{formatExact(leg.quantity_delta)}</td><td>{formatExact(leg.cash_delta)} {leg.cash_delta ? leg.currency : ""}</td></tr>)}</tbody></DataTable>
    {!!item.cost_adjustments?.length && <><h3>成本调整</h3>{item.cost_adjustments.map((cost, i) => <p key={i}>{cost.currency} · 变化 {formatExact(cost.basis_delta)} · 调整前 {formatExact(cost.basis_before)} · 调整后 {formatExact(cost.basis_after)}<br />{cost.allocation_method} · {cost.evidence}</p>)}</>}
    <h3>数据来源</h3>{item.sources?.length ? item.sources.map((entry, i) => <p key={i}>{entry.source} · {entry.role} · {entry.match_method || "来源标识"}<small className="history-source-key">{entry.key}</small></p>) : <p className="history-muted">暂无来源摘要</p>}
    {!!item.links?.length && <><h3>关联活动</h3>{item.links.map((link, index) => <p key={index}>{link.relation_type} · {link.to_activity_id} · {historyLabel(link.status)}</p>)}</>}
    <h3>修订记录</h3>{revisions.isError ? <ErrorState error={revisions.error} onRetry={() => void revisions.refetch()} /> : revisions.data?.items?.length ? revisions.data.items.map((revision, index) => <p key={`${revision.id}-${revision.revision}-${index}`}>版本 {revision.revision} · {historyLabel(revision.status)} / {historyLabel(revision.booking_status)} · {activityDate(revision)}<br />{revision.description || "无修订说明"}</p>) : <p className="history-muted">{revisions.isFetching ? "正在读取修订…" : "暂无额外修订"}</p>}
  </dialog>;
}
