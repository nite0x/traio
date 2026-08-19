import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  CircleHelp,
  Info,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import { useBrokerAccounts } from "../data/queries";
import { isDemoMode } from "../platform";
import { fmt } from "../utils/fmt";
import { PageHeader } from "../components/design-system";
import "./CreateTradePage.css";

type TradeSide = "buy" | "sell";
type OrderType = "market" | "limit" | "stop";
type QuantityMode = "shares" | "amount";

const INSTRUMENTS = {
  NVDA: { name: "NVIDIA Corp", price: 178.42, change: 4.2, changePercent: 2.41, holding: 120 },
  AAPL: { name: "Apple Inc", price: 226.31, change: 1.94, changePercent: 0.86, holding: 80 },
  MSFT: { name: "Microsoft Corp", price: 520.17, change: -2.48, changePercent: -0.47, holding: 45 },
} as const;

type InstrumentSymbol = keyof typeof INSTRUMENTS;

function marketTime() {
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(new Date()).replace(/\//g, "-");
}

export default function CreateTradePage() {
  const accountsQuery = useBrokerAccounts();
  const [accountId, setAccountId] = useState("ibkr");
  const [symbol, setSymbol] = useState<InstrumentSymbol>("NVDA");
  const [symbolInput, setSymbolInput] = useState("NVDA");
  const [side, setSide] = useState<TradeSide>("buy");
  const [orderType, setOrderType] = useState<OrderType>("limit");
  const [quantityMode, setQuantityMode] = useState<QuantityMode>("shares");
  const [quantity, setQuantity] = useState("20");
  const [limitPrice, setLimitPrice] = useState("177.80");
  const [timeInForce, setTimeInForce] = useState("day");
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [extendedHours, setExtendedHours] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [now, setNow] = useState(marketTime);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(marketTime()), 1_000);
    return () => window.clearInterval(timer);
  }, []);

  const accountOptions = useMemo(() => {
    const connected = (accountsQuery.data ?? []).filter((account) => account.status === "connected");
    if (!isDemoMode && connected.length) {
      return connected.map((account) => ({
        id: account.id,
        label: `${account.accountName}${account.maskedAccountId ? ` · ${account.maskedAccountId}` : ""}`,
        availableCash: account.availableCash ?? 84_020,
        currency: account.supportedCurrencies[0] ?? "USD",
      }));
    }
    return [
      { id: "ibkr", label: "IBKR Pro · •••• 7421", availableCash: 84_020, currency: "USD" },
      { id: "schwab", label: "Schwab One · •••• 0836", availableCash: 36_480, currency: "USD" },
      { id: "alpaca", label: "Alpaca Trading · •••• 2194", availableCash: 18_960, currency: "USD" },
    ];
  }, [accountsQuery.data]);

  useEffect(() => {
    if (!accountOptions.some((account) => account.id === accountId)) setAccountId(accountOptions[0].id);
  }, [accountId, accountOptions]);

  const instrument = INSTRUMENTS[symbol];
  const account = accountOptions.find((option) => option.id === accountId) ?? accountOptions[0];
  const inputValue = Math.max(0, Number(quantity) || 0);
  const executionPrice = orderType === "market" ? instrument.price : Math.max(0, Number(limitPrice) || 0);
  const shares = quantityMode === "shares" ? inputValue : executionPrice ? inputValue / executionPrice : 0;
  const estimatedAmount = shares * executionPrice;
  const estimatedFee = estimatedAmount > 0 ? 1 : 0;
  const estimatedTotal = side === "buy" ? estimatedAmount + estimatedFee : Math.max(0, estimatedAmount - estimatedFee);
  const remainingBuyingPower = side === "buy"
    ? account.availableCash - estimatedTotal
    : account.availableCash + estimatedTotal;

  const validationMessage = useMemo(() => {
    if (shares <= 0) return "请输入有效的交易数量";
    if (executionPrice <= 0) return "请输入有效的订单价格";
    if (side === "buy" && estimatedTotal > account.availableCash) return "可用现金不足，请调整订单数量";
    if (side === "sell" && shares > instrument.holding) return `可卖数量不足，当前持有 ${instrument.holding} 股`;
    return "";
  }, [account.availableCash, estimatedTotal, executionPrice, instrument.holding, shares, side]);

  const chooseSymbol = (value: string) => {
    const next = value.trim().toUpperCase();
    setSymbolInput(next);
    if (next in INSTRUMENTS) {
      setSymbol(next as InstrumentSymbol);
      const nextPrice = INSTRUMENTS[next as InstrumentSymbol].price;
      setLimitPrice((nextPrice * 0.9965).toFixed(2));
      setSubmitted(false);
    }
  };

  const clearOrder = () => {
    setSide("buy");
    setOrderType("limit");
    setQuantityMode("shares");
    setQuantity("20");
    setLimitPrice((instrument.price * 0.9965).toFixed(2));
    setTimeInForce("day");
    setExtendedHours(false);
    setSubmitted(false);
  };

  const quantityCopy = quantityMode === "shares"
    ? `${fmt.number(shares, shares % 1 ? 4 : 0)} 股`
    : `${fmt.currency(inputValue)} · 约 ${fmt.number(shares, 4)} 股`;

  return (
    <div className="page v2-page create-trade-page">
      <PageHeader
        title="创建交易"
        subtitle="下单到已连接的券商账户"
        showSync={false}
        actions={<span className="market-clock">{now} · 美东时间</span>}
      />

      {submitted && (
        <div className="trade-success" role="status">
          <CheckCircle2 size={18} />
          <span><b>演示订单已创建</b><small>订单尚未发送到券商，你可以继续调整或创建另一笔交易。</small></span>
          <button onClick={() => setSubmitted(false)} aria-label="关闭提示"><X size={15} /></button>
        </div>
      )}

      <section className="instrument-search" aria-label="交易标的">
        <Search size={25} />
        <div className="instrument-search__identity">
          <label htmlFor="trade-symbol">交易标的</label>
          <input
            id="trade-symbol"
            list="trade-symbol-options"
            value={symbolInput}
            onChange={(event) => chooseSymbol(event.target.value)}
            onBlur={() => setSymbolInput(symbol)}
            aria-label="搜索股票代码"
          />
          <datalist id="trade-symbol-options">
            {Object.entries(INSTRUMENTS).map(([ticker, item]) => <option value={ticker} key={ticker}>{item.name}</option>)}
          </datalist>
          <span>{instrument.name}</span>
          <em>纳斯达克</em>
        </div>
        <div className="instrument-search__quote tabular">
          <strong>{fmt.currency(instrument.price)}</strong>
          <span className={instrument.change >= 0 ? "positive" : "negative"}>
            {fmt.currency(instrument.change, "USD", { signed: true })} · {fmt.percentage(instrument.changePercent, true)}
          </span>
        </div>
        <div className="market-status"><i />纳斯达克 · 交易中</div>
      </section>

      <section className="trade-workspace">
        <div className="trade-column trade-account-column">
          <h2><span>1.</span> 账户</h2>
          <label className="trade-select-label" htmlFor="trade-account">券商账户</label>
          <div className="trade-select">
            <select id="trade-account" value={accountId} onChange={(event) => { setAccountId(event.target.value); setSubmitted(false); }}>
              {accountOptions.map((option) => <option value={option.id} key={option.id}>{option.label}</option>)}
            </select>
            <ChevronDown size={16} />
          </div>
          <dl className="account-facts">
            <div><dt>可用现金</dt><dd className="tabular">{fmt.currency(account.availableCash)}</dd></div>
            <div><dt>今日可用保证金</dt><dd className="tabular">$120,380.00</dd></div>
            <div><dt>账户货币</dt><dd>{account.currency} 美元</dd></div>
          </dl>
        </div>

        <form className="trade-column trade-order-column" onSubmit={(event) => { event.preventDefault(); if (!validationMessage) setPreviewOpen(true); }}>
          <h2><span>2.</span> 订单设置</h2>

          <div className="trade-segment trade-side-control" aria-label="买卖方向">
            <button type="button" className={side === "buy" ? "is-active is-buy" : ""} onClick={() => { setSide("buy"); setSubmitted(false); }}>买入</button>
            <button type="button" className={side === "sell" ? "is-active is-sell" : ""} onClick={() => { setSide("sell"); setSubmitted(false); }}>卖出</button>
          </div>

          <div className="trade-segment trade-type-control" aria-label="订单类型">
            {([
              ["market", "市价"],
              ["limit", "限价"],
              ["stop", "止损"],
            ] as const).map(([value, label]) => (
              <button type="button" key={value} className={orderType === value ? "is-active" : ""} onClick={() => { setOrderType(value); setSubmitted(false); }}>{label}</button>
            ))}
          </div>

          <div className="order-helper"><Info size={16} />{orderType === "market" ? "市价单会按当前市场可得价格尽快成交，实际成交价可能不同。" : orderType === "limit" ? "限价单以指定或更优的价格成交，仅在市场价格达到条件时执行。" : "止损单在触发价格到达后转为市价单，实际成交价可能不同。"}</div>

          <div className="trade-form-row">
            <label htmlFor="trade-quantity">{quantityMode === "shares" ? "数量" : "下单金额"}</label>
            <div className="quantity-field-row">
              <div className="trade-number-field">
                <input id="trade-quantity" type="number" min="0" step={quantityMode === "shares" ? "1" : "0.01"} value={quantity} onChange={(event) => { setQuantity(event.target.value); setSubmitted(false); }} />
                <span>{quantityMode === "shares" ? "股" : "USD"}</span>
              </div>
              <div className="unit-toggle" aria-label="数量单位">
                <button type="button" className={quantityMode === "shares" ? "is-active" : ""} onClick={() => { setQuantityMode("shares"); setQuantity(Math.max(1, Math.round(shares)).toString()); }}>股</button>
                <button type="button" className={quantityMode === "amount" ? "is-active" : ""} onClick={() => { setQuantityMode("amount"); setQuantity(estimatedAmount.toFixed(2)); }}>金额</button>
              </div>
            </div>
          </div>

          <div className="trade-form-row">
            <label htmlFor="trade-price">{orderType === "stop" ? "触发价格（USD）" : "限价（USD）"}</label>
            <div className={`trade-number-field${orderType === "market" ? " is-disabled" : ""}`}>
              <span>$</span>
              <input id="trade-price" type="number" min="0" step="0.01" disabled={orderType === "market"} value={orderType === "market" ? instrument.price.toFixed(2) : limitPrice} onChange={(event) => { setLimitPrice(event.target.value); setSubmitted(false); }} />
              {orderType === "market" && <small>参考价</small>}
            </div>
          </div>

          <div className="trade-form-row">
            <label htmlFor="time-in-force">时间有效期</label>
            <div className="trade-select">
              <select id="time-in-force" value={timeInForce} onChange={(event) => setTimeInForce(event.target.value)}>
                <option value="day">当日有效</option>
                <option value="gtc">撤销前有效</option>
                <option value="ioc">立即成交或取消</option>
              </select>
              <ChevronDown size={16} />
            </div>
          </div>

          <div className="advanced-order-options">
            <button type="button" onClick={() => setAdvancedOpen((open) => !open)} aria-expanded={advancedOpen}>高级选项 <ChevronDown size={14} className={advancedOpen ? "is-open" : ""} /></button>
            {advancedOpen && <label><input type="checkbox" checked={extendedHours} onChange={(event) => setExtendedHours(event.target.checked)} />允许盘前盘后成交</label>}
          </div>
        </form>

        <aside className="trade-column trade-impact-column">
          <h2><span>3.</span> 订单影响</h2>
          <dl className="impact-list">
            <div><dt>数量</dt><dd className="tabular">{quantityCopy}</dd></div>
            <div><dt>{orderType === "market" ? "参考价" : orderType === "stop" ? "触发价" : "限价"}</dt><dd className="tabular">{fmt.currency(executionPrice)}</dd></div>
            <div className="impact-divider"><dt>估算金额</dt><dd className="tabular">{fmt.currency(estimatedAmount)}</dd></div>
            <div><dt>预计费用 <CircleHelp size={14} /></dt><dd className="tabular">{fmt.currency(estimatedFee)}</dd></div>
            <div className="impact-total"><dt>预计总额</dt><dd className="tabular">{fmt.currency(estimatedTotal)}</dd></div>
            <div className="impact-balance"><dt>下单后剩余购买力</dt><dd className={`tabular${remainingBuyingPower < 0 ? " negative" : ""}`}>{fmt.currency(remainingBuyingPower)}</dd></div>
          </dl>
          <p className="impact-note">估算值基于当前市场数据，实际成交可能不同。</p>
          {validationMessage && <p className="order-error" role="alert">{validationMessage}</p>}
          <button type="submit" className={`preview-order-button preview-order-button--${side}`} disabled={Boolean(validationMessage)} onClick={() => { if (!validationMessage) setPreviewOpen(true); }}>
            预览{side === "buy" ? "买入" : "卖出"}订单
          </button>
          <button type="button" className="clear-order-button" onClick={clearOrder}>清空</button>
        </aside>
      </section>

      <footer className="trade-page-footer">
        <ShieldCheck size={15} />市场有风险，投资需谨慎。订单提交后将发送至所选券商执行，最终受券商规则与市场情况影响。
      </footer>

      {previewOpen && (
        <div className="order-preview-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setPreviewOpen(false); }}>
          <section className="order-preview-dialog" role="dialog" aria-modal="true" aria-labelledby="preview-title">
            <button className="dialog-close" onClick={() => setPreviewOpen(false)} aria-label="关闭订单预览"><X size={18} /></button>
            <div className="preview-dialog-heading"><span><ShieldCheck size={20} /></span><div><h2 id="preview-title">检查订单</h2><p>订单尚未提交，请确认以下信息。</p></div></div>
            <div className="preview-order-hero"><span>{side === "buy" ? "买入" : "卖出"}</span><strong>{symbol}</strong><small>{instrument.name}</small></div>
            <dl className="preview-order-details">
              <div><dt>券商账户</dt><dd>{account.label}</dd></div>
              <div><dt>订单类型</dt><dd>{orderType === "market" ? "市价单" : orderType === "limit" ? "限价单" : "止损单"}</dd></div>
              <div><dt>数量</dt><dd>{quantityCopy}</dd></div>
              <div><dt>有效期</dt><dd>{timeInForce === "day" ? "当日有效" : timeInForce === "gtc" ? "撤销前有效" : "立即成交或取消"}</dd></div>
              <div className="preview-total"><dt>{side === "buy" ? "预计支出" : "预计收入"}</dt><dd>{fmt.currency(estimatedTotal)}</dd></div>
            </dl>
            <div className="preview-demo-note"><Info size={15} />当前为前端演示，不会向券商发送真实订单。</div>
            <div className="preview-actions"><button className="button-v2" onClick={() => setPreviewOpen(false)}>返回修改</button><button className="button-v2 button-v2--primary" onClick={() => { setPreviewOpen(false); setSubmitted(true); }}>确认演示订单</button></div>
          </section>
        </div>
      )}
    </div>
  );
}
