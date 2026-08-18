# Traio App 服务端接口需求

本文档从 `traio-app` 的页面和交互出发，定义 App 需要的服务端接口及主要职责。
这里只描述接口边界和功能，不展开请求、响应的完整字段定义。

## 目标

- App 直接消费面向页面和业务领域的接口，不自行拼接不同券商的底层数据。
- 服务端负责跨券商标准化、同标的合并、币种折算和组合指标计算。
- App 不感知 Schwab OAuth、Alpaca API Key、IBKR Gateway 等券商接入差异。
- 敏感券商凭证不通过普通设置查询接口返回。
- 页面可以统一处理加载、空数据、同步中、部分失败和数据过期状态。

## 当前落地状态

Core 已增加统一 `instruments` 与 `broker_instruments` 模型。IBKR、Schwab 和
Alpaca 持仓同步会将券商永久资产 ID 映射到稳定的 Traio `instrument_id`；缺失永久
ID 时按规范化资产类型、市场和 symbol 回退匹配。页面接口已经提供 overview、
聚合 positions、position detail、cash、sync 和 sync-status。原始 positions、旧
snapshot 和 brokers sync 别名已经删除；桌面端和 App 只消费按 `instrument_id`
聚合的新接口，不再由客户端按 symbol 合并。完整规则见
[`instrument-identity.md`](../traio/instrument-identity.md)。

## 通用约定

- 业务接口统一使用 `/api/v1` 前缀和 JSON。
- 除健康检查和登录跳转外，接口使用本地 API Token 鉴权。
- 聚合持仓使用服务端生成的稳定 `positionId`，不直接以 ticker 作为唯一标识。
- 金额、数量、比例和时间由服务端返回原始数值及标准时间，显示格式由 App 处理。
- 列表接口应支持筛选、排序和游标分页；页面不应依赖券商原始分页方式。
- 聚合读接口读取最近一次成功同步的数据，并同时提供数据新鲜度和部分失败状态。

## 总览页

### `GET /api/v1/portfolio/overview`

**定义**：获取当前用户的跨券商组合总览。

**主要功能**：

- 支撑总资产、今日表现、可用现金和持仓盈亏展示。
- 返回按券商划分的资产分布和账户摘要。
- 返回总览页使用的今日异动标的。
- 在服务端完成跨券商汇总、基础货币折算和组合指标计算。
- 标识数据更新时间，以及是否存在券商同步失败或过期数据。

### `POST /api/v1/portfolio/sync`

**定义**：触发组合数据同步。

**主要功能**：

- 服务于总览页和其他资产页面的下拉刷新。
- 触发所有已连接券商同步，也可预留指定券商的能力。
- 避免前端依次调用每个券商的同步接口。

### `GET /api/v1/portfolio/sync-status`

**定义**：查询组合数据同步状态。

**主要功能**：

- 返回整体以及各券商、账户的同步进度。
- 提供最近成功时间、最近尝试时间和失败信息。
- 支持前端展示“正在同步”“部分数据失败”和“使用上次数据”等状态。

## 持仓列表页

### `GET /api/v1/portfolio/positions`

**定义**：获取跨券商聚合后的持仓列表。

**主要功能**：

- 将不同券商账户中的同一标的合并为一条组合持仓。
- 提供按券商筛选、排序和分页能力。
- 支撑持仓市值、成本、现价、组合权重、日涨跌和未实现盈亏展示。
- 提供分券商持仓摘要，支持列表内展开。
- 返回可用于进入详情页的稳定持仓标识。

## 持仓详情页

### `GET /api/v1/portfolio/positions/:positionId`

**定义**：获取单个聚合持仓的详情。

**主要功能**：

- 返回聚合持仓的规模、成本、行情和盈亏表现。
- 返回标的名称、市场、币种和资产类型等基础信息。
- 返回该持仓在不同券商和账户中的拆分。
- 支撑总成本、组合占比以及券商权限提示等详情展示。

