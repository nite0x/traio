import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ChevronDown, ExternalLink, Plus } from "lucide-react";
import { api, type BrokerConnection, type ConnectedBrokerAccount } from "../api/client";
import { flexQueryIDError } from "../data/flex-config";
import { accountLabel, connectionError, hasReport } from "../data/ibkr-settings";
import { Button, Input } from "../components/ui";
import { isDemoMode, openExternal } from "../platform";

interface Props {
  connections: BrokerConnection[];
  accounts: ConnectedBrokerAccount[];
  busy: boolean;
  onSaved(connection: BrokerConnection): Promise<void>;
}

export default function IBKRFlexPanel({ connections, accounts, busy, onSaved }: Props) {
  const reports = connections.filter(hasReport);
  const [selected, setSelected] = useState<number | "new">(reports[0]?.id ?? "new");
  const connection = reports.find((c) => c.id === selected);
  return <section className="ibkr-settings-section">
    <div className="ibkr-section-heading"><h3>历史报表</h3><span className="ibkr-source">Flex</span></div>
    <p className="ibkr-muted">自动补充交易、分红和成本记录</p>
    {reports.length > 1 || selected === "new" && reports.length > 0 ? <label className="ibkr-field"><span>选择报表</span><select className="input" value={selected} disabled={busy} onChange={(e) => setSelected(e.target.value === "new" ? "new" : Number(e.target.value))}>
      {reports.map((c, i) => <option key={c.id} value={c.id}>{c.name || `历史报表 ${i + 1}`}{c.enabled ? "" : "（已停用）"}</option>)}<option value="new">添加报表</option>
    </select></label> : null}
    <ReportForm key={connection?.id ?? "new"} connection={connection} accounts={accounts} busy={busy} onSaved={async (saved) => { setSelected(saved.id); await onSaved(saved); }} />
    {selected !== "new" && <Button variant="ghost" size="sm" disabled={busy} icon={<Plus size={14} />} onClick={() => setSelected("new")}>添加其他报表</Button>}
  </section>;
}

function ReportForm({ connection, accounts, busy, onSaved }: Omit<Props, "connections"> & { connection?: BrokerConnection }) {
  const client = useQueryClient();
  const [query, setQuery] = useState(String(connection?.config.flex_activity_query_id ?? ""));
  const [navQuery, setNavQuery] = useState(String(connection?.config.flex_query_id ?? ""));
  const [token, setToken] = useState("");
  const [from, setFrom] = useState(String(connection?.config.activity_history_from ?? ""));
  const [enabled, setEnabled] = useState(connection?.config.activity_history_enabled !== false);
  const tokenSaved = connection?.configured_secret_keys.includes("flex_token") ?? false;
  const error = flexQueryIDError(query, token) || flexQueryIDError(navQuery, token);
  const linked = accounts.filter((a) => connection && a.connection_ids.includes(connection.id));
  const save = useMutation({
    mutationFn: async () => {
      const config = { activity_history_enabled: enabled, activity_history_from: from, flex_activity_query_id: query.trim(), flex_query_id: navQuery.trim() };
      const saved = connection
        ? await api.history.saveConfig(connection.id, { ...config, ...(token.trim() ? { flex_token: token.trim() } : {}) })
        : await api.brokers.createConnection("IBKR", { connection_key: `flex:${crypto.randomUUID()}`, name: "IBKR 历史报表", auth_type: "api_key", environment: "default", enabled: true, config: { ...config, connection_type: "flex" }, secrets: { flex_token: token.trim() } });
      setToken("");
      // Install the returned public record before switching the selected report.
      client.setQueryData<BrokerConnection[]>(["broker-connections", "IBKR"], (current = []) => [...current.filter((c) => c.id !== saved.id), saved]);
      await client.invalidateQueries({ queryKey: ["broker-connections"] });
      await onSaved(saved);
    },
  });
  return <form className="ibkr-report-form" onSubmit={(event) => { event.preventDefault(); if (!error) save.mutate(); }}>
    {connection && !connection.enabled && <p className="ibkr-warning">此报表连接已停用，保存配置不会自动启用连接。</p>}
    <label className="ibkr-field"><span>Flex Token</span><Input type="password" autoComplete="new-password" value={token} onChange={(e) => setToken(e.target.value)} placeholder={tokenSaved ? "已保存，留空保持不变" : "输入报表访问凭据"} required={!tokenSaved} disabled={save.isPending || busy} /><small>{tokenSaved ? "已保存，留空保持不变" : "保存后无需重复填写"}</small></label>
    <label className="ibkr-field"><span>报表 Query ID</span><Input inputMode="numeric" autoComplete="off" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="报表的数字编号" aria-invalid={!!error} disabled={save.isPending || busy} /></label>
    {error && <p className="ibkr-warning" role="alert">{error}</p>}
    {linked.length > 0 && <p className="ibkr-linked"><CheckCircle2 size={15} />已关联：{linked.map(accountLabel).join("、")}</p>}
    {connection && linked.length === 0 && <p className="ibkr-muted">首次更新后，按报表中的账户自动关联。</p>}
    <details className="ibkr-disclosure"><summary>高级设置<ChevronDown size={16} /></summary><div className="ibkr-advanced-fields">
      <label className="ibkr-field"><span>NAV Query ID（可选）</span><Input inputMode="numeric" value={navQuery} disabled={save.isPending || busy} onChange={(e) => setNavQuery(e.target.value)} /><small>已有独立净值报表时填写。</small></label>
      <label className="ibkr-field"><span>历史回填起点（可选）</span><Input type="date" value={from} disabled={save.isPending || busy} onChange={(e) => setFrom(e.target.value)} /></label>
      <label className="ibkr-checkbox"><input type="checkbox" checked={enabled} disabled={save.isPending || busy} onChange={(e) => setEnabled(e.target.checked)} />自动补充历史记录</label>
    </div></details>
    <details className="ibkr-help"><summary>如何获取报表凭据？</summary><ol><li>在 IBKR 的 Flex Queries 中创建 Activity 报表，格式选择 XML。</li><li>保留 Account ID、Trades、Cash Transactions、Transfers、Corporate Actions；持仓和现金需要 Open Positions（Summary）、Cash Report、Equity Summary。</li><li>复制报表的数字 Query ID，在 Flex Web Service 中生成 Token。</li></ol><p>转仓成本还需要 Open Positions 的 Lots、Cost Basis Money、Quantity、Currency、Conid、Open Date Time、Originating Order ID 和 Originating Transaction ID；报表日期须覆盖转仓日至报表期末。</p><button type="button" className="ibkr-text-button" onClick={() => void openExternal("https://www.ibkrguides.com/clientportal/performanceandstatements/flex3.htm")}>查看 IBKR 配置说明<ExternalLink size={14} /></button></details>
    {save.isError && <p className="ibkr-warning" role="alert">{connectionError(save.error)}</p>}
    {save.isSuccess && <p className="ibkr-linked" role="status">报表配置已保存</p>}
    <Button type="submit" variant="primary" className="ibkr-save" loading={save.isPending} disabled={busy || isDemoMode || !!error || !(token.trim() || tokenSaved) || !(query.trim() || navQuery.trim())}>保存并更新</Button>
  </form>;
}
