# Traio 账户活动与交易历史完整实施计划

日期：2026-09-14

状态：基础实现与本地验证已交付；真实账户、原生设备及完整 R2 验收未完成。实际代码、验证和配置见 [实现与验收记录](activity-ledger-implementation-status.zh-CN.md)。原设计条目保留供逐项追踪。

范围：Core 统一账户活动域、IBKR 数据源、SQLite/PostgreSQL、Web/桌面端、App、历史补录与对账。

## 1. 目标与完成边界

让用户查询真实的买卖成交、资金收支、分红利息、费用税款、换汇、转仓及其他资产变动，并能追溯来源、识别缺失和更正。历史应在重启、断开连接、重新授权和切换数据来源后保留。

所有影响资金、证券数量或成本的实际活动都属于目标范围，但不会把所有报表栏目重复记为交易。订单状态、应计项目、余额快照和统计汇总分别处理。

交付分为两个可发布版本：

- **R1 基础流水闭环**：通用账本、真实成交、现金收支、分红利息、费用税款、换汇、普通转移、重复导入处理、修订、历史覆盖、原币对账、Web/App 查询。遇到不支持的事件保留原始记录并显式标记不完整。
- **R2 复杂事件闭环**：拆合股、并购分拆、资本返还、行权指派到期、期货结算等，具备相应样本和规则后逐项启用。R1 发布不代表这些类型已经实现；本计划全部完成需要 R2 的目标类型逐项验收。尚无样本或实现的类型记录为未完成，不得把“已识别但不支持”宣传为已支持。

本轮不包含完整税务申报、跨税制 tax-lot 引擎、TWR/XIRR 成品、全组合历史价格重建、实时交易策略和新增券商适配器。会为这些后续能力保留可靠的数据基础。Schwab、Alpaca 继续使用现有账户能力，活动历史能力在真实适配器完成前显示不支持。

统一展示币种与全组合估值是关联项目，不阻塞原币流水同步。R1 不做缺少历史汇率的跨币种强行求和，也不替换现有总资产计算。

## 2. 已核对的当前实现

| 位置 | 当前行为 | 本计划处理 |
|---|---|---|
| Core `internal/store/broker_catalog.go` | provider、connection、canonical account、instrument；SQLite 与 PostgreSQL DDL | 扩展业务表，沿用账户与资产身份 |
| Core `internal/store/broker_projections.go` | 更新当前投影；`promoteOrDeleteBrokerAccountTx` 删除失去全部连接的账户 | 改成归档，明确当前组合与历史范围 |
| Core `internal/store/contracts.go` | 多个窄 Repository，统一组合到 `Repository` | 增加活动存储与同步任务契约 |
| Core `internal/broker/ibkr/orders.go` | `ListOrders` 调用 `/iserver/account/orders` | 保留订单域；新增真实成交与活动域 |
| Core `internal/broker/ibkr/client.go` | 已有 Flex 请求、轮询和 `parseFlexEquity`，用于历史 NAV | 复用传输，增加独立活动解析器 |
| Core `internal/broker/ibkr/factory.go` | 已配置 `flex_token`、`flex_query_id`、`flex_base_url` | 保留 NAV 配置，新增活动 Query ID |
| Core `internal/account/equity.go` | 选择单个数据源历史并补账户摘要 | 不把它当多账户账本，也不在本轮宣称已完成收益曲线 |
| Web `src/data/queries.ts` | `useTransactions` 从各连接订单生成记录 | 切换到 Core 统一活动查询 |
| App `src/screens/TransactionsScreen.tsx` | 连接 Core 后交易列表为空 | 接入相同活动 API |
| Core `internal/auth/auth.go` | 已有 `view`、`broker.sync`、`broker.manage` 等权限 | 复用真实权限名，不照搬文档中的设想权限 |

源码位置以 2026-09-14 核对为基准，实施前检查工作区差异。`database-schema.md` 中部分字段仍是旧模型，不作为迁移 DDL 的唯一依据。Gateway 已完成接入；没有理由重新实现其安装、登录、生命周期管理。

## 3. 领域范围与记账规则

| 活动类别 | 标准类型示例 | R1 行为 | R2/后续 |
|---|---|---|---|
| 成交 | `trade`，买卖方向放成交详情 | 每次 execution 一笔；支持部分成交与明确撤销 | 扩展资产类别的结算语义 |
| 外部资金 | `deposit`、`withdrawal` | 原币现金变动；转账未识别时标记分类待核对 | 更丰富的外部来源信息 |
| 投资收入 | `dividend`、`interest`、`lending_income` | 保存毛收入、税费及关联；只记实际到账 | 应计与实际到账的配对 |
| 支出/退款 | `fee`、`tax`、`refund` | 区分佣金、融资利息、代扣税等子类 | 扩展券商费用分类 |
| 换汇 | `fx_conversion` | 两个币种本金及费用分录；同一经济事件一次 | 无明确关联的两腿保留待核对 |
| 转移 | `cash_transfer`、`security_transfer` | 双方各自账户活动，匹配后关联；成本缺失显式标记 | 复杂转仓与成本分配 |
| 公司行动 | `split`、`merger`、`spinoff`、`return_of_capital` | 原始落库、未支持提示；不猜测损益 | 数量、现金、成本变化规则 |
| 衍生品 | `exercise`、`assignment`、`expiration`、`variation_margin` | 未支持的结算事件进入待解析 | 按产品规则解析并验证 |
| 修订 | 更正、取消、重新入账 | 稳定活动身份与不可变版本 | 同一机制覆盖所有类型 |
| 非记账数据 | 订单、应计、净值及各级汇总 | 分开保存/引用，不生成重复现金流水 | 独立应计展示与估值 |