### `GET /api/v1/portfolio/positions/:positionId/tax-lots`

**定义**：获取持仓的成本批次和持有周期信息。

**主要功能**：

- 展示不同买入批次及其持有时间。
- 支撑长期和短期持有份额、成本基础和税务口径展示。
- 该接口依赖券商交易或 tax lot 数据，可作为第二阶段能力。

## 现金页

### `GET /api/v1/portfolio/cash`

**定义**：获取跨券商组合的现金视图。

**主要功能**：

- 返回折合基础货币后的现金总额。
- 提供按币种、券商和账户的现金拆分。
- 支撑汇率折算、可用现金和已结算现金状态展示。
- 标识各项现金数据的更新时间和来源。

### `GET /api/v1/portfolio/cash/insights`

**定义**：获取现金使用和收益分析。

**主要功能**：

- 识别未计息或长期闲置现金。
- 提供结算状态、现金管理提示和潜在收益估算。
- 依赖可靠的券商利率和现金产品数据，可作为第二阶段能力。

## 交易记录页

### `GET /api/v1/transactions`

**定义**：获取所有已连接券商的标准化交易活动列表。

**主要功能**：

- 汇总买入、卖出、部分成交、分红和货币兑换等记录。
- 支持按交易类型、券商、账户和日期筛选。
- 支持按日期分组和游标分页加载。
- 标识不同券商可读取的历史范围和数据完整性。

### `GET /api/v1/transactions/:transactionId`

**定义**：获取单笔交易活动详情。

**主要功能**：

- 展示成交状态、相关账户、金额、费用、税款和汇率信息。
- 为后续交易详情页、问题排查和对账提供统一入口。
- 当前 App 未提供独立交易详情页，可作为第二阶段能力。

## 券商账户与连接管理

### `GET /api/v1/brokers`

**定义**：获取服务端支持的券商目录和能力说明。

**主要功能**：

- 支撑“添加券商账户”入口。
- 告知前端各券商支持持仓、现金、交易历史、只读或交易等能力。
- 提供历史数据范围和连接方式等用户可见说明。

### `GET /api/v1/broker-connections`

**定义**：获取已连接的券商账户及其状态。

**主要功能**：

- 支撑设置页的已连接账户列表。
- 返回连接状态、授权权限、凭证到期提示和最近同步状态。
- 为总览页提供统一的券商状态摘要。
- 对敏感凭证只返回是否已配置和脱敏状态，不返回密钥内容。

### `POST /api/v1/broker-connections/:broker/connect`

**定义**：启动指定券商的连接或授权流程。

**主要功能**：

- 统一封装 OAuth、API Key 和本地 Gateway 等接入方式。
- 返回前端完成下一步操作所需的授权动作。
- 校验连接结果并创建券商连接记录。

### `POST /api/v1/broker-connections/:connectionId/reconnect`

**定义**：重新授权或恢复券商连接。

**主要功能**：

- 处理授权过期、API Key 更新和 Gateway 重连。
- 支撑设置页中的“更新”和“重新连接”操作。

### `POST /api/v1/broker-connections/:connectionId/sync`

**定义**：同步单个券商连接的数据。

**主要功能**：

- 支持账户级手动同步和失败重试。
- 避免单个券商异常时刷新全部组合。

### `DELETE /api/v1/broker-connections/:connectionId`

**定义**：断开并移除券商连接。

**主要功能**：

- 撤销或删除本地保存的连接凭证。
- 定义历史投影数据的保留或清理策略。
- 为危险操作提供明确的确认和结果状态。

## 设置与安全

### `GET /api/v1/user-settings`

**定义**：获取 App 可读取和修改的业务设置。

**主要功能**：

- 返回同步策略、交易确认和通知等用户设置。
- 不返回数据库路径、券商密钥、OAuth Token 等运行时敏感配置。

### `PATCH /api/v1/user-settings`

**定义**：部分更新用户业务设置。

