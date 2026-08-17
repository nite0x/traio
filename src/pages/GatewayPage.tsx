import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft, Download, ExternalLink, LogIn, Pencil, Play, Plus, RefreshCw,
  RotateCcw, Server, Square, Trash2, X,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { api, type IBKRGateway, type IBKRGatewayInput, type IBKRGatewayStatus } from "../api/client";
import { EmptyState, ErrorState, LoadingState, MetricItem, PageHeader, SummaryStrip } from "../components/design-system";
import { isDemoMode, openExternal } from "../platform";
import "./v2-pages.css";
import "./GatewayPage.css";

interface GatewaySnapshot {
  gateway: IBKRGateway;
  status?: IBKRGatewayStatus;
  statusError?: string;
}

type GatewayOperation = "start" | "reconnect" | "upgrade" | "rollback";

const defaultGatewayPort = import.meta.env.DEV ? 5680 : 5780;

async function loadGateways(): Promise<GatewaySnapshot[]> {
  const gateways = await api.ibkr.gateways.list();
  return Promise.all(gateways.map(async (gateway) => {
    if (!gateway.enabled) return { gateway };
    try {
      return { gateway, status: await api.ibkr.gateways.status(gateway.id) };
    } catch (error) {
      return { gateway, statusError: error instanceof Error ? error.message : String(error) };
    }
  }));
}

