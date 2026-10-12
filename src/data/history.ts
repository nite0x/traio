import type { Activity, ActivityFilters, ActivityList } from "../api/history";

export const activityLabels: Record<string, string> = {
  trade: "买卖成交", deposit: "入金", withdrawal: "出金", dividend: "分红", interest: "利息",
  lending_income: "出借收入", fee: "费用", tax: "税款", refund: "退款", fx_conversion: "换汇",
  cash_transfer: "现金转移", security_transfer: "证券转仓", split: "拆合股", merger: "并购",
  spinoff: "分拆", return_of_capital: "资本返还", exercise: "行权", assignment: "指派",
  expiration: "到期", variation_margin: "变动保证金", unknown: "未识别活动",
};
export const historyStatusLabels: Record<string, string> = {
  effective: "有效", voided: "已撤销", needs_review: "待核对", unsupported: "尚未支持", provisional: "待确认", booked: "已记账",
  queued: "排队中", running: "同步中", succeeded: "已完成", partial: "部分完成", retry_wait: "等待重试", needs_action: "需要处理", failed: "失败", cancelled: "已取消",
  complete: "完整", observed: "已获取，未确认完整", unknown: "未知", pending: "待处理", open: "待处理", resolved: "已解决", passed: "已核对", mismatch: "存在差异", not_checked: "未核对", fetched: "已获取", parsed: "已解析",
};
export const historyLabel = (value?: string) => value ? historyStatusLabels[value] ?? value : "未知";

/** Format decimal text directly: no IEEE-754 conversion or currency aggregation. */
export function formatExact(value?: string | null): string {
  if (!value || !/^[+-]?\d+(\.\d+)?$/.test(value)) return "—";
  const [whole, fraction] = value.split(".");
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (fraction ? `.${fraction}` : "");
}
export const activityDate = (item: Activity) => item.occurred_at || item.trade_date || "日期未知";

const demoActivities: Activity[] = [
  { id: "demo-trade", account_id: 1, provider: "IBKR", provider_account_id: "演示账户", type: "trade", status: "effective", booking_status: "booked", description: "买入 AAPL", trade_date: "2026-09-11", settlement_date: "2026-09-14", revision: 1,
    fill: { side: "buy", quantity: "10", price: "200", price_currency: "USD" }, legs: [
      { kind: "position", component: "principal", symbol: "AAPL", quantity_delta: "10" },
      { kind: "cash", component: "principal", currency: "USD", cash_delta: "-2000" },
      { kind: "cash", component: "commission", currency: "USD", cash_delta: "-1" },
    ], cash_effects_by_currency: { USD: "-2001" }, warnings: [] },
  { id: "demo-fx", account_id: 1, provider: "IBKR", provider_account_id: "演示账户", type: "fx_conversion", status: "effective", booking_status: "booked", description: "USD → HKD", trade_date: "2026-09-10", revision: 1,
    legs: [{ kind: "cash", component: "principal", currency: "USD", cash_delta: "-1000" }, { kind: "cash", component: "principal", currency: "HKD", cash_delta: "7800" }], cash_effects_by_currency: { USD: "-1000", HKD: "7800" }, warnings: [] },
  { id: "demo-transfer", account_id: 1, provider: "IBKR", provider_account_id: "演示账户", type: "security_transfer", subtype: "ACATS", status: "effective", booking_status: "booked", trade_date: "2026-09-09", revision: 1,
    legs: [{ kind: "position", component: "transfer", symbol: "AAPL", quantity_delta: "6" }], cash_effects_by_currency: {}, warnings: [],
    cost_adjustments: [{ currency: "USD", basis_delta: "900", allocation_method: "reported_transfer_lots", evidence: "Synthetic demo lot cost" }] },
];
export function demoActivityPage(filters: ActivityFilters): ActivityList {
  return { items: demoActivities.filter((item) => (!filters.types || item.type === filters.types)
    && (!filters.symbol || item.legs.some((leg) => leg.symbol?.toUpperCase() === filters.symbol?.trim().toUpperCase()))
    && (!filters.provider || item.provider.toLowerCase() === filters.provider.toLowerCase())
    && (!filters.account_ids || filters.account_ids.split(",").includes(String(item.account_id)))
    && (!filters.status || item.status === filters.status)
    && (!filters.currency || filters.currency in item.cash_effects_by_currency)
    && (!filters.from || (item.trade_date ?? "") >= filters.from)
    && (!filters.to || (item.trade_date ?? "") <= filters.to)), warnings: ["演示数据，与真实账户无关。"], coverage: [] };
}
