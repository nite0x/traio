import { useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { api } from "../api/client";
import type { TradingInstrument } from "../api/trading";
import { quotePrice, quoteStatus } from "../data/trade-feedback";

export default function TradeQuote({ connectionId, instrument, paused, provider = "IBKR" }: { connectionId: number; instrument: TradingInstrument; paused: boolean; provider?: string }) {
  const query = useQuery({ queryKey: ["trading-quote", connectionId, instrument.conid], queryFn: () => api.trading.quote(connectionId, instrument.conid), enabled: !paused, retry: false, refetchInterval: paused || provider === "ALPACA" ? false : 10000, refetchOnWindowFocus: false });
  const quote = query.data?.conid === instrument.conid ? query.data : undefined;
  const status = quoteStatus(quote?.availability ?? "");
  const updated = quote?.updated_at ? new Date(quote.updated_at) : undefined;
  const old = !!updated && Date.now() - updated.getTime() > 60000;
  const last = quote?.last ?? quote?.prior_close;
  const lastLabel = quote?.last_kind === "halted" ? "停牌前成交价" : quote?.last_kind === "close" || (quote?.last == null && quote?.prior_close != null) ? "前收盘价" : "最新成交价";
  const change = quote?.change;
  return <section className="trade-quote" aria-label="标的行情">
    <header><span>{provider} 行情 <b>{query.isError ? "更新失败" : query.isPending ? "正在读取" : status.label}</b></span><button type="button" aria-label="刷新行情" title="刷新行情" disabled={paused || query.isFetching} onClick={() => void query.refetch()}><RefreshCw size={15} className={query.isFetching ? "is-spinning" : ""} /></button></header>
    <div className="trade-quote-main"><div><small>{lastLabel}</small><strong>{quotePrice(last)} <span>{instrument.currency}</span></strong></div>{typeof change === "number" && Number.isFinite(change) && <div className={change >= 0 ? "positive" : "negative"}>{change > 0 ? "+" : ""}{change.toFixed(2)}{typeof quote?.change_pct === "number" && <> ({quote.change_pct > 0 ? "+" : ""}{quote.change_pct.toFixed(2)}%)</>}</div>}</div>
    <dl><div><dt>买一价</dt><dd>{quotePrice(quote?.bid)}</dd></div><div><dt>卖一价</dt><dd>{quotePrice(quote?.ask)}</dd></div><div><dt>前收盘</dt><dd>{quotePrice(quote?.prior_close)}</dd></div></dl>
    {query.isError ? <p>行情暂时无法更新，请刷新重试。{quote && "当前显示上次收到的报价。"}</p> : query.isPending ? <p>正在读取所选连接的报价…</p> : <p>{status.note || (last == null ? `${provider} 尚未返回价格；请自行核对价格。` : "每 10 秒更新；行情供参考，成交价以券商为准。")}</p>}
    {updated && !Number.isNaN(updated.getTime()) && <small className="trade-quote-time">报价时间 {updated.toLocaleString("zh-CN", { hour12: false })}{old ? " · 较早报价" : ""}</small>}
  </section>;
}
