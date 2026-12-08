import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { AccountPerformancePoint } from "../api/client";
import type { HistoryAccount } from "../api/history";
import { api } from "../api/client";
import MarketDataMeta from "../components/MarketDataMeta";
import { Button } from "../components/ui";
import {
  coverageMessages,
  decimalNumber,
  marketSourcesLabel,
  performanceQuality,
  qualityLabels,
  tiingoAttribution,
  valuationMarketSources,
} from "../data/market-data";
import { demoPerformance } from "../data/fixtures";
import { isDemoMode } from "../platform";
import { fmt } from "../utils/fmt";

const periods = [
  { value: "1m", label: "1月", days: 31 },
  { value: "3m", label: "3月", days: 93 },
  { value: "1y", label: "1年", days: 366 },
  { value: "all", label: "全部", days: null },
] as const;

const demoAccounts: HistoryAccount[] = [
  { id: 1, provider: "IBKR", provider_account_id: "U•••4567", name: "IBKR Pro" },
  { id: 2, provider: "SCHWAB", provider_account_id: "•••• 9301", name: "Schwab One" },
  { id: 3, provider: "ALPACA", provider_account_id: "•••• 3091", name: "Alpaca" },
];

type Period = typeof periods[number]["value"];

interface PerformanceChartPoint {
  date: string;
  total_value: number | null;
  cumulative_twr: number | null;
  raw: AccountPerformancePoint;
}

function dateQuery(period: Period, baseCurrency: string) {
  const selected = periods.find((item) => item.value === period);
  const to = new Date();
  const query: { from?: string; to?: string; base_currency: string } = {
    to: to.toISOString().slice(0, 10),
    base_currency: baseCurrency,
  };
  if (selected?.days != null) {
    const from = new Date(to);
    from.setUTCDate(from.getUTCDate() - selected.days);
    query.from = from.toISOString().slice(0, 10);
  }
  return query;
}

function chartPoint(point: AccountPerformancePoint): PerformanceChartPoint {
  return {
    date: point.date,
    total_value: decimalNumber(point.total_value),
    cumulative_twr: decimalNumber(point.cumulative_twr),
    raw: point,
  };
}

function PerformanceDot({ cx, cy, payload }: { cx?: number; cy?: number; payload?: PerformanceChartPoint }) {
  if (cx == null || cy == null || !payload) return <g />;
  const quality = performanceQuality(payload.raw);
  if (quality === "official") return <circle cx={cx} cy={cy} r={2.5} fill="var(--positive)" />;
  return <circle cx={cx} cy={cy} r={5} fill="var(--surface)" stroke={quality === "partial" ? "var(--warn)" : "#356b95"} strokeWidth={2} />;
}

function PerformanceTooltip({
  active,
  payload,
  currency,
}: {
  active?: boolean;
  payload?: Array<{ payload?: PerformanceChartPoint }>;
  currency: string;
}) {
  const point = payload?.[0]?.payload?.raw;
  if (!active || !point) return null;
  const quality = performanceQuality(point);
  return <div className="performance-tooltip">
    <b>{point.date}</b>
    <span>总价值 {fmt.currency(decimalNumber(point.total_value), currency)}</span>
    <span>当日收益 {fmt.ratioPercentage(decimalNumber(point.daily_return), true)}</span>
    <span>累计 TWR {fmt.ratioPercentage(decimalNumber(point.cumulative_twr), true)}</span>
    <small>{qualityLabels[quality]} · {point.finality === "intraday" ? "盘中" : "日终"} · {marketSourcesLabel(point.source_mix)}</small>
  </div>;
}

function accountLabel(account: HistoryAccount) {
  return `${account.name || account.provider} · ${account.provider_account_id}${account.archived_at ? "（已归档）" : ""}`;
}

