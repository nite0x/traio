import type { HistoryIssue } from "../api/history";

const fieldAdvice = "在 IBKR 的 Activity Flex Query 中补齐对应字段，保存后在本页选择 Flex，重新同步这笔活动所在日期。";
const supportAdvice = "查看关联流水和券商报表。该问题需要补充解析或核对依据，目前请保留待处理，不能直接确认为有效。";

const reasons: Record<string, [string, string]> = {
  commission_unknown: ["报表未提供佣金，无法确认交易总费用", `勾选 Trades → IB Commission 和 IB Commission Currency。${fieldAdvice}`],
  commission_currency_missing: ["缺少佣金币种", `勾选 Trades → IB Commission Currency。${fieldAdvice}`],
  trade_currency_missing: ["缺少成交币种", `勾选 Trades → Currency。${fieldAdvice}`],
  contract_multiplier_missing: ["缺少合约乘数", `勾选 Trades → Multiplier。${fieldAdvice}`],
  trade_proceeds_missing: ["缺少成交本金金额", `勾选 Trades → Proceeds。${fieldAdvice}`],
  activity_date_missing: ["缺少可识别的活动日期", `勾选 Trade Date 或 Date/Time，日期格式使用 yyyyMMdd。${fieldAdvice}`],
  source_identity_missing: ["缺少用于识别和去重的原始记录 ID", `成交需包含 Trade ID、IB Execution ID；现金等活动需包含 Transaction ID。${fieldAdvice}`],
  cancellation_original_identity_missing: ["撤销记录缺少原交易 ID", `勾选 Trades → Orig Trade ID，并包含取消配对。${fieldAdvice}`],
  reported_net_cash_mismatch: ["报表净现金与本金、佣金及税款的合计不一致", "核对关联流水中的 Proceeds、IB Commission、佣金币种、Taxes 和 Net Cash；补齐报表字段后重新同步，金额仍不一致时需要检查解析。"],
  ambiguous_duplicate: ["发现可能重复的活动，尚不能确认是同一笔", "对照日期、证券、数量、币种和成交 ID。确属同一笔时关联已有活动；确认是独立发生的另一笔时选择“确认是不同活动”。"],
  potential_trade_fee_overlap: ["这笔费用可能已包含在成交佣金中", "对照关联流水与成交的佣金明细。已包含的费用应关联对应成交；只有确认是独立收费时，才选择“确认是不同活动”。"],
  source_revision_order_unknown: ["同一活动存在不同版本，无法自动确定应采用哪份", "对照当前流水与候选更正，并以券商最终报表为依据。确认候选内容正确后才能采用更正。"],
  transferred_cost_basis_unknown: ["转入或转出证券的成本依据尚未确认", "先核对证券、数量和转仓方向；如为自己的两个账户之间转仓，可在查看流水后关联另一端记录。关联转仓不会自动补齐成本。"],
  cost_basis_adjustment_missing: ["资本返还缺少成本调整依据", supportAdvice],
  corporate_cost_allocation_missing: ["公司行动缺少成本分配依据", supportAdvice],
  option_execution_linkage_required: ["期权行权或指派尚未与对应成交核对", supportAdvice],
  futures_settlement_requires_cash_records: ["期货成交还需要对应的现金结算记录", "在同一 Flex 查询中加入 Cash Transactions，并重新同步相关日期的成交和结算记录。"],
  gateway_asset_settlement_unverified: ["Gateway 尚不能确认该资产的结算方式", "选择 Flex 活动报表重新同步相关日期；仍有问题时需核对该资产的结算规则。"],
  fx_currency_pair_missing: ["换汇记录缺少完整币种对", `勾选 Symbol 和 Currency。${fieldAdvice}`],
  transfer_direction_missing: ["转仓记录缺少转入或转出方向", `勾选 Transfers → Direction。${fieldAdvice}`],
  transfer_quantity_missing: ["转仓记录缺少有效数量", `勾选 Transfers → Quantity。${fieldAdvice}`],
  corporate_quantity_missing: ["公司行动缺少数量变化", `勾选 Corporate Actions → Quantity。${fieldAdvice}`],
  instrument_identity_unresolved: ["尚未匹配到证券", `确认报表包含 Conid、Symbol 和 Asset Class。${fieldAdvice}`],
  cost_instrument_unresolved: ["成本调整尚未匹配到证券", supportAdvice],
  invalid_quantity_or_instrument: ["数量或证券标识无效", `确认 Quantity 和 Conid 完整。${fieldAdvice}`],
  account_identity_missing: ["原始记录缺少账户 ID", `使用 Account ID，不要用账户别名替代。${fieldAdvice}`],
  unsupported_record_type: ["当前尚未支持这种报表记录", supportAdvice],
  unsupported_cash_type: ["当前尚未支持这种现金活动", supportAdvice],
  unsupported_corporate_action: ["当前尚未支持这种公司行动", supportAdvice],
  unsupported_option_activity: ["当前尚未支持这种期权事件", supportAdvice],
  invalid_quantity: ["成交数量无效", fieldAdvice],
  unknown_trade_side: ["无法识别买入或卖出方向", `勾选 Trades → Buy/Sell。${fieldAdvice}`],
  invalid_execution_quantity_or_side: ["成交数量或买卖方向无效", fieldAdvice],
  invalid_trade_notional: ["无法计算成交金额", fieldAdvice],
  commission_invalid: ["佣金金额格式无效", fieldAdvice],
  invalid_commission: ["佣金金额格式无效", fieldAdvice],
  invalid_cash_amount: ["现金金额格式无效", fieldAdvice],
  invalid_cash_amount_or_currency: ["现金金额或币种无效", fieldAdvice],
  invalid_activity_fields: ["活动字段未通过校验", supportAdvice],
  record_validation_failed: ["原始记录未通过校验", supportAdvice],
  no_explicit_effects: ["报表未提供可确认的现金或证券变化", supportAdvice],
};

