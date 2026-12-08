import type { HTMLAttributes, ReactNode, TableHTMLAttributes } from "react";
import { AlertCircle, Inbox, LoaderCircle, RefreshCw } from "lucide-react";
import type { BrokerAllocation, BrokerId, MarketQuoteInfo, PositionPerformance } from "../domain/portfolio";
import { marketSourceLabel, qualityLabels } from "../data/market-data";
import { fmt } from "../utils/fmt";
import "./design-system.css";

export const BROKER_LABEL: Record<BrokerId, string> = {
  ibkr: "IBKR",
  schwab: "Schwab",
  alpaca: "Alpaca",
  unknown: "聚合账户",
};

export function PageHeader({ title, subtitle, updatedAt, syncedAccounts, actions, showSync = true }: {
  title: string;
  subtitle?: string;
  updatedAt?: string | null;
  syncedAccounts?: number | null;
  actions?: ReactNode;
  showSync?: boolean;
}) {
  const hasSyncMetadata = updatedAt !== undefined || syncedAccounts !== undefined;
  const syncText = updatedAt
    ? `${syncedAccounts != null ? `${syncedAccounts} 个账户已同步 · ` : ""}更新于 ${fmt.relativeTime(updatedAt)}`
    : "等待首次同步";
  return (
    <header className="v2-page-header">
      <div>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      <div className="v2-page-header__right">
        {showSync && hasSyncMetadata && <span className="v2-sync-copy">{syncText}</span>}
        {actions}
      </div>
    </header>
  );
}

export function SummaryStrip({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`summary-strip ${className}`}>{children}</div>;
}

export function MetricItem({ label, value, hint, tone = "default", emphasis = false }: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: "default" | "positive" | "negative";
  emphasis?: boolean;
}) {
  return (
    <div className={`metric-item metric-item--${tone}${emphasis ? " metric-item--emphasis" : ""}`}>
      <span className="metric-item__label">{label}</span>
      <strong className="metric-item__value tabular">{value}</strong>
      {hint != null && <span className="metric-item__hint tabular">{hint}</span>}
    </div>
  );
}

export function Money({ value, currency = "USD", signed = false, compact = false }: {
  value: number | null | undefined;
  currency?: string;
  signed?: boolean;
  compact?: boolean;
}) {
  return <>{fmt.currency(value, currency, { signed, compact })}</>;
}

export function Percentage({ value, signed = false }: { value: number | null | undefined; signed?: boolean }) {
  return <>{fmt.percentage(value, signed)}</>;
}

export function QuoteSource({ quote }: { quote?: MarketQuoteInfo }) {
  if (!quote) return null;
  return <span className="text-3" title="行情来源仅更新显示价格；市值、现金与收益均由服务端计算">
    {marketSourceLabel(quote.source)}{quote.status ? ` · ${qualityLabels[quote.status]}` : ""}{quote.delayed ? " · 延迟" : ""}{quote.asOf ? ` · ${fmt.dateTime(new Date(quote.asOf * 1000).toISOString())}` : ""}
  </span>;
}

export function PerformanceCell({ performance, currency = "USD" }: { performance: PositionPerformance; currency?: string }) {
  const tone = (value: number | null) => value == null ? "muted" : value >= 0 ? "positive" : "negative";
  return (
    <div className="performance-cell tabular">
      <div className={`performance-cell__line performance-cell__line--${tone(performance.unrealizedAmount)}`}>
        <span>未实现</span>
        <b><Money value={performance.unrealizedAmount} currency={currency} signed /></b>
        <span>· <Percentage value={performance.unrealizedPercent} signed /></span>
      </div>
      <div className={`performance-cell__line performance-cell__line--${tone(performance.dayAmount)}`}>
        <span>{performance.dayQuote ? "今日估算" : "今日"}</span>
        <b><Money value={performance.dayAmount} currency={currency} signed /></b>
        <span>· <Percentage value={performance.dayPercent} signed /></span>
      </div>
      <QuoteSource quote={performance.dayQuote} />
    </div>
  );
}

export function BrokerBadge({ broker, long = false }: { broker: BrokerId; long?: boolean }) {
  const label = long && broker === "ibkr" ? "Interactive Brokers" : BROKER_LABEL[broker];
  return <span className={`broker-badge broker-badge--${broker}`}>{label}</span>;
}

export function StatusIndicator({ state, label, detail }: {
  state: "positive" | "warning" | "negative" | "neutral";
  label: string;
  detail?: string | null;
}) {
  return (
    <span className={`status-indicator status-indicator--${state}`}>
      <i />
      <span><b>{label}</b>{detail && <small>{detail}</small>}</span>
    </span>
  );
}

export function SegmentedAllocationBar({ allocations }: { allocations: BrokerAllocation[] }) {
  if (!allocations.length) return <EmptyState title="暂无券商资产分布" compact />;
  return (
    <div className="allocation">
      <div className="allocation__bar" aria-label="券商资产分布">
        {allocations.map((item) => (
          <span key={item.broker} className={`allocation__segment allocation__segment--${item.broker}`} style={{ width: `${item.percentage}%` }} />
        ))}
      </div>
      <div className="allocation__legend">
        {allocations.map((item) => (
          <div className="allocation__item" key={item.broker}>
            <span className={`allocation__dot allocation__dot--${item.broker}`} />
            <div>
              <b>{item.label}</b>
              <span className="tabular"><Money value={item.amount} /> · <Percentage value={item.percentage} /></span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function DataTable({ children, className = "", ...props }: TableHTMLAttributes<HTMLTableElement>) {
  return (
    <div className="data-table-scroll">
      <table className={`data-table ${className}`} {...props}>{children}</table>
    </div>
  );
}

export function SectionHeading({ title, meta, action }: { title: string; meta?: ReactNode; action?: ReactNode }) {
  return (
    <div className="section-heading">
      <div><h2>{title}</h2>{meta && <span>{meta}</span>}</div>
      {action}
    </div>
  );
}

export function LoadingState({ label = "正在同步数据…" }: { label?: string }) {
  return <div className="state-view"><LoaderCircle className="spin" size={22} /><b>{label}</b></div>;
}

export function EmptyState({ title = "暂无数据", description, compact = false }: { title?: string; description?: string; compact?: boolean }) {
  return (
    <div className={`state-view${compact ? " state-view--compact" : ""}`}>
      {!compact && <Inbox size={23} />}
      <b>{title}</b>
      {description && <span>{description}</span>}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div className="state-view state-view--error">
      <AlertCircle size={23} />
      <b>数据加载失败</b>
      <span>{error instanceof Error ? error.message : String(error)}</span>
      {onRetry && <button className="text-button" onClick={onRetry}><RefreshCw size={13} />重新加载</button>}
    </div>
  );
}

export function DataWarnings({ warnings }: { warnings?: string[] }) {
  if (!warnings?.length) return null;
  return (
    <div className="data-warnings" role="status">
      <AlertCircle size={16} />
      <span>{warnings.join("；")}</span>
    </div>
  );
}

export function FieldControl({ className = "", ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={`field-control ${className}`} {...props} />;
}
