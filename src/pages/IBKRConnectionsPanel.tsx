import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Landmark, LogIn, Plus, RefreshCw, X } from "lucide-react";
import { api, type BrokerConnection, type BrokerConnectionInput, type IBKRGateway } from "../api/client";
import { DataTable, EmptyState, ErrorState, LoadingState, StatusIndicator } from "../components/design-system";
import { Button, SectionTitle } from "../components/ui";
import { isDemoMode, openExternal } from "../platform";
import "./GatewayPage.css";
import "./v2-pages.css";

export default function IBKRConnectionsPanel() {
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const connectionsQuery = useQuery({
    queryKey: ["broker-connections", "IBKR"],
    queryFn: () => api.brokers.connections("IBKR"),
    enabled: !isDemoMode,
    refetchInterval: 10_000,
  });
  const gatewaysQuery = useQuery({
    queryKey: ["ibkr-gateway-options"],
    queryFn: api.ibkr.gateways.list,
    enabled: !isDemoMode,
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["broker-connections"] });
    void queryClient.invalidateQueries({ queryKey: ["broker-accounts"] });
    void queryClient.invalidateQueries({ queryKey: ["portfolio-snapshot"] });
  };
  const notify = (message: string) => {
    setNotice(message);
    window.setTimeout(() => setNotice(null), 2800);
  };
  const connectionAction = useMutation({
    mutationFn: async ({ kind, connection }: { kind: "login" | "sync"; connection: BrokerConnection }) => {
      if (kind === "sync") return api.brokers.syncConnection(connection.id);
      const login = await api.brokers.loginConnection(connection.id);
      if (login.url) await openExternal(login.url);
      return login;
    },
    onSuccess: (_, { kind, connection }) => {
      notify(`${connection.name}：${kind === "login" ? "已打开登录" : "同步已完成"}`);
      invalidate();
    },
    onError: (error) => notify(String(error)),
  });

  return <>
    <section className="settings-connection-section">
      <div className="settings-card__header">
        <SectionTitle title="IBKR 连接" hint={`${connectionsQuery.data?.length ?? 0} 个配置`} />
        <div className="settings-card__actions">
          <Button size="sm" variant="primary" icon={<Plus size={13} />} disabled={isDemoMode} onClick={() => setCreateOpen(true)}>新建连接</Button>
        </div>
      </div>
      {notice && <div className="inline-notice">{notice}</div>}
      {connectionsQuery.isError ? <ErrorState error={connectionsQuery.error} onRetry={() => void connectionsQuery.refetch()} /> : connectionsQuery.isLoading ? <LoadingState label="正在读取 IBKR 连接…" /> : connectionsQuery.data?.length ?
        <DataTable className="connection-table">
          <colgroup><col style={{ width: "22%" }} /><col style={{ width: "18%" }} /><col style={{ width: "36%" }} /><col style={{ width: "12%" }} /><col style={{ width: "12%" }} /></colgroup>
          <thead><tr><th>连接</th><th>Gateway 来源</th><th>Gateway 地址</th><th>状态</th><th className="align-right">操作</th></tr></thead>
          <tbody>{connectionsQuery.data.map((connection) => {
            const gatewayURL = typeof connection.config.gateway_url === "string" ? connection.config.gateway_url : "";
            const managed = gatewaysQuery.data?.find((gateway) => gateway.gateway_url.replace(/\/$/, "") === gatewayURL.replace(/\/$/, ""));
            const pending = connectionAction.isPending && connectionAction.variables?.connection.id === connection.id;
            return <tr key={connection.id}>
              <td><div className="connection-name"><b>{connection.name || connection.connection_key}</b><span>{connection.username || connection.environment}</span></div></td>
              <td><span className={`connection-source connection-source--${managed ? "managed" : "external"}`}>{managed ? managed.name : "外部 Gateway"}</span></td>
              <td><code className="connection-origin">{gatewayURL || "—"}</code></td>
              <td><StatusIndicator state={connection.status === "connected" ? "positive" : "neutral"} label={connection.enabled ? (connection.status === "connected" ? "已连接" : "待登录") : "已停用"} /></td>
              <td className="align-right"><div className="connection-actions"><button className="row-expand" disabled={pending || !connection.enabled} onClick={() => connectionAction.mutate({ kind: "login", connection })}><LogIn size={13} />登录</button><button className="row-expand" disabled={pending || !connection.enabled} onClick={() => connectionAction.mutate({ kind: "sync", connection })}><RefreshCw size={13} />同步</button></div></td>
            </tr>;
          })}</tbody>
        </DataTable>
        : <EmptyState title="还没有 IBKR 连接" description="创建连接时，可以选择已管理的 Gateway，也可以填写外部 Gateway 地址。" />}
    </section>
    {createOpen && <CreateIBKRConnectionDialog gateways={gatewaysQuery.data ?? []} onClose={() => setCreateOpen(false)} onSaved={(connection) => {
      setCreateOpen(false);
      notify(`${connection.name} 已创建`);
      invalidate();
    }} />}
  </>;
}

