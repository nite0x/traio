# IBKR Flex Query 配置指南

更新日期：2026-09-14。适用于 Traio 的 IBKR 活动历史同步。配置依据为 IBKR 官方资料与当前本地实现；部署环境是否启用自动任务、真实账户是否通过对账，需要实际验证。

## 1. 创建一个活动查询

创建 **一个 Activity Flex Query（活动 Flex 查询）**，建议命名为 `Traio Activity History`。在同一个 Query 中添加下面的多个栏目，每个栏目分别选择字段，无需为每个栏目创建独立 Query。

已有 NAV／净资产 Query 应保留。Traio 的 NAV Query 与活动 Query 使用不同配置项。

1. 在 IBKR Client Portal 的「业绩与报告／报表 → Flex 查询」中新增 Activity Flex Query。菜单名称可能因语言版本有所不同。
2. 选择第 2 节的栏目，配置各栏目的字段与明细层级。
3. 按第 3 节设置输出格式和通用选项，保存并记录 Query ID。
4. 启用 Flex Web Service，生成 Token，再在 Traio 连接中填写。

使用自己创建的活动 Query。第三方服务列表中的 Plaid／Yodlee 预设 Query 不应直接代替这份查询。

## 2. 栏目与字段

以下英文名称用于定位字段，界面大小写和缩写可能不同。界面没有提供的字段，不要用含义不同的近似字段替代。

### 2.1 Trades／交易

**明细层级选择 Executions（成交明细）。** Orders、Summary、Closed Lots 不能替代成交明细。

| 用途 | 建议勾选字段 |
|---|---|
| 账户与币种 | Account ID、Currency |
| 合约识别 | Asset Class、Symbol、Description、Conid |
| 成交与订单标识 | Trade ID、IB Execution ID、IB Order ID |
| 日期时间 | Date/Time、Trade Date、Settle Date Target |
| 成交要素 | Buy/Sell、Quantity、**Trade Price**、Multiplier |
| 金额与费用 | Proceeds、IB Commission、IB Commission Currency、Taxes、Net Cash |
| 事件与明细类型 | Transaction Type、Level of Detail |
| 更正关联 | **Orig Trade ID** |
| 补充信息 | Open/Close Indicator、Exchange、Realized PNL（如提供） |

#### Trade Price 与 Orig 字段

| 字段 | 含义与选择建议 |
|---|---|
| **Trade Price** | 本笔实际成交价，必须选；XML 为 `tradePrice` |
| Orig Trade Price | 原成交价格，取消／更正追溯时有用；不能代替 Trade Price |
| **Orig Trade ID** | 即 Original Trade ID 的缩写；建议保留，当前解析器通过 `origTradeID` 做更正关联 |
| Orig Trade Date | 原成交日期，可选，建议保留用于追溯 |
| Orig Order ID | 原订单 ID，可选，建议保留用于追溯 |
| Orig Transaction ID | 原交易流水 ID，可选，建议保留用于追溯 |

五个 Orig 字段可以全部选上，但当前代码并不使用全部字段参与记账或关联。如果只看到 Orig Trade Price，继续查找 **Trade Price**，并确认正在配置 Trades 的成交明细。

### 2.2 Cash Transactions／现金交易

勾选：

- Account ID、Transaction ID、Type。
- Date/Time、Currency、Amount、Description。
- Symbol、Conid、Asset Class（如提供）。

用于入金、出金、分红、利息、费用、税款、退款及部分证券借贷收入等现金事件。具体能否自动入账取决于事件类型是否被当前解析器支持；字段完整不代表所有类型均能自动识别。

### 2.3 Transfers／转账与转仓

勾选：

- Account ID、Transaction ID、Type、Direction。
- Date 或 Date/Time、Currency。
- Asset Class、Symbol、Conid、Quantity。
- Description、Position Amount 等补充字段（如提供）。

证券转仓的市值字段不能直接当成现金流或成本基础。当前实现对转入证券的成本基础仍可能标记为未知，需要额外成本证据。

### 2.4 Corporate Actions／公司行动

勾选：

- Account ID、Transaction ID、Type、Date/Time。
- Currency、Asset Class、Symbol、Conid。
- Quantity、Proceeds、Description。

拆股、合并、分拆、换股等事件的自动处理能力不同。复杂事件可能仍进入待核对列表，不必然表示 Flex 配置错误。

### 2.5 Cash Report／现金报告

选择栏目中可用的以下字段：

