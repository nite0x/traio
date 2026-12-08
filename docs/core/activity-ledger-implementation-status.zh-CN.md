# 账户活动账本：实现与验收记录

日期：2026-09-14。范围：Traio Core、traio-web、traio-app。当前为本地实现与合成数据验证，尚未部署或进行授权真实 IBKR 账户对账。

后续更新：2026-09-18 增加 Schwab 与 Alpaca 的 API 活动导入；其范围与未验收项见 [单独记录](schwab-alpaca-history-import.zh-CN.md)。以下内容保留为 9 月 14 日的 IBKR 阶段快照。

## 已交付

| 范围 | 实现 |
|---|---|
| 领域 | 独立 Activity / Leg / Fill / Source / CostAdjustment；金额和数量以十进制字符串处理，保留原币与来源时间精度 |
| 数据库 | SQLite 与 PostgreSQL 增量迁移、版本校验和、不可变活动修订、类型化分录、原始业务证据、任务和覆盖范围 |
| 生命周期 | 删除最后一个连接后归档账户；历史保留，当前组合排除归档投影；重连恢复原账户 ID |
| IBKR Gateway | `/iserver/account/trades` 逐笔执行解析；缺币种、佣金或结算依据时待核对；订单和 `/pa/transactions` 汇总不冒充流水 |
| Flex | 独立 Activity Query ID；复用 Flex 协议并隔离标准 TLS 客户端，保留原 NAV Query ID 行为 |
| 文件导入 | Activity Flex XML 预览、账户校验、幂等提交；自动查询和手动导入共用活动与快照解析；预览不记账 |
| 后台任务 | 数据库领取、续租、过期恢复、租约代数；raw 先提交再标准化；重试保留首次处理统计；错误分类与有限重试 |
| 去重与修订 | 明确 execution 身份跨源匹配；不同执行 ID 保持独立；弱匹配进入核对；可信较新版本更新，无可靠顺序的更正需人工采用 |
| 人工核对 | 确认同一/不同活动、关联转移、保留待处理、采用指定来源更正；只使用已有来源数据，不能任意编辑金额 |
| 对账 | 独立期末现金/证券快照，连续报表可作为期初期末；完整快照、同一口径、连续活动覆盖与有效入账全部满足才可 passed |
| API | 筛选、稳定游标、版本失效、详情、来源、关联、修订、覆盖、任务、导入、问题处理及历史配置 |
| Web / 桌面前端 | 真实流水分页、筛选、详情、导入预览提交、同步状态、多连接选择、可复制活动 ID、冲突候选金额展示、历史配置 |
| App | Core 活动列表、分页、筛选、详情/修订、覆盖提示、金额隐藏、有权限的同步；复杂导入/核对由 Web 处理 |

## 配置与使用

先部署相互兼容的 Core 和前端，再在已有 IBKR 连接中配置“活动历史”。没有 Activity Query ID 时仍可查询已保存流水、手动 XML 导入，以及使用 Gateway 的近期执行能力。

| 保存位置 | 字段 | 说明 |
|---|---|---|
| connection config | `activity_history_enabled` | 默认 false，开启后台周期同步 |
| connection config | `activity_history_from` | 可选回填起始日期，YYYY-MM-DD；实际可得范围以报表为准 |
| connection config | `flex_activity_query_id` | 活动报表 Query ID |
| connection secrets | `flex_token` | 服务端保存；前端输入为空表示保留原值；不返回 token |
| 原 connection config | `flex_query_id` | 原 NAV Query ID，保留原语义 |

页面路径为现有“交易”页，标题“交易与资金流水”。“刷新列表”只查本地数据库；“同步所选范围”创建后台任务。多个可用 IBKR 连接时必须选择连接。报表 Token 与 Gateway Proxy Token 是不同凭据。

建议 Activity Flex XML 包含 Trades 的逐笔执行层、Cash Transactions、Transfers、Corporate Actions，以及 Cash Report、Open Positions。对账需要 `endingCash` 交易日口径；`endingSettledCash` 不替代它。Open Positions 的 LOT 层不作为账户汇总快照。自动和文件导入的完整性均按实际存在的栏目、账户和日期判断，不能仅凭查询成功认定完整。

后台默认：Gateway 约 5 分钟；Flex 日常最近 7 天、每周较早的 90 天范围、每月配置起点到较早历史。日期窗口不互相重复，连续覆盖合并判断；到审计周期仍会重查，发现迟到更正。上游实际范围、错误与报表就绪状态优先于默认调度。

## 实际存储合同

