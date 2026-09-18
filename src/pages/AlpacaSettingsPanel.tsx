import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, RefreshCw } from "lucide-react";
import { api, type AlpacaConfig } from "../api/client";
import { Button, Input } from "../components/ui";
import { ALPACA_ENDPOINTS, alpacaEnvironment, environmentLabel, maskedBrokerAccount, validBrokerURL, validCredentialPair } from "../data/broker-settings";
import { isDemoMode } from "../platform";
import { BrokerDrawer, BrokerFact, BrokerFeedback, BrokerSummary } from "./BrokerSettingsShared";

export default function AlpacaSettingsPanel() {
  const [open, setOpen] = useState(false);
  const status = useQuery({ queryKey: ["alpaca-status"], queryFn: api.alpaca.status, refetchInterval: 15_000, enabled: !isDemoMode });
  const config = useQuery({ queryKey: ["alpaca-config"], queryFn: api.alpaca.config, enabled: !isDemoMode });
  const configured = Boolean(config.data?.api_key_configured && config.data?.api_secret_configured);
  const disabled = Boolean(config.data?.connection_id && !config.data.connection_enabled);
  const connected = Boolean(!status.isError && !status.data?.error && !disabled && status.data?.authenticated);
  const loading = !isDemoMode && (config.isPending || status.isPending);
  const failed = config.isError || status.isError || Boolean(status.data?.error);
  const environment = config.data ? environmentLabel[alpacaEnvironment(config.data.base_url)] : "账户连接";
  const check = useMutation({ mutationFn: async () => {
    const results = await Promise.all([status.refetch(), config.refetch()]);
    if (results.some((r) => r.isError)) throw new Error("check_failed");
  } });
  const label = isDemoMode ? "演示模式" : loading ? "正在检查" : failed ? "连接异常" : disabled ? "连接已停用" : connected ? "已连接" : configured ? "等待验证" : "未连接";
  return <>
    <BrokerSummary name="Alpaca" subtitle={`${environment} · 账户与资产数据`} status={label} healthy={connected} loading={loading || isDemoMode || config.isError} onSettings={() => setOpen(true)} footer={<>
      {configured || failed ? <Button icon={<RefreshCw size={15} />} loading={check.isPending} disabled={loading || isDemoMode} onClick={() => check.mutate()}>检查连接</Button> : <Button variant="primary" disabled={loading || isDemoMode} onClick={() => setOpen(true)}>连接 Alpaca</Button>}
      <span>{disabled ? "连接已停用，请在券商连接管理中启用。" : connected ? "凭据已保存，无需重复配置" : configured ? "使用当前环境对应的 API 凭据连接" : "选择账户环境，填写 API 凭据即可连接"}</span>
      {check.isSuccess && !failed && <BrokerFeedback message="连接状态已刷新" />}
      {failed && <BrokerFeedback error message="暂时无法验证账户，请检查当前环境的 API 凭据或稍后重试。" />}
    </>}>
      <BrokerFact label="账户">{connected ? maskedBrokerAccount(status.data?.account_id) : "—"}</BrokerFact>
      <BrokerFact label="账户净值">{connected && status.data?.equity !== undefined ? `${status.data.equity.toLocaleString(undefined, { maximumFractionDigits: 2, minimumFractionDigits: 2 })} ${status.data.currency ?? ""}` : "—"}</BrokerFact>
    </BrokerSummary>
    {open && config.data && <AlpacaDrawer config={config.data} connected={connected} onClose={() => setOpen(false)} />}
  </>;
}

