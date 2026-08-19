import { Plus, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTransactions } from "../data/queries";
import type { BrokerId, TransactionStatus } from "../domain/portfolio";
import { fmt } from "../utils/fmt";
import { BrokerBadge, DataTable, EmptyState, ErrorState, FieldControl, LoadingState, Money, PageHeader, SectionHeading, StatusIndicator } from "../components/design-system";
import "./v2-pages.css";

export default function TransactionsPage() {
  const navigate = useNavigate();
  const transactions = useTransactions();
  const [broker, setBroker] = useState<"all" | BrokerId>("all");
  const [status, setStatus] = useState<"all" | TransactionStatus>("all");
  const [range, setRange] = useState("30d");
  const [query, setQuery] = useState("");
  const rows = useMemo(() => {
    const rangeDays = range === "7d" ? 7 : range === "30d" ? 30 : range === "90d" ? 90 : null;
    const cutoff = rangeDays == null ? null : Date.now() - rangeDays * 24 * 60 * 60 * 1_000;
    const normalizedQuery = query.trim().toLowerCase();
    return (transactions.data ?? []).filter((record) => {
      const occurredAt = Date.parse(record.occurredAt);
      const inRange = cutoff == null || !Number.isFinite(occurredAt) || occurredAt >= cutoff;
      return inRange && (broker === "all" || record.broker === broker) &&
        (status === "all" || record.status === status) &&
        (!normalizedQuery || record.symbol.toLowerCase().includes(normalizedQuery));
    });
  }, [broker, query, range, status, transactions.data]);
  if (transactions.isLoading) return <LoadingState label="正在读取订单记录…" />;
  if (transactions.isError) return <ErrorState error={transactions.error} onRetry={() => void transactions.refetch()} />;
  return (
    <div className="page v2-page">
      <PageHeader title="交易" subtitle="跨券商交易记录" actions={<button className="button-v2 button-v2--primary" onClick={() => navigate("/transactions/new")}><Plus size={14} />创建交易</button>} />
      <section className="page-section">
        <div className="transactions-toolbar">
          <SectionHeading title="订单记录" meta={`${rows.length} 条`} />
          <div className="toolbar-controls">
            <FieldControl className="search-control"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索标的" /></FieldControl>
            <FieldControl><select value={broker} onChange={(event) => setBroker(event.target.value as "all" | BrokerId)}><option value="all">全部券商</option><option value="ibkr">IBKR</option><option value="schwab">Schwab</option><option value="alpaca">Alpaca</option></select></FieldControl>
            <FieldControl><select value={status} onChange={(event) => setStatus(event.target.value as "all" | TransactionStatus)}><option value="all">全部状态</option><option value="filled">已成交</option><option value="pending">进行中</option><option value="cancelled">已取消</option><option value="rejected">已拒绝</option></select></FieldControl>
            <FieldControl><select value={range} onChange={(event) => setRange(event.target.value)}><option value="7d">近 7 天</option><option value="30d">近 30 天</option><option value="90d">近 90 天</option><option value="all">全部时间</option></select></FieldControl>
          </div>
        </div>
        {rows.length ? <DataTable className="transactions-table">
          <thead><tr><th>时间</th><th>标的</th><th>券商</th><th>方向</th><th className="align-right">数量</th><th className="align-right">成交价</th><th className="align-right">成交金额</th><th>状态</th></tr></thead>
          <tbody>{rows.map((record) => <tr key={record.id}><td className="tabular text-2">{fmt.dateTime(record.occurredAt)}</td><td><b>{record.symbol}</b></td><td><BrokerBadge broker={record.broker} /></td><td><span className={`trade-side trade-side--${record.side}`}>{record.side === "buy" ? "买入" : "卖出"}</span></td><td className="align-right tabular">{fmt.number(record.quantity, 4)}</td><td className="align-right tabular">{fmt.currency(record.price, record.currency)}</td><td className="align-right tabular"><b><Money value={record.amount} currency={record.currency} /></b></td><td><StatusIndicator state={record.status === "filled" ? "positive" : record.status === "pending" ? "warning" : "neutral"} label={record.status === "filled" ? "已成交" : record.status === "pending" ? "进行中" : record.status === "cancelled" ? "已取消" : "已拒绝"} /></td></tr>)}</tbody>
        </DataTable> : <EmptyState title="暂无订单记录" description="当前筛选条件下没有可显示的订单。" />}
      </section>
    </div>
  );
}