**主要功能**：

- 更新同步频率、服务端交易确认策略和通知偏好。
- 支持部分更新，避免前端回传完整服务配置。

以下设置属于 App 本地能力，不需要服务端接口：

- Face ID 解锁。
- 截图或录屏隐藏金额。
- 金额显示或隐藏。

以下能力需要服务端支持：

- 下单二次确认策略。
- 异常登录检测和通知。
- 券商连接状态、授权权限和凭证到期提醒。

## 数据导出

### `POST /api/v1/exports/positions`

**定义**：创建持仓 CSV 导出。

**主要功能**：

- 根据当前账户和筛选条件生成标准化持仓文件。
- 数据量较小时可直接返回文件；数据量较大时返回异步导出任务。

### `GET /api/v1/exports/:exportId`

**定义**：查询异步导出任务状态。

**主要功能**：

- 返回导出进度、失败原因和可下载结果。
- 支持前端在导出完成后发起保存或分享操作。

## App 启动与通用能力

### `GET /api/v1/app/bootstrap`

**定义**：获取 App 启动所需的最小上下文。

**主要功能**：

- 返回服务状态、连接账户摘要、用户设置摘要和能力版本。
- 帮助前端决定进入正常首页、空状态、连接引导或服务不可用页面。
- 减少 App 冷启动时的多个并发请求。

### `GET /health`

**定义**：检查 Traio 服务是否可用。

**主要功能**：

- 判断本地 core 是否已启动。
- 为启动重试、错误提示和故障诊断提供依据。

### `GET /api/v1/capabilities`

**定义**：获取当前服务版本的业务能力。

**主要功能**：

- 告知 App 当前可用的券商、交易历史、tax lot、现金分析和导出能力。
- 明确 App 与 Core 的能力版本；组合持仓不提供旧数据结构回退。

## 数据准备度核对

本节核对 App 页面所需数据在当前 Traio Core 中的实际准备情况。状态含义如下：

- **已有**：Core 已采集并持久化，已有接口或只需直接暴露现有投影。
- **部分已有**：某些券商或底层客户端已有，但尚未进入统一同步和页面接口。
- **需计算**：原始数据已经存在，需要 Service 聚合层计算页面指标。
- **需新增**：当前没有标准模型、持久化或采集逻辑，需要从券商上游补充。
- **App 本地**：应由 App 本地实现，不进入服务端数据域。

### 当前 Core 数据边界

当前 Core 已经具备以下基础：

- IBKR、Schwab 和 Alpaca 的已启用 Connection 都会注册为统一同步源。
- SQLite 与 PostgreSQL 已有 Provider、Connection、Account、Balance、Position、
  Performance、Sync Status、Instrument 和 Broker Instrument Mapping 模型。
- 三个券商的持仓都会在写入投影前解析稳定 `instrument_id`，统一持仓由服务端按该
  ID 聚合，并保留券商账户 legs。
- overview、positions、position detail、cash、sync 和 sync-status 页面接口已经落地。
- Desktop、App 与 MCP 都只消费统一持仓接口。

当前主要限制：

- `GET /api/v1/account/equity` 选择第一个可用券商摘要，不是跨券商总净值。
- 当前没有交易活动、tax lot、现金利率和用户安全设置的数据模型。
- 期权、双重上市、ADR 和 symbol 历史变更仍需要更丰富的标准标识符与人工映射治理。

相关实现主要位于：

- `traio/internal/runtime/brokers.go`
- `traio/internal/portfolio/portfolio.go`
- `traio/internal/store/broker_catalog.go`
- `traio/internal/store/broker_projections.go`
- `traio/internal/store/account_balances.go`
- `traio/internal/store/positions.go`

### 总览页数据