function duration(seconds: number | undefined) {
  if (!seconds) return "—";
  if (seconds < 60) return `${seconds} 秒`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)} 分钟`;
  const hours = Math.floor(seconds / 3600);
  return hours < 24 ? `${hours} 小时` : `${Math.floor(hours / 24)} 天 ${hours % 24} 小时`;
}

export default function GatewayPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [editor, setEditor] = useState<IBKRGateway | "new" | null>(null);
  const [stopTarget, setStopTarget] = useState<IBKRGateway | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const gatewaysQuery = useQuery({
    queryKey: ["ibkr-gateways"],
    queryFn: loadGateways,
    enabled: !isDemoMode,
    refetchInterval: 15_000,
  });

  const notify = (message: string) => {
    setNotice(message);
    window.setTimeout(() => setNotice(null), 3200);
  };
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["ibkr-gateways"] });
  const operation = useMutation({
    mutationFn: ({ kind, gateway }: { kind: GatewayOperation; gateway: IBKRGateway }) => {
      if (kind === "start") return api.ibkr.gateways.start(gateway.id);
      if (kind === "reconnect") return api.ibkr.gateways.reconnect(gateway.id);
      if (kind === "upgrade") return api.ibkr.gateways.upgrade(gateway.id);
      return api.ibkr.gateways.rollback(gateway.id);
    },
    onSuccess: (_, { kind, gateway }) => {
      const label = { start: "启动", reconnect: "重连", upgrade: "升级", rollback: "回滚" }[kind];
      notify(`${gateway.name}：${label}操作已提交`);
      refresh();
    },
    onError: (error) => notify(String(error)),
  });
  const stop = useMutation({
    mutationFn: ({ gateway, keepSession }: { gateway: IBKRGateway; keepSession: boolean }) =>
      api.ibkr.gateways.stop(gateway.id, keepSession),
    onSuccess: (_, { gateway, keepSession }) => {
      notify(`${gateway.name}：${keepSession ? "已保留 Session 并分离" : "已完全停止"}`);
      setStopTarget(null);
      refresh();
    },
    onError: (error) => notify(String(error)),
  });
  const remove = useMutation({
    mutationFn: async (gateway: IBKRGateway) => {
      const defaults = await api.ibkr.gateways.defaults(gateway.gateway_key);
      const deleteFiles = defaults.gateway_dir === gateway.gateway_dir;
      const message = deleteFiles
        ? `删除「${gateway.name}」及其托管安装目录？\n\n${gateway.gateway_dir}\n\n此操作不可撤销。`
        : `删除「${gateway.name}」的管理记录？\n\n自定义目录不会被删除：\n${gateway.gateway_dir}`;
      if (!window.confirm(message)) return false;
      await api.ibkr.gateways.delete(gateway.id, deleteFiles);
      return true;
    },
    onSuccess: (deleted, gateway) => {
      if (!deleted) return;
      notify(`${gateway.name} 已删除`);
      refresh();
    },
    onError: (error) => notify(String(error)),
  });

  const snapshots = gatewaysQuery.data ?? [];
  const summary = useMemo(() => ({
    running: snapshots.filter(({ status }) => status?.running).length,
    authenticated: snapshots.filter(({ status }) => status?.authenticated).length,
    attention: snapshots.filter(({ gateway, status, statusError }) => gateway.enabled && (statusError || !status?.running || !status?.authenticated || status?.last_error)).length,
  }), [snapshots]);

  if (!isDemoMode && gatewaysQuery.isLoading) return <LoadingState label="正在读取 Gateway…" />;
  if (!isDemoMode && gatewaysQuery.isError) return <ErrorState error={gatewaysQuery.error} onRetry={() => void gatewaysQuery.refetch()} />;

  const run = (kind: GatewayOperation, gateway: IBKRGateway) => {
    if (kind === "upgrade" && !window.confirm(`升级「${gateway.name}」？Gateway 将短暂停止。`)) return;
    if (kind === "rollback" && !window.confirm(`将「${gateway.name}」回滚到上一版本？`)) return;
    operation.mutate({ kind, gateway });
  };

  return (
    <div className="page v2-page gateway-page">
      <PageHeader
        title="IBKR Gateway"
        subtitle="管理本机 Gateway 实例；券商连接只使用 Gateway 地址"
        showSync={false}
        actions={<>
          <button className="button-v2" onClick={() => navigate("/settings")}><ArrowLeft size={14} />返回设置</button>
          <button className="button-v2" disabled={isDemoMode || gatewaysQuery.isFetching} onClick={() => void gatewaysQuery.refetch()}><RefreshCw size={14} className={gatewaysQuery.isFetching ? "spin" : ""} />刷新</button>
          <button className="button-v2 button-v2--primary" disabled={isDemoMode} onClick={() => setEditor("new")}><Plus size={14} />新建 Gateway</button>
        </>}
      />
      {notice && <div className="inline-notice">{notice}</div>}
      {isDemoMode && <div className="settings-demo-note">Demo 模式不连接本机 Gateway 服务。</div>}
      <SummaryStrip>
        <MetricItem label="Gateway 总数" value={snapshots.length} hint="独立管理实例" />
        <MetricItem label="正在运行" value={summary.running} hint="进程在线" />
        <MetricItem label="已认证" value={summary.authenticated} hint="IBKR Session 有效" />
        <MetricItem label="需要关注" value={summary.attention} hint="未运行、未登录或异常" tone={summary.attention ? "negative" : "default"} />
      </SummaryStrip>

      <section className="gateway-grid" aria-label="Gateway 实例">
        {snapshots.map(({ gateway, status, statusError }) => {
          const busy = (operation.isPending && operation.variables?.gateway.id === gateway.id)
            || (stop.isPending && stop.variables?.gateway.id === gateway.id)
            || (remove.isPending && remove.variables?.id === gateway.id);
          return (
            <article className="gateway-card-v2" key={gateway.id}>
              <header>
                <div className="gateway-card-v2__identity">
                  <span className="gateway-card-v2__icon"><Server size={18} /></span>
                  <div><h2>{gateway.name}</h2><code>{gateway.gateway_key}</code></div>
                </div>
                <div className="gateway-pills">
                  <span className={`gateway-pill gateway-pill--${gateway.enabled && status?.running ? "good" : "muted"}`}>{gateway.enabled ? (status?.running ? "运行中" : "未运行") : "已停用"}</span>
                  {gateway.enabled && <span className={`gateway-pill gateway-pill--${status?.authenticated ? "good" : "warn"}`}>{status?.authenticated ? "已认证" : "待登录"}</span>}
                  <span className="gateway-pill gateway-pill--info">{gateway.lifecycle === "persistent" ? "Persistent" : "Managed"}</span>
                </div>
              </header>
              <div className="gateway-card-v2__origin">{gateway.gateway_url}</div>
              <div className="gateway-card-v2__dir">{gateway.gateway_dir}</div>
              <dl className="gateway-metrics">
                <div><dt>运行状态</dt><dd>{status?.state ?? (gateway.enabled ? "读取中" : "已停用")}</dd></div>
                <div><dt>认证账户</dt><dd>{status?.account || (status?.authenticated ? "已认证" : "—")}</dd></div>
                <div><dt>当前版本</dt><dd>{status?.installed_version || "未安装"}</dd></div>
                <div><dt>Session 时长</dt><dd>{duration(status?.session_age_seconds)}</dd></div>
              </dl>
              {(statusError || status?.last_error) && <div className="gateway-card-v2__error">{statusError || status?.last_error}</div>}
              <footer>
                {status?.running
                  ? <button className="button-v2 button-v2--primary" disabled={busy || !gateway.enabled} onClick={() => void openExternal(status.login_url || `${gateway.gateway_url}/sso/Login`)}><LogIn size={13} />打开登录</button>
                  : <button className="button-v2 button-v2--primary" disabled={busy || !gateway.enabled} onClick={() => run("start", gateway)}><Play size={13} />启动</button>}
                <button className="button-v2" disabled={busy || !status?.running} onClick={() => run("reconnect", gateway)}><RefreshCw size={13} />重连</button>
                <button className="button-v2" disabled={busy || !status?.running} onClick={() => setStopTarget(gateway)}><Square size={12} />停止</button>
                <button className="button-v2" disabled={busy || !gateway.enabled} onClick={() => run("upgrade", gateway)}><Download size={13} />升级</button>
                <button className="button-v2" disabled={busy || !status?.rollback_available} onClick={() => run("rollback", gateway)}><RotateCcw size={13} />回滚</button>
                <span className="gateway-action-spacer" />
                <button className="button-v2" disabled={busy} onClick={() => setEditor(gateway)}><Pencil size={13} />编辑</button>
                <button className="button-v2 gateway-danger-button" disabled={busy} onClick={() => remove.mutate(gateway)}><Trash2 size={13} />删除</button>
              </footer>
            </article>
          );
        })}
        {!snapshots.length && <EmptyState title="还没有 Gateway" description="创建本机 Gateway 后，IBKR 连接可以选择使用它的地址。" />}
      </section>

      {editor && <GatewayEditor gateway={editor === "new" ? undefined : editor} onClose={() => setEditor(null)} onSaved={(message) => { setEditor(null); notify(message); refresh(); }} />}
      {stopTarget && <StopDialog gateway={stopTarget} busy={stop.isPending} onClose={() => setStopTarget(null)} onStop={(keepSession) => stop.mutate({ gateway: stopTarget, keepSession })} />}
    </div>
  );
}

function GatewayEditor({ gateway, onClose, onSaved }: { gateway?: IBKRGateway; onClose: () => void; onSaved: (message: string) => void }) {
  const [form, setForm] = useState<IBKRGatewayInput>(() => gateway ? {
    gateway_key: gateway.gateway_key, name: gateway.name, gateway_url: gateway.gateway_url,
    gateway_dir: gateway.gateway_dir, gateway_port: gateway.gateway_port,
    lifecycle: gateway.lifecycle, enabled: gateway.enabled,
  } : {
    gateway_key: "local", name: "Local Gateway", gateway_url: `https://localhost:${defaultGatewayPort}`,
    gateway_dir: "", gateway_port: defaultGatewayPort, lifecycle: "managed", enabled: true,
  });
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (input: IBKRGatewayInput) => gateway ? api.ibkr.gateways.update(gateway.id, input) : api.ibkr.gateways.create(input),
    onSuccess: (saved) => onSaved(`${saved.name} 已${gateway ? "更新" : "创建"}`),
    onError: (reason) => setError(String(reason)),
  });

  useEffect(() => {
    if (gateway) return;
    void api.ibkr.gateways.defaults("local").then((defaults) => {
      setForm((current) => ({
        ...current,
        gateway_dir: defaults.gateway_dir,
        gateway_port: defaults.gateway_port,
        gateway_url: defaults.gateway_url,
        lifecycle: defaults.lifecycle,
      }));
    }).catch((reason) => setError(String(reason)));
  }, [gateway]);

  const applyDefaults = () => {
    if (gateway || !form.gateway_key.trim()) return;
    void api.ibkr.gateways.defaults(form.gateway_key.trim()).then((defaults) => {
      setForm((current) => ({
        ...current,
        gateway_dir: defaults.gateway_dir,
        gateway_port: defaults.gateway_port,
        gateway_url: defaults.gateway_url,
      }));
    }).catch((reason) => setError(String(reason)));
  };
  const update = <K extends keyof IBKRGatewayInput>(key: K, value: IBKRGatewayInput[K]) => setForm((current) => ({ ...current, [key]: value }));

  return (
    <div className="management-modal" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <form className="management-dialog" onSubmit={(event) => { event.preventDefault(); setError(null); save.mutate(form); }}>
        <header><div><h2>{gateway ? `编辑 ${gateway.name}` : "新建 Gateway"}</h2><p>这里只管理本机 Gateway 的安装和生命周期。</p></div><button className="dialog-close" type="button" onClick={onClose} aria-label="关闭"><X size={18} /></button></header>
        <div className="management-form-grid">
          <label><span>唯一标识</span><input required disabled={!!gateway} pattern="[A-Za-z0-9._-]+" value={form.gateway_key} onChange={(e) => update("gateway_key", e.target.value)} onBlur={applyDefaults} /><small>创建后不可修改。</small></label>
          <label><span>显示名称</span><input required value={form.name} onChange={(e) => update("name", e.target.value)} /></label>
          <label><span>端口</span><input required type="number" min="1" max="65535" value={form.gateway_port} onChange={(e) => { const port = Number(e.target.value); update("gateway_port", port); if (/^https?:\/\/(localhost|127\.0\.0\.1):\d+$/.test(form.gateway_url)) update("gateway_url", `https://localhost:${port}`); }} /></label>
          <label><span>生命周期</span><select value={form.lifecycle} onChange={(e) => update("lifecycle", e.target.value as IBKRGatewayInput["lifecycle"])}><option value="managed">Managed · 应用退出时停止</option><option value="persistent">Persistent · 保留 Session</option></select></label>
          <label className="management-field-wide"><span>Gateway Origin</span><input required type="url" value={form.gateway_url} onChange={(e) => update("gateway_url", e.target.value)} /><small>必须是 localhost 或回环地址，且端口一致。</small></label>
          <label className="management-field-wide"><span>安装目录</span><input required value={form.gateway_dir} onChange={(e) => update("gateway_dir", e.target.value)} /><small>默认目录由 Traio 根据唯一标识生成，也可以指定其他绝对路径。</small></label>
          <label className="management-check management-field-wide"><input type="checkbox" checked={form.enabled} onChange={(e) => update("enabled", e.target.checked)} /><span>启用并加载到 Gateway Runtime</span></label>
          {error && <div className="management-error management-field-wide">{error}</div>}
        </div>
        <footer><button className="button-v2" type="button" onClick={onClose}>取消</button><button className="button-v2 button-v2--primary" disabled={save.isPending} type="submit">{save.isPending ? "保存中…" : "保存 Gateway"}</button></footer>
      </form>
    </div>
  );
}

function StopDialog({ gateway, busy, onClose, onStop }: { gateway: IBKRGateway; busy: boolean; onClose: () => void; onStop: (keepSession: boolean) => void }) {
  return (
    <div className="management-modal" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="management-dialog management-dialog--small" role="dialog" aria-modal="true" aria-labelledby="stop-title">
        <header><div><h2 id="stop-title">停止 {gateway.name}</h2><p>Gateway 管理与 IBKR 连接独立；停止进程不会删除连接配置。</p></div><button className="dialog-close" onClick={onClose} aria-label="关闭"><X size={18} /></button></header>
        <div className="stop-choice-grid">
          <button disabled={busy} onClick={() => onStop(true)}><ExternalLink size={18} /><b>保留登录 Session</b><span>Traio 与进程分离，之后可以重新接管。</span></button>
          <button disabled={busy} onClick={() => onStop(false)}><Square size={17} /><b>完全停止进程</b><span>结束该实例，当前登录 Session 将失效。</span></button>
        </div>
        <footer><button className="button-v2" disabled={busy} onClick={onClose}>取消</button></footer>
      </section>
    </div>
  );
}
