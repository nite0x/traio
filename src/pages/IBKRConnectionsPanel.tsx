import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, LogIn, RefreshCw } from "lucide-react";
import { api, type BrokerConnection } from "../api/client";
import { DataTable, EmptyState, ErrorState, LoadingState, StatusIndicator } from "../components/design-system";
import { SectionTitle } from "../components/ui";
import { isDemoMode, openExternal } from "../platform";
import "./GatewayPage.css";
import "./v2-pages.css";

export default function IBKRConnectionsPanel({ managerURL }: { managerURL: string }) {
  const queryClient = useQueryClient();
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

      </div>
      {notice && <div className="inline-notice">{notice}</div>}
      {!managerURL && <div className="connection-manager-note">保存 Gateway Manager 配置后，会自动导入全部实例及其连接 Token。</div>}
      {gatewaysQuery.isError && <ErrorState error={gatewaysQuery.error} onRetry={() => void gatewaysQuery.refetch()} />}
      {connectionsQuery.isError ? <ErrorState error={connectionsQuery.error} onRetry={() => void connectionsQuery.refetch()} /> : connectionsQuery.isLoading ? <LoadingState label="正在读取 IBKR 连接…" /> : connectionsQuery.data?.length ?
        <DataTable className="connection-table">
          <colgroup><col style={{ width: "20%" }} /><col style={{ width: "16%" }} /><col style={{ width: "32%" }} /><col style={{ width: "12%" }} /><col style={{ width: "20%" }} /></colgroup>
          <thead><tr><th>连接</th><th>Gateway 来源</th><th>Gateway 地址</th><th>状态</th><th className="align-right">操作</th></tr></thead>
          <tbody>{connectionsQuery.data.map((connection) => {
            const gatewayURL = typeof connection.config.gateway_url === "string" ? connection.config.gateway_url : "";
            const managerGatewayID = typeof connection.config.gateway_id === "string" ? connection.config.gateway_id : "";
            const connectionManagerURL = typeof connection.config.manager_url === "string" ? connection.config.manager_url : managerURL;
            const managed = connectionManagerURL === managerURL ? gatewaysQuery.data?.find((gateway) => gateway.id === managerGatewayID) : undefined;
            const connected = connection.status === "connected" || managed?.status.authenticated === true;
            const pending = connectionAction.isPending && connectionAction.variables?.connection.id === connection.id;
            return <tr key={connection.id}>
              <td><div className="connection-name"><b>{connection.name || connection.connection_key}</b><span>{connection.username || connection.environment}</span></div></td>
              <td><span className={`connection-source connection-source--${managerGatewayID ? "managed" : "external"}`}>{managed?.id || managerGatewayID || "未绑定实例"}</span></td>
              <td><code className="connection-origin">{gatewayURL || "—"}</code></td>
              <td><StatusIndicator state={connection.enabled && connected ? "positive" : "neutral"} label={connection.enabled ? (connected ? "已连接" : "待登录") : "已停用"} /></td>
              <td className="align-right"><div className="connection-actions"><button className="row-expand" disabled={pending || !connection.enabled} onClick={() => connectionAction.mutate({ kind: "login", connection })}><LogIn size={13} />登录</button><button className="row-expand" disabled={pending || !connection.enabled} onClick={() => connectionAction.mutate({ kind: "sync", connection })}><RefreshCw size={13} />同步</button><button className="row-expand" disabled={!connectionManagerURL} onClick={() => void openExternal(`${connectionManagerURL.replace(/\/$/, "")}/manager/`)}><ExternalLink size={13} />管理</button></div></td>
            </tr>;
          })}</tbody>
        </DataTable>
        : <EmptyState title="还没有 IBKR 连接" description="保存 Gateway Manager 配置即可自动导入全部实例；新增实例后再次保存即可更新。" />}
    </section>

  </>;
}
