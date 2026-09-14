import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Save, ExternalLink, ServerCog } from "lucide-react";
import { api, Settings, type BrokerProvider } from "../api/client";
import { Card, Button, Input, Toast, SectionTitle, Toggle } from "../components/ui";
import { PageHeader } from "../components/design-system";
import { isDemoMode, openExternal } from "../platform";
import IBKRConnectionsPanel from "./IBKRConnectionsPanel";
import "./SettingsPage.css";

interface SchwabSettings {
  client_id: string;
  client_secret: string;
  redirect_uri: string;
}

const emptySchwabSettings: SchwabSettings = {
  client_id: "",
  client_secret: "",
  redirect_uri: "https://127.0.0.1:8182/callback",
};

interface AlpacaSettings {
  api_key: string;
  api_secret: string;
  base_url: string;
}

const emptyAlpacaSettings: AlpacaSettings = {
  api_key: "",
  api_secret: "",
  base_url: "https://paper-api.alpaca.markets",
};

interface BrokerSyncSettings {
  enabled: boolean;
}

const emptyBrokerSync: BrokerSyncSettings = {
  enabled: true,
};

function readBrokerSync(settings: Settings): BrokerSyncSettings {
  const raw = (settings.broker_sync ?? {}) as Partial<BrokerSyncSettings>;
  return {
    enabled: raw.enabled ?? emptyBrokerSync.enabled,
  };
}

