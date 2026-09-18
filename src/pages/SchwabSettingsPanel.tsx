import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ExternalLink, RefreshCw } from "lucide-react";
import { api, type SchwabConfig } from "../api/client";
import { Button, Input } from "../components/ui";
import { validBrokerURL, validCredentialPair } from "../data/broker-settings";
import { isDemoMode, openExternal } from "../platform";
import { BrokerDrawer, BrokerFact, BrokerFeedback, BrokerSummary } from "./BrokerSettingsShared";

export default function SchwabSettingsPanel() {
  const [open, setOpen] = useState(false);
  const [awaitingCallback, setAwaitingCallback] = useState(false);
  const status = useQuery({ queryKey: ["schwab-status"], queryFn: api.schwab.status, refetchInterval: 5_000, enabled: !isDemoMode });
  const config = useQuery({ queryKey: ["schwab-config"], queryFn: api.schwab.config, enabled: !isDemoMode });
  const configured = Boolean(config.data?.client_id_configured && config.data?.client_secret_configured);
  const disabled = Boolean(config.data?.connection_id && !config.data.connection_enabled);
  const authenticated = Boolean(!status.isError && !disabled && status.data?.authenticated);
  const loading = !isDemoMode && (config.isPending || status.isPending);
  const failed = config.isError || status.isError;
  const check = useMutation({ mutationFn: async () => {
    const results = await Promise.all([status.refetch(), config.refetch()]);
    if (results.some((r) => r.isError)) throw new Error("check_failed");
  } });
  const label = isDemoMode ? "演示模式" : loading ? "正在检查" : failed ? "暂时无法检查" : disabled ? "连接已停用" : authenticated ? "已授权" : configured ? "等待授权" : "未连接";
  return <>
    <BrokerSummary name="Charles Schwab" subtitle="账户授权与实时行情" status={label} healthy={authenticated} loading={loading || isDemoMode || config.isError} onSettings={() => setOpen(true)} footer={<>
      {!configured && !failed ? <Button variant="primary" disabled={loading || isDemoMode} onClick={() => setOpen(true)}>连接 Schwab</Button>
        : configured && !authenticated && !failed && !disabled ? <Button variant="primary" onClick={() => setOpen(true)}>完成授权</Button>
          : <Button icon={<RefreshCw size={15} />} loading={check.isPending} disabled={isDemoMode || loading} onClick={() => check.mutate()}>检查连接</Button>}
      <span>{disabled ? "连接已停用，请在券商连接管理中启用。" : authenticated ? "授权有效，应用凭据已保存" : configured ? "无需重复填写应用凭据" : "首次连接需要应用凭据和账户授权"}</span>
      {check.isSuccess && !failed && <BrokerFeedback message="连接状态已刷新" />}
      {failed && <BrokerFeedback error message="无法获取最新状态，请检查服务连接后重试。" />}
    </>}>
      <BrokerFact label="应用配置">{config.isError ? "暂不可用" : loading ? "读取中" : configured ? "已保存" : "待配置"}</BrokerFact>
      <BrokerFact label="实时行情">{!authenticated ? "授权后可用" : status.data?.stream.error ? "连接异常" : status.data?.stream.connected ? "已连接" : "等待行情订阅"}</BrokerFact>
    </BrokerSummary>
    {open && config.data && <SchwabDrawer config={config.data} authenticated={authenticated} awaitingCallback={awaitingCallback} onAwaitingChange={setAwaitingCallback} onClose={() => setOpen(false)} />}
  </>;
}

