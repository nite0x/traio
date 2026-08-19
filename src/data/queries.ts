import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import { isDemoMode } from "../platform";
import { adaptBrokerAccounts, adaptCash, adaptOrders, adaptPortfolio } from "./adapters";
import { demoBrokerAccounts, demoCash, demoPortfolio, demoTransactions } from "./fixtures";

export function usePortfolioSnapshot() {
  return useQuery({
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
    queryKey: ["broker-accounts", isDemoMode ? "demo" : "api", portfolio.dataUpdatedAt],
    enabled: true,
    queryFn: async () => {
      if (isDemoMode) return demoBrokerAccounts;
      const results = await Promise.allSettled([
        api.ibkr.status(), api.schwab.status(), api.alpaca.status(), api.brokers.status(),
      ]);
      if (results.every((result) => result.status === "rejected")) throw new Error("无法读取券商连接状态");
      return adaptBrokerAccounts({
        ibkr: results[0].status === "fulfilled" ? results[0].value : undefined,
        schwab: results[1].status === "fulfilled" ? results[1].value : undefined,
        alpaca: results[2].status === "fulfilled" ? results[2].value : undefined,
        sync: results[3].status === "fulfilled" ? results[3].value : [],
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
