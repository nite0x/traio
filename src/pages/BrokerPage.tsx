import { ChevronDown, Plus, RefreshCw, Search, Settings2, Trash2, X } from "lucide-react";
import { Fragment, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { api, type BrokerConnectionDeleteImpact } from "../api/client";
import { useBrokerAccounts } from "../data/queries";
import type { BrokerAccount, BrokerConnectionState, BrokerId } from "../domain/portfolio";
import { isDemoMode } from "../platform";
import { fmt } from "../utils/fmt";
import {
  BrokerBadge, DataTable, EmptyState, ErrorState, FieldControl, LoadingState, MetricItem,
  PageHeader, SectionHeading, StatusIndicator, SummaryStrip,
} from "../components/design-system";
import "./v2-pages.css";

export default function BrokerPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const accountsQuery = useBrokerAccounts();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<"all" | BrokerConnectionState>("all");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BrokerAccount | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [testingAccounts, setTestingAccounts] = useState<Set<string>>(() => new Set());

  const notify = (message: string, duration = 2800) => {
    setNotice(message);
    window.setTimeout(() => setNotice(null), duration);
  };
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["broker-connections"] });
    void queryClient.invalidateQueries({ queryKey: ["broker-accounts"] });
    void queryClient.invalidateQueries({ queryKey: ["portfolio-snapshot"] });
    void queryClient.invalidateQueries({ queryKey: ["transactions"] });
  };
  const sync = useMutation({
    mutationFn: api.brokers.sync,
    onSuccess: () => { invalidate(); notify("已触发全部账户同步"); },
    onError: (error) => notify(String(error), 4000),
  });
  const remove = useMutation({
    mutationFn: (account: BrokerAccount) => {
      if (account.connectionId == null) throw new Error("该账户缺少连接标识，无法删除");
      return api.brokers.deleteConnection(account.connectionId, true);
    },
    onSuccess: (_, account) => {
      if (expanded === account.id) setExpanded(null);
      setDeleteTarget(null);
      invalidate();
      notify(`${account.accountName} 已删除`);
    },
    onError: (error) => notify(`删除失败：${String(error)}`, 4200),
  });
  const testConnection = async (account: BrokerAccount) => {
    if (testingAccounts.has(account.id)) return;
    setTestingAccounts((current) => new Set(current).add(account.id));
    try {
      const result = await probeBrokerConnection(account);
      queryClient.setQueriesData<BrokerAccount[]>({ queryKey: ["broker-accounts"] }, (current) =>
        current?.map((item) => item.id === account.id ? { ...item, ...result } : item),
      );
      notify(`${account.accountName}：${result.statusLabel}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      queryClient.setQueriesData<BrokerAccount[]>({ queryKey: ["broker-accounts"] }, (current) =>
        current?.map((item) => item.id === account.id
          ? { ...item, status: "disconnected", statusLabel: "连接失败", detail: message }
          : item),
      );
      notify(`${account.accountName} 连接失败：${message}`, 4000);
    } finally {
      setTestingAccounts((current) => {
        const next = new Set(current);
        next.delete(account.id);
        return next;
      });
    }
  };
  const accounts = useMemo(() => (accountsQuery.data ?? []).filter((account) => {
    const needle = query.trim().toLowerCase();
    return (status === "all" || account.status === status) && (!needle
      || account.accountName.toLowerCase().includes(needle)
      || account.brokerName.toLowerCase().includes(needle)
      || account.connectionKey?.toLowerCase().includes(needle));
  }), [accountsQuery.data, query, status]);

  const all = accountsQuery.data ?? [];
  const connected = all.filter((account) => account.status === "connected").length;
  const attention = all.filter((account) => account.status === "attention").length;
  const disconnected = all.filter((account) => account.status === "disconnected").length;

  return (
    <div className="page v2-page">
      <PageHeader
        title="账户管理"
        subtitle="管理券商连接、认证、同步与删除"
        actions={<div className="broker-header-actions">
          <button className="button-v2" disabled={isDemoMode || sync.isPending} onClick={() => sync.mutate()}><RefreshCw size={14} className={sync.isPending ? "spin" : ""} />{sync.isPending ? "同步中" : "同步全部"}</button>
          <button className="button-v2 button-v2--primary" onClick={() => navigate("/settings")}><Plus size={14} />添加账户</button>
        </div>}
      />
      {notice && <div className="inline-notice" role="status">{notice}</div>}
      <SummaryStrip>
        <MetricItem label="账户总数" value={all.length} hint="已保存的券商连接" />
        <MetricItem label="连接正常" value={connected} hint={all.length ? `${Math.round(connected / all.length * 100)}% 账户可用` : "暂无账户"} />
        <MetricItem label="需要处理" value={attention} hint={attention ? "需要登录或重新授权" : "没有待处理事项"} />
        <MetricItem label="已停用" value={disconnected} hint={disconnected ? "不会参与同步" : "所有账户均已启用"} />
      </SummaryStrip>

      <section className="page-section">
        <div className="broker-toolbar">
          <SectionHeading title="账户列表" meta={`${accounts.length} / ${all.length} 个`} />
          <div className="toolbar-controls">
            <FieldControl className="search-control"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索账户或连接标识" /></FieldControl>
            <FieldControl><select value={status} onChange={(event) => setStatus(event.target.value as "all" | BrokerConnectionState)}><option value="all">全部状态</option><option value="connected">连接正常</option><option value="attention">需要处理</option><option value="disconnected">已停用</option></select></FieldControl>
          </div>
        </div>
        {accountsQuery.isLoading ? <LoadingState label="正在读取账户配置…" /> : accountsQuery.isError ? <ErrorState error={accountsQuery.error} onRetry={() => void accountsQuery.refetch()} /> : accounts.length ? <DataTable className="broker-table broker-management-table">
          <colgroup><col style={{ width: "24%" }} /><col style={{ width: "15%" }} /><col style={{ width: "16%" }} /><col style={{ width: "15%" }} /><col style={{ width: "18%" }} /><col style={{ width: "12%" }} /></colgroup>
          <thead><tr><th>账户</th><th>连接状态</th><th>最近同步</th><th>认证方式</th><th>环境与账户</th><th className="align-right">操作</th></tr></thead>
          <tbody>{accounts.map((account) => {
            const isOpen = expanded === account.id;
            const statusTone = account.status === "connected" ? "positive" : account.status === "attention" ? "warning" : "neutral";
            const isTesting = testingAccounts.has(account.id);
            return (
              <Fragment key={account.id}>
                <tr data-clickable="true" onClick={() => setExpanded(isOpen ? null : account.id)}>
                  <td><div className="account-cell"><BrokerBadge broker={account.broker} /><div><b>{account.accountName}</b><span>{account.brokerName}{account.connectionKey ? ` · ${account.connectionKey}` : ""}</span></div></div></td>
                  <td><StatusIndicator state={statusTone} label={account.statusLabel} detail={account.enabled === false ? "连接已禁用" : null} /></td>
                  <td><div className="account-sync-cell"><b>{account.syncedAt ? fmt.relativeTime(account.syncedAt) : "尚未同步"}</b><span>{account.syncedAt ? fmt.dateTime(account.syncedAt) : "—"}</span></div></td>
                  <td><span className="account-auth-method">{account.connectionMethod ?? "—"}</span></td>
                  <td><div className="account-meta-cell"><b>{account.environment || "默认环境"}</b><span className="tabular">{account.maskedAccountId ?? "账户 ID 待同步"}</span></div></td>
                  <td className="align-right"><div className="broker-row-actions">
                    <button className={`row-expand${isOpen ? " is-open" : ""}`} aria-label={isOpen ? "收起账户详情" : "展开账户详情"}><span>管理</span><ChevronDown size={15} /></button>
                    <button className="broker-delete-action" disabled={isDemoMode || account.connectionId == null} onClick={(event) => { event.stopPropagation(); setDeleteTarget(account); }} aria-label={`删除 ${account.accountName}`}><Trash2 size={14} /><span>删除</span></button>
                  </div></td>
                </tr>
                {isOpen && <tr className="broker-detail-row" key={`${account.id}-details`}><td colSpan={6}>
                  <div className="broker-detail">
                    <Detail label="连接标识" value={account.connectionKey} mono />
                    <Detail label="账户 ID" value={account.maskedAccountId} mono />
                    <Detail label="支持币种" value={account.supportedCurrencies.length ? account.supportedCurrencies.join(" · ") : null} />
                    <Detail label="连接编号" value={account.connectionId == null ? null : String(account.connectionId)} mono />
                    <div className="broker-detail__actions">
                      <button className="button-v2" disabled={isDemoMode || isTesting} onClick={(event) => { event.stopPropagation(); void testConnection(account); }}><RefreshCw size={13} className={isTesting ? "spin" : ""} />{isTesting ? "检测中" : "测试连接"}</button>
                      <button className="button-v2" onClick={(event) => { event.stopPropagation(); navigate("/settings"); }}><Settings2 size={13} />连接设置</button>
                    </div>
                  </div>
                  {account.detail && <div className="broker-detail__note">{account.detail}</div>}
                </td></tr>}
              </Fragment>
            );
          })}</tbody>
        </DataTable> : <EmptyState title={all.length ? "没有匹配的账户" : "还没有券商账户"} description={all.length ? "调整搜索或状态筛选后重试。" : "前往设置添加券商连接，之后可在这里统一管理。"} />}
        {isDemoMode && <p className="demo-hint">Demo 模式只展示示例账户；连接、同步和删除操作在连接真实 API 后启用。</p>}
      </section>

      {deleteTarget && <DeleteAccountDialog
        account={deleteTarget}
        busy={remove.isPending}
        onClose={() => { if (!remove.isPending) setDeleteTarget(null); }}
        onDelete={() => remove.mutate(deleteTarget)}
      />}
    </div>
  );
}

function DeleteAccountDialog({ account, busy, onClose, onDelete }: { account: BrokerAccount; busy: boolean; onClose: () => void; onDelete: () => void }) {
  const impact = useQuery({
    queryKey: ["broker-connection-delete-impact", account.connectionId],
    queryFn: () => api.brokers.connectionDeleteImpact(account.connectionId!),
    enabled: account.connectionId != null,
  });

  return <div className="account-delete-modal" role="presentation" onMouseDown={(event) => { if (!busy && event.target === event.currentTarget) onClose(); }}>
    <section className="account-delete-dialog" role="dialog" aria-modal="true" aria-labelledby="account-delete-title">
      <header>
        <div><h2 id="account-delete-title">删除 {account.accountName}</h2><p>将移除此券商连接及其认证配置。删除前请确认受影响的账户数据。</p></div>
        <button className="dialog-close" disabled={busy} onClick={onClose} aria-label="关闭"><X size={18} /></button>
      </header>
      <div className="account-delete-summary">
        <div><span>券商</span><b>{account.brokerName}</b></div>
        <div><span>连接标识</span><code>{account.connectionKey ?? "—"}</code></div>
        {impact.isLoading ? <p className="account-delete-loading">正在检查关联账户…</p>
          : impact.isError ? <div className="management-error">无法读取删除影响：{String(impact.error)}</div>
            : <DeleteImpactSummary impact={impact.data} />}
      </div>
      <footer>
        <button className="button-v2" disabled={busy} onClick={onClose}>取消</button>
        <button className="button-v2 account-delete-confirm" disabled={busy || impact.isLoading || impact.isError} onClick={onDelete}><Trash2 size={13} />{busy ? "删除中…" : "确认删除账户"}</button>
      </footer>
    </section>
  </div>;
}

function DeleteImpactSummary({ impact }: { impact?: BrokerConnectionDeleteImpact }) {
  if (!impact) return null;
  const orphaned = impact.orphan_accounts;
  const shared = impact.shared_accounts;
  return <div className={`account-delete-impact${orphaned.length ? " has-orphans" : ""}`}>
    {orphaned.length ? <>
      <strong>{orphaned.length} 个账户将失去最后一条连接，相关持仓、现金与同步数据会一并删除。</strong>
      <ul>{orphaned.map((account) => <li key={account.account_id}>{maskProviderAccount(account.provider_account_id)}</li>)}</ul>
    </> : <strong>不会删除已同步的账户数据。</strong>}
    {shared.length > 0 && <p>{shared.length} 个共享账户仍有其他连接，数据会保留。</p>}
    <small>此操作不可撤销。</small>
  </div>;
}

function maskProviderAccount(value: string) {
  return value.length <= 4 ? value : `•••• ${value.slice(-4)}`;
}

type ConnectionProbe = Pick<BrokerAccount, "status" | "statusLabel" | "detail">;

async function probeBrokerConnection(account: BrokerAccount): Promise<ConnectionProbe> {
  if (account.connectionId != null) {
    const status = await api.brokers.connectionAuthStatus(account.connectionId);
    return {
      status: status.authenticated ? "connected" : "attention",
      statusLabel: status.authenticated ? "连接正常" : "需要认证",
      detail: status.authenticated ? null : "账户认证尚未完成或已失效",
    };
  }
  return probeLegacyBrokerConnection(account.broker);
}

async function probeLegacyBrokerConnection(broker: BrokerId): Promise<ConnectionProbe> {
  if (broker === "ibkr") {
    throw new Error("IBKR 连接缺少 connection_id，请重新创建连接");
  }
  if (broker === "schwab") {
    const status = await api.schwab.status();
    return { status: status.authenticated ? "connected" : "attention", statusLabel: status.authenticated ? "连接正常" : "未认证", detail: status.stream.error ?? null };
  }
  if (broker === "alpaca") {
    const status = await api.alpaca.status();
    return { status: status.configured ? "connected" : "attention", statusLabel: status.configured ? "连接正常" : "未配置", detail: status.error ?? null };
  }
  throw new Error("暂不支持检测该券商");
}

function Detail({ label, value, mono = false }: { label: string; value: string | null | undefined; mono?: boolean }) {
  return <div className="broker-detail__item"><span>{label}</span><b className={mono ? "tabular" : ""}>{value ?? "—"}</b></div>;
}
