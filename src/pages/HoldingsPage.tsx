import { Search } from "lucide-react";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { usePortfolioSnapshot } from "../data/queries";
import { positionsForHoldingsDisplay } from "../data/holding-rows";
import type { BrokerId } from "../domain/portfolio";
import { fmt } from "../utils/fmt";
import {
  BrokerBadge, DataTable, EmptyState, ErrorState, FieldControl, LoadingState, MetricItem,
  Money, PageHeader, Percentage, PerformanceCell, QuoteSource, SectionHeading, SummaryStrip,
} from "../components/design-system";
import "./v2-pages.css";

type SortKey = "market" | "pnl" | "weight" | "symbol";
const FILTERS: Array<{ id: "all" | BrokerId; label: string }> = [
  { id: "all", label: "全部" }, { id: "ibkr", label: "IBKR" },
  { id: "schwab", label: "Schwab" }, { id: "alpaca", label: "Alpaca" },
];
const MERGE_PREFERENCE_KEY = "traio:holdings:merge-same-instrument";

function initialMergePreference(): boolean {
	try {
		return window.localStorage.getItem(MERGE_PREFERENCE_KEY) !== "false";
	} catch {
		return true;
	}
}

export default function HoldingsPage() {
  const navigate = useNavigate();
  const portfolio = usePortfolioSnapshot();
  const [broker, setBroker] = useState<"all" | BrokerId>("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("market");
	const [mergeSameInstrument, setMergeSameInstrument] = useState(initialMergePreference);

	const displayPositions = useMemo(
		() => positionsForHoldingsDisplay(portfolio.data?.positions ?? [], mergeSameInstrument),
		[mergeSameInstrument, portfolio.data?.positions],
	);

  const positions = useMemo(() => {
    const normalized = query.trim().toLowerCase();
		const filtered = displayPositions.filter((position) =>
      (broker === "all" || position.brokers.includes(broker)) &&
      (!normalized || position.symbol.toLowerCase().includes(normalized) || position.name?.toLowerCase().includes(normalized))
    );
    return filtered.sort((a, b) => sort === "symbol" ? a.symbol.localeCompare(b.symbol)
      : sort === "pnl" ? (b.performance.unrealizedAmount ?? -Infinity) - (a.performance.unrealizedAmount ?? -Infinity)
      : sort === "weight" ? b.portfolioWeight - a.portfolioWeight
      : b.marketValue - a.marketValue);
	}, [broker, displayPositions, query, sort]);

	const toggleMergeSameInstrument = () => {
		setMergeSameInstrument((current) => {
			const next = !current;
			try {
				window.localStorage.setItem(MERGE_PREFERENCE_KEY, String(next));
			} catch {
				// The preference is optional; keep the current session usable when storage is blocked.
			}
			return next;
		});
	};

  if (portfolio.isLoading) return <LoadingState label="正在同步持仓…" />;
  if (portfolio.isError) return <ErrorState error={portfolio.error} onRetry={() => void portfolio.refetch()} />;
  if (!portfolio.data) return <EmptyState title="暂无持仓数据" />;
  const { summary } = portfolio.data;
	const largest = displayPositions.reduce<(typeof displayPositions)[number] | undefined>(
		(current, position) => !current || position.marketValue > current.marketValue ? position : current,
		undefined,
	);
  return (
    <div className="page v2-page">
      <PageHeader title="全部持仓" />
      <SummaryStrip>
        <MetricItem label="持仓市值" value={<Money value={summary.holdingsValue} />} hint={`${displayPositions.length} 只标的`} />
        <MetricItem label="未实现盈亏" value={<Money value={summary.unrealizedPnl} signed />} hint={<Percentage value={summary.unrealizedPnlPercent} signed />} tone={(summary.unrealizedPnl ?? 0) >= 0 ? "positive" : "negative"} />
        <MetricItem label="当日盈亏" value={<Money value={summary.dayPnl} signed />} hint={<Percentage value={summary.dayPnlPercent} signed />} tone={summary.dayPnl == null ? "default" : summary.dayPnl >= 0 ? "positive" : "negative"} />
        <MetricItem label="最大持仓" value={largest?.symbol ?? "—"} hint={largest ? `组合占比 ${fmt.percentage(largest.portfolioWeight)}` : "—"} />
      </SummaryStrip>

      <section className="page-section">
        <div className="holdings-toolbar">
          <SectionHeading title="持仓明细" meta={`${positions.length} / ${displayPositions.length} 只`} />
          <div className="toolbar-controls">
            <div className="filter-tabs" role="group" aria-label="券商筛选">{FILTERS.map((item) => <button key={item.id} className={broker === item.id ? "is-active" : ""} onClick={() => setBroker(item.id)}>{item.label}</button>)}</div>
			<div className="merge-toggle">
				<button type="button" role="switch" aria-checked={mergeSameInstrument} aria-label="合并同一标的" className={mergeSameInstrument ? "is-on" : ""} onClick={toggleMergeSameInstrument}><i /></button>
				<span>合并同一标的</span>
			</div>
            <FieldControl className="search-control"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索代码或公司" /></FieldControl>
            <FieldControl><select value={sort} onChange={(event) => setSort(event.target.value as SortKey)}><option value="market">市值排序</option><option value="pnl">盈亏排序</option><option value="weight">占比排序</option><option value="symbol">代码排序</option></select></FieldControl>
          </div>
        </div>
        {portfolio.quotesLoading && <p role="status" className="text-3">正在获取最新行情…</p>}
        {portfolio.quoteError && <p role="status" className="text-3">行情更新失败，暂时保留已有报价或券商快照。</p>}
        {positions.length ? (
          <DataTable className="holdings-table">
            <colgroup><col style={{ width: "16%" }} /><col style={{ width: "13%" }} /><col style={{ width: "9%" }} /><col style={{ width: "15%" }} /><col style={{ width: "14%" }} /><col style={{ width: "21%" }} /><col style={{ width: "12%" }} /></colgroup>
            <thead><tr><th>标的</th><th>券商</th><th className="align-right">数量</th><th className="align-right">成本 / 现价</th><th className="align-right">持仓市值</th><th>收益表现</th><th className="align-right">组合占比</th></tr></thead>
            <tbody>{positions.map((position) => (
			  <tr key={position.id ?? position.symbol} data-clickable="true" onClick={() => navigate(`/chart/${position.symbol}`)}>
                <td><div className="symbol-cell"><b>{position.symbol}</b><span>{position.name ?? "名称待数据源补充"}</span></div></td>
                <td><div className="broker-stack">{position.brokers.map((item) => <BrokerBadge broker={item} key={item} />)}</div></td>
                <td className="align-right tabular">{fmt.number(position.quantity, 4)}</td>
                <td className="align-right"><div className="price-stack tabular"><span>成本 {fmt.currency(position.averageCost, position.currency)}</span><b>现价 {fmt.currency(position.currentPrice, position.currency)}</b><QuoteSource quote={position.quote} /></div></td>
                <td className="align-right tabular"><b><Money value={position.marketValue} currency={position.currency} /></b></td>
                <td><PerformanceCell performance={position.performance} currency={position.currency} /></td>
                <td><div className="weight-cell tabular"><Percentage value={position.portfolioWeight} /><span className="weight-track"><i style={{ width: `${Math.min(position.portfolioWeight * 4, 100)}%` }} /></span></div></td>
              </tr>
            ))}</tbody>
          </DataTable>
        ) : <EmptyState title="没有匹配的持仓" description="调整券商筛选或搜索关键词后重试。" />}
      </section>
    </div>
  );
}
