import { useRef, useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ExternalLink, X } from "lucide-react";
import { api, type BrokerProvider, type BrokerConnection, type ConnectedBrokerAccount } from "../api/client";
import { connectionError, ibkrManagementURL, isFlex } from "../data/ibkr-settings";
import { Button, Input } from "../components/ui";
import { isDemoMode, openExternal } from "../platform";
import IBKRFlexPanel from "./IBKRFlexPanel";

interface Props {
  provider?: BrokerProvider;
  connections: BrokerConnection[];
  accounts: ConnectedBrokerAccount[];
  busy: boolean;
  feedback: string[];
  onClose(): void;
  onSaved(connections: BrokerConnection[]): Promise<void>;
}

export default function IBKRConnectionSettings({ provider, connections, accounts, busy, feedback, onClose, onSaved }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const client = useQueryClient();
  const managerURL = String(provider?.config.manager_url ?? "");
  const managementURL = ibkrManagementURL(managerURL);
  const [editing, setEditing] = useState(false);
  const [url, setURL] = useState(managerURL);
  const [token, setToken] = useState("");
  const tokenSaved = provider?.configured_secret_keys.includes("manager_api_token") ?? false;
  const gateways = connections.filter((c) => !isFlex(c));
  useEffect(() => {
    const element = dialog.current;
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    element?.showModal();
    return () => { element?.close(); trigger?.focus(); };
  }, []);
  const save = useMutation({
    mutationFn: async () => {
      const parsed = new URL(url.trim());
      if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password || !["", "/", "/manager", "/manager/"].includes(parsed.pathname) || parsed.search || parsed.hash) throw new Error("invalid_manager_url");
      await api.brokers.updateProvider("IBKR", { ...provider?.config, manager_url: parsed.origin }, token.trim() ? { manager_api_token: token.trim() } : null);
      setToken(""); setURL(parsed.origin); setEditing(false);
      await client.invalidateQueries({ queryKey: ["broker-providers"] });
      const imported = await api.brokers.connections("IBKR");
      // Only newly imported defaults are enabled; explicit existing preferences are preserved.
      const saved = await Promise.all(imported.filter((c) => !isFlex(c) && c.enabled).map(async (c) => c.config.activity_history_enabled === undefined
        ? api.history.saveConfig(c.id, { activity_history_enabled: true, activity_history_from: String(c.config.activity_history_from ?? "") }) : c));
      client.setQueryData(["broker-connections", "IBKR"], imported.map((c) => saved.find((s) => s.id === c.id) ?? c));
      await onSaved(saved);
    },
  });
  return <dialog ref={dialog} className="ibkr-drawer" aria-labelledby="ibkr-settings-title" onCancel={onClose} onClick={(e) => { if (e.target === e.currentTarget) { const rect = e.currentTarget.getBoundingClientRect(); if (e.clientX < rect.left) onClose(); } }}>
    <div className="ibkr-drawer-header"><div><h2 id="ibkr-settings-title">连接设置</h2><p className="ibkr-muted">设置一次，后续自动更新</p></div><Button variant="ghost" icon={<X size={20} />} aria-label="关闭连接设置" onClick={onClose} /></div>
    <section className="ibkr-settings-section">
      <div className="ibkr-section-heading"><h3>持仓与现金</h3><span className="ibkr-source">Gateway</span></div>
      {!editing ? <><div className="ibkr-manager-summary"><strong>{gateways.length ? "已配置连接" : managerURL ? "等待识别连接" : "未连接（可选）"}</strong><button className="ibkr-text-button" type="button" disabled={busy || save.isPending} onClick={() => setEditing(true)}>{managerURL ? "修改" : "添加"}</button></div><p className="ibkr-muted">已识别 {accounts.filter((a) => a.connection_ids.some((id) => gateways.some((c) => c.id === id))).length} 个账户</p><p className="ibkr-origin">{managerURL}</p></> : <form className="ibkr-report-form" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <p className="ibkr-muted">连接后自动导入实例和凭据，无需逐个配置。</p>
        <label className="ibkr-field"><span>Gateway Manager 地址</span><Input type="url" required value={url} disabled={busy || save.isPending} onChange={(e) => setURL(e.target.value)} placeholder="https://manager.example.com" /></label>
        <label className="ibkr-field"><span>Manager API Token</span><Input type="password" autoComplete="new-password" required={!tokenSaved} value={token} disabled={busy || save.isPending} onChange={(e) => setToken(e.target.value)} placeholder={tokenSaved ? "已保存，留空保持不变" : "输入 Manager API Token"} /></label>
        <Button type="submit" variant="primary" loading={save.isPending} disabled={busy || isDemoMode || !url.trim() || !(token.trim() || tokenSaved)}>保存并更新</Button>
        {managerURL && <Button type="button" variant="ghost" onClick={() => { setURL(managerURL); setToken(""); setEditing(false); }}>取消修改</Button>}
      </form>}
      {save.isError && <p role="alert" className="ibkr-warning">{String(save.error).includes("invalid_manager_url") ? "请输入 Manager 服务地址，可包含 /manager 路径。" : connectionError(save.error)}</p>}
      {gateways.length > 0 && <details className="ibkr-disclosure"><summary>连接详情<ChevronDown size={16} /></summary><div className="ibkr-advanced-fields">{gateways.map((c) => <div key={c.id}><strong>{c.name}</strong><p className="ibkr-origin">{String(c.config.gateway_url ?? "")}</p><span className="ibkr-muted">{c.enabled ? "已启用" : "已停用"}</span></div>)}</div></details>}
    </section>
    <IBKRFlexPanel connections={connections} accounts={accounts} busy={busy || save.isPending} onSaved={(c) => onSaved([c])} />
    {feedback.length > 0 && <div className="ibkr-update-result" role="status" aria-live="polite">{feedback.map((text, index) => <p key={index}>{text}</p>)}</div>}
    {managementURL && <footer className="ibkr-drawer-footer"><button type="button" className="ibkr-text-button" onClick={() => void openExternal(managementURL)}><ExternalLink size={15} />打开 IBKR 管理</button></footer>}
  </dialog>;
}