| 数据类别 | <span style="display:inline-block;width: 80px"> 状态</span> | 当前已有内容 | 需要补充及来源 |
|:--|---|---|---|
| 总资产净值 | 部分已有、需计算 | IBKR 账户绩效已持久化；Schwab、Alpaca 客户端可读取账户摘要 | 将 Schwab `/accounts` 余额和 Alpaca `/v2/account` 接入统一投影，再按基础货币汇总所有账户 |
| 今日盈亏金额与比例 | 部分已有、需计算 | IBKR 已存账户级 `DailyPerformance`；Schwab 原始持仓含当日盈亏；Alpaca 账户含当日与前日权益基础 | Schwab 可汇总持仓当日盈亏；Alpaca 使用账户权益与 `last_equity` 或组合历史计算；跨券商比例由服务端统一计算 |
| 可用现金总额和币种数 | 部分已有、需计算 | IBKR ledger 的多币种现金、已结算现金和汇率已持久化 | 为 Schwab 当前余额和 Alpaca Account 增加 `CashBalance` 适配；币种数和基础货币总额由服务端聚合 |
| 总持仓未实现盈亏 | 部分已有、需计算 | 三个券商客户端的持仓或账户摘要都能提供未实现盈亏，只有 IBKR 已进入投影 | 将 Schwab、Alpaca 持仓同步到 SQLite，再按账户和标的汇总 |
| 券商资产分布 | 需计算 | IBKR 已有账户净值；Schwab、Alpaca 有实时账户摘要 | 从统一账户绩效投影按 Connection/Provider 汇总，不新增券商上游请求 |
| 券商同步状态 | 已有 | Core 已记录账户和数据类型级同步状态，并提供 `/portfolio/sync-status` | 后续可增加更细的进度百分比与重试建议 |
| 券商连接和授权状态 | 部分已有 | Store 已有 Provider/Connection；IBKR Gateway、Schwab OAuth、Alpaca配置分别有独立状态 | 新增统一 Connection Service；从 IBKR session、Schwab Token、Alpaca凭证校验结果更新连接状态 |
| 今日异动 | 部分已有、需计算 | Core 已有行情 Quote 模型及 IBKR/Schwab 行情入口 | 将聚合持仓与行情关联并排序；Schwab 可保留持仓当日盈亏，Alpaca positions 可补采 `change_today` 和盘中盈亏 |

总览页不能直接复用当前 `/account/equity` 作为总净值。应从统一持久化投影计算，
避免请求时依次调用三个券商，也避免某个券商失败导致整个总览不可用。

### 持仓列表和详情数据

| 数据类别 | <span style="display:inline-block;width: 80px"> 状态</span> | 当前已有内容 | 需要补充及来源 |
|---|---|---|---|
| 分账户持仓 | 已有 | IBKR、Schwab、Alpaca 已通过统一同步源写入数量、成本、现价、市值和盈亏投影 | 后续补强各券商不支持字段的能力声明 |
| 同标的跨券商合并 | 已有 | `instruments` 与 `broker_instruments` 将券商资产映射到统一 `instrument_id` | 后续增加 ISIN/FIGI 和人工冲突治理；不能退回 symbol-only 合并 |
| 标的名称、交易所和资产类型 | 已有基础 | 统一 Instrument 与持仓投影保存名称、市场、币种和资产类型 | 后续补充更丰富的证券主数据和历史别名 |
| 平均成本、总成本和未实现盈亏 | 已有 | 服务端按统一持仓 legs 计算成本基础、加权成本与盈亏 | 对券商缺失成本字段继续明确推导口径 |
| 组合权重 | 需计算 | 持仓市值和账户净值基础数据已存在 | 使用基础货币持仓市值除以组合总净值；需先完成跨币种折算 |
| 标的日涨跌和当日盈亏 | 部分已有 | Quote 模型含涨跌额和比例；Schwab 原始持仓已有当日盈亏字段，但标准 Position 丢弃；Alpaca 上游 Position 支持盘中盈亏和 `change_today` | 扩展标准 Position/Projection，或统一从行情和前收盘价计算；不能只依赖 IBKR Quote 覆盖所有券商标的 |
| 分券商持仓 legs | 已有 | 聚合接口按 `instrument_id` 分组，同时保留每个账户的持仓组成作为 legs | 客户端只将 legs 用于解释和展开，不作为旧主持仓列表 |
| 持有时长和长期持有比例 | 需新增 | 当前只有平均成本，没有买入批次和取得日期 | 需要 tax lot 或完整成交活动；来源见下方“Tax lot 与税务数据” |
| 券商只读或交易权限 | 部分已有 | Provider 有静态 capabilities；Schwab OAuth Token 有 scope；IBKR session 区分只读与交易 session | 建立统一的连接权限模型；Alpaca API Key 没有可直接显示的标准到期日，权限需通过凭证类型和实际 API 校验确定 |