约定：

1. 从账户视角，`cash_delta > 0` 为现金增加，`quantity_delta > 0` 为证券数量增加。买卖方向、开平仓和卖空语义保留在成交详情，不能只靠正负号推断。
2. 每条变动有明确币种或证券身份；不把美元、港币、股票数量相加平衡。这是资产变化子账，不是声称具备完整会计科目的复式总账。
3. 一个经济活动可含多条变动。证券数量、现金本金、费用、税款分别表达。券商的 net cash 是校验值，不追加一条相同净现金变动。
4. 成交日、结算日和实际报告日分别保存。普通交易的现金在交易日总现金口径中计一次，结算日只影响已结算口径；不能再记一次同额流出。
5. 预告分红、应计利息、待结算预测不自动成为已到账现金。原始数据中的 accrual 记录不与付款记录相加。
6. 只有原始数据及规则足以支持时才生成有效分录。未知活动保留为待解析，不能以空分录伪装解析成功。
7. 当前只接受券商/API/指定报表来源。任意手写买卖、通用 CSV 模板和成本编辑器不进入 R1，避免额外更正入口。

## 4. 数据来源与复用策略

### 4.1 先验证现有 Gateway

M0 对以下接口生成脱敏能力报告，说明实际返回字段、数据层级、ID、覆盖区间、币种和限频：

- `/iserver/account/trades`：近期逐笔成交；验证所有目标账户，禁止为后台同步抢占竞争会话。
- `/pa/transactions`：仅作候选补充源。官方描述包含买卖、分红、转移，一次只支持一个 conid，默认 90 天；默认值不是已经证明的最大范围。其响应文档还展示按日 realized PnL 数据，必须确认实际数据是否包含足够的逐笔记录。
- `/iserver/account/orders`：订单状态来源，不作为执行历史的替代。

若 `/pa/transactions` 返回汇总、缺少必要身份或原币金额，则只供对账/展示，不生成标准分录。不能遍历当前持仓就声称覆盖已清仓证券和所有现金活动。

### 4.2 Flex 为可选历史来源

已有 NAV Flex 通路继续工作。提取共用 Flex 请求组件，但活动查询不得调用 `parseFlexEquity` 或覆盖旧 Query ID。

配置约定（新增项为计划值）：

| 位置 | 字段 | 行为 |
|---|---|---|
| connection secrets | `flex_token` | 复用现有，只写，不返回值 |
| connection config | `flex_query_id` | 保持现有 NAV Query ID 语义 |
| connection config | `flex_activity_query_id` | 新增活动报表 Query ID，可空 |
| connection config | `flex_base_url` | 保留现有；生产限定可信 IBKR 报表目的地，测试通过受控注入 |
| connection config | `activity_history_enabled` | 新增，默认 false；开启后启用该连接活动任务 |
| connection config | `activity_history_from` | 可空的回填起点；界面显示实际可得范围，不承诺账户开立以来全部历史 |

一个 token 可在授权范围内用于两个 Query ID，不新增与 Gateway Proxy Token 混淆的凭证。缺少活动 Query ID 时仍允许使用 Gateway 已验证能力与手动导入。

活动报表至少评估 Trades/Executions、Cash Transactions、Transfers、Corporate Actions、相关费用/税款、Financial Instrument Information；R2 增加对应衍生品栏目。每种报表栏目设置映射和排重责任，避免 Trades 费用与 Cash Transactions 费用重复计入。Summary、Orders、Closed Lots 不再作为执行行导入。

Flex 可脱离 Gateway 在线状态执行：活动调度从 connection 的报表配置构建专用客户端，不依赖 Gateway brokerage-ready。首版配置仍附着现有 IBKR connection，不新增独立 IBKR provider。多账户报表只导入本工作区已知、允许访问的账户；未知账户进入未分配状态，由有管理权限的用户核对后绑定，不能自动扩张权限。

### 4.3 手动报表导入

R1 支持已定义模板的 IBKR Activity Flex XML；自动查询和文件导入使用同一解析器。手动文件导入属于 Flex 报表格式支持，不要求启用 Flex Web Service 自动获取。

流程：上传 → 校验/解析预览 → 显示账户、日期、类型、重复/未知数量 → 提交导入。预览不改正式账本，提交可幂等重试。限制文件大小和 XML 深度，拒绝外部实体/网络解析，禁止把上传路径当服务端任意文件路径。首版不接 ZIP/PDF 或任意格式 CSV。

## 5. 目标架构

```mermaid
flowchart LR
    G[Gateway 逐笔数据] --> I[持久化获取任务]
    F[Flex 活动报表] --> I
    U[XML 导入] --> I
    I --> R[原始记录与修订]
    R --> N[类型映射 / 资产解析 / 跨源去重]
    N --> A[标准活动版本与变动明细]
    N --> Q[待解析 / 待核对]
    A --> C[原币现金与数量对账]
    A --> API[统一只读 API]
    C --> API
    Q --> API
    API --> W[Web / 桌面 / App]
```

