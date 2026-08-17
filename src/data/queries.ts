import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import { isDemoMode } from "../platform";
import { adaptBrokerAccounts, adaptCash, adaptPortfolio } from "./adapters";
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
    queryFn: async () => isDemoMode ? demoTransactions : [],
  });
}
