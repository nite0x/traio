import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { api } from "../api/client";
import type { ActivityFilters, ActivityList } from "../api/history";
import { demoActivityPage } from "./history";
import { isDemoMode } from "../platform";
import { adaptBrokerAccounts, adaptCash, adaptPortfolio } from "./adapters";
import { demoBrokerAccounts, demoCash, demoPortfolio } from "./fixtures";
import { applyPortfolioQuotes, fetchPortfolioQuotes, portfolioQuoteSymbols } from "./portfolio-quotes";

export function usePortfolioSnapshot() {
  const portfolio = useQuery({
    queryKey: ["portfolio-snapshot", isDemoMode ? "demo" : "api"],
    queryFn: async () => {
      if (isDemoMode) return demoPortfolio;
      const [overview, positions, cash] = await Promise.all([
        api.portfolio.overview(),
        api.portfolio.positions(),
        api.portfolio.cash(),
      ]);
      return adaptPortfolio(overview, positions, cash);
    },
    refetchInterval: isDemoMode ? false : 30_000,
  });
  const symbols = portfolioQuoteSymbols(portfolio.data?.positions ?? []);
  const quotes = useQuery({
    queryKey: ["quotes-symbols", symbols.join(",")],
    queryFn: () => fetchPortfolioQuotes(symbols, api.quotes.bySymbols),
    enabled: !isDemoMode && symbols.length > 0,
    staleTime: 2_000,
    refetchInterval: 30_000,
    refetchOnWindowFocus: "always",
    refetchOnReconnect: "always",
  });
  const data = useMemo(() => portfolio.data && !isDemoMode && quotes.data
    ? applyPortfolioQuotes(portfolio.data, quotes.data) : portfolio.data, [portfolio.data, quotes.data]);
  return {
    ...portfolio,
    data,
    quoteError: quotes.isError ? quotes.error : null,
    quotesLoading: quotes.isLoading && symbols.length > 0 && !isDemoMode,
  };
}

export function useCashSnapshot() {
  const portfolio = usePortfolioSnapshot();
  return {
    ...portfolio,
    data: isDemoMode ? demoCash : portfolio.data ? adaptCash(portfolio.data) : undefined,
  };
}

export function useBrokerAccounts() {
  const portfolio = usePortfolioSnapshot();
  return useQuery({
    // Portfolio polling must not create a brand-new account query. A changing
    // key clears the table and shows the full-page loading state every time the
    // portfolio refreshes; the regular account poll below will pick up the
    // latest portfolio snapshot without discarding the existing rows.
    queryKey: ["broker-accounts", isDemoMode ? "demo" : "api"],
    enabled: true,
    queryFn: async () => {
      if (isDemoMode) return demoBrokerAccounts;
      const results = await Promise.allSettled([
        api.schwab.status(), api.alpaca.status(), api.brokers.status(), api.brokers.connections(), api.brokers.ibkrManager.gateways(),
      ]);
      if (results.every((result) => result.status === "rejected")) throw new Error("无法读取券商连接状态");
      return adaptBrokerAccounts({
        schwab: results[0].status === "fulfilled" ? results[0].value : undefined,
        alpaca: results[1].status === "fulfilled" ? results[1].value : undefined,
        sync: results[2].status === "fulfilled" ? results[2].value : [],
        connections: results[3].status === "fulfilled" ? results[3].value : undefined,
        ibkrGateways: results[4].status === "fulfilled" ? results[4].value : undefined,
        portfolio: portfolio.data,
      });
    },
    refetchInterval: isDemoMode ? false : 8_000,
  });
}

export function useTransactions(filters: ActivityFilters = {}) {
  return useInfiniteQuery({
    queryKey: ["transactions", isDemoMode ? "demo" : "api", filters],
    initialPageParam: "",
    queryFn: ({ pageParam, signal }): Promise<ActivityList> => isDemoMode
      ? Promise.resolve(demoActivityPage(filters))
      : api.history.list({ ...filters, cursor: pageParam, limit: 50 }, signal),
    getNextPageParam: (last) => last.next_cursor || undefined,
    retry: false,
    refetchOnWindowFocus: false,
  });
}