- 增加 `internal/activity`：类型、验证、标准化协调、版本管理、读取、覆盖范围、对账。
- 券商适配器处理传输及原始业务字段，不直接写数据库。
- `internal/store` 提供窄的 `ActivityRepository`、`ActivitySyncRepository`；页面读请求只查数据库。
- 新的 History capability 描述 `supported_types`、`sources`、`granularity`、`backfill_support`、时间覆盖与当前可用性；“接口有实现”和“该连接已配置可用”分开。
- 历史任务与当前 portfolio 投影同步隔离：共享必要会话/限频，但历史回填不能长期持有当前持仓同步锁。
- 不新增消息队列、Redis 或常驻报表服务。先用数据库任务、游标和进程内 worker；数据库租约保证两个进程不会无保护地处理同一工作单元。

建议适配契约：`FetchHistoryPage(ctx, request) -> RawPage`。request 包含标准账户映射、数据类型、原始日期窗口和 opaque cursor；response 包含数据粒度、原始记录、下一游标、实际覆盖区间、是否最后一页。类型名与现有 capability 风格对齐。

## 6. 数据库设计

### 6.1 通用类型与归属

- 新实体主键采用 UUID：SQLite TEXT / PostgreSQL UUID，API 均字符串；已有 `account_id`、`instrument_id` 仍引用现有 INTEGER/BIGINT。
- 金额、数量、价格、乘数、汇率采用十进制领域类型；建议契约精度上限 38 位有效数字、18 位小数，超界返回明确验证错误，禁止静默舍入。M0 用目标资产样本检验上限。
- PostgreSQL 使用 `NUMERIC(38,18)`；SQLite 使用规范化十进制 TEXT，汇总走 Go 十进制计算，禁止隐式 `SUM(TEXT)` 转浮点。价格展示舍入与持久化分开。API 精确值使用字符串。
- UTC 时间保存完整 RFC3339 精度并保留原始日期/时区/时间精度；日期型记录不伪造 00:00 的真实成交时间。内部另建稳定 `sort_date`、`sort_time_key` 供分页使用。
- 新账本归属于标准账户。数据源连接只表示访问路径；删除连接采用 SET NULL/来源快照保留，不级联删除账本。
- 当前 broker 账户为部署级标准账户，认证使用默认 Workspace。本轮维持这一边界；服务层验证合法 workspace 和访问范围，不接受客户端任意 workspace_id。不能仅新增一列就宣称具备完整多租户隔离；多工作区隔离需以后与账户模型一并实现。

### 6.2 核心账本表

| 表 | 主要字段 | 约束/用途 |
|---|---|---|
| `account_activities` | `id`, `account_id`, `current_revision_id`, `created_at` | 稳定逻辑活动身份；账户 FK RESTRICT |
| `activity_revisions` | `id`, `activity_id`, `revision_no`, `activity_type`, `subtype`, `status`, `booking_status`, `trade_date`, `settlement_date`, `occurred_at`, `source_timezone`, `time_precision`, `sort_date`, `sort_time_key`, `description`, `rule_version`, `change_reason`, `created_at` | UNIQUE(activity_id, revision_no)；版本不可变 |
| `activity_legs` | `id`, `revision_id`, `ordinal`, `leg_type`, `component`, `instrument_id`, `quantity_delta`, `currency`, `cash_delta`, `effective_date`, `settlement_date` | UNIQUE(revision_id, ordinal)；字段互斥与必填校验 |
| `activity_sources` | `revision_id`, `raw_record_id`, `role`, `match_method`, `created_at` | 多对多来源映射；role 为 principal/component/corroboration，防止仅做佐证的重复来源再次入账 |
| `activity_links` | `id`, `from_activity_id`, `to_activity_id`, `relation_type`, `status`, `evidence`, `created_at` | transfer_pair、reinvestment、exercise_delivery、refund_of 等关联 |
| `broker_orders` | `id`, `account_id`, `id_namespace`, `provider_order_id`, `status`, `submitted_at`, `updated_at`, `raw_record_id` | UNIQUE(account_id, id_namespace, provider_order_id)，不入资产分录 |
| `broker_fills` | `id`, `revision_id`, `order_id`, `execution_namespace`, `provider_execution_id`, `side`, `open_close`, `quantity`, `price`, `price_currency`, `multiplier`, `exchange`, `reported_net_cash`, `reported_realized_pnl` | execution 活动版本最多一条 fill；order_id 可空；同一执行不同修订允许保留 |

`status` 为 `effective / voided / needs_review / unsupported`；`booking_status` 为 `provisional / booked`。标准账本默认只累计当前版本中 effective 且 booked 的分录；近期 provisional 成交可以展示，但标记待确认。禁止把 booking_status 与结算状态混为一谈，未结算的已执行交易可以已经 booked。

版本变更规则：新版本及其 legs/fill/sources 一次写入，最后原子切换 current_revision_id，保留旧版本。取消通过 current 指向 voided 版本实现，不额外插一笔冲销现金；真实独立退款则作为新活动关联原活动。两种方式不得对同一经济效果重复应用。current 指针必须指向本 activity 的 revision，通过复合约束和事务验证保证。

