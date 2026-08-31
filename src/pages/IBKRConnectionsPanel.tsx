import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, LogIn, Plus, RefreshCw, X } from "lucide-react";
import { api, type BrokerConnection, type BrokerConnectionInput, type IBKRManagerGateway } from "../api/client";
import { DataTable, EmptyState, ErrorState, LoadingState, StatusIndicator } from "../components/design-system";
import { Button, SectionTitle } from "../components/ui";
import { isDemoMode, openExternal } from "../platform";
import "./GatewayPage.css";
import "./v2-pages.css";

export default function IBKRConnectionsPanel({ managerURL }: { managerURL: string }) {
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
    queryKey: ["ibkr-manager-gateways", managerURL],
    queryFn: api.brokers.ibkrManager.gateways,
    enabled: !isDemoMode && Boolean(managerURL),
    refetchInterval: 10_000,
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
          <Button size="sm" variant="primary" icon={<Plus size={13} />} disabled={isDemoMode || !managerURL} onClick={() => setCreateOpen(true)}>新建连接</Button>
        </div>
      </div>
      {notice && <div className="inline-notice">{notice}</div>}
      {!managerURL && <div className="connection-manager-note">先保存 Gateway Manager 地址，才能选择 Gateway 实例。</div>}
      {gatewaysQuery.isError && <ErrorState error={gatewaysQuery.error} onRetry={() => void gatewaysQuery.refetch()} />}
      {connectionsQuery.isError ? <ErrorState error={connectionsQuery.error} onRetry={() => void connectionsQuery.refetch()} /> : connectionsQuery.isLoading ? <LoadingState label="正在读取 IBKR 连接…" /> : connectionsQuery.data?.length ?
        <DataTable className="connection-table">
          <colgroup><col style={{ width: "20%" }} /><col style={{ width: "16%" }} /><col style={{ width: "32%" }} /><col style={{ width: "12%" }} /><col style={{ width: "20%" }} /></colgroup>
          <thead><tr><th>连接</th><th>Gateway 来源</th><th>Gateway 地址</th><th>状态</th><th className="align-right">操作</th></tr></thead>
          <tbody>{connectionsQuery.data.map((connection) => {
            const gatewayURL = typeof connection.config.gateway_url === "string" ? connection.config.gateway_url : "";
            const managerGatewayID = typeof connection.config.gateway_id === "string" ? connection.config.gateway_id : "";
            const managed = gatewaysQuery.data?.find((gateway) => gateway.id === managerGatewayID);
            const connected = connection.status === "connected" || managed?.status.authenticated === true;
            const pending = connectionAction.isPending && connectionAction.variables?.connection.id === connection.id;
            return <tr key={connection.id}>
              <td><div className="connection-name"><b>{connection.name || connection.connection_key}</b><span>{connection.username || connection.environment}</span></div></td>
              <td><span className={`connection-source connection-source--${managerGatewayID ? "managed" : "external"}`}>{managed?.id || managerGatewayID || "未绑定实例"}</span></td>
              <td><code className="connection-origin">{gatewayURL || "—"}</code></td>
              <td><StatusIndicator state={connection.enabled && connected ? "positive" : "neutral"} label={connection.enabled ? (connected ? "已连接" : "待登录") : "已停用"} /></td>
              <td className="align-right"><div className="connection-actions"><button className="row-expand" disabled={pending || !connection.enabled} onClick={() => connectionAction.mutate({ kind: "login", connection })}><LogIn size={13} />登录</button><button className="row-expand" disabled={pending || !connection.enabled} onClick={() => connectionAction.mutate({ kind: "sync", connection })}><RefreshCw size={13} />同步</button><button className="row-expand" disabled={!managerURL} onClick={() => void openExternal(`${managerURL.replace(/\/$/, "")}/manager/`)}><ExternalLink size={13} />管理</button></div></td>
            </tr>;
          })}</tbody>
        </DataTable>
        : <EmptyState title="还没有 IBKR 连接" description="配置 Gateway Manager 后，新建连接并选择一个具体 Gateway 实例。" />}
    </section>
    {createOpen && <CreateIBKRConnectionDialog gateways={gatewaysQuery.data ?? []} onClose={() => setCreateOpen(false)} onSaved={(connection) => {
      setCreateOpen(false);
      notify(`${connection.name} 已创建`);
      invalidate();
    }} />}
  </>;
}

