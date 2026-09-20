import { ArrowRight } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { usePortfolioSnapshot } from "../data/queries";
import {
  BrokerBadge, DataTable, EmptyState, ErrorState, LoadingState, MetricItem, Money,
  PageHeader, Percentage, PerformanceCell, SectionHeading, SegmentedAllocationBar, SummaryStrip,
} from "../components/design-system";
import PortfolioPerformanceCard from "./PortfolioPerformanceCard";
import "./v2-pages.css";
import "./OverviewPage.css";

export default function OverviewPage() {
  const navigate = useNavigate();
  const portfolio = usePortfolioSnapshot();
  if (portfolio.isLoading) return <LoadingState label="正在汇总资产…" />;
  if (portfolio.isError) return <ErrorState error={portfolio.error} onRetry={() => void portfolio.refetch()} />;
  if (!portfolio.data) return <EmptyState title="暂无资产数据" description="连接券商并完成首次同步后，这里会显示聚合资产。" />;

  const { summary, allocations, positions } = portfolio.data;
  const unrealizedTone = (summary.unrealizedPnl ?? 0) >= 0 ? "positive" : "negative";
  const dayTone = summary.dayPnl == null ? "default" : summary.dayPnl >= 0 ? "positive" : "negative";
  return (
    <div className="page v2-page">
      <PageHeader title="资产总览" />

      <section className="net-worth-hero">
        <span>总资产净值</span>
        <strong className="tabular"><Money value={summary.netAssetValue} /></strong>
        <small>基准币种 {summary.baseCurrency}</small>
      </section>

      <SummaryStrip>
        <MetricItem label="可用现金" value={<Money value={summary.availableCash} />} hint="多币种折合" />
        <MetricItem label="持仓市值" value={<Money value={summary.holdingsValue} />} hint="当前市场价值" />
        <MetricItem label="未实现盈亏" value={<Money value={summary.unrealizedPnl} signed />} hint={<Percentage value={summary.unrealizedPnlPercent} signed />} tone={unrealizedTone} />
        <MetricItem label="当日盈亏" value={<Money value={summary.dayPnl} signed />} hint={<Percentage value={summary.dayPnlPercent} signed />} tone={dayTone} />
      </SummaryStrip>

      <PortfolioPerformanceCard baseCurrency={summary.baseCurrency} />

      <section className="page-section">
        <SectionHeading title="券商资产分布" meta={allocations.length > 1 ? `${allocations.length} 家券商` : undefined} />
        <SegmentedAllocationBar allocations={allocations} />
      </section>

      <section className="page-section">
        <SectionHeading
          title="重点持仓"
          meta={`按持仓市值排序 · ${positions.length} 只标的`}
          action={<button className="section-link" onClick={() => navigate("/holdings")}>查看全部持仓 <ArrowRight size={14} /></button>}
        />
        {portfolio.quotesLoading && <p role="status" className="text-3">正在获取最新行情…</p>}
        {portfolio.quoteError && <p role="status" className="text-3">行情更新失败，暂时保留已有报价或券商快照。</p>}
        {positions.length ? (
          <DataTable className="overview-table">
            <colgroup><col style={{ width: "24%" }} /><col style={{ width: "16%" }} /><col style={{ width: "18%" }} /><col style={{ width: "27%" }} /><col style={{ width: "15%" }} /></colgroup>
            <thead><tr><th>标的</th><th>券商</th><th className="align-right">持仓市值</th><th>收益表现</th><th className="align-right">组合占比</th></tr></thead>
            <tbody>
              {positions.slice(0, 6).map((position) => (
                <tr key={position.symbol} data-clickable="true" onClick={() => navigate(`/chart/${position.symbol}`)}>
                  <td><div className="symbol-cell"><b>{position.symbol}</b><span>{position.name ?? "名称待数据源补充"}</span></div></td>
                  <td><div className="broker-stack">{position.brokers.map((broker) => <BrokerBadge key={broker} broker={broker} />)}</div></td>
                  <td className="align-right tabular"><b><Money value={position.marketValue} /></b></td>
                  <td><PerformanceCell performance={position.performance} currency={position.currency} /></td>
                  <td><div className="weight-cell tabular"><Percentage value={position.portfolioWeight} /><span className="weight-track"><i style={{ width: `${Math.min(position.portfolioWeight * 4, 100)}%` }} /></span></div></td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        ) : <EmptyState title="暂无持仓" compact />}
      </section>
    </div>
  );
}