- Account ID、Currency、From Date、To Date。
- Starting Cash、**Ending Cash**。
- Ending Settled Cash 及现金分类项可额外保留。

此栏目提供现金对账快照。当前 Traio 使用 `endingCash`，即交易日口径的期末现金；`endingSettledCash` 不能替代它。应保留各币种数据，不能只保留折算后的基础币种合计。

### 2.6 Open Positions／未平仓头寸

**明细层级选择 Summary（汇总持仓）。** 当前对账快照不接受 Lot 明细作为汇总持仓的替代品。

勾选：

- Account ID、Currency、Asset Class、Symbol、Conid。
- Quantity／Position（XML 为 `position`）。
- Cost Basis Money、Level of Detail。

此栏目用于期末持仓对账，不用于补生成缺失的历史成交。

### 2.7 期权事件：按实际业务添加

有期权业务时，添加 **Option Exercises, Assignments and Expirations**（期权行权、指派与到期），保留栏目提供的业务字段，尤其是账户、事件／成交 ID、事件类型、日期、合约、数量、所得款项和费用。

当前行权／指派与相关成交的关联仍可能需要人工核对。没有期权业务可以不添加此栏目。

### 2.8 字段选择原则

为便于长期追溯，可以多选上述栏目内有意义的业务字段。无需勾选所有 Flex 栏目；当前 Traio 不会将所有报表栏目转换成账本活动，部分栏目只用于辅助识别或对账。

## 3. 格式与通用设置

| 配置项 | 建议值 | 说明 |
|---|---|---|
| 输出格式 | **XML** | 自动同步使用 XML 解析 |
| 账户 | 所有需要同步的账户 | 保留真实账户 ID 与账户维度 |
| Symbol 等过滤条件 | 留空 | 避免遗漏证券 |
| 盈亏 | 默认 | 保留默认设置 |
| 包含对冲交易／取消配对 | 是 | 保留取消与更正证据；不保证所有类型均可自动处理 |
| 包含汇率 | 是，建议 | 便于留档；当前账本不依赖该栏目完成汇率记账 |
| 包括审计追踪字段 | 是，可选 | 便于订单追溯；部分字段仅适用于日报 |
| 显示账户别名代替账户 ID | **否** | 保留真实账户 ID 用于映射 |
| 按日细分 | 否 | 按本指南保留整体报表结构 |
| 日期格式 | `yyyyMMdd` | 例如 `20260914` |
| 时间格式 | `HHmmss` | 例如 `153000` |
| 日期／时间分隔符 | `;`（分号） | 例如 `20260914;153000` |
| 默认期间 | Last 365 Calendar Days（如提供） | 便于初次手动验证；API 显式日期覆盖此默认期间 |

**当前时间解析限制：** Traio 能从 `yyyyMMdd;HHmmss` 提取日期，但精确时间戳解析主要支持 RFC3339。采用上述 IBKR 格式后，不能假定时分秒已完整保存为账本时间戳。这属于当前实现的兼容性限制。

## 4. Traio 连接配置

在对应 IBKR 连接的「活动历史配置」中填写：

| 配置 | 配置键 | 内容 |
|---|---|---|
| 启用活动历史同步 | `activity_history_enabled` | 开启 |
| 回填起点 | `activity_history_from` | `YYYY-MM-DD`；使用开户日期与可获取历史下限中较晚的一天 |
| Activity Query ID | `flex_activity_query_id` | 本指南创建的活动 Query ID |
| Flex Token | `flex_token` | Flex Web Service Token，保存在连接密钥中 |
| 原 NAV 查询 | `flex_query_id` | 保留已有 NAV Query ID，与活动查询分开 |

保存后可以使用界面的报表配置验证功能。Token 输入留空时保留已有密钥。Flex Token 与 Gateway 代理令牌用途不同，不能互换；到期后需要更新。不要把 Token 写入文档或提交到代码仓库。

## 5. 首次同步与验证

1. 在「交易与资金流水」中选择正确的 IBKR 连接与账户。
2. 数据源选择 **Flex 活动报表**。
3. 明确填写包含已知成交或现金流水的开始、结束日期，首次可选一个月。
4. 点击「同步所选范围」，查看记录数、新增数、重复数和冲突数。
5. 检查历史覆盖、现金与持仓对账结果及待核对问题的具体原因。

**刷新列表只读取已保存数据，不会从 IBKR 拉取报表。**