新增表：`account_activities`、`activity_revisions`、`activity_legs`、`activity_sources`、`activity_links`、`broker_orders`、`broker_fills`、`broker_raw_records`、`broker_raw_observations`、`broker_activity_identities`、`broker_history_jobs`、`broker_history_imports`、`broker_history_coverage`、`activity_reconciliation_issues`、`account_reconciliation_snapshots`、`account_reconciliation_balances`、`activity_cost_adjustments`。

现有账户增加 `archived_at`、`archive_reason`、`activity_generation`。活动当前版本通过 `(activity_id, current_revision)` 关联 revision_no；修订 JSON 保存展示字段，金额、数量、资产身份和关联保存在类型化表。新 ID 为 SQLite TEXT / PostgreSQL UUID；精确数值为 SQLite 规范十进制 TEXT / PostgreSQL NUMERIC(38,18)。不使用浮点求和。

来源身份和来源渠道分开：相同业务 ID 的 XML/Flex 可复用一个 raw identity，而 observation 保留各任务出现情况。每个 observation 的 outcome 与标准化事务一起提交，恢复不把已新增的记录错误统计为重复。

来源更新顺序无法证明时保留当前版本，生成 `source_revision_conflict`，其中包含当前 revision 和可审阅的候选活动。`accept_revision` 只采用保存的原始业务候选并再次验证；客户端不能提交改写金额。人工采用之后的新报表变化仍须核对，避免自动覆盖人工确认。

未提交的导入预览 24 小时后清除 records/evidence/snapshots，由后台领取循环执行；保留到期摘要。已提交证据与账户历史一起保留。没有新增凭据字段加密能力，数据库和备份仍需要现有访问控制。

## 验证记录

- Core 全仓 `go test ./... -count=1`、`go vet ./...` 通过；最终 `go test -race ./... -count=1` 配合真实隔离 PostgreSQL DSN 通过，包含本地 HTTP 测试服务器、配置和原 NAV 回归。
- 新增存储合同、人工核对、对账均以临时 SQLite 和真实 PostgreSQL 17 隔离 schema 测试；未接触用户业务数据库。
- 覆盖：重复上传、两个相同价量执行、费用修订、旧报告迟到、取消、跨源弱歧义、非法数据隔离、游标失效、账户归档重连、任务租约恢复、同来源并发领取、人工确认后的重放。
- 对账覆盖 passed / incomplete / mismatch / unknown，缺失区间、不同口径、非法精确值和未完成活动不误报 passed。
- HTTP API 验证鉴权、Viewer 禁止同步/导入/核对、Member 仅允许同步、CSRF、未知账户拒绝、幂等导入和原始证据不暴露。
- Web TypeScript 检查与生产构建通过；App TypeScript 和 Expo Web/iOS/Android 导出通过。
- Ego Browser 使用明确标注的合成 API 数据实际操作：两端分页/筛选/详情/修订/同步；App 金额隐藏、不可用券商空态；Web 多连接选择、复制活动 ID、先查看候选原币金额再采用更正。合成 API 页面测试与 Core 集成测试分开执行，不冒充真实 IBKR 端到端验收。

App Expo Doctor 为 20/21，剩余既有 SDK 57 patch 版本不匹配（Expo、metro-runtime、expo-font、secure-store、React Native），本轮未升级依赖。原生导出通过不等于真机认证与交互验收；这些仍需设备测试。

## 尚未满足的原计划门槛

1. **真实账户验收**：尚未用授权 IBKR 实盘/模拟盘报表确认字段、覆盖范围、限频和账户现金/数量。不能将当前状态称为已上线或真实账户已核对。
2. **R2 完整类型验收**：明确数量的拆合股及独立到期已有规则和测试；并购、分拆、资本返还、行权/指派、复杂结算仍在缺少明确成本/交割依据时待核对。没有伪造成本分摊，原计划 M9 的全部目标尚未完成。
3. **完整成本/税务/收益产品**：tax-lot、TWR/XIRR、跨币种历史估值不在此次基础流水交付范围。
4. **生产发布**：尚未迁移线上数据库或开启任何实际连接的自动回填；App 真机、Tauri 原生打包及生产备份恢复演练尚未完成。

## 发布与恢复

新迁移在服务启动时执行。启用前备份业务数据库，在副本核对账户/持仓/配置与活动表；先更新支持账户归档的 Core，保持历史同步关闭，再选择账户开启。切勿让旧的“无连接即删除账户”程序与新版本同时写库。

回退优先关闭 `activity_history_enabled`，保留账本和 raw。不能直接用旧版本对新库写入；schema 回退从经过验证的备份恢复。该文档不代表已经执行生产备份、恢复或部署。

相关设计：[完整实施计划](activity-ledger-implementation-plan.zh-CN.md)。