export default function PortfolioPerformanceCard({ baseCurrency = "USD" }: { baseCurrency?: string }) {
  const queryClient = useQueryClient();
  const [period, setPeriod] = useState<Period>("1m");
  const [mode, setMode] = useState<"value" | "return">("value");
  const [selectedAccountID, setSelectedAccountID] = useState<number | null>(null);
  const accountsQuery = useQuery({
    queryKey: ["transaction-history", "accounts", isDemoMode ? "demo" : "api"],
    queryFn: () => isDemoMode ? Promise.resolve({ items: demoAccounts }) : api.history.accounts(),
    retry: false,
  });
  const accounts = accountsQuery.data?.items ?? [];
  const effectiveAccountID = selectedAccountID != null && accounts.some((account) => account.id === selectedAccountID)
    ? selectedAccountID
    : accounts[0]?.id ?? null;
  const query = dateQuery(period, baseCurrency);
  const performanceKey = ["account-performance", effectiveAccountID, query.from ?? "all", query.to, query.base_currency] as const;
  const performance = useQuery({
    queryKey: performanceKey,
    queryFn: ({ signal }) => isDemoMode
      ? Promise.resolve(demoPerformance)
      : api.performance.daily(effectiveAccountID!, query, signal),
    enabled: effectiveAccountID != null,
    staleTime: 60_000,
    retry: false,
  });
  const recalculate = useMutation({
    mutationFn: () => api.performance.recalculate(effectiveAccountID!, query),
    onSuccess: (result) => queryClient.setQueryData(performanceKey, result),
  });

  if (accountsQuery.isPending) return <section className="performance-card"><p className="text-3" role="status">正在读取可计算收益的账户…</p></section>;
  if (accountsQuery.isError) return <section className="performance-card performance-card--state">
    <b>暂时无法读取账户</b>
    <p>账户清单不可用，无法确定需要计算哪一个账户的收益。</p>
    <Button size="sm" onClick={() => void accountsQuery.refetch()}>重试</Button>
  </section>;
  if (!effectiveAccountID) return <section className="performance-card performance-card--state">
    <b>暂无可计算账户</b>
    <p>连接券商并同步账户活动后，这里会显示每日总价值和收益。</p>
  </section>;
  if (performance.isPending) return <section className="performance-card"><p className="text-3" role="status">正在读取每日估值与收益…</p></section>;
  if (performance.isError) return <section className="performance-card performance-card--state">
    <b>暂时无法读取收益曲线</b>
    <p>服务端尚未返回该账户的每日估值，或行情来源需要重新验证。</p>
    <Button size="sm" onClick={() => void performance.refetch()}>重试</Button>
  </section>;

  const response = performance.data;
  const points = response?.points ?? [];
  const chartPoints = points.map(chartPoint);
  const latest = points[points.length - 1];
  const latestQuality = latest ? performanceQuality(latest) : undefined;
  const latestDailyReturn = latest ? decimalNumber(latest.daily_return) : null;
  const latestTWR = latest ? decimalNumber(latest.cumulative_twr) : null;
  const intradayPoint = [...points].reverse().find((point) => point.finality === "intraday");
  const missingPrices = [...new Set(points.flatMap((point) => point.missing_prices))];
  const missingFX = [...new Set(points.flatMap((point) => point.missing_fx))];
  const missingCostBasis = [...new Set(points.flatMap((point) => point.missing_cost_basis))];
  const warnings = [...new Set([
    ...coverageMessages(response?.coverage),
    ...(missingPrices.length ? [`缺少价格：${missingPrices.join("、")}`] : []),
    ...(missingFX.length ? [`缺少汇率：${missingFX.join("、")}`] : []),
    ...(missingCostBasis.length ? [`缺少成本依据：${missingCostBasis.join("、")}`] : []),
  ])];
  const sources = valuationMarketSources(latest?.source_mix);

  return <section className="performance-card">
    <header className="performance-card__header">
      <div>
        <h2>每日总价值与收益</h2>
        <p>服务端根据账户活动、现金流和历史估值计算；浏览器仅展示结果。</p>
        <p className="performance-card__retention">派生收益结果保留：{response.retention_mode === "licensed_persistence" ? "许可持久化" : "临时计算（不落库）"}</p>
      </div>
      <div className="performance-card__controls">
        <label className="performance-account">账户
          <select value={effectiveAccountID} onChange={(event) => setSelectedAccountID(Number(event.target.value))}>
            {accounts.map((account) => <option key={account.id} value={account.id}>{accountLabel(account)}</option>)}
          </select>
        </label>
        <div className="filter-tabs" role="group" aria-label="收益曲线指标">
          <button className={mode === "value" ? "is-active" : ""} onClick={() => setMode("value")}>总价值</button>
          <button className={mode === "return" ? "is-active" : ""} onClick={() => setMode("return")}>累计收益</button>
        </div>
        <div className="filter-tabs" role="group" aria-label="收益曲线时间范围">
          {periods.map((item) => <button key={item.value} className={period === item.value ? "is-active" : ""} onClick={() => setPeriod(item.value)}>{item.label}</button>)}
        </div>
        {!isDemoMode && <Button size="sm" loading={recalculate.isPending} disabled={recalculate.isPending} onClick={() => recalculate.mutate()}>重新计算</Button>}
      </div>
    </header>

    {recalculate.isError && <p className="performance-card__notice">重新计算失败，请检查交易历史和行情覆盖后重试。</p>}
    {latest && <div className="performance-card__summary">
      <div><span>最新总价值</span><b>{fmt.currency(decimalNumber(latest.total_value), response?.base_currency)}</b></div>
      <div><span>当日收益</span><b className={latestDailyReturn == null ? "" : latestDailyReturn >= 0 ? "up" : "down"}>{fmt.ratioPercentage(latestDailyReturn, true)}</b></div>
      <div><span>累计 TWR</span><b className={latestTWR == null ? "" : latestTWR >= 0 ? "up" : "down"}>{fmt.ratioPercentage(latestTWR, true)}</b></div>
      <div><span>估值状态</span><b>{latestQuality ? `${qualityLabels[latestQuality]} · ${latest.finality === "intraday" ? "盘中" : "日终"}` : "未知"}</b></div>
    </div>}

    {points.length ? <div className="performance-chart" aria-label={mode === "value" ? "每日总价值曲线" : "累计收益曲线"}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={chartPoints} margin={{ top: 16, right: 18, bottom: 4, left: 6 }}>
          <CartesianGrid stroke="var(--border)" strokeDasharray="4 4" vertical={false} />
          <XAxis dataKey="date" tick={{ fill: "var(--text-3)", fontSize: 11 }} tickLine={false} axisLine={false} minTickGap={28} tickFormatter={(value: string) => value.slice(5)} />
          <YAxis
            width={mode === "value" ? 78 : 62}
            domain={["auto", "auto"]}
            tick={{ fill: "var(--text-3)", fontSize: 11 }}
            tickLine={false}
            axisLine={false}
            tickFormatter={(value: number) => mode === "value" ? fmt.currency(value, response?.base_currency, { compact: true }) : fmt.ratioPercentage(value)}
          />
          <Tooltip content={<PerformanceTooltip currency={response?.base_currency ?? "USD"} />} />
          {intradayPoint && <ReferenceLine x={intradayPoint.date} stroke="#356b95" strokeDasharray="4 4" label={{ value: "盘中估算", fill: "#356b95", fontSize: 10, position: "insideTopRight" }} />}
          <Line
            type="monotone"
            dataKey={mode === "value" ? "total_value" : "cumulative_twr"}
            stroke="var(--positive)"
            strokeWidth={2}
            connectNulls={false}
            dot={<PerformanceDot />}
            activeDot={{ r: 5, fill: "var(--surface)", stroke: "var(--positive)", strokeWidth: 2 }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div> : <div className="performance-card__empty">当前范围尚无每日估值数据。</div>}

    <MarketDataMeta
      source={sources.length ? marketSourcesLabel(sources) : undefined}
      quality={latestQuality}
      asOf={response?.as_of}
      coverage={response?.coverage}
      warnings={warnings}
      yahooFallback={sources.some((source) => source.toLowerCase() === "yahoo")}
      attribution={sources.some((source) => source.toLowerCase() === "tiingo") ? tiingoAttribution : undefined}
    />
  </section>;
}
