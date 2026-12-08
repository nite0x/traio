import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQueries, useQueryClient } from "@tanstack/react-query";
import { api, type BrokerConnection } from "../api/client";
import { activeJob, connectionError, isFlex } from "../data/ibkr-settings";

export function useIBKRUpdate() {
  const client = useQueryClient();
  const [jobs, setJobs] = useState<{ id: string; name: string }[]>([]);
  const [notice, setNotice] = useState("");
  const refresh = useCallback(async () => {
    await Promise.all(["ibkr-accounts", "ibkr-sync-status", "ibkr-connection-auth", "broker-connections", "broker-accounts", "portfolio-snapshot", "transaction-history", "transactions"].map((key) => client.invalidateQueries({ queryKey: [key] })));
  }, [client]);
  const update = useMutation({
    mutationFn: async (connections: BrokerConnection[]) => {
      setNotice(""); setJobs([]);
      const tasks: { name: string; run(): Promise<string | void> }[] = [];
      for (const c of connections.filter((c) => c.enabled)) {
        tasks.push({ name: `${c.name}：持仓与现金`, run: async () => { await api.brokers.syncConnection(c.id); } });
        // Each source runs independently; an expired Gateway never blocks Flex.
        if (c.config.flex_activity_query_id && c.configured_secret_keys.includes("flex_token")) {
          tasks.push({ name: `${c.name}：历史报表`, run: async () => (await api.history.sync({ connection_id: c.id, source: "flex" })).job_id });
        }
        if (!isFlex(c) && c.config.gateway_url && c.configured_secret_keys.includes("gateway_token")) {
          tasks.push({ name: `${c.name}：近期活动`, run: async () => (await api.history.sync({ connection_id: c.id, source: "gateway" })).job_id });
        }
      }
      if (!tasks.length) { setNotice("尚无可更新的连接，请先完成连接设置。"); return; }
      const results = await Promise.allSettled(tasks.map((task) => task.run()));
      const errors: string[] = [];
      const queued: { id: string; name: string }[] = [];
      let snapshots = 0;
      results.forEach((result, index) => {
        if (result.status === "rejected") errors.push(`${tasks[index].name}：${connectionError(result.reason)}`);
        else if (result.value) queued.push({ id: result.value, name: tasks[index].name });
        else snapshots++;
      });
      setJobs(queued);
      setNotice([snapshots ? errors.length ? "部分账户更新已完成。" : "账户数据已更新。" : "", queued.length ? "历史任务已提交。" : "", ...errors].filter(Boolean).join(" "));
    },
    onSettled: refresh,
  });
  const jobQueries = useQueries({ queries: jobs.map((job) => ({
    queryKey: ["transaction-history", "ibkr-update", job.id], queryFn: () => api.history.job(job.id), retry: 1,
    refetchInterval: (query: { state: { data?: { status: string } } }) => activeJob(query.state.data?.status ?? "queued") ? 2500 : false,
  })) });
  const jobState = jobQueries.map((q) => q.data?.status ?? (q.isError ? "unknown" : "queued")).join(",");
  const lastRefresh = useRef("");
  useEffect(() => {
    if (!jobState || jobState === lastRefresh.current) return;
    lastRefresh.current = jobState;
    if (jobState.split(",").some((state) => !activeJob(state))) void refresh();
  }, [jobState, refresh]);
  const processing = update.isPending || jobQueries.some((q) => !q.isError && activeJob(q.data?.status ?? "queued"));
  const jobMessages = jobQueries.map((q, index) => {
    const status = q.data?.status;
    const text = q.isError ? "暂时无法获取进度，请稍后刷新查看" : !status || activeJob(status) ? status === "retry_wait" ? "等待重试" : "处理中" : status === "succeeded" ? "已完成" : status === "partial" ? "部分完成，有数据待核对" : "未完成，请检查连接设置";
    return `${jobs[index].name}：${text}`;
  });
  return { run: update.mutateAsync, processing, notice, setNotice, jobMessages, refresh };
}
