import assert from "node:assert/strict";
import test from "node:test";
import { positionsForHoldingsDisplay } from "../src/data/holding-rows.ts";

const position = (overrides = {}) => ({
	id: "position:1", instrumentId: 1, symbol: "MSTU", name: "T-Rex 2X Long MSTR Daily Target ETF",
	assetType: "etf", market: "US", currency: "USD", quantity: 20, averageCost: 29.69,
	currentPrice: 30.27, marketValue: 605.4, brokers: ["schwab"], portfolioWeight: 4.72,
	performance: { unrealizedAmount: 11.6, unrealizedPercent: 1.95, dayAmount: -59.8, dayPercent: -8.99 },
	...overrides,
});

test("uses server aggregates without recalculating them in the browser", () => {
	const serverRows = [position(), position({ id: "position:2", instrumentId: 2, brokers: ["ibkr"] })];
	const rows = positionsForHoldingsDisplay(serverRows, true);
	assert.equal(rows, serverRows);
	assert.equal(rows.length, 2, "the browser must not silently combine duplicate server rows");
});

test("keeps all server grouping boundaries when aggregation is enabled", () => {
	const rows = positionsForHoldingsDisplay([
		position(),
		position({ id: "position:2", market: "HK", currency: "HKD" }),
		position({ id: "position:3", assetType: "option" }),
	], true);
	assert.equal(rows.length, 3);
});

test("splits an already aggregated server position into broker rows when merging is off", () => {
	const base = position({
		quantity: 30,
		marketValue: 906,
		portfolioWeight: 7,
		brokers: ["schwab", "ibkr"],
		legs: [
			{ broker: "schwab", account: "S1", symbol: "MSTU", name: null, assetType: "etf", market: "US", currency: "USD", quantity: 20, averageCost: 29, currentPrice: 30, marketValue: 604, performance: { unrealizedAmount: 24, unrealizedPercent: 4.14, dayAmount: -10, dayPercent: -1.6 } },
			{ broker: "ibkr", account: "U1", symbol: "MSTU", name: null, assetType: "stock", market: "US", currency: "USD", quantity: 10, averageCost: 20, currentPrice: 30.2, marketValue: 302, performance: { unrealizedAmount: 102, unrealizedPercent: 51, dayAmount: -5, dayPercent: -1.6 } },
		],
	});
	const rows = positionsForHoldingsDisplay([base], false);
	assert.equal(rows.length, 2);
	assert.deepEqual(rows.map((row) => row.brokers[0]), ["schwab", "ibkr"]);
	assert.deepEqual(rows.map((row) => row.account), ["S1", "U1"]);
	assert.equal(rows.reduce((sum, row) => sum + row.marketValue, 0), base.marketValue);
});
