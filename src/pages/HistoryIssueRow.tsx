import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import type { Activity, HistoryIssue } from "../api/history";
import { activityDate, activityLabels, formatExact, historyLabel } from "../data/history";
import { canResolveDuplicate, issueReasons, issueTitle } from "../data/history-issues";
import { DataTable, ErrorState } from "../components/design-system";

export function HistoryIssueRow({ issue, canManage, onResolved, onInspect }: {
  issue: HistoryIssue; canManage: boolean; onResolved(): void; onInspect(activity: Activity): void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [action, setAction] = useState("");
  const [target, setTarget] = useState("");
  const detail = useQuery({ queryKey: ["transaction-history", "detail", issue.activity_id],
    queryFn: () => api.history.detail(issue.activity_id!), enabled: expanded && !!issue.activity_id });
  const targetDetail = useMutation({ mutationFn: (id: string) => api.history.detail(id), onSuccess: onInspect });
  const resolve = useMutation({ mutationFn: (input: { action: string; target_activity_id?: string }) => api.history.resolve(issue.id, input), onSuccess: onResolved });
  const reasons = issueReasons(issue);
  const type = issue.issue_type || issue.type;
  const proposed = issue.details?.proposed_activity;
  const duplicate = canResolveDuplicate(issue);
  const transfer = type === "needs_review" && ["cash_transfer", "security_transfer"].includes(detail.data?.type ?? "");
  const editable = canManage && issue.status === "open";
  const needsTarget = action === "confirm_same" || action === "link_transfer";
  const selectedActionAllowed = action === "confirm_same" || action === "confirm_distinct" ? duplicate : action === "link_transfer" && transfer;
  const candidates = (issue.candidate_activity_ids ?? []).filter((id) => id !== issue.activity_id);
  const showResolution = editable && (duplicate || transfer);
  const unit = issue.details?.balance?.currency || (issue.details?.balance?.kind === "position" ? "单位" : "");

  return <article className="history-issue" aria-label={issueTitle(issue)}>
    <div className="history-issue-heading"><h3>{issueTitle(issue)}</h3><span className="history-muted">{historyLabel(issue.status)}</span></div>
    <p className="history-muted">账户 {detail.data?.provider_account_id || issue.account_id || "未知"}{issue.details?.current_revision ? ` · 当前版本 ${issue.details.current_revision}` : ""}</p>
    <ul className="history-issue-reasons">{reasons.map((reason, index) => <li key={reason.code || index}>
      <strong>{reason.title}</strong><p>{reason.advice}</p>
    </li>)}</ul>

    {type === "balance_mismatch" && <>
      <p className="history-muted">{issue.details?.balance?.kind === "position" ? `证券 ${issue.details.balance.instrument_id ?? "未知"} · 持仓数量` : `${unit || "币种未知"} · 现金余额`}</p>
      <dl className="history-issue-balances"><div><dt>流水推算</dt><dd>{formatExact(issue.details?.expected)} {unit}</dd></div><div><dt>券商报表</dt><dd>{formatExact(issue.details?.actual)} {unit}</dd></div><div><dt>差额</dt><dd>{formatExact(issue.details?.difference)} {unit}</dd></div></dl>
    </>}

    {issue.activity_id ? <details className="history-issue-activity" open={expanded} onToggle={(event) => setExpanded(event.currentTarget.open)}>
      <summary>查看关联流水</summary>
      {expanded && (detail.isError ? <ErrorState error={detail.error} onRetry={() => void detail.refetch()} /> : detail.data ? <>
        <ActivityEvidence activity={detail.data} />
        <button type="button" className="text-button" onClick={() => onInspect(detail.data!)}>打开完整流水详情</button>
      </> : <p className="history-muted" role="status">正在读取关联流水…</p>)}
    </details> : type !== "balance_mismatch" && <p className="history-muted">此问题未关联可查看的流水。</p>}

    {type === "source_revision_conflict" && proposed && <section className="history-issue-proposed" aria-label="候选更正">
      <h4>候选更正</h4><ActivityEvidence activity={proposed} />
      <button type="button" className="text-button" onClick={() => setExpanded(true)}>请先展开上方关联流水，对比当前版本</button>
      {editable && <button type="button" className="button-v2 button-v2--primary" disabled={!detail.data || resolve.isPending || resolve.isSuccess}
        onClick={() => resolve.mutate({ action: "accept_revision" })}>{resolve.isPending ? "采用中…" : "已核对，采用这份更正"}</button>}
    </section>}

    {showResolution ? <form className="history-issue-resolution" onSubmit={(event) => { event.preventDefault(); if (selectedActionAllowed && (!needsTarget || target.trim() && target.trim() !== issue.activity_id)) resolve.mutate({ action, ...(needsTarget ? { target_activity_id: target.trim() } : {}) }); }}>
      <div className="history-actions"><label>核对后的处理方式<select value={action} onChange={(event) => { setAction(event.target.value); resolve.reset(); }}>
        <option value="">请选择已核实的结论</option>
        {duplicate && <><option value="confirm_same">确认是同一活动</option><option value="confirm_distinct">确认是不同活动</option></>}
        {transfer && <option value="link_transfer">关联另一账户的转仓／转账</option>}
      </select></label>
      {needsTarget && <label>对应流水的活动 ID{candidates.length ? <select value={target} onChange={(event) => setTarget(event.target.value)}><option value="">请选择对应流水</option>{candidates.map((id) => <option key={id} value={id}>{id}</option>)}</select>
        : <input value={target} onChange={(event) => setTarget(event.target.value.trim())} placeholder="从对应流水的详情中复制活动 ID" />}</label>}
      {needsTarget && target && <button type="button" className="button-v2" disabled={targetDetail.isPending} onClick={() => targetDetail.mutate(target)}>查看对应流水</button>}
      <button type="submit" className="button-v2" disabled={!selectedActionAllowed || resolve.isPending || resolve.isSuccess || needsTarget && (!target || target === issue.activity_id)}>{resolve.isPending ? "处理中…" : "确认处理"}</button></div>
      <p className="history-muted">尚未核实可直接保留，无需点击保存。关联转移只建立关联，不补齐成本或其他缺失字段。</p>
    </form> : editable && type !== "source_revision_conflict" && <p className="history-issue-next">此问题已保留待处理，无需再次保存。请先按上方建议补齐数据或核对解析；不能通过“确认重复”消除缺失字段。</p>}
    {resolve.isError && <ErrorState error={resolve.error} />}
    {targetDetail.isError && <ErrorState error={targetDetail.error} />}
    {resolve.isSuccess && <p role="status">{action === "link_transfer" ? "已建立转移关联；关联不会自动补齐成本。" : "处理结果已提交，正在刷新问题状态。"}</p>}
    <details className="history-muted"><summary>技术信息</summary><p>问题 ID：{issue.id}<br />问题类型：{type || "未提供"}<br />活动 ID：{issue.activity_id || "未提供"}<br />原因代码：{issue.details?.warnings?.join("；") || "未提供"}</p></details>
  </article>;
}

function ActivityEvidence({ activity }: { activity: Activity }) {
  const effects = Object.entries(activity.cash_effects_by_currency ?? {});
  return <div className="history-issue-evidence">
    <p><strong>{activityLabels[activity.type] || "账户活动"}</strong> · {activityDate(activity)}<br />{activity.description || activity.legs?.find((leg) => leg.symbol)?.symbol || "未提供描述"}</p>
    {activity.fill && <p>{activity.fill.side === "buy" ? "买入" : activity.fill.side === "sell" ? "卖出" : activity.fill.side} {formatExact(activity.fill.quantity)} · 成交价 {formatExact(activity.fill.price)} {activity.fill.price_currency}</p>}
    <p>原币净现金影响：{effects.length ? effects.map(([currency, value]) => `${formatExact(value)} ${currency}`).join("；") : "未提供可确认的金额"}</p>
    {!!activity.legs?.length && <DataTable><thead><tr><th>证券／币种</th><th>数量变化</th><th>现金变化</th></tr></thead><tbody>{activity.legs.map((leg, index) => <tr key={index}><td>{leg.symbol || leg.currency || "未知资产"}</td><td>{formatExact(leg.quantity_delta)}</td><td>{formatExact(leg.cash_delta)} {leg.cash_delta ? leg.currency : ""}</td></tr>)}</tbody></DataTable>}
    {!!activity.sources?.length && <p className="history-muted">来源：{[...new Set(activity.sources.map((source) => source.source || "未知"))].join("、")}</p>}
  </div>;
}