function SchwabDrawer({ config, authenticated, awaitingCallback, onAwaitingChange, onClose }: {
  config: SchwabConfig; authenticated: boolean; awaitingCallback: boolean;
  onAwaitingChange(value: boolean): void; onClose(): void;
}) {
  const client = useQueryClient();
  const configured = config.client_id_configured && config.client_secret_configured;
  const [id, setID] = useState("");
  const [secret, setSecret] = useState("");
  const [redirect, setRedirect] = useState(config.redirect_uri || "https://127.0.0.1:8182/callback");
  const [callback, setCallback] = useState("");
  const [editing, setEditing] = useState(!configured);
  const [authorizationURL, setAuthorizationURL] = useState("");
  const save = useMutation({ mutationFn: async () => {
    const saved = await api.schwab.saveConfig({ client_id: id.trim(), client_secret: secret.trim(), redirect_uri: redirect.trim() });
    client.setQueryData(["schwab-config"], saved);
    setID(""); setSecret(""); setEditing(false); setCallback(""); setAuthorizationURL(""); onAwaitingChange(false);
    await client.invalidateQueries({ queryKey: ["schwab-status"] });
  } });
  const authorize = useMutation({ mutationFn: async () => {
    const { url } = await api.schwab.oauthUrl();
    setAuthorizationURL(url); onAwaitingChange(true);
    await openExternal(url);
  } });
  const exchange = useMutation({ mutationFn: async () => {
    await api.schwab.exchange(callback.trim());
    setCallback(""); setAuthorizationURL(""); onAwaitingChange(false);
    await client.invalidateQueries({ queryKey: ["schwab-status"] });
  } });
  const busy = save.isPending || authorize.isPending || exchange.isPending;
  const canSave = validBrokerURL(redirect, true) && validCredentialPair(id, secret, configured);
  const form = <form className="broker-form" onSubmit={(e) => { e.preventDefault(); if (canSave) save.mutate(); }}>
    <p className="broker-help">在 Schwab Developer Portal 获取应用凭据。{configured ? "留空保留已保存的凭据；更换时请同时填写两项。" : "配置一次后即可继续账户授权。"}</p>
    <fieldset disabled={busy}>
      <label className="broker-field">Client ID<Input type="password" autoComplete="new-password" value={id} onChange={(e) => setID(e.target.value)} placeholder={configured ? "已保存，留空保持不变" : "输入 Client ID"} /></label>
      <label className="broker-field">Client Secret<Input type="password" autoComplete="new-password" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={configured ? "已保存，留空保持不变" : "输入 Client Secret"} /></label>
      <label className="broker-field">回调地址<Input type="url" required value={redirect} onChange={(e) => setRedirect(e.target.value)} /><small>与 Schwab Developer Portal 登记的地址完全一致。</small></label>
    </fieldset>
    {(Boolean(id.trim()) !== Boolean(secret.trim())) && <p className="broker-help">请同时填写 Client ID 和 Client Secret。</p>}
    <Button type="submit" variant="primary" disabled={!canSave || busy} loading={save.isPending}>{configured ? "保存修改" : "保存并继续"}</Button>
    {save.isError && <BrokerFeedback error message="配置保存失败，请检查应用凭据、回调地址和服务连接后重试。" />}
  </form>;
  return <BrokerDrawer title="Charles Schwab" subtitle="连接设置" onClose={onClose}>
    <ol className="broker-steps"><li className={!configured || editing ? "is-current" : ""}><span>{configured ? "✓" : "1"}</span>应用配置</li><li className={configured && !editing ? "is-current" : ""}><span>{authenticated ? "✓" : "2"}</span>账户授权</li></ol>
    {!configured ? form : <>
      <section className="broker-auth">
        {authenticated && !awaitingCallback ? <><CheckCircle2 className="broker-auth-icon" size={27} /><h3>账户已授权</h3><p className="broker-help">可继续使用账户与行情功能。需要更换授权账户时，可重新授权。</p></> : <><h3>{awaitingCallback ? "完成账户授权" : "授权 Schwab 账户"}</h3><p className="broker-help">打开 Schwab 授权页登录。授权后复制浏览器中的完整回调地址，回到这里完成连接。</p></>}
        <Button variant={authenticated && !awaitingCallback ? "default" : "primary"} icon={<ExternalLink size={15} />} loading={authorize.isPending} disabled={busy || editing || !config.connection_enabled} onClick={() => { exchange.reset(); authorize.mutate(); }}>{awaitingCallback ? "重新打开授权页" : authenticated ? "重新授权" : "打开授权页"}</Button>
        {authorizationURL && <a className="broker-text-link" href={authorizationURL} target="_blank" rel="noopener noreferrer">未打开？点击此处前往授权</a>}
        {authorize.isError && <BrokerFeedback error message="未能打开授权页，请检查服务连接后重试。" />}
        {!config.connection_enabled && <BrokerFeedback error message="此连接已停用，请先在券商连接管理中启用。" />}
        {(awaitingCallback || !authenticated) && <form className="broker-form" onSubmit={(e) => { e.preventDefault(); if (callback.trim()) exchange.mutate(); }}>
          <label className="broker-field">授权回调 URL<Input type="url" required autoComplete="off" value={callback} disabled={busy} onChange={(e) => setCallback(e.target.value)} placeholder="粘贴授权后的完整回调地址" /></label>
          <Button type="submit" variant="primary" loading={exchange.isPending} disabled={busy || editing || !config.connection_enabled || !validBrokerURL(callback, true)}>完成授权</Button>
        </form>}
        {exchange.isSuccess && <BrokerFeedback message="账户授权已完成" />}
        {exchange.isError && <BrokerFeedback error message="授权未完成，请检查回调地址；若已过期，请重新打开授权页。" />}
      </section>
      <details className="broker-disclosure" open={editing} onToggle={(e) => setEditing(e.currentTarget.open)}><summary>应用凭据与回调地址</summary>{form}</details>
      {save.isSuccess && <BrokerFeedback message="应用配置已保存" />}
    </>}
  </BrokerDrawer>;
}
