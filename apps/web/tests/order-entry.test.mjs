import assert from "node:assert/strict";
import test from "node:test";
import { emptyOrderDraft, isIBKRTradingConnection, isTradingConnection, makeOrderRequest, orderValidation, orderStatusLabel } from "../src/data/order-entry.ts";

test("both Manager-imported interactive IBKR Gateways remain available for trading", () => {
  const primary = { id: 15, provider_code: "IBKR", enabled: true, auth_type: "interactive", status: "connected", config: { gateway_id: "primary" } };
  const second = { ...primary, id: 46, config: { gateway_id: "second" } };
  const flex = { ...primary, id: 23, auth_type: "api_key", config: { connection_type: "flex" } };
  const connections = [flex, primary, second, { ...primary, id: 47, enabled: false }, { ...primary, id: 48, provider_code: "ALPACA" }];
  assert.deepEqual(connections.filter(isIBKRTradingConnection).map((c) => c.id), [15, 46]);
  assert.equal(isIBKRTradingConnection({ ...flex, config: { connection_type: " flex " } }), false);
  assert.equal(isIBKRTradingConnection({ ...primary, status: "disconnected" }), true);
});
test("Schwab and Alpaca connections appear alongside interactive IBKR connections", () => {
  const connections = [
    { id: 1, provider_code: "IBKR", enabled: true, config: { connection_type: "flex" } },
    { id: 2, provider_code: "IBKR", enabled: true, config: {} },
    { id: 3, provider_code: "SCHWAB", enabled: true, config: {} },
    { id: 4, provider_code: "ALPACA", enabled: true, config: {} },
    { id: 5, provider_code: "ALPACA", enabled: false, config: {} },
  ];
  assert.deepEqual(connections.filter(isTradingConnection).map((connection) => connection.id), [2, 3, 4]);
});
const account = { id: "DU1", supports_fractions: false };
const instrument = { conid: 265598, symbol: "AAPL", currency: "USD", sec_type: "STK" };
const draft = { ...emptyOrderDraft, quantity: "2", limitPrice: "150" };
test("no missing account, unresolved contract, fractional restriction or invalid numbers can submit", () => {
  for (const [d,a,i] of [[draft,undefined,instrument],[draft,account,undefined],[{...draft,quantity:"NaN"},account,instrument],[{...draft,quantity:"-1"},account,instrument],[{...draft,quantity:"0.5"},account,instrument],[{...draft,limitPrice:"Infinity"},account,instrument],[draft,account,{...instrument,currency:""}],[draft,account,{...instrument,sec_type:"OPT"}]]) assert.ok(orderValidation(d,a,i));
});
test("stop and stop-limit map trigger and limit separately and never reuse a stale price", () => {
  const stop = makeOrderRequest(7,account,instrument,{...draft,orderType:"stop",stopPrice:"140"},"reference");
  assert.equal(stop.stop_price,140); assert.equal(stop.limit_price,undefined);
  const stopLimit = makeOrderRequest(7,account,instrument,{...draft,orderType:"stop_limit",stopPrice:"140"},"reference");
  assert.equal(stopLimit.stop_price,140); assert.equal(stopLimit.limit_price,150);
  const market = makeOrderRequest(7,account,instrument,{...draft,orderType:"market",stopPrice:"140"},"reference");
  assert.equal(market.stop_price,undefined); assert.equal(market.limit_price,undefined);
  assert.equal(market.connection_id,7); assert.equal(market.account_id,"DU1"); assert.equal(market.instrument_id,"265598");
});
test("unsupported combinations blocked and pending cancellation is not final", () => {
  assert.ok(orderValidation({...draft,orderType:"market",extendedHours:true},account,instrument));
  assert.ok(orderValidation({...draft,orderType:"stop",stopPrice:"140",timeInForce:"ioc"},account,instrument));
  assert.equal(orderStatusLabel("pending_cancel"),"撤单处理中");
  assert.equal(orderStatusLabel("canceled"),"已撤销");
});