### 6.3 来源、任务和覆盖

| 表 | 主要字段 | 约束/用途 |
|---|---|---|
| `broker_history_imports` | `id`, `provider_code`, `connection_id`, `file_hash`, `format`, `status`, `created_by`, `preview_summary`, `submitted_at`, `expires_at` | 文件预览、提交状态与幂等键；保留允许范围内的原始业务文件/内容 |
| `broker_raw_records` | `id`, `account_id`, `source_channel`, `identity_namespace`, `record_type`, `source_key`, `payload_hash`, `payload`, `schema_version`, `source_revision`, `source_updated_at`, `first_seen_at` | UNIQUE(account_id, identity_namespace, record_type, source_key, payload_hash)；保留同一来源身份的不同内容版本 |
| `broker_raw_observations` | `raw_record_id`, `job_id`, `import_id`, `observed_at` | 同一原始记录在多次请求/导入中出现的追踪；job/import 必须至少关联其一 |
| `broker_activity_identities` | `account_id`, `identity_namespace`, `id_kind`, `external_id`, `activity_id` | UNIQUE(account_id, identity_namespace, id_kind, external_id)；来源 ID 别名绑定同一标准活动 |
| `broker_history_jobs` | `id`, `account_id`, `source_channel`, `connection_id`, `data_type`, `scope_key`, `from_date`, `to_date`, `cursor`, `status`, `attempt`, `lease_owner`, `lease_generation`, `lease_until`, `next_attempt_at`, `last_error`, `counts`, `created_at`, `updated_at` | 持久化待办和断点；租约代数阻止过期 worker 提交 |
| `broker_history_coverage` | `id`, `account_id`, `source_channel`, `data_type`, `scope_key`, `from_date`, `to_date`, `fetch_status`, `normalize_status`, `reconcile_status`, `last_checked_at`, `job_id` | 区间覆盖，不以一对 min/max 冒充连续完整；conid 查询必须保留 scope |

job 表示一次范围任务，重试保留 attempt 和审核事件；不再额外创建一套功能重复的 runs 表。来源通道与身份命名空间分开：手动 XML 和自动 Flex 若承载相同业务 ID，使用相同业务命名空间参与去重，仍保留不同 observation。

解析状态不是原始内容的一部分：由 normalization job、当前映射和问题状态记录。重放相同 raw 使用不同 rule_version，不能覆盖原始证据。无外部 ID 的 XML 行使用稳定文档身份、章节、行定位作为来源键；payload hash 只能做内容版本/完全相同文件检测，不能吞掉两笔恰好金额日期都相同的合法记录。

### 6.4 对账与成本扩展

| 表 | 主要字段 | 用途 |
|---|---|---|
| `account_reconciliation_snapshots` | `id`, `account_id`, `as_of_date`, `basis`, `source_ref`, `completeness`, `created_at` | 明确时间截面的独立券商对账快照，basis 区分 trade-date/settled |
| `account_reconciliation_balances` | `snapshot_id`, `kind`, `currency`, `instrument_id`, `amount`, `quantity`, `reported_cost` | 快照现金/持仓项；不把当前投影当成任意历史日期的余额 |
| `activity_reconciliation_issues` | `id`, `account_id`, `snapshot_id`, `issue_type`, `instrument_id`, `currency`, `expected`, `actual`, `difference`, `status`, `resolution`, `created_at` | 差异、跨源冲突、无法解析、转仓缺成本等可追踪问题 |

R2 新增 `activity_cost_adjustments`：`revision_id`, `instrument_id`, `currency`, `basis_delta`, `basis_before`, `basis_after`, `allocation_method`, `reported_lot_reference`, `evidence`。拆合股不产生虚假利润，分拆/并购不默认成本为零。税务 lot 的自动选择和最终税务结论不在此表中实现。

期初基线直接引用有来源证据的 reconciliation snapshot，并指定 coverage_start；不通过伪造买入或入金填平。期初成本未知与数量已知可以同时成立。

### 6.5 关键索引及约束

- activities(account_id, id)；revisions(activity_id, revision_no) 唯一。
- revisions(sort_date DESC, sort_time_key DESC, activity_id DESC) 与 activity_type 条件索引按真实查询计划调整；列表必须只关联 current_revision_id。
- legs(revision_id)，legs(instrument_id, revision_id)；现金 currency 字段索引按查询需求添加。
- identities 的账户/命名空间/类型/外部 ID 唯一索引；raw 的来源键+内容版本唯一索引。
- jobs(status, next_attempt_at, lease_until)；同账户、来源、数据类型、scope 的工作单元受数据库领取机制保护。
- coverage(account_id, data_type, source_channel, scope_key, from_date, to_date)。
- FK 检查活动账户与来源账户一致，link 两端在授权范围内；禁止用不同账户碰巧相同的 external_id 合并。
- 十进制有限值、位数、币种、证券身份及分录形状在 Go 入口验证，数据库可表达的约束同时落实。JSON 附加字段只保存不参与核心查询的扩展，不作为金额和主键的替代。

## 7. 去重、来源优先级与更正