### 现金页数据

| 数据类别 | <span style="display:inline-block;width: 80px"> 状态</span> | 当前已有内容 | 需要补充及来源 |
|---|---|---|---|
| IBKR 按币种现金 | 已有 | `/portfolio/{accountId}/ledger` 已采集现金、已结算现金、汇率和时间 | 只需通过组合现金接口读取现有投影并去除 `BASE` 与真实币种的重复统计 |
| Schwab 现金 | 部分已有 | `/accounts` 当前余额包含现金、货币基金、可用资金和购买力 | 实现 Schwab `AccountProvider/GetCashBalances` 适配；当前实现只汇总到账户摘要且默认 USD |
| Alpaca 现金 | 部分已有 | `/v2/account` 已读取 cash、buying power、equity | 实现 Alpaca `AccountProvider/GetCashBalances` 适配；若页面需要未结算资金，应结合账户活动和实际 API 可用字段 |
| 跨币种折算 | 部分已有、需计算 | IBKR ledger 已提供其账户汇率 | 建立统一 FX Rate 服务；优先使用券商账本汇率，缺失时使用行情提供者的 FX quote，并记录汇率时间和来源 |
| 可用与已结算现金 | 部分已有 | IBKR 已有 total/settled；Schwab 有 available funds/cash available；Alpaca 有 cash/buying power | 每个券商建立明确映射，不能把 buying power 等同于现金；缺失项应返回“不支持”而不是零 |
| 应计利息 | 上游有、Core 未采集 | IBKR ledger 响应包含 interest，但当前 `CashBalance` 解析没有保存 | 扩展现金投影采集 IBKR 应计利息；Schwab、Alpaca 需根据各自账户 API 或活动记录确认支持范围 |
| APY 和现金产品利率 | 需新增 | 当前没有利率模型；账户余额 API通常不能提供稳定的产品 APY | 从券商官方现金产品利率或人工维护的产品配置获取，并记录生效时间；不能从应计利息反推出通用 APY |
| 闲置现金收益分析 | 需计算 | 现金余额基础数据部分存在 | 在现金和利率数据齐备后，由服务端按可计息资格、余额和利率计算；结果应标明估算性质 |

### 交易记录数据

当前 Core 没有标准 Transaction/Activity 模型、SQLite 表、同步游标或查询接口，
交易记录属于需要新增的数据域。

现有 IBKR Flex 集成只解析 NAV 历史曲线。即使继续使用同一个 Flex Statement，
交易记录和 tax lot 仍需要新增区块配置、解析器、持久化模型和独立同步状态。

| 券商 | 推荐数据来源 | 用途与注意事项 |
|---|---|---|
| IBKR | Flex Web Service Activity Statement；Client Portal `/iserver/trades` | Flex 用于历史回填，应配置 Trades、Cash Transactions、Corporate Actions 等区块；`/iserver/trades` 更适合近期或盘中成交，不应作为长期历史的唯一来源 |
| Schwab | Trader API `/accounts/{accountNumber}/transactions`；订单接口 | Transactions 支持交易、分红利息、转账等类型；订单接口用于补充 accepted、partial fill、canceled 等订单生命周期 |
| Alpaca | Trading API `/v2/account/activities`；需要实时活动时可评估 Activity SSE | Activities 提供成交、部分成交、分红、税款、费用、转账和公司行动；使用 page token 做增量回填，订单事件用于补充未成交订单状态 |

