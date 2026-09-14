import type { Quote } from "../api/client";
import type { AggregatedPosition, PortfolioSnapshot } from "../domain/portfolio";

const equityTypes = new Set(["stock", "stk", "equity", "etf", "fund"]);

function quoteSymbol(position: AggregatedPosition): string | null {
  // Derivatives need contract identifiers/multipliers, not an equity ticker quote.
  if (position.assetType && !equityTypes.has(position.assetType.toLowerCase())) return null;
  const symbol = position.symbol.trim().toUpperCase();
  return /^[A-Z0-9.^=-]{1,64}$/.test(symbol) ? symbol : null;
}

export function portfolioQuoteSymbols(positions: AggregatedPosition[]): string[] {
  return [...new Set(positions.map(quoteSymbol).filter((symbol): symbol is string => symbol !== null))].sort();
}

export async function fetchPortfolioQuotes(symbols: string[], fetchQuotes: (symbols: string[]) => Promise<Quote[]>): Promise<Quote[]> {
  const batches: string[][] = [];
  for (let i = 0; i < symbols.length; i += 100) batches.push(symbols.slice(i, i + 100));
  const results = await Promise.allSettled(batches.map(fetchQuotes));
  const successes = results.filter((result) => result.status === "fulfilled");
  if (results.length && !successes.length) {
    const failure = results.find((result) => result.status === "rejected");
    throw failure?.reason instanceof Error ? failure.reason : new Error("暂时无法获取行情");
  }
  return successes.flatMap((result) => result.value);
}

// Keep broker accounting totals intact. Public quotes update the displayed price
// and estimate daily holding movement only when the broker omits daily PnL.
export function applyPortfolioQuotes(snapshot: PortfolioSnapshot, quotes: Quote[]): PortfolioSnapshot {
  const bySymbol = new Map(quotes.map((quote) => [quote.symbol.trim().toUpperCase(), quote]));
  return {
    ...snapshot,
    positions: snapshot.positions.map((position) => {
      const symbol = quoteSymbol(position);
      const quote = symbol ? bySymbol.get(symbol) : undefined;
      if (!quote || quote.source !== "yahoo" || quote.currency !== position.currency ||
        !Number.isFinite(quote.last) || quote.last <= 0) return position;
      const info = { source: quote.source, asOf: quote.as_of, delayed: quote.delayed ?? false };
      const estimate = position.performance.dayAmount == null && position.quantity !== 0 &&
        Number.isFinite(position.quantity) && Number.isFinite(quote.change) && Number.isFinite(quote.change_pct);
      return {
        ...position,
        currentPrice: quote.last,
        quote: info,
        performance: estimate ? {
          ...position.performance,
          dayAmount: quote.change * position.quantity,
          dayPercent: quote.change_pct * Math.sign(position.quantity),
          dayQuote: info,
        } : position.performance,
      };
    }),
  };
}