1. **同来源重试**：业务身份一致、payload 相同，只增加 observation；无新增标准活动。
2. **同来源修订**：源修订号/时间和内容变化建立新 raw 版本；解析后生成新活动版本。旧响应迟到不能把当前版本回退。
3. **跨来源强匹配**：经过 M0 证实语义一致的 execution/transaction ID 建立别名；Gateway 与 Flex 的不同 ID 命名空间不能盲目认为相同。
4. **弱匹配**：账户、证券、时间、方向、数量、金额生成候选；多候选或无足够证据时建立 issue。候选不自动额外计入已确认账本。
5. **来源选择**：按事件类型和字段定义权威来源，不全局简单设“后到覆盖先到”。默认报表最终记录负责 booked 费用税款，Gateway 补近期执行时间和 provisional 状态；具体字段以样本合同固化。
6. **部分字段不完整**：未知佣金保存 null，不能用 0 覆盖已知费用。高质量来源补充后，新版本更新同一活动。
7. **栏目重叠**：同一费用既出现在成交明细又出现在现金栏目时，第二条作 corroboration；独立追加费用作为 component 或关联活动，确保只影响现金一次。
8. **取消/更正**：优先使用原成交 ID 等明确引用。缺原记录时保留待匹配；不利用金额相反就自动抵消。
9. **跨来源更换**：新来源回填前执行 dry-run，给出新增、替代、冲突数量；首次迁移不静默重写已确认历史。

转移匹配以明确 transfer ID 和账户证据为主。仅一个账户在当前查询组合中时，转入/转出是该组合的外部流；双方都在组合中时抵消内部流。未识别的转移不能永久硬编码成“外部入金”。

## 8. 同步、恢复与数据完整性

### 8.1 工作单元

历史获取按账户、来源、数据类型、scope、日期窗口执行。源能按账户返回完整报表时不要人为拆成每只当前持仓；只能按 conid 的来源，coverage 明确限定该 conid。

默认建议：Gateway 已验证近期成交每 5 分钟增量一次；Flex 日级任务每天一次并对未就绪报告延后重试。回看窗口初值 7 天，受数据源真实允许窗口约束；每周重查最近 90 天内可获取的报表，每月审计用户选择的较早区间。以上为 Traio 调度默认值，不是 IBKR 频率保证；M0 根据官方限频与样本耗时调整。

不因暂时空响应推断账户历史清空；只在成功完整响应且数据源有明确范围语义时标记 fetch complete。认证失败保留历史并提示需要处理，不自动循环登录或 compete。

### 8.2 事务与任务状态

任务状态：queued → running → succeeded / partial / retry_wait / needs_action / failed / cancelled。崩溃时 lease 超时后恢复；claim 使用数据库原子操作，续约和提交校验 lease_generation。

两段提交避免把网络请求和大文件解析放入数据库写锁：

1. **获取事务**：一页 raw records、observations、获取 cursor、下一次 normalization 待办一起提交；崩溃重跑按唯一约束幂等。
2. **标准化事务**：版本、分录、身份别名、来源映射和 normalization checkpoint 一起提交。fetch cursor 已前进但解析失败时，原始页仍在数据库，可独立重放。

coverage 分别记录获取、解析、对账状态。所有分页获取成功、所需 scope 完整、所有必需类型已解析后，才能声明对应区间已解析完整；对账成功另外标记。重叠区间合并不能跨越缺口。

### 8.3 对账

- 现金：相同币种、相同时间/结算口径，期初现金 + 期间有效现金分录 = 期末现金。
- 数量：相同账户与 instrument，期初数量 + 成交/转移/公司行动数量变化 = 期末数量。
- 原币对账不需要展示币种汇率。任何跨币种汇总必须另带明确历史 FX 依据。
- broker net cash 与拆分本金/税费计算结果校验，容差来源于币种/券商舍入规则；证券数量容差按资产最小数量单位，不能统一随意取 0.01。
- 无期初基线、快照日期不匹配、复杂事件未解析、成本缺失分别报告。不能修改账本凑平，也不能把 unknown 判定为 passed。
- UI 显示账本已确认范围、最近同步、待确认记录、未解析记录和对账状态；详情可查看来源摘要，原始报表仅管理权限可访问。

## 9. API 合同

新增 `/api/v1` 下接口，保留现有 `/orders` 及 portfolio 路由：

| 方法与路径 | 作用 | 权限 |
|---|---|---|
| `GET /transactions` | 标准活动列表 | `view` |
| `GET /transactions/:id` | 当前版本、分录、成交详情、来源摘要、关联活动 | `view` |
| `GET /transactions/:id/revisions` | 修订历史摘要 | `view`，不返回凭据或无关原始信息 |
| `GET /transaction-history/coverage` | 账户/类型/scope 的覆盖与缺口 | `view` |
| `GET /transaction-history/issues` | 可理解的对账与待核对问题 | `view` |
| `POST /transaction-history/sync` | 创建增量/回填任务，返回 202 与 job_id | `broker.sync` |
| `GET /transaction-history/jobs/:id` | 任务进度与摘要 | `view`，验证归属 |
| `POST /transaction-history/imports` | 上传并解析预览 | `broker.manage` |
| `GET /transaction-history/imports/:id` | 导入预览/状态 | `broker.manage` |
| `POST /transaction-history/imports/:id/commit` | 确认导入，幂等 | `broker.manage` |
| `POST /transaction-history/issues/:id/resolve` | 明确绑定来源/转移、处理非金额歧义，保存操作审计 | `broker.manage` |

