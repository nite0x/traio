import type { AggregatedPosition, PositionLeg, PositionPerformance } from "../domain/portfolio";

function splitPerformance(position: AggregatedPosition, leg: PositionLeg): PositionPerformance {
	if (leg.performance.dayAmount != null || !position.performance.dayQuote ||
		position.performance.dayAmount == null || position.quantity === 0) return leg.performance;
	return {
		...leg.performance,
		dayAmount: position.performance.dayAmount * leg.quantity / position.quantity,
		dayPercent: position.performance.dayPercent,
		dayQuote: position.performance.dayQuote,
	};
}

function splitPosition(position: AggregatedPosition): AggregatedPosition[] {
	if (!position.legs || position.legs.length <= 1) return [position];
	return position.legs.map((leg, index) => ({
		id: `${position.id ?? position.symbol}:leg:${leg.connectionId ?? index}:${leg.account}`,
		instrumentId: leg.instrumentId ?? position.instrumentId,
		symbol: leg.symbol || position.symbol,
		name: leg.name ?? position.name,
		brokers: [leg.broker],
		quantity: leg.quantity,
		averageCost: leg.averageCost,
		currentPrice: position.quote ? position.currentPrice : leg.currentPrice,
		marketValue: leg.marketValue,
		performance: splitPerformance(position, leg),
		portfolioWeight: position.marketValue === 0 ? 0 : position.portfolioWeight * leg.marketValue / position.marketValue,
		currency: leg.currency || position.currency,
		account: leg.account,
		assetType: leg.assetType ?? position.assetType,
		market: leg.market ?? position.market,
		legs: [leg],
		quote: position.quote,
	}));
}

export function positionsForHoldingsDisplay(positions: AggregatedPosition[], mergeSameInstrument: boolean): AggregatedPosition[] {
	return mergeSameInstrument ? positions : positions.flatMap(splitPosition);
}
