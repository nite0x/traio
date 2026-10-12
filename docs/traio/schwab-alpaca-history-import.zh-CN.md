# Schwab 与 Alpaca 交易历史导入

更新：2026-09-18。本功能位于 Traio Core 与 traio-web；目前通过隔离的模拟响应和本地数据库测试验证，尚未用授权真实账户完成对账，也未确认生产环境已发布。

## 使用

1. 先在「设置」连接 Charles Schwab 或 Alpaca，并完成一次账户同步，让 Traio 识别账户。
2. 打开「交易与资金流水」，选择账户、开始及结束日期，再选择对应券商连接，点击「同步所选范围」。
3. 同步任务完成后检查新增活动、待核对问题和「历史覆盖与完整性」。列表刷新只读本地数据。
4. 可以为 Schwab 或 Alpaca 连接开启「每天自动补充最近 7 天流水」。默认关闭；不会自动对旧年份发起大量回填。较早日期可在页面分段手动同步。

Schwab 使用已授权的账户会话和账户 hash 请求 `/trader/v1/accounts/{hash}/transactions`。按不超过 30 天的窗口查询；若一个窗口达到 Schwab 的 3,000 条响应上限，则缩小窗口，单日仍达到上限时任务报错，不把可能截断的结果当成完整记录。实际可查询历史范围由 Schwab 对当前账户和授权返回的结果决定。

Alpaca 使用当前 Paper 或 Live 连接的密钥请求 Trading API `/v2/account/activities`，按 100 条分页读取；页码不前进或某一页失败时整项任务失败。日期筛选按 Alpaca 的记录创建时间进行，可能与交易或结算日期不同。

## 记账边界

- 明确的入出金、分红、利息、费用与税款保留原币金额和来源 ID；重复读取按券商活动 ID 去重。
- 成交记录会展示标的、数量和券商返回的现金金额。费用拆分、资产类型或方向无法从响应确认时标为「待核对」，不能当成已通过对账的成本和收益。
- 转仓、公司行动及未知类型保留原始证据并显示为「待核对」或「尚未支持」；不猜测成本分摊或虚构成交。
- API 查询结果仅记为「已获取，未确认完整」。两家券商的活动接口不提供本实现所需的连续期初/期末现金与证券快照，因此不会将 `reconcile` 标为 `passed`。空结果也不代表更早历史完整。
- IBKR 五年前的手工补录不在本次改动范围内。

## 验证

本地测试覆盖 Schwab hash 账户路径、日期与类型参数、单日 3,000 条保护；Alpaca 100 条分页与账户隔离；两家券商同名账户 ID 在统一账本中保持分离；基础现金、成交与复杂类型的保守映射。尚需真实账户的脱敏样本，核对 Schwab `transferItems`、Alpaca 非交易类型、限频和可用历史区间，再逐类提升记账与覆盖状态。

来源：[Schwab Trader API 本地规格与已知问题](schwab/trader-api-notes.md)、[Alpaca Account Activities](https://docs.alpaca.markets/us/docs/account-activities)、[Alpaca Trading API 查询参数](https://docs.alpaca.markets/us/reference/getaccountactivities-2)。
