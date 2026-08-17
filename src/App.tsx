import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Routes, Route } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Layout from "./components/Layout";
import { LoadingState } from "./components/design-system";

const OverviewPage = lazy(() => import("./pages/OverviewPage"));
const HoldingsPage = lazy(() => import("./pages/HoldingsPage"));
const CashPage = lazy(() => import("./pages/CashPage"));
const BrokerPage = lazy(() => import("./pages/BrokerPage"));
const GatewayPage = lazy(() => import("./pages/GatewayPage"));
const TransactionsPage = lazy(() => import("./pages/TransactionsPage"));
const SettingsPage = lazy(() => import("./pages/SettingsPage"));

// Legacy capabilities remain reachable, but no longer inflate the overview bundle.
const WatchPage = lazy(() => import("./pages/WatchPage"));
const AnalysisPage = lazy(() => import("./pages/AnalysisPage"));
const TodayPage = lazy(() => import("./pages/TodayPage"));
const ChartPage = lazy(() => import("./pages/ChartPage"));

const qc = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 5_000 },
  },
});

export default function App() {
  return (
    <QueryClientProvider client={qc}>
      <BrowserRouter>
        <Suspense fallback={<div className="route-loading"><LoadingState /></div>}>
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<OverviewPage />} />
              <Route path="holdings" element={<HoldingsPage />} />
              <Route path="cash" element={<CashPage />} />
              <Route path="brokers" element={<BrokerPage />} />
              <Route path="settings/gateways" element={<GatewayPage />} />
              <Route path="brokers/gateways" element={<Navigate to="/settings/gateways" replace />} />
              <Route path="broker" element={<Navigate to="/brokers" replace />} />
              <Route path="transactions" element={<TransactionsPage />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="today" element={<TodayPage />} />
              <Route path="watch" element={<WatchPage />} />
              <Route path="analysis" element={<AnalysisPage />} />
              <Route path="chart/:symbol" element={<ChartPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </Suspense>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
