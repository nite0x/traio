import type {
  AccountPerformancePoint,
  MarketDataCoverage,
  MarketDataQuality,
  PerformanceCoverage,
  PerformanceQuality,
  SaveTiingoConfig,
  TiingoConfig,
} from "../api/client";

const sourceLabels: Record<string, string> = {
  tiingo: "Tiingo",
  yahoo: "Yahoo 临时回退",
  ibkr: "IBKR 实时价",
  interactive_brokers: "IBKR 实时价",
  schwab: "Schwab 实时价",
  alpaca: "Alpaca 实时价",
  broker: "券商实时价",
};

export const tiingoAttribution = "Data sourced by Tiingo";

export function valuationMarketSources(sources: string[] = []): string[] {
  return [...new Set(sources
    .map((source) => source.trim())
    .filter((source) => source.length > 0 && !source.toLowerCase().startsWith("activity:")))];
}

export const qualityLabels: Record<MarketDataQuality | PerformanceQuality, string> = {
  official: "日终定稿",
  provisional: "临时数据",
  partial: "数据不完整",
  estimated: "盘中估算",
};

export function marketSourceLabel(source?: string): string {
  const normalized = source?.trim().toLowerCase();
  if (!normalized) return "来源未知";
  if (normalized.startsWith("activity:")) return "来源未知";
  return sourceLabels[normalized] ?? source!.trim();
}

export function marketSourcesLabel(sources: string[] = []): string {
  const labels = valuationMarketSources(sources).map(marketSourceLabel);
  return labels.length ? labels.join(" + ") : "来源未知";
}

export function marketQuality(value?: MarketDataQuality | PerformanceQuality): MarketDataQuality | PerformanceQuality {
  return value ?? "estimated";
}

export function performanceQuality(point: AccountPerformancePoint): PerformanceQuality {
  return point.quality;
}

export function configuredTiingo(config?: TiingoConfig): boolean {
  return Boolean(config?.token_configured);
}

export function buildTiingoSaveInput(
  token: string,
  baseURL: string,
  enabled: boolean,
  licenseMode: TiingoConfig["license_mode"] = "transient",
): SaveTiingoConfig {
  const normalized = token.trim();
  return {
    ...(normalized ? { api_token: normalized } : {}),
    base_url: baseURL.trim(),
    enabled,
    license_mode: licenseMode,
  };
}

export function marketAttribution(source?: string, attribution?: string): string | undefined {
  if (source?.trim().toLowerCase() === "tiingo") return tiingoAttribution;
  return attribution?.trim() || undefined;
}

export function marketDataErrorMessage(error: unknown): string {
  const value = error as { status?: number; code?: string } | null;
  const code = value?.code?.trim().toLowerCase();
  if (value?.status === 401 || code === "unauthorized" || code === "invalid_token") {
    return "Tiingo Token 无效或已撤销，请更新后重试。";
  }
  if (value?.status === 429 || code === "rate_limited") {
    return "Tiingo 请求已达到频率限制，系统会稍后重试。";
  }
  if (code === "missing_price") return "部分证券缺少历史价格，曲线只显示已覆盖部分。";
  if (code === "missing_fx") return "部分日期缺少汇率，跨币种估值暂不完整。";
  return "暂时无法连接 Tiingo，请稍后重试。";
}

export function coverageMessages(coverage?: MarketDataCoverage | PerformanceCoverage): string[] {
  if (!coverage) return ["尚未收到历史覆盖信息。"];
  const messages: string[] = [];
  if (coverage.status === "normalized") messages.push("交易历史已标准化，尚未完成全部对账。");
  if (coverage.status === "partial") messages.push("当前仅覆盖部分历史区间。");
  if (coverage.status === "unknown") messages.push("历史覆盖范围尚未确认。");
  if ("missing_prices" in coverage && coverage.missing_prices?.length) {
    messages.push(`缺少价格：${coverage.missing_prices.join("、")}`);
  }
  if ("missing_fx" in coverage && coverage.missing_fx?.length) {
    messages.push(`缺少汇率：${coverage.missing_fx.join("、")}`);
  }
  if ("activity_windows" in coverage) {
    const incomplete = coverage.activity_windows.filter((window) =>
      window.fetch_status !== "complete"
      || window.normalize_status !== "complete"
      || !["passed", "complete"].includes(window.reconcile_status),
    );
    if (incomplete.length) messages.push(`${incomplete.length} 个交易历史区间尚未完成抓取、标准化或对账。`);
  }
  return messages;
}

export function decimalNumber(value: string | null): number | null {
  if (value == null || value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function marketDataAsOf(value?: string | number): string | undefined {
  if (value == null || value === "") return undefined;
  if (typeof value === "number") return new Date(value * 1000).toISOString();
  return value;
}
