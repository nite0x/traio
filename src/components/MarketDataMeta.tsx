import type { MarketDataCoverage, MarketDataQuality, PerformanceCoverage, PerformanceQuality } from "../api/client";
import {
  coverageMessages,
  marketDataAsOf,
  marketQuality,
  marketSourceLabel,
  qualityLabels,
} from "../data/market-data";
import { fmt } from "../utils/fmt";
import "./design-system.css";

export default function MarketDataMeta({
  source,
  quality,
  delayed = false,
  asOf,
  coverage,
  attribution,
  warnings = [],
  compact = false,
  yahooFallback = false,
}: {
  source?: string;
  quality?: MarketDataQuality | PerformanceQuality;
  delayed?: boolean;
  asOf?: string | number;
  coverage?: MarketDataCoverage | PerformanceCoverage;
  attribution?: string;
  warnings?: string[];
  compact?: boolean;
  yahooFallback?: boolean;
}) {
  const normalizedQuality = marketQuality(quality);
  const asOfISO = marketDataAsOf(asOf);
  const coverageWarnings = coverageMessages(coverage);
  const notices = [...new Set([
    ...warnings,
    ...(coverage?.status === "complete" ? [] : coverageWarnings),
  ])];
  const usingYahooFallback = yahooFallback || source?.trim().toLowerCase() === "yahoo";

  return (
    <div className={`market-data-meta${compact ? " market-data-meta--compact" : ""}`}>
      <div className="market-data-meta__badges">
        <span className="market-data-badge">{marketSourceLabel(source)}</span>
        <span className={`market-data-badge market-data-badge--${normalizedQuality}`}>{qualityLabels[normalizedQuality]}</span>
        {delayed && <span className="market-data-badge market-data-badge--warning">延迟行情</span>}
        {coverage && <span className={`market-data-badge market-data-badge--coverage-${coverage.status}`}>
          {coverage.status === "complete" ? "覆盖完整" : coverage.status === "normalized" ? "已标准化" : coverage.status === "partial" ? "部分覆盖" : "覆盖未知"}
        </span>}
      </div>
      {asOfISO && <span className="market-data-meta__time">截至 {fmt.dateTime(asOfISO)}</span>}
      {usingYahooFallback && <p className="market-data-meta__notice">Tiingo 主源暂时不可用，当前使用 Yahoo 临时数据；主源恢复后系统会自动重算。</p>}
      {notices.map((notice) => <p className="market-data-meta__notice" key={notice}>{notice}</p>)}
      {attribution && <p className="market-data-meta__attribution">{attribution}</p>}
    </div>
  );
}
