import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { api } from "../api/client";
import { isDemoMode } from "../platform";
import { adaptBrokerAccounts, adaptCash, adaptOrders, adaptPortfolio } from "./adapters";
import { demoBrokerAccounts, demoCash, demoPortfolio, demoTransactions } from "./fixtures";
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

export function useTransactions() {
  return useQuery({
    queryKey: ["transactions", isDemoMode ? "demo" : "api"],
    queryFn: async () => {
      if (isDemoMode) return demoTransactions;
      const connections = (await api.brokers.connections()).filter((connection) =>
        connection.enabled && ["ibkr", "schwab", "alpaca"].includes(connection.provider_code.toLowerCase())
      );
      if (!connections.length) return [];

      const results = await Promise.allSettled(connections.map(async (connection) => ({
        connection,
        orders: await api.orders.list({ connectionId: connection.id }),
      })));
      const successful = results.filter((result) => result.status === "fulfilled");
      if (!successful.length) {
        const failure = results.find((result) => result.status === "rejected");
        throw failure?.reason instanceof Error ? failure.reason : new Error("无法读取订单记录");
      }

      return adaptOrders(successful.flatMap(({ value }) => value.orders.map((order) => ({
        connectionId: value.connection.id,
        provider: value.connection.provider_code,
        order,
      }))));
    },
    refetchInterval: isDemoMode ? false : 15_000,
  });
}
