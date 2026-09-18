const maxQueryID = "9223372036854775807";
export function flexQueryIDError(value: string, token = ""): string | null {
  const id = value.trim();
  if (!id) return null;
  const normalized = id.replace(/^0+/, "");
  if (id === token.trim() || !/^\d+$/.test(id) || !normalized || normalized.length > maxQueryID.length || (normalized.length === maxQueryID.length && normalized > maxQueryID)) {
    return "请填写报表的数字 Query ID，不要填写 Flex Token、报表名称或下载链接。";
  }
  return null;
}
export function flexErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error ?? "");
  if (message.includes("invalid_flex_activity_query_id")) return "Activity Query ID 无效，请填写活动报表的数字编号，不要填写 Flex Token。";
  if (message.includes("invalid_flex_query_id")) return "NAV Query ID 无效，请填写净值报表的数字编号，不要填写 Flex Token。";
  if (message.includes("1025")) return "IBKR 报表服务返回 1025。请先核对 Query ID 是否误填为 Flex Token，以及 Token 是否属于该报表。";
  if (message.includes("ibkr_flex_1003")) return "IBKR 当前无法提供该日期范围的报表。默认同步使用 Query 配置的周期；回填时请确认该报表支持所选日期。";
  const code = message.match(/ibkr_flex_(\d{4})/);
  if (code) return `IBKR 报表服务返回 ${code[1]}，请检查报表配置后重试。`;
  if (message === "history_sync_failed") return "历史同步失败；若刚修正配置，等待当前任务重试，或重新发起同步。";
  return message;
}