resolve 首版只允许有限动作：确认候选同一活动、确认不同活动、关联转移、保留待处理。不能任意编辑金额或用“忽略”让缺口变成完整；有冲突的自动处理必须有恢复路径。

列表参数：`account_ids`、`provider`、`instrument_id`、`types`、`from`、`to`、`status`、`currency`、`cursor`、`limit`；默认 50，最大 200，日期语义写入 OpenAPI/契约测试。默认包含有明确标记的 provisional/待处理活动；统计字段只累计符合所请求口径的有效版本。

返回 `items`、`next_cursor`、`coverage`、`warnings`、`as_of`。不强制每次计算昂贵 total_count。稳定分页采用日期/精确时间键/id，cursor 绑定筛选条件及读取快照版本；并发新增或更正导致快照失效时要求刷新，不静默漏页。每次分页重新检查权限，cursor 不构成授权凭据。

R1 使用明确的失效机制：在账户增加 `activity_generation`，每次更改当前活动版本或影响列表的关联时，在同一事务递增；cursor 携带所选账户及 generation 摘要。页面请求在一致性读事务中核对版本并读取数据；不匹配返回 `history_cursor_stale`，客户端提示并重载第一页。暂不引入复杂的永久历史分页快照。

活动 amount 不设置单一跨币种总额，返回 `cash_effects_by_currency` 与 legs。成交价格、数量、金额为 decimal string，未知值为 null。错误返回稳定 code：`history_not_supported`、`source_not_configured`、`history_partial`、`import_invalid`、`mapping_conflict` 等。

服务端集中构造查询范围，不能只在前端过滤账户。默认工作区边界、导入账户归属、任务归属、原始来源读取都要验证。沿用现有 Session/CSRF、本机 Token 与角色机制；管理导入不需要 trade.execute。

## 10. Web、桌面端和 App

### Web / Tauri

- `src/api/client.ts` 增加活动 DTO、查询、覆盖、任务、导入及问题处理接口。
- `src/data/queries.ts` 的 `useTransactions` 改为服务端分页；不再由订单映射生成流水，不依赖先获取所有 connection。
- `src/data/adapters.ts` 新增活动适配，订单映射仅保留给订单展示；移除真实交易页中的旧订单假流水路径。
- `src/pages/TransactionsPage.tsx` 显示类型、账户、原币净现金影响、时间、状态与筛选；换汇多币种、纯证券转移、未知类型都有可读呈现。
- 增加详情抽屉：本金、手续费、税款、数量、成交/结算时间、关联活动、来源、修订。
- 券商连接设置增加可选 Activity Query ID、历史同步开关、回填起点、测试报表配置、覆盖范围。保留原有 NAV Query ID。
- 增加受权限控制的 XML 导入预览、任务进度、冲突处理；不在前端传递 Flex Token 给 IBKR。
- 下拉/按钮刷新：列表刷新查库；“同步”创建任务，完成后失效缓存。无数据、未配置、不支持、失败、部分成功为不同状态。

### App

- 在现有共享 Core 客户端入口增加同样 DTO 与接口，文件位置在实施前确认，不新建与当前认证重复的客户端。
- `src/screens/TransactionsScreen.tsx` 替换 connected 时空数组逻辑；新增分页、筛选、详情与覆盖提示。
- 保留金额隐藏行为，包括详情与多币种金额；切账户/服务端/登出时清理相关分页缓存。
- R1 App 提供查询、详情和有权限的同步；导入预览与复杂冲突处理先在 Web/桌面完成，App 提供明确入口说明。
- 接入真实 Core 时绝不退回演示记录；不支持的券商显示具体能力缺口。
- 修改 App 代码前遵循其 AGENTS.md，阅读 Expo v57 对应文档。验证 native 和 Web 的认证行为，不把 Web 导出通过当原生验收完成。

## 11. 数据库迁移与发布

1. 只对当前受支持 schema 做增量迁移；为本轮增加有版本、校验和、状态的迁移记录。SQLite/PostgreSQL 同时实现并用相同数据契约测试。
2. 不沿用旧版本“备份后重建数据库”的直切策略来处理已有流水；不清空现有账户、持仓、设置或凭据。
3. 为账户增加 `archived_at`、`archive_reason`、`activity_generation`；失去全部连接时归档，重新发现时恢复相同 id。默认当前总览排除归档账户的陈旧投影；历史筛选可显式包含归档账户，避免历史保留导致当前资产重复计算。
4. 同步发现账户消失、删除 connection、禁用 connection 分别验证。禁用只暂停访问，不应随意清空当前数据。所有账户查询与资产聚合适配归档语义。
5. 已存在历史时 account FK 使用 RESTRICT。历史保留操作与显式永久删除账户分开；R1 不新增永久清空历史入口。
6. 大量历史 backfill 通过后台任务进行，禁止在 schema migration 中访问券商网络。
7. 发布前备份并在副本演练恢复；迁移期间只允许一个 schema writer。多进程版本混跑必须阻止旧进程继续执行旧的孤儿账户删除逻辑。
8. 采用扩展式发布：先兼容 schema 与账户归档行为，再部署 disabled 的账本功能，最后为选定账户启用；旧前端不受新增 API 影响。
9. 回滚优先关闭活动同步与新入口并保留表。回滚目标必须包含账户归档兼容补丁；原始旧版本不能安全地直接写新账本数据库。回退 schema 只能从验证过的备份恢复，并单独说明备份后的数据处理。

