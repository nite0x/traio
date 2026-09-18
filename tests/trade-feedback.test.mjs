import assert from "node:assert/strict";
import test from "node:test";
import { describeOrderProblem, orderProblem, quotePrice, quoteStatus } from "../src/data/trade-feedback.ts";

const rejection = "We are unable to accept your order. Your Available Funds are in sufficient to cover the change in the account's margin requirements if this order executes. In order to obtain the desired position your Equity with Loan Value [5798.46 USD] must exceed the new total Initial Margin of [11946.26 USD].";
test("margin refusal explains broker amounts without describing equity as cash", () => {
  const notice = describeOrderProblem({ message: rejection, code: "order_rejected", phase: "preview" });
  assert.match(notice.title, /可用资金不足/);
  assert.match(notice.context, /尚未提交/);
  assert.deepEqual(notice.metrics, [{ label: "当前权益（含贷款价值）", value: "5,798.46 USD" }, { label: "订单后初始保证金要求", value: "11,946.26 USD" }]);
  assert.equal(notice.raw, rejection);
  assert.match(describeOrderProblem({ message: rejection, code: "order_rejected", phase: "submit" }).context, /拒绝/);
});
test("ambiguous submission failures always require reconciliation", () => {
  for (const code of [undefined, "broker_unavailable", "order_outcome_unknown"]) {
    const notice = describeOrderProblem({ message: rejection, code, phase: "submit" });
    assert.match(notice.title, /尚待核对/);
    assert.match(notice.context, /请勿直接重复提交/);
    assert.deepEqual(notice.metrics, []);
  }
  const problem = orderProblem(Object.assign(new Error("network unavailable"), { code: "order_outcome_unknown" }), "submit");
  assert.equal(problem.code, "order_outcome_unknown");
});
test("other refusals remain actionable and preserve original details", () => {
  for (const [message, expected] of [["No trading permission", /交易权限/], ["Price does not conform to minimum price variation", /价格/], ["Market is closed", /时段/]]) {
    const notice = describeOrderProblem({ message, code: "order_rejected", phase: "preview" });
    assert.match(notice.title, expected); assert.equal(notice.raw, message);
  }
  assert.match(describeOrderProblem({ message: "Some new broker error", code: "order_rejected", phase: "preview" }).title, /未接受/);
});
test("quote statuses never describe delayed, frozen or absent data as real-time", () => {
  assert.equal(quoteStatus("RpB").label, "实时行情");
  assert.equal(quoteStatus("DpB").label, "延迟行情");
  assert.equal(quoteStatus("Z").label, "收盘冻结行情");
  assert.equal(quoteStatus("Y").label, "延迟冻结行情");
  assert.equal(quoteStatus("N").label, "未订阅行情");
  assert.equal(quoteStatus("").label, "行情状态未提供");
  for (const value of [null, undefined, NaN, Infinity, 0, -1]) assert.equal(quotePrice(value), "—");
  assert.equal(quotePrice(331.23), "331.23");
});