function CreateIBKRConnectionDialog({ gateways, onClose, onSaved }: { gateways: IBKRGateway[]; onClose: () => void; onSaved: (connection: BrokerConnection) => void }) {
  const enabledGateways = gateways.filter((gateway) => gateway.enabled);
  const [source, setSource] = useState<"managed" | "external">(enabledGateways.length ? "managed" : "external");
  const [gatewayId, setGatewayId] = useState<number | null>(enabledGateways[0]?.id ?? null);
  const [connectionKey, setConnectionKey] = useState(enabledGateways[0] ? `ibkr-${enabledGateways[0].gateway_key}` : "ibkr-external");
  const [name, setName] = useState(enabledGateways[0] ? `IBKR · ${enabledGateways[0].name}` : "IBKR External");
  const [username, setUsername] = useState("");
  const [environment, setEnvironment] = useState("default");
  const [externalURL, setExternalURL] = useState("");
  const [flexQueryID, setFlexQueryID] = useState("");
  const [flexToken, setFlexToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const selectedGateway = enabledGateways.find((gateway) => gateway.id === gatewayId);
  const create = useMutation({
    mutationFn: (input: BrokerConnectionInput) => api.brokers.createConnection("IBKR", input),
    onSuccess: onSaved,
    onError: (reason) => setError(String(reason)),
  });

  const chooseGateway = (id: number) => {
    setGatewayId(id);
    const gateway = enabledGateways.find((item) => item.id === id);
    if (gateway) {
      setConnectionKey(`ibkr-${gateway.gateway_key}`);
      setName(`IBKR · ${gateway.name}`);
    }
  };
  const submit = () => {
    setError(null);
    const gatewayURL = source === "managed" ? selectedGateway?.gateway_url.trim() : externalURL.trim().replace(/\/$/, "");
    if (!gatewayURL) { setError("请选择 Gateway，或填写外部 Gateway 地址。"); return; }
    try {
      const parsed = new URL(gatewayURL);
      if (!/^https?:$/.test(parsed.protocol) || parsed.username || parsed.password || parsed.pathname !== "/" || parsed.search || parsed.hash) throw new Error();
    } catch {
      setError("Gateway 地址必须是完整的 HTTP(S) origin，不能包含路径、参数或凭据。");
      return;
    }
    create.mutate({
      connection_key: connectionKey.trim(), name: name.trim(), username: username.trim(),
      environment, auth_type: "interactive", enabled: true,
      config: { gateway_url: gatewayURL, ...(flexQueryID.trim() ? { flex_query_id: flexQueryID.trim() } : {}) },
      secrets: flexToken.trim() ? { flex_token: flexToken.trim() } : {},
    });
  };

  return <div className="management-modal" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="management-dialog connection-dialog" role="dialog" aria-modal="true" aria-labelledby="connection-dialog-title">
      <header><div><h2 id="connection-dialog-title">新建 IBKR 连接</h2><p>连接只保存 Gateway 地址，不会控制或拥有 Gateway 的生命周期。</p></div><button className="dialog-close" onClick={onClose} aria-label="关闭"><X size={18} /></button></header>
      <div className="management-form-grid">
        <div className="connection-source-picker management-field-wide">
          <button className={source === "managed" ? "is-active" : ""} disabled={!enabledGateways.length} onClick={() => setSource("managed")}><Landmark size={17} /><span><b>使用已有 Gateway</b><small>{enabledGateways.length ? "选择本机已管理实例" : "没有可用实例"}</small></span></button>
          <button className={source === "external" ? "is-active" : ""} onClick={() => setSource("external")}><ExternalLink size={17} /><span><b>使用外部 Gateway</b><small>填写用户指定的地址</small></span></button>
        </div>
        {source === "managed" ? <label className="management-field-wide"><span>已有 Gateway</span><select value={gatewayId ?? ""} onChange={(event) => chooseGateway(Number(event.target.value))}>{enabledGateways.map((gateway) => <option key={gateway.id} value={gateway.id}>{gateway.name} · {gateway.gateway_url}</option>)}</select><small>这里只读取该 Gateway 的当前地址；以后修改 Gateway 地址不会自动改写连接。</small></label>
          : <label className="management-field-wide"><span>外部 Gateway Origin</span><input required type="url" placeholder="https://gateway.example.com:5000" value={externalURL} onChange={(event) => setExternalURL(event.target.value)} /><small>可以是另一台 Traio 服务器或用户自行维护的 Gateway。</small></label>}
        <label><span>连接标识</span><input required pattern="[^ ]+" value={connectionKey} onChange={(event) => setConnectionKey(event.target.value)} /><small>同一券商下必须唯一。</small></label>
        <label><span>显示名称</span><input required value={name} onChange={(event) => setName(event.target.value)} /></label>
        <label><span>IBKR 用户名</span><input value={username} onChange={(event) => setUsername(event.target.value)} placeholder="可选" /></label>
        <label><span>环境</span><select value={environment} onChange={(event) => setEnvironment(event.target.value)}><option value="default">默认</option><option value="paper">Paper</option><option value="live">Live</option></select></label>
        <label><span>Flex Query ID</span><input value={flexQueryID} onChange={(event) => setFlexQueryID(event.target.value)} placeholder="可选" /></label>
        <label><span>Flex Token</span><input type="password" value={flexToken} onChange={(event) => setFlexToken(event.target.value)} placeholder="可选，写入安全配置" /></label>
        {error && <div className="management-error management-field-wide">{error}</div>}
      </div>
      <footer><button className="button-v2" onClick={onClose}>取消</button><button className="button-v2 button-v2--primary" disabled={create.isPending || (source === "managed" && !selectedGateway)} onClick={submit}>{create.isPending ? "创建中…" : "创建连接"}</button></footer>
    </section>
  </div>;
}