## 12. 凭据、原始数据与运行观察

- Flex Token 继续经 connection secrets 保存，不复制到 raw/import/job。不是在本轮声称已经完成数据库字段加密。
- Flex 请求 token 位于 URL 查询参数，错误包装、HTTP tracing 和代理日志必须脱敏；审查复用传输代码的 network error 是否包含完整 URL。
- 保存核对所需业务字段/原始报告范围，剔除凭据和与活动无关的个人资料；不把真实账户报表放入 Git、截图、测试 fixtures 或普通日志。
- 上传预览临时数据有到期清理；已提交原始业务证据按账户历史保留策略保存。备份包含新表并保持与原数据库相同访问控制。
- 任务日志只记内部 ID、类型、数量、耗时、错误类别；记录 duplicate、revision、unmapped、conflict、coverage gap、reconciliation mismatch 等指标。
- 重试仅针对网络/限频/报告尚未就绪等可恢复错误；token 错误进入 needs_action。并发额度按 source 控制，不拖慢当前持仓同步。

## 13. 分阶段工作包与依赖

| 阶段 | 工作与交付 | 依赖 | 完成标准 |
|---|---|---|---|
| M0 数据源能力验证 | Gateway 与现有 Flex 代码审计；样本字段表、ID 关系、已清仓和现金覆盖、限频、类型支持矩阵 | 无 | 能明确哪些来源可入账、哪些只能佐证；真实样本不足单独列阻塞项 |
| M1 领域合同 | 活动类型、十进制、版本、legs、来源优先级、API DTO、样本预期结果 | M0 的字段语义 | 固定普通成交/现金/换汇/更正示例，Core/Web/App 合同一致 |
| M2 双数据库基础 | 增量迁移、核心与任务表、账户归档、窄 Repository、索引与唯一约束 | M1 | SQLite + 真实 PostgreSQL 同套测试通过；旧数据保留 |
| M3 标准化引擎 | raw 导入、版本、身份匹配、重复处理、未知分类、问题处理、原币对账基础 | M2 | 同一来源/跨来源/反序/修订可重复执行且金额不重计 |
| M4 Gateway 活动任务 | 已验证逐笔接口、持久化任务、租约、游标、覆盖、断点恢复 | M0、M3 | Gateway-only 模式可展示近期真实成交，覆盖描述准确 |
| M5 Flex 与 XML | 共用传输提取、独立 Query ID、报表模板、解析、导入预览提交、自动回填 | M3；与 M4 独立完成后集成 | 无 Gateway 在线会话也可报表同步；NAV 旧查询回归通过 |
| M6 查询 API 与权限 | 分页详情、覆盖任务、导入、冲突处理、权限与契约文档 | M3；M4/M5 用于真实验收 | 所有列表/详情/任务/导入归属校验通过，读取不访问券商 |
| M7 Web / App | 替换订单假流水、详情分页、状态、导入与配置、脱敏与金额隐藏 | M6 | 两端展示同一活动 ID/金额；订单域仍正常 |
| M8 R1 上线验收 | 历史区间对账、迁移恢复演练、重启/失联/更正验证、配置灰度 | M4–M7 | R1 验收矩阵通过，账户范围及已知缺口发布记录完整 |
| M9 R2 复杂活动 | 公司行动与衍生品、成本调整、再投资关联、产品特定对账 | R1 稳定、相应来源样本 | 支持矩阵逐项变为已验证；任何剩余不支持项保持可见 |

建议 PR 切分：领域与合同；迁移及归档；Repository/任务；标准化与版本；Gateway；Flex/XML；API/权限；Web；App；对账与发布验证；R2 按事件族独立 PR。每个 PR 带自己的迁移兼容和行为测试，避免一次跨三仓的大提交。

M0 缺少真实账户样本时，可以继续领域、存储和合成 fixture 实现；不可因此把推测的字段映射升级成“已验证支持”。Flex 是否启用由用户配置决定，不能成为 Gateway-only 模式启动的强制条件。

## 14. 测试与验收矩阵

