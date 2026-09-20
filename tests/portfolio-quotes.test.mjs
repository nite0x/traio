import assert from "node:assert/strict";
import test from "node:test";
import { applyPortfolioQuotes, fetchPortfolioQuotes, portfolioQuoteSymbols } from "../src/data/portfolio-quotes.ts";

const position = (overrides = {}) => ({
  id: "position:1", symbol: "TQQQ", name: "ProShares", assetType: "etf", currency: "USD",
  quantity: 25, averageCost: 60, currentPrice: 70, marketValue: 1750, brokers: ["ibkr"], portfolioWeight: 25,
  performance: { unrealizedAmount: 250, unrealizedPercent: 16.67, dayAmount: null, dayPercent: null },
  ...overrides,
});
const snapshot = (positions) => ({ summary: { netAssetValue: 7000, dayPnl: 8 }, allocations: [], positions });
const quote = (overrides = {}) => ({
  symbol: "TQQQ", last: 71, change: -0.5, change_pct: -0.7, source: "yahoo", currency: "USD",
  as_of: 1788998400, delayed: true, bid: 70.9, ask: 71.1, high: 72, low: 70, volume: 100,
  ...overrides,
});

test("quotes refresh display prices without deriving daily PnL in the browser", () => {
  const original = snapshot([position()]);
  const result = applyPortfolioQuotes(original, [quote()]);
  assert.equal(result.positions[0].currentPrice, 71);
  assert.equal(result.positions[0].performance, original.positions[0].performance);
  assert.equal(result.positions[0].performance.dayAmount, null);
  assert.equal(result.positions[0].performance.dayPercent, null);
  assert.equal(result.positions[0].performance.dayQuote, undefined);
  assert.deepEqual(result.positions[0].quote, {
    source: "yahoo", status: undefined, asOf: 1788998400, delayed: true,
  });
  assert.equal(original.positions[0].currentPrice, 70);
  assert.equal(original.positions[0].performance.dayAmount, null);
  assert.equal(result.positions[0].marketValue, 1750);
  assert.equal(result.positions[0].performance.unrealizedAmount, 250);
  assert.equal(result.summary, original.summary);
});

test("broker daily PnL including a real zero takes precedence over an estimate", () => {
  for (const dayAmount of [0, 15]) {
    const p = position({ performance: { unrealizedAmount: 250, unrealizedPercent: 16.67, dayAmount, dayPercent: 0 } });
    const result = applyPortfolioQuotes(snapshot([p]), [quote()]).positions[0];
    assert.equal(result.currentPrice, 71);
    assert.equal(result.performance, p.performance);
    assert.equal(result.performance.dayQuote, undefined);
  }
});

test("short positions also retain server-owned daily PnL", () => {
  const result = applyPortfolioQuotes(snapshot([position({ quantity: -25 })]), [quote()]).positions[0];
  assert.equal(result.performance.dayAmount, null);
  assert.equal(result.performance.dayPercent, null);
});

test("missing, mismatched, invalid quotes and derivatives retain broker data", () => {
  for (const [p, quotes] of [
    [position(), []], [position(), [quote({ currency: "HKD" })]],
    [position(), [quote({ last: 0 })]], [position(), [quote({ last: NaN })]],
    [position({ assetType: "option" }), [quote()]],
    [position({ symbol: "OTHER" }), [quote()]],
    [position({ currency: "GBP" }), [quote({ currency: "GBp" })]],
  ]) assert.equal(applyPortfolioQuotes(snapshot([p]), quotes).positions[0], p);
  const zero = applyPortfolioQuotes(snapshot([position()]), [quote({ change: 0, change_pct: 0 })]).positions[0];
  assert.equal(zero.performance.dayAmount, null);
});

test("requests normalize/deduplicate symbols and exclude derivatives and invalid broker tickers", () => {
  assert.deepEqual(portfolioQuoteSymbols([
    position({ symbol: " aapl " }), position({ symbol: "AAPL" }), position(),
    position({ symbol: "AAPL  270115C00100000", assetType: "option" }), position({ symbol: "BRK B" }),
  ]), ["AAPL", "TQQQ"]);
});

test("large portfolios use bounded batches and retain successful partial quotes", async () => {
  const symbols = Array.from({ length: 205 }, (_, i) => `T${i}`);
  const sizes = [];
  const result = await fetchPortfolioQuotes(symbols, async (batch) => {
    sizes.push(batch.length);
    if (batch[0] === "T100") throw new Error("upstream unavailable");
    return batch.map((symbol) => quote({ symbol }));
  });
  assert.deepEqual(sizes, [100, 100, 5]);
  assert.equal(result.length, 105);
  assert.equal(result[100].symbol, "T200");
  await assert.rejects(fetchPortfolioQuotes(["TQQQ"], async () => { throw new Error("upstream unavailable"); }), /upstream unavailable/);
  assert.deepEqual(await fetchPortfolioQuotes([], async () => { throw new Error("must not fetch"); }), []);
});