function AlpacaDrawer({ config, connected, onClose }: { config: AlpacaConfig; connected: boolean; onClose(): void }) {
  const client = useQueryClient();
  const configured = config.api_key_configured && config.api_secret_configured;
  const [editing, setEditing] = useState(!configured);
  const [key, setKey] = useState("");
  const [secret, setSecret] = useState("");
  const [url, setURL] = useState(config.base_url || ALPACA_ENDPOINTS.paper);
  const [environment, setEnvironment] = useState(() => alpacaEnvironment(url));
  const [verified, setVerified] = useState<boolean | null>(null);
  const save = useMutation({ mutationFn: async () => {
    setVerified(null);
    const saved = await api.alpaca.saveConfig({ api_key: key.trim(), api_secret: secret.trim(), base_url: url.trim() });
    client.setQueryData(["alpaca-config"], saved);
    setKey(""); setSecret(""); setURL(saved.base_url); setEnvironment(alpacaEnvironment(saved.base_url)); setEditing(false);
    // Saving credentials is distinct from successfully reaching the brokerage account.
    await client.cancelQueries({ queryKey: ["alpaca-status"] });
    try {
      const result = await api.alpaca.status();
      client.setQueryData(["alpaca-status"], result);
      setVerified(Boolean(result.authenticated && !result.error));
    } catch {
      await client.invalidateQueries({ queryKey: ["alpaca-status"] });
      setVerified(false);
    }
  } });
  const changedEnvironment = url.trim().replace(/\/+$/, "") !== config.base_url.trim().replace(/\/+$/, "");
  const canSave = validBrokerURL(url) && validCredentialPair(key, secret, configured);
  const form = <form className="broker-form" onSubmit={(e) => { e.preventDefault(); if (canSave) save.mutate(); }}>
    <fieldset disabled={save.isPending}>
      <label className="broker-field">账户环境<select className="input" value={environment} onChange={(e) => {
        const next = e.target.value as typeof environment;
        setEnvironment(next); setURL(next === "custom" ? config.base_url : ALPACA_ENDPOINTS[next]);
      }}><option value="paper">模拟盘</option><option value="live">实盘</option><option value="custom">自定义地址</option></select><small>使用所选环境对应的 API Key 和 Secret。</small></label>
      {environment === "custom" && <label className="broker-field">API 地址<Input type="url" required value={url} onChange={(e) => setURL(e.target.value)} placeholder="https://…" /></label>}
      {changedEnvironment && <p className="broker-help">保存后将使用新的账户环境；请确认凭据与该环境对应。</p>}
      <label className="broker-field">API Key<Input type="password" autoComplete="new-password" value={key} onChange={(e) => setKey(e.target.value)} placeholder={configured ? "已保存，留空保持不变" : "输入 API Key"} /></label>
      <label className="broker-field">API Secret<Input type="password" autoComplete="new-password" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={configured ? "已保存，留空保持不变" : "输入 API Secret"} /></label>
    </fieldset>
    <p className="broker-help">{configured ? "两项留空可保留原有凭据；更换时请同时填写。" : "凭据保存后无需重复填写。"}</p>
    <Button type="submit" variant="primary" loading={save.isPending} disabled={!canSave}>{save.isPending ? "正在保存并检查" : "保存并检查连接"}</Button>
    {save.isError && <BrokerFeedback error message="保存失败，请检查 API 地址、凭据和服务连接后重试。" />}
  </form>;
  return <BrokerDrawer title="Alpaca" subtitle="连接设置" onClose={onClose}>
    {configured ? <>
      <section className="broker-auth">
        {connected && <CheckCircle2 className="broker-auth-icon" size={27} />}
        <h3>{environmentLabel[alpacaEnvironment(config.base_url)]} · {connected ? "已连接" : "已保存凭据"}</h3>
        <p className="broker-help">{connected ? "账户连接正常。只有更换凭据或账户环境时才需要修改。" : "已保存连接配置，请检查账户环境与凭据是否匹配。"}</p>
      </section>
      <details className="broker-disclosure" open={editing} onToggle={(e) => setEditing(e.currentTarget.open)}><summary>账户环境与 API 凭据</summary>{form}</details>
    </> : form}
    {save.isPending && <BrokerFeedback message="正在保存配置并验证账户连接…" />}
    {verified === true && <BrokerFeedback message="配置已保存，账户连接成功" />}
    {verified === false && <BrokerFeedback error message="配置已保存，但尚未验证成功。请检查凭据是否对应所选环境，或稍后重试。" />}
  </BrokerDrawer>;
}