| 场景 | 预期结果 |
|---|---|
| 买入 10 股 × 200 USD，佣金 1 USD | 数量 +10，现金 -2001；net cash 不重复累计 |
| 一张订单成交 3 股 + 7 股 | 两笔 execution、一张订单；重复读取订单不新增成交 |
| 分红 100 USD，代扣税 15 USD | 毛分红 100、税款 -15、现金净增 85；报表重叠不重复 |
| 佣金为另一币种或暂未知 | 按币种分开；null 不变成 0，不错误跨币种求和 |
| 同秒、同证券、同价同量两笔合法成交 | 不因弱指纹相同被吞掉 |
| Gateway → Flex，与 Flex → Gateway | 最终同一标准活动集合和现金影响；来源追溯可见 |
| 同报表重传、多次自动查询、进程崩溃重跑 | activity 总数与金额不膨胀 |
| 更新费用/撤销成交/旧数据迟到 | 新版本生效或 void；旧响应不覆盖较新事实 |
| 一千 USD 换对应 HKD，再收手续费 | 两币种本金与费用独立，无虚构美元净收益 |
| A→B 现金/证券转移 | 两账户分别保留记录；组合包含双方时内部流抵消；成本缺失显式显示 |
| 已清仓证券、零余额账户 | 历史仍可查询；不依赖当前持仓枚举 |
| 某区间无活动 vs 查询未完成 | 前者可标完整且为空，后者标缺口 |
| 已获取但解析失败、未知类型 | raw 可重放，解析覆盖不完整，不能宣称数据齐全 |
| 源只返回某个 conid 的历史 | 仅该 scope 完整，不把整个账户标完整 |
| 初始数量已知但成本未知 | 对数量可核对，成本/收益不可伪造 |
| 交易日与结算日不同、只有日期、跨时区 | 同额现金只计一次；排序稳定；原始日期精度保留 |
| 分页时新增、更正、变更筛选 | 无静默重复/漏页，快照失效提示刷新 |
| connection 被删除/账户暂不再可见/重新发现 | 历史保留，当前组合无陈旧账户重复计入，相同账户 id 恢复 |
| 多连接共享账户、两进程同时拉历史 | 唯一约束与租约生效，不双计；旧 worker 不越权提交 |
| 错误账户报表、Viewer 导入、跨归属 job ID | 服务端拒绝，不能只依赖 UI 隐藏 |
| token 错误、超大 XML、恶意实体、网络异常 | 无凭据泄漏/外部解析；历史仍可读，错误可理解 |
| Gateway 不在线，Flex 有效 | 独立报表任务正常；不误触发 Gateway 登录 |
| 拆合股、分拆、行权、到期、期货结算 | R2 单独样本逐项验证，数量/现金/成本符合具体产品规则 |

验证层级：

1. 单元测试：十进制、分类、符号、版本选择、去重、转移配对、解析、日期/结算口径。
2. Repository 合同测试：临时 SQLite 与真实隔离 PostgreSQL 数据库相同用例，外键、事务回滚、并发和迁移都验证。
3. API 集成：本机 token、密码 session、CSRF、不同角色、分页、读取不触发上游。
4. 适配器：合成/授权脱敏 fixture 和受控 HTTP 服务；真实账户比对在本地安全环境执行，不提交真实报表。
5. UI：桌面宽度与移动宽度；列表、详情、多币种、空态、部分失败、归档账户、导入、金额隐藏；App 真机/模拟器另验。
6. 运维：备份恢复、关闭功能回滚、任务崩溃恢复、源不可用不影响既有 portfolio 页面。

实施时运行 Core `go test ./...`，对有并发改动的包运行 race 检测；Web `npm run check`、`npm run build:web`；App `npm run check`、`npx expo export --platform web`，再补原生运行验收。上述命令是未来实施验收项，本文编写没有执行或宣称通过这些业务测试。

## 15. R1 发布门槛与后续输入

R1 必须具备：

- IBKR Gateway-only、Flex/XML-enabled 两种能力状态都能正确运行和说明边界。
- 标准事件账本、修订、来源去重、十进制、归档、恢复、权限、分页均完成。
- 至少一个授权真实账户在明确日期区间的现金及数量核对；没有真实样本时只能标“本地实现验证”，不能标真实账户验收完成。
- Web/App 真实数据一致，线上不回退 demo；当前 portfolio、订单和 NAV 功能无回归。
- 完成 SQLite/PostgreSQL 迁移和恢复测试；启用前有备份，后续回填可监控可暂停。
- 发布说明列出已验证资产/活动类型、历史范围、未支持来源及剩余对账差异。

实施启动的第一步是 M0：复用现有接入检查真实字段和样本，不要求用户重新部署 Gateway。需要账户样本、授权范围或 Flex Query 模板时，在实际验证点收集；不在本计划阶段索取 token 或上传真实账户报表到文档仓库。

## 16. 参考资料

- [现有券商账户模型](broker-data-model.md)
- [现有账户同步架构](broker-sync.md)
- [统一资产身份](instrument-identity.md)
- [App 服务端需求](../traio-app/server-api-requirements.md)
- [IBKR Transaction History](https://www.interactivebrokers.com/docs/web-api/v1/endpoints/portfolio-analyst/transaction-history)
- [IBKR Trade History](https://ibkrcampus.com/docs/web-api/api-reference/trading/trading-orders/get-trade-history)
- [IBKR Flex Web Service 配置](https://www.ibkrguides.com/clientportal/performanceandstatements/flex3.htm)
- [IBKR Trades 字段与层级](https://ibkrguides.com/reportingreference/reportguide/tradesfq.htm)
- [IBKR Activity Flex 栏目](https://ibkrguides.com/reportingreference/reportguide/activity%20flex%20query%20reference.htm)
- [PostgreSQL 数值类型](https://www.postgresql.org/docs/current/datatype-numeric.html)
- [SQLite 浮点说明](https://www.sqlite.org/floatingpoint.html)
- [Expo v57 文档](https://docs.expo.dev/versions/v57.0.0/)

外部来源于 2026-09-14 核对或在本次讨论中查阅；API 的实际账户能力、限频、历史范围和配置效果仍需在 M0 实测。本文的表名、接口与默认调度值是拟实施合同，不代表线上现有接口。
