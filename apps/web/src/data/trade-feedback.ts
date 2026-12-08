export type OrderErrorPhase = "preview" | "submit";
export interface OrderProblem { message: string; code?: string; phase: OrderErrorPhase; provider?: string }
export function orderProblem(error: unknown, phase: OrderErrorPhase): OrderProblem {
  const value = error as { message?: unknown; code?: unknown } | null;
  return { message: typeof value?.message === "string" ? value.message : "请求失败，请稍后重试", code: typeof value?.code === "string" ? value.code : undefined, phase };
}
export function describeOrderProblem(problem: OrderProblem, uncertain = false) {
  const raw = problem.message;
  const provider = problem.provider || "IBKR";
  const rejected = problem.code === "order_rejected" || /unable to accept your order/i.test(raw);
  const context = problem.phase === "preview" ? "订单预览未通过，尚未提交订单。" : rejected ? `${provider} 已拒绝本次提交。` : "本次请求未完成。";
  const base = { title: problem.phase === "preview" ? "暂时无法预览订单" : "订单请求未完成", summary: "请查看券商返回的详情并核对订单设置。", action: "", context, raw, metrics: [] as { label: string; value: string }[] };
  if (uncertain || (problem.phase === "submit" && !["order_rejected", "invalid_order", "duplicate_order"].includes(problem.code ?? ""))) {
    return { ...base, title: "订单结果尚待核对", summary: "暂时无法确认券商是否已收到或执行订单。", context: "请勿直接重复提交。", action: `请刷新下方订单，并在 ${provider} 核对结果后再继续。` };
  }
  if (/insufficient|in\s+sufficient/i.test(raw) && /funds|margin|buying power/i.test(raw)) {
    const metrics: { label: string; value: string }[] = [];
    const equity = raw.match(/Equity with Loan Value\s*\[\s*([\d,.]+)\s+([A-Z]{3})\s*\]/i);
    const margin = raw.match(/(?:new total )?Initial Margin(?:\s+of)?\s*\[\s*([\d,.]+)\s+([A-Z]{3})\s*\]/i);
    for (const [match, label] of [[equity, "当前权益（含贷款价值）"], [margin, "订单后初始保证金要求"]] as const) {
      if (match) metrics.push({ label, value: `${Number(match[1].replace(/,/g, "")).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${match[2].toUpperCase()}` });
    }
    return { ...base, title: "可用资金不足，未满足保证金要求", summary: `${provider} 预计这笔订单执行后，账户权益无法覆盖所需保证金。`, action: `请调整数量或价格后重新预览，或在 ${provider} 核对可用资金与保证金。`, metrics };
  }
  if (/trading permission|not (?:allowed|permitted|authorized) to trade/i.test(raw)) return { ...base, title: "当前账户没有该标的的交易权限", summary: `${provider} 未允许此账户交易所选合约。`, action: `请核对标的、市场及 ${provider} 账户的交易权限。` };
  if (/minimum price variation|price increment|invalid price/i.test(raw)) return { ...base, title: "订单价格不符合合约规则", summary: `价格未满足 ${provider} 的有效价格或最小变动单位要求。`, action: "请按券商原始提示调整限价或触发价，再重新预览。" };
  if (/market.*closed|outside.*trading hours/i.test(raw)) return { ...base, title: "当前时段无法接受此订单", summary: "所选市场的交易时段与订单设置不匹配。", action: "请核对合约交易时间及盘前盘后设置。" };
  if (/not authenticated|sign in|session.*(?:expired|not ready)/i.test(raw)) return { ...base, title: `${provider} 交易会话需要重新连接`, summary: provider === "IBKR" ? "当前 Gateway 会话尚未就绪或已过期。" : "当前券商连接尚未就绪或已过期。", action: provider === "IBKR" ? "请从设置中打开 IBKR 管理页面，完成对应实例的登录后重新预览。" : "请在券商设置中重新连接后预览。" };
  if (rejected) return { ...base, title: `${provider} 未接受这笔订单`, summary: "券商返回了拒绝原因，请展开原始提示核对。", action: "调整订单设置后重新预览。" };
  if (problem.code === "invalid_order") return { ...base, title: "请检查订单设置", summary: /[\u3400-\u9fff]/.test(raw) ? raw : "订单参数未通过校验，请核对数量、价格和合约。" };
  return base;
}

export function quoteStatus(availability: string): { label: string; note: string } {
  if (availability === "realtime") return { label: "实时行情", note: "" };
  if (availability === "delayed") return { label: "延迟行情", note: "此报价有延迟，成交价格以市场为准。" };
  if (availability === "unavailable") return { label: "行情不可用", note: "当前券商连接未提供该标的的行情，预览也不会估算市价单金额。" };
  switch (availability[0]) {
    case "R": return { label: "实时行情", note: "" };
    case "D": return { label: "延迟行情", note: "此报价有延迟，成交价格以市场为准。" };
    case "Z": return { label: "收盘冻结行情", note: "显示市场收盘时的最后报价。" };
    case "Y": return { label: "延迟冻结行情", note: "显示延迟的收盘报价。" };
    case "N": return { label: "未订阅行情", note: "此连接没有该标的的行情订阅；可在 IBKR 检查行情权限。" };
    case "i": return { label: "行情准备中", note: "IBKR 尚未返回完整报价，将自动刷新。" };
    case "v": return { label: "IBKR 参考行情", note: "券商未将此报价标记为实时行情。" };
    default: return { label: "行情状态未提供", note: "IBKR 尚未提供行情时效标记。" };
  }
}
export function quotePrice(value: number | null | undefined): string {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value.toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 4 }) : "—";
}
