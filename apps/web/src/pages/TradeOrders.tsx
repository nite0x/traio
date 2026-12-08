import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, type BrokerOrder } from "../api/client";
import { orderStatusLabel, orderTypeLabels } from "../data/order-entry";

export default function TradeOrders({ connectionId, accountId, canTrade, paused, revision, provider = "IBKR" }: { connectionId: number; accountId: string; canTrade: boolean; paused: boolean; revision: number; provider?: string }) {
  const [confirm, setConfirm] = useState<BrokerOrder>();
  const [canceling, setCanceling] = useState(false);
  const [message, setMessage] = useState("");
  const lock = useRef(false);
  const query = useQuery({ queryKey: ["trade-orders", connectionId, accountId, revision], queryFn: () => api.orders.list({ connectionId, accountId, fresh: true }), enabled: !!connectionId && !!accountId && !paused, retry: false, refetchInterval: paused ? false : 10_000, refetchOnWindowFocus: false });
  const cancel = async () => {
    if (!confirm || lock.current || paused) return;
    lock.current = true; setCanceling(true); setMessage("");
    try {
      await api.orders.cancel(connectionId, accountId, confirm.id);
      setMessage(`订单 ${confirm.id} 的撤单请求已受理，请等待券商确认最终状态。`);
      setConfirm(undefined);
      void query.refetch();
    } catch (error) { setMessage(error instanceof Error ? error.message : "撤单请求失败，请刷新核对状态"); }
    finally { lock.current = false; setCanceling(false); }
  };
  return <section className="trade-orders" aria-label="券商订单">
    <header><div><h2>当前账户订单</h2><p>{provider} 可见订单 · 每 10 秒更新</p></div><button className="button-v2" disabled={paused || query.isFetching || !accountId} onClick={() => void query.refetch()}>刷新状态</button></header>
    {message && <p role="status" className="order-helper">{message}</p>}
    {query.isError && <p role="alert" className="order-error">订单读取失败：{query.error.message}</p>}
    {paused && <p className="impact-note">请先处理待确认订单，完成后继续刷新。</p>}
    {query.isPending && !!accountId && !paused && <p>正在读取订单…</p>}
    <div className="trade-orders-scroll"><table><thead><tr><th>订单 / 标的</th><th>方向 / 类型</th><th>数量 / 已成交</th><th>限价 / 触发价</th><th>状态</th><th>操作</th></tr></thead><tbody>
      {(query.data ?? []).map((order) => <tr key={order.id}>
        <td><strong>{order.symbol || order.instrument_id || "—"}</strong><small>{order.id}</small></td>
        <td>{order.side === "buy" ? "买入" : order.side === "sell" ? "卖出" : order.side || "—"}<small>{orderTypeLabels[order.order_type as keyof typeof orderTypeLabels] ?? order.order_type ?? "—"}</small></td>
        <td>{order.quantity ?? "—"} / {order.filled_quantity ?? 0}</td>
        <td>{order.limit_price ?? "—"} / {order.stop_price ?? "—"}<small>{order.currency}</small></td>
        <td>{orderStatusLabel(order.status)}<small>{order.raw_status}</small></td>
        <td><button className="button-v2" disabled={!canTrade || paused || canceling || order.status !== "open"} onClick={() => { setMessage(""); setConfirm(order); }}>撤单</button></td>
      </tr>)}
    </tbody></table></div>
    {query.isSuccess && !query.data?.length && <p className="order-helper">当前账户暂无可见订单。已结束的历史订单可能不在当前会话中，请在交易记录中查看成交。</p>}
    {confirm && <div className="order-helper" role="alert"><div>撤销 {confirm.symbol || confirm.instrument_id} 的订单 {confirm.id}？已成交部分无法撤销。<div className="preview-actions"><button className="button-v2" disabled={canceling} onClick={() => setConfirm(undefined)}>保留订单</button><button className="button-v2" disabled={canceling || paused} onClick={() => void cancel()}>{canceling ? "正在请求撤单…" : "确认撤单"}</button></div></div></div>}
  </section>;
}
