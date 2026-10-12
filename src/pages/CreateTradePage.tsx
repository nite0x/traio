import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Info, Search, ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";
import { APIError, api, type BrokerOrder } from "../api/client";
import type { OrderPreview, OrderRequest, TradingInstrument } from "../api/trading";
import { useAuth } from "../auth/AuthContext";
import { isDemoMode } from "../platform";
import { PageHeader } from "../components/design-system";
import { emptyOrderDraft, isTradingConnection, makeOrderRequest, orderStatusLabel, orderTypeLabels, orderValidation, type OrderDraft } from "../data/order-entry";
import TradeOrders from "./TradeOrders";
import TradeQuote from "./TradeQuote";
import OrderProblemCard from "./OrderProblemCard";
import { orderProblem, type OrderProblem } from "../data/trade-feedback";
import "./v2-pages.css";
import "./CreateTradePage.css";

type Review = { request: OrderRequest; preview: OrderPreview; instrument: TradingInstrument; accountName: string; isPaper?: boolean; provider: string };
const recoveryKey = "traio.order-recovery.v1";
type Recovery = { connectionId: number; accountId: string; clientOrderId: string };
function loadRecovery(): Recovery | undefined {
  try {
    const value = JSON.parse(sessionStorage.getItem(recoveryKey) || "null") as Recovery | null;
    if (value && Number.isInteger(value.connectionId) && value.connectionId > 0 && typeof value.accountId === "string" && typeof value.clientOrderId === "string") return value;
  } catch { /* Storage may be disabled. */ }
  return undefined;
}
function saveRecovery(value?: Recovery) {
  try { if (value) sessionStorage.setItem(recoveryKey, JSON.stringify(value)); else sessionStorage.removeItem(recoveryKey); } catch { /* In-memory duplicate protection still applies. */ }
}
const emptyImpact = { current: "", change: "", after: "" };
const emptyPreview: OrderPreview = { amount: "", commission: "", total: "", equity: emptyImpact, initial_margin: emptyImpact, maintenance_margin: emptyImpact, position: emptyImpact, warnings: [] };
const errorText = (error: unknown) => error instanceof Error ? error.message : "请求失败，请稍后重试";