export function issueReasons(issue: HistoryIssue) {
  const warnings = [...new Set(issue.details?.warnings ?? [])];
  if (warnings.length) return warnings.map((code) => {
    const [title, advice] = reasons[code] ?? ["尚未识别的核对原因", "展开技术信息查看原因代码，再核对关联流水；当前没有可直接执行的确认操作。"];
    return { code, title, advice };
  });
  if ((issue.issue_type || issue.type) === "balance_mismatch") return [{ code: "balance_mismatch", title: "流水推算余额与券商期末余额不一致", advice: "核对下方差额及历史覆盖，检查是否缺少成交、现金活动或转仓记录；补齐相应日期的报表后重新同步。" }];
  if ((issue.issue_type || issue.type) === "source_revision_conflict") return [{ code: "source_revision_order_unknown", title: reasons.source_revision_order_unknown[0], advice: reasons.source_revision_order_unknown[1] }];
  return [{ code: "", title: "服务端没有提供具体核对原因", advice: "先查看关联流水。仅凭“待核对”状态无法判断该如何处理，请保留问题并检查同步返回的原因信息。" }];
}

/** Match the server's evidence rule: mixed missing-field issues cannot be approved as duplicates. */
export function canResolveDuplicate(issue: HistoryIssue): boolean {
  const warnings = issue.details?.warnings ?? [];
  return (issue.issue_type || issue.type) === "needs_review" && !!issue.activity_id && warnings.length > 0
    && warnings.every((code) => code === "ambiguous_duplicate" || code === "potential_trade_fee_overlap");
}

export function issueTitle(issue: HistoryIssue) {
  const type = issue.issue_type || issue.type || "";
  return ({ needs_review: "活动需要核对", unsupported: "活动暂不支持", source_revision_conflict: "来源更正待确认", balance_mismatch: "账户余额存在差异" } as Record<string, string>)[type] ?? "历史数据需要核对";
}