function CreateIBKRConnectionDialog({ gateways, onClose, onSaved }: { gateways: IBKRManagerGateway[]; onClose: () => void; onSaved: (connection: BrokerConnection) => void }) {
  const availableGateways = gateways.filter((gateway) => gateway.proxy_url);
  const [gatewayId, setGatewayId] = useState(availableGateways[0]?.id ?? "");
  const [connectionKey, setConnectionKey] = useState(availableGateways[0] ? connectionKeyFor(availableGateways[0].id) : "ibkr");
  const [name, setName] = useState(availableGateways[0] ? `IBKR · ${availableGateways[0].id}` : "IBKR");
  const [username, setUsername] = useState("");
  const [environment, setEnvironment] = useState("default");
  const [gatewayProxyToken, setGatewayProxyToken] = useState("");
  const [flexQueryID, setFlexQueryID] = useState("");
  const [flexToken, setFlexToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const selectedGateway = availableGateways.find((gateway) => gateway.id === gatewayId);
  const selectedStatusQuery = useQuery({
    queryKey: ["ibkr-manager-gateway-status", gatewayId],
    queryFn: () => api.brokers.ibkrManager.gatewayStatus(gatewayId),
    enabled: Boolean(gatewayId),
    refetchInterval: 5_000,
  });
  const selectedStatus = selectedStatusQuery.data ?? selectedGateway?.status;
  const create = useMutation({
    mutationFn: (input: BrokerConnectionInput) => api.brokers.createConnection("IBKR", input),
    onSuccess: onSaved,
    onError: (reason) => setError(String(reason)),
  });

  const chooseGateway = (id: string) => {
    setGatewayId(id);
    setGatewayProxyToken("");
    const gateway = availableGateways.find((item) => item.id === id);
    if (gateway) {
      setConnectionKey(connectionKeyFor(gateway.id));
      setName(`IBKR · ${gateway.id}`);
    }
  };
  const submit = () => {
    setError(null);
    const gatewayURL = selectedGateway?.proxy_url?.trim().replace(/\/$/, "");
    if (!selectedGateway || !gatewayURL) { setError("请选择一个已配置公开代理地址的 Gateway 实例。"); return; }
    if (selectedGateway.proxy_token_configured && !gatewayProxyToken.trim()) { setError("该实例启用了代理认证，请填写 Gateway Proxy Token。"); return; }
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
      config: {
        gateway_id: selectedGateway.id,
        ...(flexQueryID.trim() ? { flex_query_id: flexQueryID.trim() } : {}),
      },
      secrets: {
        ...(gatewayProxyToken.trim() ? { gateway_token: gatewayProxyToken.trim() } : {}),
        ...(flexToken.trim() ? { flex_token: flexToken.trim() } : {}),
      },
    });
  };

  return <div className="management-modal" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="management-dialog connection-dialog" role="dialog" aria-modal="true" aria-labelledby="connection-dialog-title">
      <header><div><h2 id="connection-dialog-title">新建 IBKR 连接</h2><p>从已配置的 Gateway Manager 中选择一个具体实例。</p></div><button className="dialog-close" onClick={onClose} aria-label="关闭"><X size={18} /></button></header>
      <div className="management-form-grid">
        <label className="management-field-wide"><span>Gateway 实例</span><select value={gatewayId} onChange={(event) => chooseGateway(event.target.value)} disabled={!availableGateways.length}><option value="" disabled>{availableGateways.length ? "请选择 Gateway" : "没有配置 proxy_url 的 Gateway"}</option>{availableGateways.map((gateway) => <option key={gateway.id} value={gateway.id}>{gateway.id} · {gateway.proxy_url} · {gateway.status.authenticated ? "已登录" : gateway.status.running ? "待登录" : "未运行"}</option>)}</select><small>Traio 保存时会再次从 Manager 解析实例，并写入该实例的 proxy_public_url。</small></label>
        {selectedStatus && <div className="connection-manager-note management-field-wide">实例状态：{selectedStatus.authenticated ? `已登录 · ${selectedStatus.account || "账户未知"}` : selectedStatus.running ? "运行中，等待登录" : "未运行"}{selectedStatus.last_error ? ` · ${selectedStatus.last_error}` : ""}</div>}
        {selectedStatusQuery.isError && <div className="management-error management-field-wide">{String(selectedStatusQuery.error)}</div>}
        {selectedGateway?.proxy_token_configured && <label className="management-field-wide"><span>Gateway Proxy Token</span><input required type="password" autoComplete="off" value={gatewayProxyToken} onChange={(event) => setGatewayProxyToken(event.target.value)} placeholder="该实例配置的 proxy_token" /><small>这是实例代理 Token，不是上方配置的 Manager API Token；将作为连接密钥安全保存。</small></label>}
        <label><span>连接标识</span><input required pattern="[^ ]+" value={connectionKey} onChange={(event) => setConnectionKey(event.target.value)} /><small>同一券商下必须唯一。</small></label>
        <label><span>显示名称</span><input required value={name} onChange={(event) => setName(event.target.value)} /></label>
        <label><span>IBKR 用户名</span><input value={username} onChange={(event) => setUsername(event.target.value)} placeholder="可选" /></label>
        <label><span>环境</span><select value={environment} onChange={(event) => setEnvironment(event.target.value)}><option value="default">默认</option><option value="paper">Paper</option><option value="live">Live</option></select></label>
        <label><span>Flex Query ID</span><input value={flexQueryID} onChange={(event) => setFlexQueryID(event.target.value)} placeholder="可选" /></label>
        <label><span>Flex Token</span><input type="password" value={flexToken} onChange={(event) => setFlexToken(event.target.value)} placeholder="可选，写入安全配置" /></label>
        {error && <div className="management-error management-field-wide">{error}</div>}
      </div>
      <footer><button className="button-v2" onClick={onClose}>取消</button><button className="button-v2 button-v2--primary" disabled={create.isPending || !selectedGateway} onClick={submit}>{create.isPending ? "创建中…" : "创建连接"}</button></footer>
    </section>
  </div>;
}

function connectionKeyFor(gatewayID: string) {
  const normalized = gatewayID.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
  return `ibkr-${normalized || "gateway"}`;
}
