export interface TradingAccount {
  id: string;
  name: string;
  is_paper?: boolean;
  supports_fractions: boolean;
}
export interface TradingInstrument {
  conid: number;
  symbol: string;
  name: string;
  sec_type: string;
  exchange: string;
  currency: string;
}
export interface OrderQuote {
  conid: number;
  last: number | null;
  bid: number | null;
  ask: number | null;
  change: number | null;
  change_pct: number | null;
  prior_close: number | null;
  last_kind: "last" | "close" | "halted";
  availability: string;
  updated_at: string;
}
export type TradeOrderType = "market" | "limit" | "stop" | "stop_limit";
export interface OrderRequest {
  connection_id: number;
  account_id: string;
  client_order_id: string;
  symbol: string;
  instrument_id: string;
  asset_class: "equity";
  currency: string;
  side: "buy" | "sell";
  order_type: TradeOrderType;
  quantity: number;
  limit_price?: number;
  stop_price?: number;
  time_in_force: "day" | "gtc" | "ioc";
  extended_hours: boolean;
}
export interface OrderConfirmation { reply_id: string; messages: string[]; message_ids?: string[] }
export interface OrderImpact { current: string; change: string; after: string }
export interface OrderPreview {
  amount: string;
  commission: string;
  total: string;
  equity: OrderImpact;
  initial_margin: OrderImpact;
  maintenance_margin: OrderImpact;
  position: OrderImpact;
  warnings: string[];
}