**空日期不代表全部历史。** 当前 Traio 对空日期请求默认使用最近 7 天，即使数据源为 Flex。Query 默认期间设为 365 天，也不会覆盖 Traio 发出的显式日期范围。

「已完成、records 0」只表示本次未取得可计数记录，不能证明账户没有历史或历史完整。应核对请求日期、账户、Query ID、过滤条件与实际报表内容。

## 6. 自动同步与历史范围

### 自动运行条件

当前本地实现包含以下调度逻辑，并会拆分请求窗口：

- 每日同步最近 7 天。
- 每周重查近期 90 天中较早的部分。
- 每月从配置的回填起点补查更早历史。

要实际运行，需要部署包含此实现的服务，并启用活动历史同步。应确认自动任务与覆盖记录确实产生，不能仅凭配置保存成功认定自动备份已生效。

### 可获取历史

| 方式 | 可获取范围 | 用途 |
|---|---|---|
| Gateway 最近成交接口 | 最多回看最近 7 天 | 补充近期成交，不能获取完整账户资金历史 |
| Activity Flex Query | 当前年度及之前 4 个完整日历年度；单次请求最多 365 天 | 活动历史回填与持续同步 |
| 已有旧报表／自行备份 | 取决于已有资料 | 补充超出 Flex 查询窗口的历史 |

按上述日历年规则，2026 年通常可查询的起点为 2022-01-01，实际还取决于开户日期与可得记录。多年历史需要分段请求，不能一次请求整个账户生命周期。

超过在线查询范围且此前未备份的记录，不能保证通过扩大日期范围找回。需要利用旧报表，或向 IBKR 确认历史报表获取方式。

### 同步与备份的区别

通过 Flex Web Service 自动拉取后，无需每次人工下载和导入，自有数据库可以长期保留已取得记录。但同步入库不等于完整备份：数据库定期备份、原始 XML 独立归档及恢复验证仍需另行落实，不能认定当前已全部实现。

## 7. 待核对问题

`needs_review` 只是状态，不是具体原因。应查看事件类型、缺失字段、来源 ID、原始记录和差异详情。原因可能是字段缺失，也可能是暂不支持的事件、取消／更正关联不完整、转入成本未知或现金／持仓对账不一致。

先确认原因，再决定补字段、调整查询、重新同步或补充关联证据。不要仅为清空提示而标记已处理：处理状态不会自动补齐历史或改写金额，复杂公司行动和期权事件也未必能靠调整字段解决。

## 8. 配置检查清单

- [ ] 多个活动栏目放在同一个 Activity Flex Query 中，原 NAV Query 保留。
- [ ] Trades 为 Executions，已选择实际 Trade Price、来源 ID 与 Orig Trade ID。
- [ ] Cash Transactions、Transfers、Corporate Actions 已添加。
- [ ] Cash Report 保留各币种 Ending Cash；Open Positions 使用 Summary。
- [ ] 有期权业务时添加行权、指派与到期栏目。
- [ ] 输出 XML，保留真实 Account ID，日期时间格式已核对。
- [ ] Flex Web Service 已启用，Token 与活动 Query ID 已保存。
- [ ] 已用明确日期验证一段已知历史。
- [ ] 已配置回填起点，并确认自动任务运行。
- [ ] 已检查历史覆盖与对账；长期备份能力另行验证。

## 9. 参考资料

### IBKR 官方文档

- [创建 Activity Flex Query](https://www.ibkrguides.com/clientportal/performanceandstatements/activityflex.htm)
- [Trades 字段说明](https://ibkrguides.com/reportingreference/reportguide/tradesfq.htm)
- [通用与交付配置](https://www.ibkrguides.com/reportingreference/reportguide/delivery%20configuration%20and%20general%20configuration.htm)
- [Cash Report 字段](https://www.ibkrguides.com/reportingreference/reportguide/cash%20reportfq.htm)
- [Flex Web Service 与日期参数](https://www.ibkrguides.com/orgportal/performanceandstatements/flex3.htm)
- [Flex 历史范围](https://www.ibkrguides.com/clientportal/performanceandstatements/flex.htm)
- [Gateway 成交历史接口](https://ibkrcampus.com/docs/web-api/api-reference/trading/trading-orders/get-trade-history)

### Traio 文档

- [活动历史实施计划](activity-ledger-implementation-plan.zh-CN.md)
- [活动历史实施状态](activity-ledger-implementation-status.zh-CN.md)
- [券商账户同步](broker-sync.md)
- [IBKR Gateway Manager 使用与运维手册](ibkr-gateway-management.md)
