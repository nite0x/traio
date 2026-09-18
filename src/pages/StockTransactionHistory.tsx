import { useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { Link } from "react-router-dom";
import { APIError } from "../api/client";
import type { Activity } from "../api/history";
import { DataTable, DataWarnings, EmptyState, ErrorState, LoadingState, SectionHeading, StatusIndicator } from "../components/design-system";
import { Button } from "../components/ui";
import ActivityTotalCost from "../components/ActivityTotalCost";
import { activityDate, activityLabels, formatExact, historyLabel } from "../data/history";
import { useTransactions } from "../data/queries";
import { isDemoMode } from "../platform";

function activityTitle(item: Activity) {
  if (item.fill) return item.fill.side === "buy" ? "买入" : item.fill.side === "sell" ? "卖出" : item.fill.side;
  if (item.type === "security_transfer") {
    const quantities = item.legs.filter((leg) => leg.kind === "position" && leg.quantity_delta != null).map((leg) => leg.quantity_delta!);
    if (quantities.length && quantities.every((value) => /^\+?\d+(\.\d+)?$/.test(value) && /[1-9]/.test(value))) return "转入";
    if (quantities.length && quantities.every((value) => /^-\d+(\.\d+)?$/.test(value) && /[1-9]/.test(value))) return "转出";
  }
  return activityLabels[item.type] ?? item.type;
}

export default function StockTransactionHistory({ symbol }: { symbol: string }) {
  const queryClient = useQueryClient();
  // Transfers and corporate actions also change holdings; do not restrict to fills.
  const filters = { symbol: symbol.trim().toUpperCase() };
  const transactions = useTransactions(filters);
  const rows = transactions.data?.pages.flatMap((page) => page.items) ?? [];
  const stale = transactions.error instanceof APIError &&
    (transactions.error.code === "history_cursor_stale" || transactions.error.message.includes("history_cursor_stale"));
  const refresh = () => void queryClient.resetQueries({
    queryKey: ["transactions", isDemoMode ? "demo" : "api", filters], exact: true,
  });
  const warnings = [...new Set(transactions.data?.pages.flatMap((page) => page.warnings ?? []) ?? [])]
    .map((warning) => warning === "history_coverage_unknown" ? "尚未确认历史记录的覆盖范围。" : warning);

  return <section className="stock-history" aria-label={`${symbol} 交易历史`}>
    <SectionHeading title="交易历史" meta={`${symbol} · 全部账户 · 最新在前`} action={
      <Button size="sm" icon={<RefreshCw size={14} className={transactions.isFetching ? "spin" : ""} />} disabled={transactions.isFetching} onClick={refresh}>刷新列表</Button>
    } />
    <DataWarnings warnings={warnings} />
    {transactions.isPending ? <LoadingState label="正在读取交易历史…" /> : null}
    {transactions.isError ? <ErrorState error={stale ? new Error("交易历史已更新，请刷新列表。") : transactions.error} onRetry={refresh} /> : null}
    {rows.length > 0 ? <DataTable className="stock-history__table" aria-label={`${symbol} 相关活动`}>
      <thead><tr><th scope="col">日期 / 时间</th><th scope="col">活动</th><th scope="col" className="align-right">数量 / 变动</th><th scope="col" className="align-right">成交价</th><th scope="col" className="align-right">总成本</th><th scope="col" className="align-right">净现金变动</th><th scope="col">券商 / 账户</th><th scope="col">状态</th></tr></thead>
      <tbody>{rows.map((item) => <tr key={item.id}>
        <td className="tabular">{activityDate(item)}</td>
        <td>{activityTitle(item)}{item.type === "security_transfer" && item.subtype && <small>{item.subtype}</small>}</td>
        <td className="tabular align-right">{item.fill ? formatExact(item.fill.quantity) : item.legs.some((leg) => leg.kind === "position" && leg.quantity_delta != null)
          ? item.legs.filter((leg) => leg.kind === "position" && leg.quantity_delta != null).map((leg, index) => <div key={index}>{!leg.quantity_delta!.startsWith("-") && !leg.quantity_delta!.startsWith("+") ? "+" : ""}{formatExact(leg.quantity_delta)}{leg.symbol && leg.symbol !== filters.symbol && <small>{leg.symbol}</small>}</div>)
          : "—"}</td>
        <td className="tabular align-right">{formatExact(item.fill?.price)}{item.fill?.price != null && <small>{item.fill.price_currency}</small>}</td>
        <td className="tabular align-right"><ActivityTotalCost activity={item} /></td>
        <td className="tabular align-right">{Object.entries(item.cash_effects_by_currency ?? {}).length
          ? Object.entries(item.cash_effects_by_currency).map(([currency, amount]) => <div key={currency}>{formatExact(amount)} <span>{currency}</span></div>)
          : item.status === "effective" && item.booking_status === "booked" && !item.fill ? "无现金变动" : "—"}</td>
        <td>{item.provider}<small>{item.provider_account_id || `账户 ${item.account_id}`}</small></td>
        <td><StatusIndicator state={item.status === "effective" && item.booking_status === "booked" ? "positive" : item.status === "voided" ? "neutral" : "warning"} label={historyLabel(item.status)} /><small>{historyLabel(item.booking_status)}</small></td>
      </tr>)}</tbody>
    </DataTable> : !transactions.isPending && !transactions.isError ? <EmptyState title="暂无交易历史" description={`尚未同步到 ${symbol} 的相关记录，可前往交易与资金流水同步历史。`} /> : null}
    <div className="stock-history__footer">
      <span>{rows.length > 0 ? `已显示 ${rows.length} 条 · 包含买卖、转仓及其他相关活动 · 保留原币` : "显示已同步的买卖、转仓及其他相关活动"}</span>
      {transactions.hasNextPage && !stale && <Button size="sm" disabled={transactions.isFetching} onClick={() => void transactions.fetchNextPage()}>{transactions.isFetchingNextPage ? "正在加载…" : "加载更多"}</Button>}
      <Link className="text-button" to="/transactions">交易与资金流水</Link>
    </div>
  </section>;
}