服务端需要新增：

- 标准化 Activity、Trade Fill、Order 和 Cash Activity 模型。
- 券商活动 ID、修订关系和去重约束。
- 按 Connection/Account 保存的增量同步游标。
- 历史回填、实时增量和错误重试机制。
- 交易类型、券商、账户和日期筛选索引。
- 对分红预扣税、费用、公司行动和 FX 活动的标准化映射。

交易列表中的“部分成交”不能只看现金交易记录，应把订单生命周期与多个 fill
关联后生成页面状态。

### Tax lot 与税务数据

| 数据类别 | <span style="display:inline-block;width: 80px"> 状态</span> | 推荐来源 |
|---|---|---|
| IBKR tax lot | 需新增 | 优先使用包含 Open Positions、Trades 和 Corporate Actions 的 Flex Statement；若报告未提供稳定 lot ID，需要按成交和公司行动重建并标记为估算 |
| Schwab tax lot | 需新增 | 当前 position 只有 tax-lot average price，不等于逐批次 tax lot；应先核实账户授权下是否有可用 lot 数据，否则以 Transactions 重建估算批次 |
| Alpaca tax lot | 需新增 | Positions 只有聚合成本；使用 Account Activities 的 fills、转入转出和公司行动重建批次，但不能把推导结果当作券商税表真值 |
| 持有最久与长期持有比例 | 需计算 | 在 tax lot 包含取得日期后按账户税务时区和持有期规则计算 |

Tax lot 的页面结果必须标识来源：`broker_reported`、`reconstructed` 或
`unavailable`。涉及税务的展示应说明它是信息性数据，不替代券商税表。

### 券商连接与设置数据

| 数据类别 | <span style="display:inline-block;width: 80px"> 状态</span> | 当前已有内容 | 需要补充及来源 |
|---|---|---|---|
| 支持券商目录和能力 | 已有但未暴露 | Store 已初始化 IBKR、Schwab、Alpaca Provider 和静态 capabilities | 增加 `/brokers` API；能力应同时考虑静态集成能力和当前连接实际授权 |
| 连接状态 | 部分已有 | Store 有 Connection status 和最近认证时间；目前启动时主要确保 IBKR 默认连接 | Schwab OAuth 成功、Alpaca 凭证验证和 IBKR session 变化都应更新 Connection 状态 |
| Schwab Token 到期 | 已有但未暴露 | OAuthToken Store 保存 access token 的 `ExpiresAt`，Token 还包含 scope | 连接 DTO 只暴露到期提示和权限，不返回 token；刷新失败时更新连接状态 |
| Alpaca API Key 到期 | 上游无标准数据 | 当前使用 API Key/Secret 配置，Core 只能判断是否已配置和验证是否成功 | 不显示虚构的“30 天后过期”；如需轮换提醒，应增加用户设置的创建时间和轮换策略 |
| IBKR 登录状态 | 已有 | Gateway Status 包含认证和生命周期状态 | 统一映射到 Connection DTO，并保留 Gateway 专用故障信息供详情页使用 |
| 同步频率 | 部分已有 | 当前只有 `broker_sync.enabled`，实际后台间隔固定为 30 秒 | 如需用户可配置，增加安全范围内的 interval 设置并更新后台调度器 |
| 持仓 CSV 导出 | 需实现但无需新上游 | 持仓投影已存在 | 从聚合持仓服务生成 CSV；不应再次请求券商 |
| 异常登录提醒 | 需新增 | IBKR 有本地 Gateway 审计，但没有统一安全事件和通知模型 | 汇总 OAuth 失败、session 竞争、凭证验证失败等事件，新增 Security Event 与通知通道 |
| Face ID、截图隐藏、金额隐藏 | App 本地 | 不属于 Core | 使用系统生物识别、安全存储和 App 状态实现 |