export default function CreateTradePage() {
  const { can } = useAuth();
  const canTrade = can("trade.execute") && !isDemoMode;
  const [recovery] = useState(loadRecovery);
  const [selectedConnection, setConnection] = useState(recovery?.connectionId ?? 0);
  const [selectedAccount, setAccount] = useState(recovery?.accountId ?? "");
  const [search, setSearch] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [conid, setConid] = useState(0);
  const [draft, setDraft] = useState<OrderDraft>(emptyOrderDraft);
  const [review, setReview] = useState<Review>();
  const [result, setResult] = useState<BrokerOrder>();
  const [busy, setBusy] = useState(!!recovery);
  const [attempted, setAttempted] = useState(!!recovery);
  const [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState("");
  const [errorCode, setErrorCode] = useState<string>();
  const [revision, setRevision] = useState(0);
  const [dialogOpen, setDialogOpen] = useState(false);
  const lock = useRef(false);
  useEffect(() => {
    if (!recovery) return;
    let active = true;
    lock.current = true;
    api.orders.attempt(recovery.connectionId, recovery.accountId, recovery.clientOrderId).then((state) => {
      if (!active) return;
      setResult(state.order?.id || state.order?.confirmation ? state.order : undefined);
      setError(state.error || "");
      setErrorCode(state.code);
      setUncertain(!!state.error && state.code !== "order_rejected");
      if (state.order.confirmation) {
        const request = { ...state.request, connection_id: recovery.connectionId };
        setReview({ request, preview: emptyPreview, instrument: { conid: Number(request.instrument_id), symbol: request.symbol, name: request.symbol, sec_type: "STK", exchange: "", currency: request.currency }, accountName: request.account_id, provider: "券商" });
        setDialogOpen(true);
      } else if (!state.error) saveRecovery();
    }).catch((err) => { if (active) { setUncertain(true); setError(errorText(err)); setErrorCode(orderProblem(err, "submit").code); } }).finally(() => { if (active) { lock.current = false; setBusy(false); } });
    return () => { active = false; };
  }, [recovery]);
  const pending = !!result?.confirmation;
  const pauseReads = busy || pending;
  const connections = useQuery({ queryKey: ["trading-connections"], queryFn: () => api.brokers.connections(), enabled: !isDemoMode, retry: false, refetchOnWindowFocus: false });
  const options = (connections.data ?? []).filter(isTradingConnection);
  const connectionId = options.some((c) => c.id === selectedConnection) ? selectedConnection : options[0]?.id ?? 0;
  const provider = options.find((c) => c.id === connectionId)?.provider_code.toUpperCase() ?? "券商";
  const accounts = useQuery({ queryKey: ["trading-accounts", connectionId], queryFn: () => api.trading.accounts(connectionId), enabled: !!connectionId && !pauseReads, retry: false, refetchOnWindowFocus: false });
  const account = accounts.data?.find((a) => a.id === selectedAccount) ?? accounts.data?.[0];
  const searchQuery = useQuery({ queryKey: ["trading-search", connectionId, searchTerm], queryFn: () => api.trading.search(connectionId, searchTerm), enabled: !!connectionId && !!searchTerm && !pauseReads, retry: false, refetchOnWindowFocus: false });
  const instrumentQuery = useQuery({ queryKey: ["trading-instrument", connectionId, conid], queryFn: () => api.trading.instrument(connectionId, conid), enabled: !!connectionId && !!conid && !pauseReads, retry: false, refetchOnWindowFocus: false });
  const instrument = conid ? instrumentQuery.data : undefined;
  const validation = orderValidation(draft, account, instrument);
  const formLocked = busy || attempted || dialogOpen;
  const problem: OrderProblem | undefined = error ? { message: error, code: errorCode, phase: attempted ? "submit" : "preview", provider } : undefined;
  const canEditProblem = !!problem && !uncertain && (!attempted || ["order_rejected", "invalid_order"].includes(errorCode ?? ""));
  const editProblem = () => {
    if (!canEditProblem) return;
    saveRecovery(); setDialogOpen(false); setAttempted(false); setResult(undefined); setReview(undefined); setError(""); setErrorCode(undefined);
    requestAnimationFrame(() => document.getElementById("trade-quantity")?.focus());
  };
  const edit = (patch: Partial<OrderDraft>) => { setDraft((old) => ({ ...old, ...patch })); setReview(undefined); setError(""); };
  const reset = () => { saveRecovery(); setDialogOpen(false); setDraft(emptyOrderDraft); setResult(undefined); setReview(undefined); setAttempted(false); setUncertain(false); setError(""); };
  const preview = async () => {
    if (lock.current || !canTrade || validation || !account || !instrument || attempted) return;
    lock.current = true; setBusy(true); setError(""); setResult(undefined);
    try {
      const request = makeOrderRequest(connectionId, account, instrument, draft, crypto.randomUUID());
      const data = await api.orders.preview(request);
      setReview({ request, preview: data, instrument, accountName: account.name, isPaper: account.is_paper, provider });
      setDialogOpen(true);
    } catch (err) { setError(errorText(err)); setErrorCode(orderProblem(err, "preview").code); }
    finally { lock.current = false; setBusy(false); }
  };
  const submit = async (confirmed?: boolean) => {
    if (!review || lock.current || !canTrade || (attempted && !pending)) return;
    lock.current = true; setBusy(true); setError(""); setAttempted(true);
    saveRecovery({ connectionId: review.request.connection_id, accountId: review.request.account_id, clientOrderId: review.request.client_order_id });
    try {
      const order = pending && result?.confirmation
        ? await api.orders.reply(review.request.connection_id, review.request.account_id, result.confirmation.reply_id, confirmed === true)
        : await api.orders.place(review.request);
      setResult(order); setUncertain(false);
      if (!order.confirmation) { saveRecovery(); setDialogOpen(false); setRevision((r) => r + 1); }
    } catch (err) {
      setError(errorText(err));
      setErrorCode(orderProblem(err, "submit").code);
      const unknown = !(err instanceof APIError) || !["invalid_order", "order_rejected", "duplicate_order"].includes(err.code ?? "");
      setUncertain(unknown);
      if (!unknown) saveRecovery();
      // A failed mutation is never retried automatically; inspect broker state first.
      if (pending) setResult(undefined);
      setRevision((r) => r + 1);
    } finally { lock.current = false; setBusy(false); }
  };

  return <div className="page v2-page create-trade-page">
    <PageHeader title="下单交易" subtitle="通过 IBKR、嘉信或 Alpaca 买卖股票与 ETF，管理当前订单" showSync={false} actions={<Link className="button-v2" to="/transactions">查看交易记录</Link>} />
    {isDemoMode && <p className="order-helper">演示模式不提供券商下单，请连接实际服务后使用。</p>}
    {!canTrade && !isDemoMode && <p className="order-helper">当前用户没有交易权限，可查看订单。</p>}
    {connections.isError && <p className="order-error" role="alert">连接读取失败：{connections.error.message}</p>}
    {connections.isSuccess && !options.length && !isDemoMode && <p className="order-helper">尚无可用的交易连接。<Link to="/brokers">前往券商连接</Link>；IBKR Flex 报表连接仅用于同步。</p>}
    {result && !pending && <div className="trade-success" role="status"><ShieldCheck size={18} /><span><b>{orderStatusLabel(result.status)}</b><small>{result.id ? `${provider} 订单号 ${result.id} · ${result.raw_status || "等待券商更新"}` : "订单没有发送到市场"}</small></span></div>}
    {problem && !dialogOpen && <OrderProblemCard problem={problem} uncertain={uncertain} onEdit={canEditProblem ? editProblem : undefined} />}
    {attempted && !pending && !busy && (!error || uncertain) && <div className="order-helper"><div>{uncertain ? `提交结果尚不确定。请先刷新下方订单，并在 ${provider} 核对订单是否存在，避免重复交易。` : "可在下方跟踪券商订单状态。"}<button className="button-v2" onClick={reset}>{uncertain ? `已在 ${provider} 核对，创建另一笔订单` : "创建另一笔订单"}</button></div></div>}

    <fieldset className="trade-entry-fields" disabled={formLocked}>
      <section className="trade-workspace">
        <div className="trade-column trade-account-column">
          <h2><span>1.</span> 账户</h2>
          <div className="trade-form-row"><label htmlFor="trade-connection">券商连接</label><div className="trade-select"><select id="trade-connection" value={connectionId} onChange={(e) => { setConnection(Number(e.target.value)); setAccount(""); setConid(0); setSearch(""); setSearchTerm(""); reset(); }}>
            {!options.length && <option value={0}>暂无交易连接</option>}{options.map((c) => <option key={c.id} value={c.id}>{c.provider_code} · {c.name}</option>)}
          </select></div></div>
          <div className="trade-form-row"><label htmlFor="trade-account">券商账户</label><div className="trade-select"><select id="trade-account" value={account?.id ?? ""} onChange={(e) => { setAccount(e.target.value); setReview(undefined); }}>
            {!accounts.data?.length && <option value="">{accounts.isFetching ? "正在读取交易账户…" : "暂无可交易账户"}</option>}{accounts.data?.map((a) => <option key={a.id} value={a.id}>{a.name} · {a.id}</option>)}
          </select></div></div>
          {accounts.isError && <p className="order-error" role="alert">{accounts.error.message}</p>}
          <button type="button" className="button-v2" disabled={accounts.isFetching || !connectionId} onClick={() => void accounts.refetch()}>刷新账户</button>
          <dl className="account-facts">
            <div><dt>交易环境</dt><dd>{account?.is_paper === true ? "模拟交易 · Paper" : account?.is_paper === false ? "实盘交易 · Live" : "请在券商确认账户环境"}</dd></div>
            <div><dt>股票数量</dt><dd>{account?.supports_fractions ? "支持碎股，具体以合约规则为准" : "整数股"}</dd></div>
            <div><dt>费用与资金影响</dt><dd>{provider === "ALPACA" ? "Alpaca 不提供下单前券商估算" : "以预览返回结果为准"}</dd></div>
          </dl>
        </div>
        <div className="trade-column trade-order-column">
          <h2><span>2.</span> 订单设置</h2>
          <form className="trade-contract-search" onSubmit={(e) => { e.preventDefault(); setSearchTerm(search.trim()); setConid(0); }}>
            <label htmlFor="trade-symbol">股票 / ETF 代码</label><div><input id="trade-symbol" value={search} placeholder="例如 AAPL" onChange={(e) => { setSearch(e.target.value); setConid(0); setSearchTerm(""); }} /><button className="button-v2" disabled={!connectionId || !search.trim()}><Search size={16} />搜索</button></div>
          </form>
          {searchQuery.isFetching && <p>正在搜索券商标的…</p>}
          {searchQuery.isError && <p role="alert" className="order-error">{searchQuery.error.message}</p>}
          {!!searchTerm && searchQuery.isSuccess && !searchQuery.data.length && <p className="order-helper">未找到股票或 ETF，请使用完整代码重新搜索。</p>}
          {!!searchTerm && !instrument && <div className="trade-contract-results">{searchQuery.data?.map((item) => <button type="button" key={item.conid} onClick={() => { if (conid === item.conid) void instrumentQuery.refetch(); else setConid(item.conid); }}><b>{item.symbol}</b> {item.name}<small>{item.exchange || "交易所待确认"}{provider === "IBKR" ? ` · Conid ${item.conid}` : ""}</small></button>)}</div>}
          {instrumentQuery.isFetching && !!conid && <p>正在确认合约…</p>}
          {instrumentQuery.isError && !!conid && <p role="alert" className="order-error">{instrumentQuery.error.message}</p>}
          {instrument && <div className="trade-selected-contract"><strong>{instrument.symbol}</strong><span>{instrument.name}</span><small>{instrument.exchange} · {instrument.currency}{provider === "IBKR" ? ` · Conid ${instrument.conid}` : ""}</small></div>}
          {instrument && <TradeQuote connectionId={connectionId} instrument={instrument} paused={pauseReads} provider={provider} />}
          <div className="trade-segment trade-side-control" aria-label="买卖方向">{(["buy", "sell"] as const).map((side) => <button type="button" key={side} aria-pressed={draft.side === side} className={draft.side === side ? `is-active is-${side}` : ""} onClick={() => edit({ side })}>{side === "buy" ? "买入" : "卖出"}</button>)}</div>
          <div className="trade-form-row"><label htmlFor="trade-type">订单类型</label><div className="trade-select"><select id="trade-type" value={draft.orderType} onChange={(e) => edit({ orderType: e.target.value as OrderDraft["orderType"], timeInForce: "day", extendedHours: false })}>{Object.entries(orderTypeLabels).map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></div></div>
          <div className="order-helper"><Info size={16} />{draft.orderType === "market" ? "市价单按市场可得价格执行，成交价可能变化。" : draft.orderType === "limit" ? "限价单以指定或更优价格执行。" : "止损单达到触发价后激活，触发价不代表成交价。"}</div>
          <div className="trade-form-row"><label htmlFor="trade-quantity">数量（股）</label><div className="trade-number-field"><input id="trade-quantity" type="number" min="0" step={account?.supports_fractions ? "any" : "1"} value={draft.quantity} onChange={(e) => edit({ quantity: e.target.value })} /></div></div>
          {["limit", "stop_limit"].includes(draft.orderType) && <div className="trade-form-row"><label htmlFor="trade-price">限价（{instrument?.currency || "合约币种"}）</label><div className="trade-number-field"><input id="trade-price" type="number" min="0" step="any" value={draft.limitPrice} onChange={(e) => edit({ limitPrice: e.target.value })} /></div></div>}
          {["stop", "stop_limit"].includes(draft.orderType) && <div className="trade-form-row"><label htmlFor="trade-stop-price">触发价（{instrument?.currency || "合约币种"}）</label><div className="trade-number-field"><input id="trade-stop-price" type="number" min="0" step="any" value={draft.stopPrice} onChange={(e) => edit({ stopPrice: e.target.value })} /></div></div>}
          <div className="trade-form-row"><label htmlFor="time-in-force">有效期</label><div className="trade-select"><select id="time-in-force" value={draft.timeInForce} onChange={(e) => edit({ timeInForce: e.target.value as OrderDraft["timeInForce"] })}><option value="day">当日有效 · DAY</option><option value="gtc">撤销前有效 · GTC</option>{draft.orderType === "limit" && <option value="ioc">立即成交或取消 · IOC</option>}</select></div></div>
          {draft.orderType === "limit" && provider !== "SCHWAB" && <label className="trade-extended"><input type="checkbox" checked={draft.extendedHours} onChange={(e) => edit({ extendedHours: e.target.checked })} />允许盘前盘后成交（以合约规则为准）</label>}
        </div>
        <aside className="trade-column trade-impact-column">
          <h2><span>3.</span> 订单影响</h2>
          <dl className="impact-list"><div><dt>合约币种</dt><dd>{instrument?.currency || "—"}</dd></div><div><dt>数量</dt><dd>{draft.quantity || "—"} 股</dd></div><div><dt>费用、保证金与持仓变化</dt><dd>等待预览；缺失时不会推测</dd></div></dl>
          <p className="impact-note">预览将读取券商估算，不会提交订单。请在下一步核对账户、价格和风险提示。</p>
          {validation && <p className="order-error">{validation}</p>}
          <button type="button" className={`preview-order-button preview-order-button--${draft.side}`} disabled={!canTrade || !!validation || formLocked} onClick={() => void preview()}>{busy ? "正在预览订单…" : `预览${draft.side === "buy" ? "买入" : "卖出"}订单`}</button>
          <button type="button" className="clear-order-button" onClick={reset}>清空订单</button>
        </aside>
      </section>
    </fieldset>
    {!!connectionId && !!account && <TradeOrders key={`${connectionId}:${account.id}`} connectionId={connectionId} accountId={account.id} canTrade={canTrade} paused={pauseReads} revision={revision} provider={provider} />}
    <footer className="trade-page-footer"><ShieldCheck size={15} />订单由所选券商账户执行。预览可能缺少费用估算，订单最终状态以券商为准。</footer>
    {dialogOpen && review && <OrderReview review={review} result={result} busy={busy} attempted={attempted} problem={problem} uncertain={uncertain} onEdit={canEditProblem ? editProblem : undefined} onClose={() => setDialogOpen(false)} onSubmit={(confirmed) => void submit(confirmed)} />}
  </div>;
}

function OrderReview({ review, result, busy, attempted, problem, uncertain, onEdit, onClose, onSubmit }: { review: Review; result?: BrokerOrder; busy: boolean; attempted: boolean; problem?: OrderProblem; uncertain: boolean; onEdit?: () => void; onClose(): void; onSubmit(confirmed?: boolean): void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [acknowledgedKey, setAcknowledgedKey] = useState("");
  const confirmation = result?.confirmation;
  const request = review.request;
  const decisionKey = confirmation?.reply_id ?? request.client_order_id;
  const acknowledged = acknowledgedKey === decisionKey;
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} className="order-preview-dialog trade-native-dialog" aria-labelledby="preview-title" onCancel={(e) => { e.preventDefault(); if (!busy && !confirmation) onClose(); }}>
    <div className="preview-dialog-heading"><ShieldCheck size={22} /><div><h2 id="preview-title">{confirmation ? `${review.provider} 风险确认` : "检查订单"}</h2><p>{review.isPaper === true ? "模拟交易 · Paper" : review.isPaper === false ? "实盘交易 · Live" : "请确认券商账户环境"}</p></div></div>
    <div className="preview-order-hero"><span>{request.side === "buy" ? "买入" : "卖出"}</span><strong>{request.symbol}</strong><small>{review.instrument.name}</small></div>
    <dl className="preview-order-details">
      <div><dt>券商账户</dt><dd>{review.accountName} · {request.account_id}</dd></div>
      <div><dt>合约</dt><dd>{review.instrument.exchange} · {request.currency}{review.provider === "IBKR" ? ` · Conid ${request.instrument_id}` : ""}</dd></div>
      <div><dt>类型 / 数量</dt><dd>{orderTypeLabels[request.order_type]} · {request.quantity} 股</dd></div>
      {request.limit_price !== undefined && <div><dt>限价</dt><dd>{request.limit_price} {request.currency}</dd></div>}
      {request.stop_price !== undefined && <div><dt>触发价</dt><dd>{request.stop_price} {request.currency}</dd></div>}
      <div><dt>有效期 / 盘前盘后</dt><dd>{request.time_in_force.toUpperCase()} · {request.extended_hours ? "允许" : "不允许"}</dd></div>
      <div><dt>参考金额</dt><dd>{review.preview.amount || "未提供"}</dd></div><div><dt>费用估算</dt><dd>{review.preview.commission || "未提供"}</dd></div><div className="preview-total"><dt>参考总额</dt><dd>{review.preview.total || "未提供"}</dd></div>
      <div><dt>初始保证金变化</dt><dd>{review.preview.initial_margin.change || "未提供"}</dd></div><div><dt>维持保证金变化</dt><dd>{review.preview.maintenance_margin.change || "未提供"}</dd></div><div><dt>预计持仓</dt><dd>{review.preview.position.current || "—"} → {review.preview.position.after || "—"}</dd></div>
    </dl>
    {(confirmation?.messages ?? review.preview.warnings).map((message,index) => <p key={index} className="order-helper trade-warning">{message}</p>)}
    {problem && <OrderProblemCard problem={problem} uncertain={uncertain} onEdit={onEdit} />}
      {(!attempted || confirmation) && <label className="trade-acknowledge"><input type="checkbox" checked={acknowledged} onChange={(e) => setAcknowledgedKey(e.target.checked ? decisionKey : "")} disabled={busy} />{confirmation ? `我已阅读以上 ${review.provider} 提示，同意继续提交此订单` : "我已核对账户、合约、买卖方向、数量与价格"}</label>}
    <div className="preview-actions">
      <button className="button-v2" disabled={busy} onClick={() => confirmation ? onSubmit(false) : onClose()}>{confirmation ? "拒绝并放弃订单" : attempted ? uncertain ? "关闭并核对订单" : "关闭" : "返回修改"}</button>
      {(!attempted || confirmation) && <button className="button-v2 button-v2--primary" disabled={busy || !acknowledged} onClick={() => onSubmit(true)}>{busy ? "正在处理…" : confirmation ? "同意提示并继续" : `确认发送至 ${review.provider}`}</button>}
    </div>
  </dialog>;
}
