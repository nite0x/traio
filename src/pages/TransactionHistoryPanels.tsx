import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api/client";
import type { Activity, HistoryCapability, HistoryCoverage } from "../api/history";
import { useAuth } from "../auth/AuthContext";
import { activityLabels, historyLabel } from "../data/history";
import { DataTable, DataWarnings, ErrorState } from "../components/design-system";
import { HistoryIssueRow } from "./HistoryIssueRow";
import "./TransactionsPage.css";

export function HistoryCoveragePanel({ items, capabilities }: { items: HistoryCoverage[]; capabilities: HistoryCapability[] }) {
  return <details className="history-coverage" open><summary>历史覆盖与完整性</summary>
    <p className="history-muted">获取完成、解析完成与对账通过是不同状态。未知或缺失的范围不会被视为完整。</p>
    {capabilities.map((capability) => {
      const configured = capability.connections.flatMap((connection) => connection.configured_sources);
      const available = configured.length > 0;
      return <p key={capability.provider}>{capability.provider} · {capability.sources.join(" / ")} · {available ? `已配置 ${Array.from(new Set(configured)).join(" / ")}` : "尚无已配置来源"} · {capability.supported_types.map((type) => activityLabels[type] ?? type).join("、")}</p>;
    })}
    {items.length ? <DataTable><thead><tr><th>账户 / 来源</th><th>类型 / 范围</th><th>日期区间</th><th>获取</th><th>解析</th><th>对账</th></tr></thead><tbody>{items.map((item, index) => <tr key={item.id ?? index}><td>{item.account_id}<small>{item.source || item.source_channel}</small></td><td>{activityLabels[item.activity_type || item.data_type || ""] || item.activity_type || item.data_type || "全部"}<small>{item.scope || item.scope_key || "账户"}</small></td><td>{item.from || item.from_date || "未知"} → {item.to || item.to_date || "未知"}</td><td>{historyLabel(item.fetch_status)}</td><td>{historyLabel(item.normalize_status || item.normalization_status)}</td><td>{historyLabel(item.reconcile_status || item.reconciliation_status)}</td></tr>)}</tbody></DataTable> : <p className="history-muted">尚无已确认的历史覆盖。首次同步前，账户历史完整性未知。</p>}
  </details>;
}

export function HistoryManagement({ onJob, onInspect }: { onJob(id: string): void; onInspect(activity: Activity): void }) {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState("");
  const preview = useMutation({ mutationFn: (input: File) => api.history.preview(input) });
  const commit = useMutation({ mutationFn: (id: string) => api.history.commit(id), onSuccess: (result) => onJob(result.job_id) });
  const issues = useQuery({ queryKey: ["transaction-history", "issues"], queryFn: api.history.issues });
  const refreshIssues = () => { void queryClient.invalidateQueries({ queryKey: ["transaction-history"] }); void queryClient.invalidateQueries({ queryKey: ["transactions"] }); };
  return <section className="page-section">
    {auth.can("broker.manage") && <details className="history-import"><summary>导入 IBKR 活动报表</summary><p className="history-muted">支持 Activity Flex XML。先预览账户、范围和记录数量，再确认写入。重复提交不会新增同一笔活动。</p>
      <div className="history-actions"><label>选择 XML 文件<input type="file" accept=".xml,application/xml,text/xml" onChange={(event) => { const next = event.target.files?.[0] ?? null; setFileError(next && next.size > 20 * 1024 * 1024 ? "文件超过 20 MB，请按较短日期区间重新导出。" : ""); setFile(next); preview.reset(); commit.reset(); }} /></label><button className="button-v2" disabled={!file || !!fileError || preview.isPending} onClick={() => file && preview.mutate(file)}>{preview.isPending ? "正在解析…" : "解析预览"}</button></div>
      {fileError && <p role="alert">{fileError}</p>}{preview.isError && <ErrorState error={preview.error} />}
      {preview.data && <div className="history-import-preview"><h3>导入预览</h3><p>{preview.data.record_count} 条原始记录 · {historyLabel(preview.data.status)}</p><p>账户：{preview.data.accounts?.join("、") || "未识别"}</p><p>日期：{preview.data.from || "未知"} → {preview.data.to || "未知"}</p><p>{Object.entries(preview.data.counts ?? {}).map(([type, count]) => `${activityLabels[type] ?? type} ${count}`).join(" · ")}</p><DataWarnings warnings={preview.data.warnings} /><button className="button-v2 button-v2--primary" disabled={commit.isPending || commit.isSuccess || ["invalid", "expired", "failed"].includes(preview.data.status)} onClick={() => commit.mutate(preview.data.id)}>{commit.isSuccess ? "已提交导入" : commit.isPending ? "提交中…" : "确认导入"}</button></div>}
      {commit.isError && <ErrorState error={commit.error} />}
    </details>}
    <details className="history-issues"><summary>待核对问题 {issues.data?.items.length ? `(${issues.data.items.length})` : ""}</summary>
      <p className="history-muted">未支持事件、重复候选和对账差异会保留。处理关联不会改写金额或自动消除历史缺口。</p>
      {issues.isError ? <ErrorState error={issues.error} onRetry={() => void issues.refetch()} /> : issues.data?.items.length ? issues.data.items.map((issue) => <HistoryIssueRow key={issue.id} issue={issue} canManage={auth.can("broker.manage")} onResolved={refreshIssues} onInspect={onInspect} />) : <p className="history-muted">{issues.isFetching ? "正在读取…" : "暂无已记录问题；这不等于所有历史已经对账通过。"}</p>}
    </details>
  </section>;
}
