import { ChevronDown, RefreshCw, Search, Settings2, Play, Square } from "lucide-react";
import { Fragment, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { useBrokerAccounts, usePortfolioSnapshot } from "../data/queries";
import type { BrokerConnectionState } from "../domain/portfolio";
import { isDemoMode } from "../platform";
import { fmt } from "../utils/fmt";
import {
  BrokerBadge, DataTable, EmptyState, ErrorState, FieldControl, LoadingState, MetricItem,
  Money, PageHeader, Percentage, SectionHeading, StatusIndicator, SummaryStrip,
} from "../components/design-system";
import "./v2-pages.css";

export default function BrokerPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const portfolio = usePortfolioSnapshot();
  const accountsQuery = useBrokerAccounts();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<"all" | BrokerConnectionState>("all");
  const [expanded, setExpanded] = useState<string | null>("__first__");
  const [notice, setNotice] = useState<string | null>(null);

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["broker-accounts"] });
    void queryClient.invalidateQueries({ queryKey: ["portfolio-snapshot"] });
  };
  const action = useMutation({
    mutationFn: async (kind: "start" | "stop" | "reconnect" | "sync") => {
      if (kind === "start") return api.ibkr.start();
      if (kind === "stop") return api.ibkr.stop();
      if (kind === "reconnect") return api.ibkr.reconnect();
      return api.brokers.sync();
    },
    onSuccess: (_, kind) => { invalidate(); setNotice(kind === "sync" ? "已触发账户同步" : "Gateway 操作已提交"); setTimeout(() => setNotice(null), 2600); },
    onError: (error) => { setNotice(String(error)); setTimeout(() => setNotice(null), 4000); },
  });
  const accounts = useMemo(() => (accountsQuery.data ?? []).filter((account) => {
    const needle = query.trim().toLowerCase();
    return (status === "all" || account.status === status) && (!needle || account.accountName.toLowerCase().includes(needle) || account.brokerName.toLowerCase().includes(needle));
  }), [accountsQuery.data, query, status]);

  if (accountsQuery.isLoading) return <LoadingState label="正在读取券商账户…" />;
  if (accountsQuery.isError) return <ErrorState error={accountsQuery.error} onRetry={() => void accountsQuery.refetch()} />;
  const all = accountsQuery.data ?? [];
  const totalAssets = all.reduce((sum, account) => sum + (account.assets ?? 0), 0) || portfolio.data?.summary.netAssetValue || null;
  const totalCash = all.some((account) => account.availableCash != null) ? all.reduce((sum, account) => sum + (account.availableCash ?? 0), 0) : portfolio.data?.summary.availableCash ?? null;
  const holdings = portfolio.data?.summary.holdingsValue ?? (totalAssets != null && totalCash != null ? totalAssets - totalCash : null);
  const connected = all.filter((account) => account.status === "connected").length;
  return (
    <div className="page v2-page">
      <PageHeader
        title="券商账户"
        subtitle="管理连接、权限与同步"
        updatedAt={portfolio.data?.summary.updatedAt}
        actions={<button className="button-v2" disabled={isDemoMode || action.isPending} onClick={() => action.mutate("sync")}><RefreshCw size={14} className={action.isPending ? "spin" : ""} />重新同步</button>}
      />
      {notice && <div className="inline-notice">{notice}</div>}
      <SummaryStrip>
        <MetricItem label="聚合资产" value={<Money value={totalAssets} />} hint="基准币种 USD" />
        <MetricItem label="持仓市值" value={<Money value={holdings} />} hint={portfolio.data ? `${portfolio.data.positions.length} 只标的` : "—"} />
        <MetricItem label="可用现金" value={<Money value={totalCash} />} hint="已返回账户合计" />
        <MetricItem label="已连接账户" value={all.length || "—"} hint={`${connected} 个状态正常`} />
      </SummaryStrip>

      <section className="page-section">
        <div className="broker-toolbar">
          <SectionHeading title="已连接账户" meta={`${accounts.length} / ${all.length} 个`} />
          <div className="toolbar-controls">
            <FieldControl className="search-control"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索券商或账户" /></FieldControl>
            <FieldControl><select value={status} onChange={(event) => setStatus(event.target.value as "all" | BrokerConnectionState)}><option value="all">全部状态</option><option value="connected">正常</option><option value="attention">需处理</option><option value="disconnected">已断开</option></select></FieldControl>
          </div>
        </div>
        {accounts.length ? <DataTable className="broker-table">
          <colgroup><col style={{ width: "20%" }} /><col style={{ width: "19%" }} /><col style={{ width: "13%" }} /><col style={{ width: "10%" }} /><col style={{ width: "14%" }} /><col style={{ width: "16%" }} /><col style={{ width: "8%" }} /></colgroup>
          <thead><tr><th>账户</th><th>资产与占比</th><th className="align-right">可用现金</th><th className="align-right">持仓</th><th>账户权限</th><th>同步状态</th><th className="align-right">操作</th></tr></thead>
          <tbody>{accounts.map((account, index) => {
            const isOpen = expanded === account.id || (expanded === "__first__" && index === 0);
            const statusTone = account.status === "connected" ? "positive" : account.status === "attention" ? "warning" : "neutral";
            return (
              <Fragment key={account.id}>
                <tr data-clickable="true" onClick={() => setExpanded(isOpen ? null : account.id)}>
                  <td><div className="account-cell"><BrokerBadge broker={account.broker} /><div><b>{account.accountName}</b><span>{account.brokerName}</span></div></div></td>
                  <td><div className="account-assets tabular"><b><Money value={account.assets} /></b><span><Percentage value={account.percentage} /> <i className={`broker-progress broker-progress--${account.broker}`}><em style={{ width: `${account.percentage ?? 0}%` }} /></i></span></div></td>
                  <td className="align-right tabular"><Money value={account.availableCash} /></td>
                  <td className="align-right tabular">{account.positionCount == null ? "—" : `${account.positionCount} 只`}</td>
                  <td>{account.permission ?? "—"}</td>
                  <td><StatusIndicator state={statusTone} label={account.statusLabel} detail={account.syncedAt ? fmt.relativeTime(account.syncedAt) : null} /></td>
                  <td className="align-right"><button className={`row-expand${isOpen ? " is-open" : ""}`} aria-label={isOpen ? "收起账户详情" : "展开账户详情"}><span>管理</span><ChevronDown size={15} /></button></td>
                </tr>
                {isOpen && <tr className="broker-detail-row" key={`${account.id}-details`}><td colSpan={7}>
                  <div className="broker-detail">
                    <Detail label="连接方式" value={account.connectionMethod} />
                    <Detail label="账户类型" value={account.accountType} />
                    <Detail label="账户 ID" value={account.maskedAccountId} mono />
                    <Detail label="支持币种" value={account.supportedCurrencies.length ? account.supportedCurrencies.join(" · ") : null} />
                    <div className="broker-detail__actions">
                      {account.broker === "ibkr" && <>
                        {account.status === "disconnected"
                          ? <button className="button-v2 button-v2--primary" disabled={isDemoMode || action.isPending} onClick={(event) => { event.stopPropagation(); action.mutate("start"); }}><Play size={13} />启动 Gateway</button>
                          : <button className="button-v2" disabled={isDemoMode || action.isPending} onClick={(event) => { event.stopPropagation(); action.mutate("stop"); }}><Square size={12} />停止 Gateway</button>}
                        <button className="button-v2" disabled={isDemoMode || action.isPending} onClick={(event) => { event.stopPropagation(); action.mutate("reconnect"); }}><RefreshCw size={13} />重新连接</button>
                      </>}
                      <button className="button-v2" onClick={(event) => { event.stopPropagation(); navigate("/settings"); }}><Settings2 size={13} />连接设置</button>
                    </div>
                  </div>
                  {account.detail && <div className="broker-detail__note">{account.detail}</div>}
                </td></tr>}
              </Fragment>
            );
          })}</tbody>
        </DataTable> : <EmptyState title="没有匹配的账户" description="调整搜索或状态筛选后重试。" />}
        {isDemoMode && <p className="demo-hint">Demo 模式只展示示例状态；Gateway 与同步按钮在连接真实 API 后启用。</p>}
      </section>
    </div>
  );
}

function Detail({ label, value, mono = false }: { label: string; value: string | null; mono?: boolean }) {
  return <div className="broker-detail__item"><span>{label}</span><b className={mono ? "tabular" : ""}>{value ?? "—"}</b></div>;
}
