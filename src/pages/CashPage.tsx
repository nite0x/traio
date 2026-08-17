import { useCashSnapshot } from "../data/queries";
import { fmt } from "../utils/fmt";
import {
  DataTable, DataWarnings, EmptyState, ErrorState, LoadingState, MetricItem, Money, PageHeader,
  Percentage, SectionHeading, SegmentedAllocationBar, SummaryStrip,
} from "../components/design-system";
import "./v2-pages.css";

export default function CashPage() {
  const cash = useCashSnapshot();
  if (cash.isLoading) return <LoadingState label="正在同步现金余额…" />;
  if (cash.isError) return <ErrorState error={cash.error} onRetry={() => void cash.refetch()} />;
  if (!cash.data) return <EmptyState title="暂无现金数据" />;
  const data = cash.data;
  return (
    <div className="page v2-page">
      <PageHeader title="现金与币种" updatedAt={data.updatedAt} />
	  <DataWarnings warnings={data.warnings} />
      <SummaryStrip>
        <MetricItem label="可用现金" value={<Money value={data.availableCash} />} hint={`基准币种 ${data.baseCurrency}`} />
        <MetricItem label="基准币种现金" value={<Money value={data.baseCurrencyCash} />} hint={<Percentage value={data.availableCash ? (data.baseCurrencyCash ?? 0) / data.availableCash * 100 : null} />} />
		<MetricItem label="非基准币种折算" value={<Money value={data.foreignCurrencyUsd} />} hint="按同步汇率折算" />
        <MetricItem label="现金占净值" value={<Percentage value={data.cashToNetAssetPercent} />} hint="基于当前同步净值" />
      </SummaryStrip>
      <section className="page-section"><SectionHeading title="券商现金分布" /><SegmentedAllocationBar allocations={data.allocations} /></section>
      <section className="page-section">
        <SectionHeading title="现金余额" meta={`折合值使用当前同步汇率 · 基准币种 ${data.baseCurrency}`} />
        {data.balances.length ? (
          <DataTable className="cash-table">
            <colgroup><col style={{ width: "13%" }} /><col style={{ width: "17%" }} /><col style={{ width: "17%" }} /><col style={{ width: "14%" }} /><col style={{ width: "15%" }} /><col style={{ width: "13%" }} /><col style={{ width: "11%" }} /></colgroup>
            <thead><tr><th>币种</th><th className="align-right">Interactive Brokers</th><th className="align-right">Charles Schwab</th><th className="align-right">Alpaca</th><th className="align-right">原币合计</th><th className="align-right">折合 USD</th><th className="align-right">现金占比</th></tr></thead>
            <tbody>{data.balances.map((row) => (
              <tr key={row.currency}>
                <td><div className="currency-cell"><b>{row.currency}</b><span>{row.currencyName}</span>{row.exchangeRate != null && row.currency !== "USD" && <small>1 USD ≈ {fmt.number(row.exchangeRate, 4)} {row.currency}</small>}</div></td>
                {(["ibkr", "schwab", "alpaca"] as const).map((broker) => <td className="align-right tabular" key={broker}>{fmt.currency(row.balances[broker], row.currency)}</td>)}
                <td className="align-right tabular"><b>{fmt.currency(row.originalTotal, row.currency)}</b></td>
                <td className="align-right tabular"><b><Money value={row.convertedUsd} /></b></td>
                <td><div className="weight-cell tabular"><Percentage value={row.percentage} /><span className="weight-track"><i style={{ width: `${row.percentage}%` }} /></span></div></td>
              </tr>
            ))}</tbody>
            <tfoot><tr><td colSpan={5}><b>合计</b></td><td className="align-right tabular"><b><Money value={data.availableCash} /></b></td><td className="align-right tabular">100.00%</td></tr></tfoot>
          </DataTable>
        ) : <EmptyState title="暂无现金余额明细" description="现有接口仅返回聚合现金，币种交叉明细需要后端接口。" />}
      </section>
    </div>
  );
}