export default function SettingsPage() {
  const queryClient = useQueryClient();
  const { data: schwab, refetch: refetchSchwab } = useQuery({
    queryKey: ["schwab-status"],
    queryFn: api.schwab.status,
    refetchInterval: 5_000,
    enabled: !isDemoMode,
  });
  const { data: schwabConfig, isLoading: isSchwabConfigLoading } = useQuery({
    queryKey: ["schwab-config"],
    queryFn: api.schwab.config,
    enabled: !isDemoMode,
  });
  const { data: alpaca, refetch: refetchAlpaca } = useQuery({
    queryKey: ["alpaca-status"],
    queryFn: api.alpaca.status,
    refetchInterval: 5_000,
    enabled: !isDemoMode,
  });
  const { data: alpacaConfig, isLoading: isAlpacaConfigLoading } = useQuery({
    queryKey: ["alpaca-config"],
    queryFn: api.alpaca.config,
    enabled: !isDemoMode,
  });
  const { data, isLoading } = useQuery({
    queryKey: ["settings"],
    queryFn: api.settings.get,
    enabled: !isDemoMode,
  });
  const providersQuery = useQuery({
    queryKey: ["broker-providers"],
    queryFn: api.brokers.providers,
    enabled: !isDemoMode,
  });
  const ibkrProvider = providersQuery.data?.find((provider) => provider.code === "IBKR");
  const configuredManagerURL = typeof ibkrProvider?.config.manager_url === "string" ? ibkrProvider.config.manager_url : "";
  const managerTokenConfigured = ibkrProvider?.configured_secret_keys.includes("manager_api_token") ?? false;
  const managerHealthQuery = useQuery({
    queryKey: ["ibkr-manager-health", configuredManagerURL],
    queryFn: api.brokers.ibkrManager.health,
    enabled: !isDemoMode && Boolean(configuredManagerURL),
    refetchInterval: 15_000,
  });

  const [schwabSettings, setSchwabSettings] = useState<SchwabSettings>(emptySchwabSettings);
  const [alpacaSettings, setAlpacaSettings] = useState<AlpacaSettings>(emptyAlpacaSettings);
  const [brokerSync, setBrokerSync] = useState<BrokerSyncSettings>(emptyBrokerSync);
  const [managerBaseURL, setManagerBaseURL] = useState("");
  const [managerToken, setManagerToken] = useState("");
  const [schwabCallback, setSchwabCallback] = useState("");
  const [toastMsg, setToastMsg] = useState<{ msg: string; type: "success" | "error" } | null>(null);

  useEffect(() => {
    if (data) setBrokerSync(readBrokerSync(data));
  }, [data]);

  useEffect(() => {
    setManagerBaseURL(configuredManagerURL);
  }, [configuredManagerURL]);

  useEffect(() => {
    if (!schwabConfig) return;
    setSchwabSettings({
      client_id: "",
      client_secret: "",
      redirect_uri: schwabConfig.redirect_uri || emptySchwabSettings.redirect_uri,
    });
  }, [schwabConfig]);

  useEffect(() => {
    if (!alpacaConfig) return;
    setAlpacaSettings({
      api_key: "",
      api_secret: "",
      base_url: alpacaConfig.base_url || emptyAlpacaSettings.base_url,
    });
  }, [alpacaConfig]);

  const saveMut = useMutation({
    mutationFn: (s: Settings) => api.settings.put(s),
    onSuccess: (_, saved) => {
      queryClient.setQueryData(["settings"], saved);
      setBrokerSync(readBrokerSync(saved));
      void refetchAlpaca();
      setToastMsg({ msg: "设置已保存", type: "success" });
      setTimeout(() => setToastMsg(null), 2500);
    },
    onError: (e) => {
      setToastMsg({ msg: String(e), type: "error" });
      setTimeout(() => setToastMsg(null), 4000);
    },
  });

  const saveBrokerSync = (next: BrokerSyncSettings) => {
    if (!data) return;
    saveMut.mutate({
      ...data,
      broker_sync: next,
    });
  };

  const saveManagerMut = useMutation({
    mutationFn: () => api.brokers.updateProvider(
      "IBKR",
      { ...ibkrProvider?.config, manager_url: managerBaseURL.trim() },
      managerToken.trim() ? { manager_api_token: managerToken.trim() } : null,
    ),
    onSuccess: (saved) => {
      queryClient.setQueryData<BrokerProvider[]>(["broker-providers"], (current) =>
        current ? current.map((provider) => provider.code === saved.code ? saved : provider) : [saved]
      );
      void queryClient.invalidateQueries({ queryKey: ["ibkr-manager-health"] });
      void queryClient.invalidateQueries({ queryKey: ["ibkr-manager-gateways"] });
      void queryClient.invalidateQueries({ queryKey: ["broker-connections"] });
      void queryClient.invalidateQueries({ queryKey: ["broker-accounts"] });
      setManagerToken("");
      setToastMsg({ msg: "Manager 配置已保存，全部实例连接与 Token 已同步", type: "success" });
      setTimeout(() => setToastMsg(null), 2500);
    },
    onError: (error) => {
      setToastMsg({ msg: String(error), type: "error" });
      setTimeout(() => setToastMsg(null), 4000);
    },
  });

  const saveSchwabMut = useMutation({
    mutationFn: (settings: SchwabSettings) => api.schwab.saveConfig(settings),
    onSuccess: (saved) => {
      queryClient.setQueryData(["schwab-config"], saved);
      setSchwabSettings({
        client_id: "",
        client_secret: "",
        redirect_uri: saved.redirect_uri || emptySchwabSettings.redirect_uri,
      });
      void refetchSchwab();
      setToastMsg({ msg: "Schwab 配置已安全保存", type: "success" });
      setTimeout(() => setToastMsg(null), 2500);
    },
    onError: (e) => {
      setToastMsg({ msg: String(e), type: "error" });
      setTimeout(() => setToastMsg(null), 4000);
    },
  });

  const saveSchwabSettings = () => {
    saveSchwabMut.mutate(schwabSettings);
  };

  const saveAlpacaMut = useMutation({
    mutationFn: (settings: AlpacaSettings) => api.alpaca.saveConfig(settings),
    onSuccess: (saved) => {
      queryClient.setQueryData(["alpaca-config"], saved);
      setAlpacaSettings({
        api_key: "",
        api_secret: "",
        base_url: saved.base_url || emptyAlpacaSettings.base_url,
      });
      void refetchAlpaca();
      setToastMsg({ msg: "Alpaca 配置已安全保存", type: "success" });
      setTimeout(() => setToastMsg(null), 2500);
    },
    onError: (e) => {
      setToastMsg({ msg: String(e), type: "error" });
      setTimeout(() => setToastMsg(null), 4000);
    },
  });

  const saveAlpacaSettings = () => saveAlpacaMut.mutate(alpacaSettings);

  const exchangeMut = useMutation({
    mutationFn: () => api.schwab.exchange(schwabCallback),
    onSuccess: () => {
      setSchwabCallback("");
      void refetchSchwab();
      setToastMsg({ msg: "Schwab 授权成功", type: "success" });
    },
    onError: (e) => setToastMsg({ msg: String(e), type: "error" }),
  });

  const openSchwabAuthorization = async () => {
    try {
      const saved = await api.schwab.saveConfig(schwabSettings);
      queryClient.setQueryData(["schwab-config"], saved);
      setSchwabSettings({
        client_id: "",
        client_secret: "",
        redirect_uri: saved.redirect_uri || emptySchwabSettings.redirect_uri,
      });
      const { url } = await api.schwab.oauthUrl();
      await openExternal(url);
    } catch (e) {
      const message = e instanceof TypeError && String(e).includes("Load failed")
        ? "无法连接 Traio 后端，请使用 make tauri-dev 启动应用"
        : String(e);
      setToastMsg({ msg: message, type: "error" });
    }
  };

  const schwabCredentialsConfigured = Boolean(
    schwabConfig?.client_id_configured && schwabConfig?.client_secret_configured,
  );
  const schwabCredentialsEntered = Boolean(
    schwabSettings.client_id.trim() && schwabSettings.client_secret.trim(),
  );
  const canSaveSchwab = Boolean(
    schwabSettings.redirect_uri.trim() && (schwabCredentialsConfigured || schwabCredentialsEntered),
  );
  const alpacaCredentialsConfigured = Boolean(
    alpacaConfig?.api_key_configured && alpacaConfig?.api_secret_configured,
  );
  const alpacaCredentialsEntered = Boolean(
    alpacaSettings.api_key.trim() && alpacaSettings.api_secret.trim(),
  );
  const canSaveAlpaca = Boolean(
    alpacaSettings.base_url.trim() && (alpacaCredentialsConfigured || alpacaCredentialsEntered),
  );
  const canSaveManager = Boolean(managerBaseURL.trim());
  const openManager = () => {
    if (configuredManagerURL) void openExternal(`${configuredManagerURL.replace(/\/$/, "")}/manager/`);
  };

  return (
    <div className="page">
      <PageHeader title="设置" subtitle="券商认证、Gateway 管理与默认配置" />

      {isDemoMode && <div className="settings-demo-note">Web Demo 模式不读取或保存本地凭证。配置 <span className="mono">VITE_API_BASE</span> 后可连接真实服务。</div>}

      {toastMsg && <Toast message={toastMsg.msg} type={toastMsg.type} />}

      <Card className="settings-card">
        <div className="settings-card__header">
          <SectionTitle
            title="IBKR 账户自动同步"
            hint={brokerSync.enabled
              ? "账户、现金、持仓与当日表现会定时独立同步"
              : "自动同步已关闭"}
          />
          <div className="settings-card__actions">
            <Button icon={<ServerCog size={14} />} disabled={!configuredManagerURL} onClick={openManager}>打开 Gateway 管理</Button>
          </div>
        </div>

        <div className="settings-manager-config">
          <label className="settings-field">
            <span className="settings-field__label">Gateway Manager 地址</span>
            <Input
              className="mono"
              type="url"
              value={managerBaseURL}
              onChange={(event) => setManagerBaseURL(event.target.value)}
              placeholder="https://manager.example.com:8088"
              disabled={providersQuery.isLoading || saveManagerMut.isPending}
            />
            <span className="settings-field__hint">填写 Manager 服务的 HTTP(S) origin，不包含 /manager 或其他路径</span>
          </label>
          <label className="settings-field">
            <span className="settings-field__label">Manager API Token</span>
            <Input
              className="mono"
              type="password"
              autoComplete="off"
              value={managerToken}
              onChange={(event) => setManagerToken(event.target.value)}
              placeholder={managerTokenConfigured ? "已配置；留空则保持不变" : "填写 Manager API Token，自动获取实例连接"}
              disabled={providersQuery.isLoading || saveManagerMut.isPending}
            />
            <span className="settings-field__hint">自动获取并保存全部实例的地址和 Token，供连接与同步直接使用；Token 不会回显</span>
          </label>
          <div className="settings-manager-config__action">
            <span>{managerHealthQuery.data?.status === "ok" ? "Manager 在线" : configuredManagerURL ? "Manager 状态待确认" : "保存后自动导入全部实例连接"}</span>
            <Button
              variant="primary"
              size="sm"
              icon={<Save size={13} />}
              loading={saveManagerMut.isPending}
              disabled={!canSaveManager}
              onClick={() => saveManagerMut.mutate()}
            >
              保存并同步实例
            </Button>
          </div>
        </div>
        {providersQuery.isError && <div className="settings-json-error">{String(providersQuery.error)}</div>}
        {managerHealthQuery.isError && <div className="settings-json-error">{String(managerHealthQuery.error)}</div>}

        <div className="settings-card__divider" />
        <div className="settings-sync-list">
          <Toggle
            id="sync-master"
            checked={brokerSync.enabled}
            disabled={isLoading || !data || saveMut.isPending}
            label="启用自动同步"
            hint="关闭后后台定时同步与手动触发同步都会跳过"
            onChange={(enabled) => saveBrokerSync({ ...brokerSync, enabled })}
          />
        </div>

        <div className="settings-card__divider" />
        <IBKRConnectionsPanel managerURL={configuredManagerURL} />
      </Card>

      <Card className="settings-card">
        <div className="settings-card__header">
          <SectionTitle
            title="Charles Schwab"
            hint={schwab?.authenticated
              ? `已授权 · Streamer ${schwab.stream.connected ? "已连接" : "等待订阅"}`
              : "配置 Client ID 与 Client Secret 后完成授权"}
          />
          <div className="settings-card__actions">
            <Button
              variant="primary"
              size="sm"
              icon={<Save size={13} />}
              loading={saveSchwabMut.isPending}
              disabled={isLoading || isSchwabConfigLoading || !canSaveSchwab}
              onClick={saveSchwabSettings}
            >
              保存 Schwab 配置
            </Button>
            <Button
              variant="default"
              size="sm"
              icon={<ExternalLink size={13} />}
              disabled={isLoading || isSchwabConfigLoading || !canSaveSchwab || saveSchwabMut.isPending}
              onClick={openSchwabAuthorization}
            >
              打开授权页
            </Button>
          </div>
        </div>

        <div className="settings-form">
          <label className="settings-field">
            <span className="settings-field__label">Client ID</span>
            <Input
              className="mono"
              type="password"
              autoComplete="off"
              value={schwabSettings.client_id}
              onChange={(event) => setSchwabSettings({
                ...schwabSettings,
                client_id: event.target.value,
              })}
              placeholder={schwabConfig?.client_id_configured ? "********" : "Schwab Developer Portal Client ID"}
            />
          </label>
          <label className="settings-field">
            <span className="settings-field__label">Client Secret</span>
            <Input
              className="mono"
              type="password"
              autoComplete="off"
              value={schwabSettings.client_secret}
              onChange={(event) => setSchwabSettings({
                ...schwabSettings,
                client_secret: event.target.value,
              })}
              placeholder={schwabConfig?.client_secret_configured ? "********" : "Schwab Developer Portal Client Secret"}
            />
          </label>
          <label className="settings-field">
            <span className="settings-field__label">回调地址</span>
            <select
              className="input mono"
              value={schwabSettings.redirect_uri}
              onChange={(event) => setSchwabSettings({
                ...schwabSettings,
                redirect_uri: event.target.value,
              })}
            >
              <option value="https://127.0.0.1:8182/callback">
                https://127.0.0.1:8182/callback
              </option>
              <option value="https://127.0.0.1:8183/callback">
                https://127.0.0.1:8183/callback
              </option>
            </select>
            <span className="settings-field__hint">
              必须与 Schwab Developer Portal 中登记的回调地址完全一致
            </span>
          </label>
        </div>

        <div className="settings-callback">
          <Input
            className="mono settings-callback__input"
            value={schwabCallback}
            onChange={(event) => setSchwabCallback(event.target.value)}
            placeholder="授权完成后，粘贴浏览器地址栏中的完整回调 URL"
          />
          <Button
            variant="primary"
            size="sm"
            loading={exchangeMut.isPending}
            disabled={!schwabCallback.trim()}
            onClick={() => exchangeMut.mutate()}
          >
            完成授权
          </Button>
        </div>
        {schwab?.stream.error && (
          <div className="settings-json-error" style={{ marginTop: 12 }}>
            {schwab.stream.error}
          </div>
        )}
      </Card>

      <Card className="settings-card">
        <div className="settings-card__header">
          <SectionTitle
            title="Alpaca Paper"
            hint={alpaca?.configured
              ? `已连接 · 账户 ${alpaca.account_id ?? "—"} · 净值 ${alpaca.equity?.toLocaleString() ?? "—"} ${alpaca.currency ?? ""}`
              : "填写 Paper API Key 与 Secret 后保存"}
          />
          <div className="settings-card__actions">
            <Button
              variant="primary"
              size="sm"
              icon={<Save size={13} />}
              loading={saveAlpacaMut.isPending}
              disabled={isLoading || isAlpacaConfigLoading || !canSaveAlpaca}
              onClick={saveAlpacaSettings}
            >
              保存 Alpaca 配置
            </Button>
          </div>
        </div>

        <div className="settings-form">
          <label className="settings-field">
            <span className="settings-field__label">API Key</span>
            <Input
              className="mono"
              value={alpacaSettings.api_key}
              onChange={(event) => setAlpacaSettings({
                ...alpacaSettings,
                api_key: event.target.value,
              })}
              placeholder={alpacaConfig?.api_key_configured ? "已配置；留空则保持不变" : "Alpaca Paper API Key ID"}
            />
          </label>
          <label className="settings-field">
            <span className="settings-field__label">API Secret</span>
            <Input
              className="mono"
              type="password"
              autoComplete="off"
              value={alpacaSettings.api_secret}
              onChange={(event) => setAlpacaSettings({
                ...alpacaSettings,
                api_secret: event.target.value,
              })}
              placeholder={alpacaConfig?.api_secret_configured ? "已配置；留空则保持不变" : "Alpaca Paper API Secret"}
            />
          </label>
          <label className="settings-field">
            <span className="settings-field__label">Endpoint</span>
            <Input
              className="mono"
              value={alpacaSettings.base_url}
              onChange={(event) => setAlpacaSettings({
                ...alpacaSettings,
                base_url: event.target.value,
              })}
              placeholder="https://paper-api.alpaca.markets"
            />
            <span className="settings-field__hint">
              Paper 默认 https://paper-api.alpaca.markets；实盘用 https://api.alpaca.markets
            </span>
          </label>
        </div>
        {alpaca?.error && (
          <div className="settings-json-error" style={{ marginTop: 12 }}>
            {alpaca.error}
          </div>
        )}
      </Card>

    </div>
  );
}