### 通用和启动数据

| 数据类别 | 状态 | 说明 |
|---|---|---|
| 服务健康 | 已有 | `/health` 可直接用于 Core 存活检查 |
| 数据同步状态 | 已有但需页面聚合 | 底层状态已经按账户和数据类型持久化，App 接口应返回聚合状态和明细入口 |
| App bootstrap | 需计算 | 由健康状态、Connection、用户设置和 capabilities 组合生成，不需要新增券商上游数据 |
| 版本能力协商 | 需新增 API | Provider 静态能力已存在，可结合 Core 版本和功能开关输出 |
| 用户安全设置 | 需新增或保留本地 | 服务端只保存跨设备或影响交易行为的设置，本地 UI 安全设置留在 App |

### 数据补充实施顺序

从数据依赖关系看，建议按以下顺序实施：

1. **统一券商投影**：为 Schwab、Alpaca 实现完整的账户、现金、持仓和绩效适配，
   注册到 `portfolio.SyncService`。
2. **组合聚合与 instrument 规范化**：完成跨券商持仓合并、多币种折算、总净值、
   权重和日盈亏计算。
3. **暴露页面读接口**：基于 SQLite 投影实现 overview、positions、cash、
   broker-connections 和 sync-status。
4. **交易活动域**：建立 Activity/Order/Fill 数据模型，并接入三个券商的历史回填和
   增量同步。
5. **Tax lot 与现金分析**：在交易活动稳定后再实现持有期、税务批次、利率配置和
   闲置现金估算。
6. **设置、导出和通知**：补充脱敏设置 DTO、CSV 导出、安全事件及通知。

### 上游资料

- [IBKR Web API 官方文档](https://ibkrcampus.com/campus/ibkr-api-page/webapi-doc/)
- [Alpaca Account Activities](https://docs.alpaca.markets/us/docs/account-activities)
- [Alpaca Trading API Activities Reference](https://docs.alpaca.markets/us/reference/getaccountactivities-2)
- [Alpaca Portfolio History](https://docs.alpaca.markets/us/reference/getaccountportfoliohistory-1)
- [Schwab Trader API 整理](../traio/schwab/trader-api-notes.md)

## 建议实施优先级

### 第一阶段：完成现有页面真实数据接入

1. `GET /api/v1/portfolio/overview`
2. `GET /api/v1/portfolio/positions`
3. `GET /api/v1/portfolio/positions/:positionId`
4. `GET /api/v1/portfolio/cash`
5. `GET /api/v1/transactions`
6. `GET /api/v1/broker-connections`
7. `POST /api/v1/portfolio/sync`
8. `GET /api/v1/portfolio/sync-status`
9. `GET /api/v1/user-settings`
10. `PATCH /api/v1/user-settings`

### 第二阶段：补充高级页面和分析能力

1. 持仓 tax lot 与税务口径。
2. 单笔交易详情。
3. 闲置现金和收益分析。
4. 异常登录事件与通知。
5. 异步 CSV 导出。
6. App 启动聚合和版本能力协商。

## 与当前 Traio Core 的关系

当前 core 已提供持仓读取、券商同步、同步状态、账户净值、行情、券商独立状态和
运行时设置等底层接口，但尚未完整提供本文定义的页面级聚合接口。

落地本文接口时应优先复用现有 SQLite 券商投影，并在 Service 聚合层完成：

- Schwab、Alpaca 和 IBKR 的统一同步。
- 跨券商持仓合并。
- 多币种资产折算。
- 组合净值、权重和盈亏计算。
- 面向 App 的脱敏响应模型。

现有同步架构见 [券商账户同步架构](../traio/broker-sync.md)，服务端分层见
[Traio 服务端架构](../traio/server-architecture.md)。
