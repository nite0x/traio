import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ExternalLink, RefreshCw, Trash2 } from "lucide-react";
import { api, type TiingoConfig } from "../api/client";
import { Button, Input } from "../components/ui";
import {
  buildTiingoSaveInput,
  configuredTiingo,
  marketDataErrorMessage,
  tiingoAttribution,
} from "../data/market-data";
import { isDemoMode } from "../platform";
import { fmt } from "../utils/fmt";
import { BrokerDrawer, BrokerFact, BrokerFeedback, BrokerSummary } from "./BrokerSettingsShared";

const configKey = ["market-data", "tiingo", "config"] as const;

function configScopeLabel(scope?: string) {
  if (!scope) return "未提供";
  return scope === "deployment" ? "当前部署 / 工作区" : scope;
}

export default function TiingoSettingsPanel() {
  const [open, setOpen] = useState(false);
  const config = useQuery({ queryKey: configKey, queryFn: api.marketData.tiingo.config, enabled: !isDemoMode, retry: false });
  const configured = configuredTiingo(config.data);
  const enabled = Boolean(config.data?.enabled);
  const available = Boolean(config.data?.available);
  const status = isDemoMode ? "演示模式" : config.isPending ? "正在检查" : config.isError ? "读取失败" : available ? "已启用" : configured ? "已停用" : "未配置";

  return <>
    <BrokerSummary
      name="历史行情"
      subtitle="Tiingo 日终数据 · 部署/工作区级配置"
      status={status}
      healthy={available}
      loading={config.isPending}
      onSettings={() => setOpen(true)}
      footer={<>
        <Button
          variant={configured ? "default" : "primary"}
          disabled={isDemoMode || config.isPending || config.isError}
          onClick={() => setOpen(true)}
        >{configured ? "管理 Tiingo" : "连接 Tiingo"}</Button>
        <span>{configured ? "Token 由当前部署的工作区配置，不会在页面中回显" : "用于历史 K 线和日终估值；Yahoo 仅作临时冗余"}</span>
      </>}
    >
      <BrokerFact label="主数据源">Tiingo 日终行情</BrokerFact>
      <BrokerFact label="冗余策略">Yahoo 临时回退</BrokerFact>
      <BrokerFact label="服务状态">{enabled ? "已启用" : "已停用"}</BrokerFact>
      <BrokerFact label="公共行情原始数据处理模式">{config.data?.license_mode === "licensed_persistence" ? "许可持久化" : "临时处理"}</BrokerFact>
      <BrokerFact label="配置作用域">{configScopeLabel(config.data?.scope)}</BrokerFact>
      <BrokerFact label="最近验证">{fmt.dateTime(config.data?.last_verified_at)}</BrokerFact>
    </BrokerSummary>
    {open && !isDemoMode && !config.isPending && <TiingoDrawer config={config.data} onClose={() => setOpen(false)} />}
  </>;
}

function TiingoDrawer({ config, onClose }: { config?: TiingoConfig; onClose(): void }) {
  const client = useQueryClient();
  const configured = configuredTiingo(config);
  const [token, setToken] = useState("");
  const [baseURL, setBaseURL] = useState(config?.base_url ?? "https://api.tiingo.com");
  const [enabled, setEnabled] = useState(config?.enabled ?? true);
  const input = () => buildTiingoSaveInput(token, baseURL, enabled, config?.license_mode ?? "transient");
  const save = useMutation({
    mutationFn: () => api.marketData.tiingo.saveConfig(input()),
    onSuccess: (result) => {
      client.setQueryData(configKey, result);
      setToken("");
    },
  });
  const test = useMutation({
    mutationFn: () => api.marketData.tiingo.test(input()),
    onSuccess: () => client.invalidateQueries({ queryKey: configKey }),
  });
  const remove = useMutation({
    mutationFn: api.marketData.tiingo.remove,
    onSuccess: async () => {
      setToken("");
      await client.invalidateQueries({ queryKey: configKey });
    },
  });
  const busy = save.isPending || test.isPending || remove.isPending;
  const canSubmit = configured || token.trim().length > 0;

  return <BrokerDrawer title="Tiingo 历史行情" subtitle="部署 / 工作区级 Token 设置" onClose={onClose}>
    {configured && <section className="broker-auth">
      <CheckCircle2 className="broker-auth-icon" size={27} />
      <h3>Token 已保存</h3>
      <p className="broker-help">已保存的 Token 不会回显。留空保存或测试会继续使用现有 Token。</p>
    </section>}
    <form className="broker-form tiingo-form" onSubmit={(event) => { event.preventDefault(); if (canSubmit) save.mutate(); }}>
      <fieldset disabled={busy}>
        <label className="broker-field">Tiingo API Token
          <Input
            type="password"
            autoComplete="new-password"
            value={token}
            onChange={(event) => setToken(event.target.value)}
            placeholder={configured ? "已保存，留空保持不变" : "输入 Tiingo Token"}
          />
          <small>Token 仅提交给 Traio 服务端，不保存在浏览器或写入前端日志。</small>
        </label>
        <label className="broker-field">API 地址
          <Input
            type="url"
            value={baseURL}
            onChange={(event) => setBaseURL(event.target.value)}
            placeholder="https://api.tiingo.com"
          />
          <small>通常无需修改；仅在使用兼容代理时填写其他 HTTPS 地址。</small>
        </label>
        <label className="broker-check"><input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} /> 启用 Tiingo 历史行情</label>
      </fieldset>
      <div className="tiingo-form__actions">
        <Button type="submit" variant="primary" loading={save.isPending} disabled={!canSubmit}>保存 Token</Button>
        <Button type="button" icon={<RefreshCw size={15} />} loading={test.isPending} disabled={!canSubmit} onClick={() => test.mutate()}>测试连接</Button>
      </div>
      {save.isSuccess && <BrokerFeedback message="Tiingo Token 已保存；页面未保留 Token 内容。" />}
      {test.data?.connected && <BrokerFeedback message="Tiingo 连接测试成功。" />}
      {test.isSuccess && !test.data.connected && <BrokerFeedback error message={`Tiingo 连接测试未通过（${test.data.status}）。`} />}
      {(save.isError || test.isError) && <BrokerFeedback error message={marketDataErrorMessage(save.error ?? test.error)} />}
    </form>
    <section className="tiingo-policy">
      <h3>数据用途</h3>
      <p>Tiingo 提供历史价格和日终估值。该 Token 属于当前部署的工作区配置，并未实现每位用户独立隔离。券商活动、现金流和持仓仍是收益计算事实来源。</p>
      <p>公共行情原始数据处理模式：{config?.license_mode === "licensed_persistence" ? "许可持久化" : "临时处理（不持久化原始或标准化行情）"}</p>
      <p>最近验证：{fmt.dateTime(config?.last_verified_at)}</p>
      <a href="https://www.tiingo.com/" target="_blank" rel="noreferrer">{tiingoAttribution} <ExternalLink size={13} /></a>
    </section>
    {configured && <div className="tiingo-remove">
      <Button
        variant="ghost"
        icon={<Trash2 size={15} />}
        loading={remove.isPending}
        disabled={busy}
        onClick={() => { if (window.confirm("移除已保存的 Tiingo Token？历史行情将改用可用的冗余来源。")) remove.mutate(); }}
      >移除 Token</Button>
      {remove.isSuccess && <BrokerFeedback message="Tiingo Token 已移除。" />}
      {remove.isError && <BrokerFeedback error message="暂时无法移除 Token，请稍后重试。" />}
    </div>}
  </BrokerDrawer>;
}
