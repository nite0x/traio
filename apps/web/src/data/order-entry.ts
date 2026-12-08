import type { OrderRequest, TradeOrderType, TradingAccount, TradingInstrument } from "../api/trading";
import type { BrokerConnection } from "../api/client";

export function isIBKRTradingConnection(connection: Pick<BrokerConnection, "provider_code" | "enabled" | "config">): boolean {
  // Match the backend's Gateway/Flex distinction. Manager imports use
  // auth_type="interactive"; authentication mode does not identify a Gateway.
  const connectionType = connection.config?.connection_type;
  return connection.provider_code === "IBKR" && connection.enabled
    && !(typeof connectionType === "string" && connectionType.trim() === "flex");
}

export function isTradingConnection(connection: Pick<BrokerConnection, "provider_code" | "enabled" | "config">): boolean {
  return isIBKRTradingConnection(connection) || connection.enabled && ["SCHWAB", "ALPACA"].includes(connection.provider_code.toUpperCase());
}

export const orderTypeLabels: Record<TradeOrderType, string> = { market: "市价", limit: "限价", stop: "止损", stop_limit: "止损限价" };
export function orderStatusLabel(status: string): string {
  return ({ open: "已受理 / 待成交", pending_cancel: "撤单处理中", filled: "已成交", canceled: "已撤销", rejected: "已拒绝 / 非活跃", confirmation_required: "等待风险确认", not_submitted: "未提交", unknown: "状态待确认" } as Record<string,string>)[status] ?? (status || "状态待确认");
}
export interface OrderDraft {
  side: "buy" | "sell";
  orderType: TradeOrderType;
  quantity: string;
  limitPrice: string;
  stopPrice: string;
  timeInForce: "day" | "gtc" | "ioc";
  extendedHours: boolean;
}
export const emptyOrderDraft: OrderDraft = { side: "buy", orderType: "limit", quantity: "", limitPrice: "", stopPrice: "", timeInForce: "day", extendedHours: false };
export function orderValidation(draft: OrderDraft, account?: TradingAccount, instrument?: TradingInstrument): string {
  if (!account) return "请选择可交易的券商账户";
  if (!instrument || instrument.sec_type !== "STK" || !instrument.currency || instrument.conid <= 0) return "请搜索并选择股票或 ETF";
  const quantity = Number(draft.quantity);
  if (!Number.isFinite(quantity) || quantity <= 0) return "请输入有效的交易数量";
  if (!account.supports_fractions && !Number.isInteger(quantity)) return "该账户仅支持整数股";
  if (["limit", "stop_limit"].includes(draft.orderType) && (!Number.isFinite(Number(draft.limitPrice)) || Number(draft.limitPrice) <= 0)) return "请输入有效限价";
  if (["stop", "stop_limit"].includes(draft.orderType) && (!Number.isFinite(Number(draft.stopPrice)) || Number(draft.stopPrice) <= 0)) return "请输入有效触发价";
  if (draft.timeInForce === "ioc" && draft.orderType !== "limit") return "立即成交或取消仅支持限价单";
  if (draft.extendedHours && draft.orderType !== "limit") return "盘前盘后成交仅支持限价单";
  return "";
}
export function makeOrderRequest(connectionId: number, account: TradingAccount, instrument: TradingInstrument, draft: OrderDraft, clientOrderId: string): OrderRequest {
  const error = orderValidation(draft, account, instrument);
  if (error) throw new Error(error);
  return { connection_id: connectionId, account_id: account.id, client_order_id: clientOrderId, symbol: instrument.symbol, instrument_id: String(instrument.conid), asset_class: "equity", currency: instrument.currency, side: draft.side, order_type: draft.orderType, quantity: Number(draft.quantity), time_in_force: draft.timeInForce, extended_hours: draft.extendedHours,
    ...(["limit", "stop_limit"].includes(draft.orderType) ? { limit_price: Number(draft.limitPrice) } : {}),
    ...(["stop", "stop_limit"].includes(draft.orderType) ? { stop_price: Number(draft.stopPrice) } : {}),
  };
}
