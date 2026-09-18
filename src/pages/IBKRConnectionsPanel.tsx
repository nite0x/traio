import { useEffect, useState } from "react";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { AlertTriangle, CheckCircle2, ChevronRight, ExternalLink, Landmark, RefreshCw, Settings2 } from "lucide-react";
import { api, type BrokerConnection, type Settings } from "../api/client";
import { Button, Card } from "../components/ui";
import { accountLabel, connectionError, hasReport, ibkrManagementURL, isFlex, mergeIBKRAccounts, reportStatus, snapshotStatus } from "../data/ibkr-settings";
import { isDemoMode, openExternal } from "../platform";
import IBKRConnectionSettings from "./IBKRConnectionSettings";
import { useIBKRUpdate } from "./useIBKRUpdate";
import "./IBKRSettings.css";

export default function IBKRConnectionsPanel() {
  const client = useQueryClient();
  const [showSettings, setShowSettings] = useState(false);
  const [loginTarget, setLoginTarget] = useState<{ connection: BrokerConnection; expires: number } | null>(null);
  const update = useIBKRUpdate();
  const providers = useQuery({ queryKey: ["broker-providers"], queryFn: api.brokers.providers, enabled: !isDemoMode });
  const provider = providers.data?.find((p) => p.code === "IBKR");
  const connectionsQuery = useQuery({ queryKey: ["broker-connections", "IBKR"], queryFn: () => api.brokers.connections("IBKR"), enabled: !isDemoMode, refetchInterval: 10_000 });
  const connections = connectionsQuery.data ?? [];
  const gatewayConnections = connections.filter((c) => !isFlex(c) && c.enabled);
  const authQueries = useQueries({ queries: gatewayConnections.map((c) => ({
    queryKey: ["ibkr-connection-auth", c.id], queryFn: () => api.brokers.connectionAuthStatus(c.id), enabled: !isDemoMode, refetchInterval: 15_000, retry: false,
  })) });
  const accountsQuery = useQuery({ queryKey: ["ibkr-accounts", connections.map((c) => c.id).join(",")], queryFn: async () => mergeIBKRAccounts(await Promise.all(connections.map((c) => api.brokers.connectionAccounts(c.id)))), enabled: !isDemoMode && connectionsQuery.isSuccess, refetchInterval: 10_000 });
  const accounts = accountsQuery.data ?? [];
  const sync = useQuery({ queryKey: ["ibkr-sync-status"], queryFn: api.brokers.status, enabled: !isDemoMode, refetchInterval: 10_000 });
  const history = useQuery({ queryKey: ["transaction-history", "coverage"], queryFn: api.history.coverage, enabled: !isDemoMode, refetchInterval: 10_000 });
  const settings = useQuery({ queryKey: ["settings"], queryFn: api.settings.get, enabled: !isDemoMode });
  const syncSettings = (settings.data?.broker_sync ?? {}) as { enabled?: boolean; ibkr_enabled?: boolean };
  const autoEnabled = syncSettings.ibkr_enabled ?? syncSettings.enabled ?? true;
  const automatic = useMutation({ mutationFn: (enabled: boolean) => api.settings.put({ ...settings.data, broker_sync: { ...syncSettings, ibkr_enabled: enabled } }), onSuccess: (saved: Settings) => client.setQueryData(["settings"], saved) });
  const login = useMutation({
    mutationFn: async (connection: BrokerConnection) => {
      const url = ibkrManagementURL(connection.config.manager_url || provider?.config.manager_url);
      if (!url) {
        setShowSettings(true);
        update.setNotice("请先在连接设置中配置有效的 IBKR Gateway Manager 地址。");
        return;
      }
      await openExternal(url);
      setLoginTarget({ connection, expires: Date.now() + 5 * 60_000 });
      update.setNotice(`请在 IBKR 管理页面选择 ${connection.name} 并完成登录，返回后会自动继续更新。`);
    },
    onError: (error) => update.setNotice(connectionError(error)),
  });
  const loginStatus = useQuery({ queryKey: ["ibkr-login-return", loginTarget?.connection.id, loginTarget?.expires], queryFn: () => api.brokers.connectionAuthStatus(loginTarget!.connection.id), enabled: !!loginTarget, refetchInterval: 3_000, retry: false });
  useEffect(() => {
    if (!loginTarget) return;
    if (loginStatus.data?.authenticated && !update.processing) {
      const connection = loginTarget.connection;
      setLoginTarget(null);
      void update.run([connection]);
    } else if (Date.now() > loginTarget.expires) {
      setLoginTarget(null);
      update.setNotice("登录状态尚未确认，完成登录后可点击立即更新。");
    }
  }, [loginTarget, loginStatus.dataUpdatedAt, loginStatus.errorUpdatedAt, loginStatus.data?.authenticated, update.processing, update.run, update.setNotice]);
  const loginNeeded = gatewayConnections.filter((c, index) => authQueries[index].data ? !authQueries[index].data!.authenticated : !authQueries[index].isError && c.status !== "connected");
  const unlinked = connections.filter((c) => c.enabled && !accounts.some((a) => a.connection_ids.includes(c.id)));
  const loaded = !connectionsQuery.isLoading && !accountsQuery.isLoading;
  const readError = connectionsQuery.isError || accountsQuery.isError || sync.isError || history.isError || providers.isError || settings.isError || authQueries.some((q) => q.isError);
  return <>
    <Card className="settings-card ibkr-card">
      <header className="ibkr-card-header"><div><h2>IBKR 账户</h2><p>账户数据{autoEnabled ? "自动更新" : "自动更新已暂停"}</p></div><Button variant="ghost" className="ibkr-settings-button" icon={<Settings2 size={19} />} disabled={providers.isLoading || providers.isError || connectionsQuery.isLoading} onClick={() => setShowSettings(true)}>连接设置</Button></header>
      {readError && <div className="ibkr-alert" role="alert"><AlertTriangle size={18} /><span>部分账户状态暂时无法读取，以下为最近已知数据。</span><Button size="sm" onClick={() => { void update.refresh(); void providers.refetch(); void settings.refetch(); void client.invalidateQueries({ queryKey: ["ibkr-connection-auth"] }); }}>重试</Button></div>}
      {!loaded && <p className="ibkr-muted" role="status">正在读取账户…</p>}
      {accounts.map((account) => {
        const snapshot = snapshotStatus(account, connections, sync.data ?? []);
        const report = reportStatus(account.id, history.data?.items ?? []);
        const sources = connections.filter((c) => c.enabled && account.connection_ids.includes(c.id));
        const reportConfigured = sources.some(hasReport);
        const needsLogin = sources.some((c) => loginNeeded.includes(c));
        const healthy = snapshot.ready && !snapshot.error && report.ready && !report.issue && !needsLogin && !readError;
        return <section key={account.id} className="ibkr-account" aria-label={accountLabel(account)}>
          <div className="ibkr-account-header"><div className="ibkr-bank-icon"><Landmark size={30} strokeWidth={1.7} /></div><div className="ibkr-account-name"><h3>{accountLabel(account)}</h3><p>Interactive Brokers{account.account_type ? ` · ${account.account_type}` : ""}</p></div><span className={`ibkr-health ${healthy ? "ibkr-health--ok" : ""}`}>{healthy && <CheckCircle2 size={17} />}{healthy ? "更新正常" : snapshot.error || report.issue ? "需要关注" : "查看更新状态"}</span></div>
          <Link className="ibkr-status-row" to="/holdings"><div><strong>持仓与现金</strong><small>当前账户数据</small></div><div className="ibkr-row-result">{snapshot.ready && !snapshot.error && !sync.isError && <CheckCircle2 size={17} />}<span>{sync.isError ? "状态暂不可用" : snapshot.label}</span><ChevronRight size={17} /></div></Link>
          <Link className="ibkr-status-row" to={`/transactions?account_ids=${account.id}`}><div><strong>交易与分红</strong><small>{report.ready || reportConfigured ? "历史活动与成本" : "可在连接设置中添加历史报表"}</small></div><div className="ibkr-row-result">{report.ready && !report.issue && !history.isError && <CheckCircle2 size={17} />}<span title={report.detail}>{history.isError ? "状态暂不可用" : report.label}</span><ChevronRight size={17} /></div></Link>
        </section>;
      })}
      {loaded && !readError && accounts.length === 0 && <div className="ibkr-empty"><Landmark size={32} /><h3>{connections.length ? "连接已配置，等待识别账户" : "连接你的 IBKR 账户"}</h3><p>{connections.length ? "完成登录或首次更新后，账户会自动出现在这里。" : "添加历史报表，或连接 Gateway 获取当前持仓与现金。"}</p>{connections.length === 0 && <Button variant="primary" onClick={() => setShowSettings(true)}>添加连接</Button>}</div>}
      {unlinked.length > 0 && accounts.length > 0 && <p className="ibkr-muted">另有 {unlinked.length} 个连接等待首次更新，识别账户后将自动关联。</p>}
      {connections.length > 0 && <>
        <div className="ibkr-auto-row"><div><strong id="ibkr-auto-label">自动更新</strong><small>暂停后仍可手动更新，已开始的任务会继续完成</small></div><button type="button" role="switch" aria-labelledby="ibkr-auto-label" aria-checked={autoEnabled} className={`toggle${autoEnabled ? " toggle--on" : ""}`} disabled={!settings.data || automatic.isPending || isDemoMode} onClick={() => automatic.mutate(!autoEnabled)}><span className="toggle__thumb" /></button></div>
        {automatic.isError && <p className="ibkr-warning" role="alert">自动更新设置未保存，请重试。</p>}
        <footer className="ibkr-card-footer"><Button variant="primary" icon={<RefreshCw size={18} />} loading={update.processing} disabled={isDemoMode || !connections.some((c) => c.enabled)} onClick={() => void update.run(connections)}>{update.processing ? "正在更新" : "立即更新"}</Button><span>{autoEnabled ? "持仓与历史报表按各自周期更新" : "自动更新已暂停"}</span></footer>
      </>}
      {(update.notice || update.jobMessages.length > 0) && <div className="ibkr-update-result" role="status" aria-live="polite">{update.notice && <p>{update.notice}</p>}{update.jobMessages.map((message, index) => <p key={index}>{message}</p>)}</div>}
      {accounts.length > 0 && <p className="ibkr-footnote">同一账户的数据会自动关联</p>}
    </Card>
    {loginNeeded.map((c) => <div key={c.id} className="ibkr-alert ibkr-login-alert"><AlertTriangle size={21} /><div><strong>{c.last_authenticated_at ? "账户需要重新登录" : "账户等待登录"}</strong><p>{connections.some((c) => c.enabled && hasReport(c)) ? "持仓更新需要登录；已配置的历史报表可独立更新。" : "完成 IBKR 登录后，将自动继续更新账户数据。"}{loginNeeded.length > 1 ? `（${c.name}）` : ""}</p></div><Button size="sm" icon={<ExternalLink size={14} />} loading={login.isPending && login.variables?.id === c.id} disabled={isDemoMode || update.processing || providers.isLoading} onClick={() => login.mutate(c)}>打开 IBKR 管理</Button></div>)}
    {showSettings && <IBKRConnectionSettings provider={provider} connections={connections} accounts={accounts} busy={update.processing} feedback={[update.notice, ...update.jobMessages].filter(Boolean)} onClose={() => setShowSettings(false)} onSaved={async (saved) => { await update.run(saved); }} />}
  </>;
}
