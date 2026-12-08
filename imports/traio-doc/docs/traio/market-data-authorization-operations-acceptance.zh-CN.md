# 行情来源、Tiingo BYO 授权、收益曲线运维与验收

状态：目标架构与上线前验收草案；不代表功能已上线

更新日期：2026-09-20

适用范围：Traio Core、Web、App，以及 IBKR、Schwab、Alpaca、Tiingo、Yahoo 行情链路

## 1. 结论与上线闸门

Traio 的正式来源策略如下：

1. 历史估值价格优先使用部署/工作区所有者提供的 Tiingo Token；当前凭据是部署/工作区级，不是每用户级。
2. 当日价格严格按持仓所属券商（owning broker）优先、Yahoo 临时冗余；Tiingo 只用于历史日期。必须保留实时/延迟、市场时间和权限状态。
3. Yahoo 只能作为临时冗余，不是可依赖的长期授权主源，也不得据此默认获得持久化或再分发权利。
4. 每日估值、NAV 和 TWR 由 Traio 服务端统一计算；客户端只展示结果和来源说明。
5. **Tiingo 只提供估值价格。券商活动、外部现金流、持仓和现金才是收益计算的事实来源。** 不得根据账户余额涨跌反推入金、出金或真实收益。

以下条件未满足前，不得把相关能力标记为正式上线：

- Tiingo 已对本文第 12 节的问题给出书面答复，并由项目负责人保存答复和适用套餐/合同版本。
- Tiingo 配置 `license_mode` 与收益结果 retention 是两套独立控制：前者只描述 Tiingo/Yahoo 公共行情原始数据处理，后者由 `TRAIO_PERFORMANCE_RETENTION_MODE` 和许可开关共同决定。
- Yahoo 只启用短时、隔离的临时冗余；若无法确认使用权，生产环境应关闭该来源。
- 三家券商和两种行情来源完成第 9 节验收，且真实/延迟状态、缺口和回退来源在 UI 可见。
- 日度收益必须通过现金流、估值、FX 和覆盖检查；任一关键输入缺失时 point 的 `quality` 为 `partial`、相关十进制字段为 `null`，覆盖无法判断时 `coverage.status` 为 `unknown`，不得输出看似精确的收益率。
- 当前 Tiingo Token 是部署/工作区级 provider 配置，适用于单租户运行。多租户商业部署必须先实现租户级 Token、短时缓存、任务、在途请求和删除隔离，否则是上线阻断项。

Core 与 Web 的目标路径、字段和可执行检查以[行情与日度收益 Core-Web API 契约及端到端验收](market-data-performance-api-contract.zh-CN.md)为准。该契约未通过前，不得将页面可见或单仓测试通过解释为端到端交付。

本文是工程和运维边界，不是法律意见，也不表示已经取得 Tiingo、Yahoo 或券商的数据许可。所有标为**待书面确认**的事项都是上线阻断项。

## 2. 范围与非目标

本文覆盖：

- 行情、券商事实、估值和收益结果之间的职责边界；
- Tiingo BYO Token 的部署/工作区流程、归因、秘密管理、删除和撤销；
- 公共行情 `license_mode` 与 performance retention 两套独立控制；
- 来源优先级、数据生命周期、故障降级和主源恢复；
- 可重复的端到端验收矩阵；
- 上线、监控、回滚和数据清理清单；
- 可由用户审核后发送给 Tiingo 的许可确认邮件。

本文不：

- 代替用户联系 Tiingo、Yahoo 或券商；
- 签署合同或把公开文档解释为针对 Traio 的个别授权；
- 定义尚未实现的 API 为已交付接口；
- 实现行情、收益计算或前端功能。

## 3. 数据职责与架构

```text
券商活动、现金流、持仓、现金                 价格来源
IBKR / Schwab / Alpaca         Tiingo BYO / 券商当日行情 / Yahoo 临时冗余
              |                                  |
              v                                  v
      可审计活动与账户快照               部署/工作区内的短时行情处理
              |                                  |
              +----------------+-----------------+
                               v
                    Traio 服务端估值与收益计算
                               |
              +----------------+-----------------+
              v                                 v
      日度估值 / NAV / TWR                覆盖、来源与缺口状态
              |                                 |
              +----------------+-----------------+
                               v
                         Web / App 展示
```

### 3.1 权威性边界

| 数据 | 权威来源 | 可以证明什么 | 不可以证明什么 |
|---|---|---|---|
| 成交、费用、股息、税、利息、转入转出 | 券商活动账本 | 现金流、数量和收益事件 | 某日证券的公允收盘价 |
| 持仓和现金快照 | 券商账户同步/对账快照 | 某一时点账户状态 | 缺失期间的逐日现金流 |
| Tiingo 历史价格 | 部署/工作区 BYO | 估值所用的历史价格 | 用户实际成交、成本或外部现金流 |
| 券商当日行情 | 用户券商连接 | 当日可得的实时或延迟报价 | 历史活动完整性 |
| Yahoo 临时行情 | 临时冗余 | 主源短时不可用时的参考价格 | 持久授权、账户事实或完整历史 |
| Traio 日度估值/NAV/TWR | 服务端计算结果 | 在已声明方法和完整输入下的派生结果 | 上游缺失时的真实收益 |

原始行情、规范化价格、估值结果和收益结果必须可区分。任何 API 或 UI 都不得把 `price` 字段在没有 `source`、`as_of` 和状态的情况下解释为同一种事实。本文“公共行情不落库”的限制仅指本收益链路使用的 Tiingo/Yahoo 数据；现有券商兼容 `candle_cache` 另按券商授权和保留政策管理。

### 3.2 最低来源元数据

每次被用于估值的价格至少应关联以下元数据；字段名以最终实现为准：

- `source`：`broker_ibkr`、`broker_schwab`、`broker_alpaca`、`tiingo` 或 `yahoo`；
- `instrument_id` 和来源证券代码；
- `price_type`：例如 `trade`、`bid_ask_mid`、`previous_close`、`official_close`；
- `market_time`、`received_at` 和估值日；
- `currency`；
- `realtime_status`：`realtime`、`delayed`、`end_of_day` 或 `unknown`；
- `entitlement_status`：`allowed`、`not_entitled` 或 `unknown`；
- `fallback_reason` 和主源名称（发生回退时）；
- `license_mode`：Tiingo/Yahoo 公共行情原始数据处理模式，当前为 `transient`；它不表示派生结果是否落库；
- `stale_after`、覆盖状态和计算版本。

不得用接收时间替代市场时间，不得把 `unknown` 自动映射成实时，也不得把缺失价格写成 `0`。

## 4. 来源优先级与回退规则

### 4.1 正常优先级

| 场景 | 第一来源 | 第二来源 | 最终行为 |
|---|---|---|---|
| 当日、券商已连接且有权限 | 持仓所属券商（owning broker）的当日行情 | Yahoo 临时冗余 | 保留实时/延迟标记；Yahoo 只在允许的临时模式使用；不回退 Tiingo |
| 当日、券商无权限或断线 | — | Yahoo 临时冗余 | 显示回退、时间和原因；不得伪装为券商行情 |
| 历史交易日估值 | Tiingo BYO | Yahoo 临时冗余 | 仅在 Yahoo 使用边界已确认且开关启用时回退并标记 `estimated/eod`；否则返回 `partial` 和价格缺口 |
| 非交易日 | 最近一个适用交易日的历史估值规则 | — | 不制造不存在的市场价格；沿用规则必须在方法说明中披露 |
| 特殊证券或来源不覆盖 | 可验证的券商价格 | 无 | 标记证券缺失，禁止用相似代码或 `0` 替代 |
| FX 换算 | 经批准的 FX 来源 | 无 | 缺 FX 时保留原币估值并将聚合结果标记为不完整 |

Tiingo 只用于历史估值，不得成为当日主源或回退。Yahoo 可以作为历史和当日的临时冗余，但不得自动回填为持久历史库，且没有明确使用边界时必须关闭。若产品后续改变这些边界，必须重新完成授权审查和本文验收。

### 4.2 回退要求

- 回退只改变价格来源，不改变券商活动、现金流、持仓或成本事实。
- 同一估值点只能选定一个价格来源；不得把不同来源的 OHLC 字段拼成一条价格。
- UI 必须显示“临时来源”“延迟”“截至时间”或“无权限”，而不是只显示一个数字。
- 主源恢复后应重算受影响的估值区间，并产生可审计的计算版本；不得静默覆盖后无法解释差异。
- 重算前后的旧派生结果只能按许可和产品审计策略保留版本；本收益链路不长期保留 Tiingo/Yahoo 原始响应或规范化价格。券商 `candle_cache` 另按券商授权管理。
- 降级不得扩大数据使用范围。例如 `transient` 模式下不能为了补算而把 Yahoo 或 Tiingo 原始响应写入数据库。

## 5. Tiingo BYO 部署/工作区流程

### 5.1 连接

1. Traio 说明 Tiingo 是第三方价格来源，并链接到 Tiingo 注册、API Token、服务条款和隐私政策页面。
2. 单租户部署/工作区所有者直接在 Tiingo 创建账户并取得 API Token。Traio 不代理注册、登录，也不索取 Tiingo 密码。
3. 有配置权限的管理员在 Traio 中粘贴 Token。当前 Token 对整个部署/工作区生效，公共行情 `license_mode` 固定为 `transient`；该字段不控制派生日度结果是否落库。
4. 服务端执行最小验证请求。测试响应固定为 `{connected, status, checked_at?, error_code?}`：`status` 只允许 `connected`、`not_configured`、`unauthorized`、`rate_limited`、`unavailable`；失败时不回显 Token 或完整上游响应。
5. 验证成功后 UI 只显示“已连接”、模式、最近验证时间和撤销入口，不显示 Token，并明确标注配置作用于整个部署/工作区。
6. 使用 Tiingo 数据的页面按书面许可和公开开发者规则显示归因。默认文案为 `Data sourced by Tiingo`，链接到 `https://www.tiingo.com`；其他文案须有 Tiingo 书面批准。

公开开发者文档说明 BYO 场景要求数据使用者提供自己的 Token，并要求明确标注 Tiingo 为数据来源；但这不自动回答部署级 Token、服务端临时处理、派生 NAV/TWR、长期保留或取消订阅后的具体边界。因此第 12 节仍必须取得书面确认。当前实现不能被描述为“每个应用用户已有独立 Token”。

### 5.2 Token 和秘密管理

- Token 只能进入服务端秘密存储；不得进入前端持久状态、URL、分析系统、错误跟踪、日志、导出、截图、备份说明或客服工单。
- API 响应不得返回 Token；更新表单的空值表示保留原值，删除必须使用独立且明确的操作。
- 上游请求的 `Authorization`、查询参数、请求 URL 和错误对象在写日志前必须脱敏。
- 不记录原始响应到持久日志。需要调试时使用合成 fixture；真实响应只允许在当前部署/工作区的短时内存中处理。
- 当前只支持单租户部署/工作区共用一份 Tiingo 配置。禁止把它包装为多租户逐用户 BYO，也禁止使用一份部署级 Token 为多个商业租户提供未获许可的数据。
- 多租户商业模式必须先让缓存键、凭据、任务和删除操作包含租户身份；该隔离当前未实现。
- 如果确需记录用户 API 使用元数据以支持故障排查，必须先确认 Tiingo 开发者规则，并采用明确 opt-in、可随时退出和最小化记录；默认关闭。

### 5.3 删除、撤销与失效

当前 DELETE 的真实语义是：删除部署/工作区 Token、禁用 Tiingo provider，并使后续新请求无法继续使用旧凭据。它还会查找 `source_mix` 依赖 Tiingo 的持久派生结果，从各账户最早依赖日期起删除该日及之后的派生后缀，并把边界 mark dirty。当前没有 Tiingo 持久行情库，也没有 Tiingo 专用任务缓存可清理。

当前 DELETE **尚不保证**取消已经发出的在途请求或执行请求代次失效；未来按租户隔离的删除能力也尚未实现。这两项是多用户/商业上线阻断，不能在 UI 或支持文档中冒充已完成。

删除操作不删除券商活动、现金流、持仓、现金或合法独立取得的数据。Tiingo 返回 401/403、套餐到期或在 Tiingo 侧撤销 Token 时，系统应禁用后续请求；只有在途请求取消/代次失效和租户隔离仍遵守上述未完成边界。

## 6. 许可模式与授权矩阵

### 6.1 模式定义

公共行情 `license_mode=transient`

- 只描述 Tiingo/Yahoo 原始响应和规范化价格的处理方式，不表示 NAV/TWR 是否保存；
- 当前 Tiingo API 只接受 `transient`，其他值返回许可冲突；
- Tiingo/Yahoo 原始响应和规范化价格只在完成当前请求/计算所需的部署/工作区内存中存在；
- 允许非常短的内存去重缓存，但 TTL 必须有配置上限且进程重启即消失；
- 本收益链路不把 Tiingo/Yahoo 响应或规范化价格写入数据库、对象存储、持久队列、日志、追踪 payload、分析系统或备份；此规则不覆盖另受券商授权约束的兼容 `candle_cache`。

派生结果 retention

- `TRAIO_PERFORMANCE_RETENTION_MODE=transient` 是默认值，不保存账户日度估值、NAV 和 TWR 派生序列；
- `TRAIO_PERFORMANCE_RETENTION_MODE=licensed_persistence` 只控制派生结果落库，并且必须同时设置 `TRAIO_MARKET_DATA_PERSISTENCE_LICENSED=true`；任一条件不满足时服务应拒绝启动该模式；
- 还必须有书面许可覆盖 Traio 主体、套餐、当前部署/工作区 BYO 模式、派生用途、存储期限、展示/再分发和终止后处理；
- 即使派生结果 retention 已启用，也不会改变公共行情 `license_mode`，更不会允许本收益链路持久化 Tiingo/Yahoo 原始响应或规范化价格；
- 保存期、删除 SLA、归因文案和允许的派生结果必须来自许可记录，不能由代码默认推断；每条持久派生结果必须可追溯到许可版本和部署/工作区授权状态。

### 6.2 数据许可矩阵

| 数据/行为 | 公共行情 `license_mode` | performance retention | 当前结论 |
|---|---|---|---|
| 部署/工作区 Tiingo Token | `transient`，加密保存且不回显 | 不控制 Token | 当前不是每用户配置；删除/撤销作用于整个部署/工作区 |
| 服务端调用 Tiingo | `transient` 内存处理 | 不控制调用 | **服务端临时处理待书面确认** |
| 原始 Tiingo/Yahoo 响应 | 只在部署/工作区内存中短时存在 | 不控制原始数据 | 本收益链路一律禁止持久化 |
| 规范化 Tiingo/Yahoo OHLC/报价 | 只在部署/工作区内存中短时存在 | 不控制规范化价格 | 本收益链路一律禁止持久化 |
| 账户日度估值/NAV/TWR | 不由 `license_mode` 控制 | 默认 `transient`；双开关和书面许可齐备后才可 `licensed_persistence` | **长期保留待书面确认** |
| 券商活动、现金流、持仓、现金 | 不受公共行情模式扩张或替代 | 不受 performance retention 删除 | 按券商和 Traio 自身授权独立处理 |
| 多租户共享 Tiingo Token/缓存 | 不支持 | 不支持 | 多租户商业启用前必须完成租户隔离 |
| 下载/导出 Tiingo 原始价格 | 禁止 | 不控制导出 | 当前不提供 |
| 取消订阅后保留 Tiingo 原始数据 | 禁止 | 不控制原始数据 | 本设计不产生这类持久数据；若意外发现必须按事件清理 |
| 取消订阅后保留 NAV/TWR | 不由 `license_mode` 决定 | 按派生结果书面许可处理 | **待书面确认** |

公开条款对“Derived Products”设置了不可替代、不可还原底层数据等条件，并说明具体结果是否满足条件由 Tiingo 判断。Traio 的逐日 NAV/TWR 序列可能具有较高颗粒度，不能自行认定属于允许长期保留的派生结果。

### 6.3 授权记录

启用 performance `licensed_persistence` 前至少保存以下内部记录：

- Tiingo 书面答复或合同的不可变副本、日期和联系人；
- 适用的客户主体、产品、套餐和用户范围；
- 允许的数据集、用途、展示、导出和存储期限；
- 是否允许 BYO Token 由 Traio 服务端处理；
- NAV/TWR 等派生结果的认定和终止后处理；
- 归因文案和展示位置；
- 许可复审日期、负责人和撤销/清理方法。

任何字段不清楚时，公共行情保持 `license_mode=transient`、performance retention 保持 `TRAIO_PERFORMANCE_RETENTION_MODE=transient`，或关闭来源；不得以“公开条款看起来允许”代替书面确认。

## 7. 数据生命周期

| 阶段 | 数据 | 公共行情 `license_mode=transient` | performance `licensed_persistence` |
|---|---|---|---|
| 收集 | Token、请求参数 | Token 进入秘密存储；参数仅内存 | 不改变公共行情收集方式 |
| 传输 | 上游请求/响应 | TLS；不得进入 URL 日志和 payload trace | 不改变公共行情传输方式 |
| 处理 | Tiingo/Yahoo 原始响应、规范化价格 | 部署/工作区内存 | 仍为部署/工作区内存，不落盘 |
| 缓存 | 本收益链路公共行情 | 短 TTL 内存，进程重启消失 | 派生结果许可不扩大行情缓存范围 |
| 计算 | 估值/NAV/TWR | `license_mode` 不决定是否保存 | 双开关和书面许可齐备时持久化并记录计算版本 |
| 展示 | 价格/收益 | 来源、延迟、截至时间、缺口和归因 | 同左 |
| 日志 | 错误和指标 | 分类码、耗时、数量；无 Token/原始响应/证券明细 | 同左 |
| 删除 | Token、行情、派生结果 | DELETE 清 Token、禁用并阻止未来请求；无 Tiingo 持久行情/专用任务缓存可清 | 删除 Tiingo 依赖的派生后缀并 mark dirty；在途请求代次失效尚未实现 |
| 备份 | 秘密/本收益链路公共行情 | 不应出现 Tiingo/Yahoo 行情和原始响应；秘密按既有加密备份政策 | 仅许可允许的派生数据，恢复后重放撤销清单 |

### 7.1 最小化日志规范

允许记录：来源名、分类后的状态码、耗时区间、请求证券数量、成功/缺失数量、是否回退、许可模式、匿名内部任务 ID。

禁止记录：Token、Authorization、Cookie、完整 URL 查询参数、完整 symbol 列表、原始响应、个人账户标识、逐用户端点分析、可还原的价格 payload。

错误样例和回归测试必须使用合成数据。生产排障需要提高日志级别时，应有时限、审批和结束后的清理证明，仍不得记录 Token 或原始响应。

## 8. 估值、NAV 与 TWR 规则

### 8.1 输入

每日结果至少需要：

- 已覆盖至估值日的持仓和现金；
- 每项持仓的适用估值价格及币种；
- 组合基础币种所需的 FX；
- 带日期、币种和方向的外部现金流；
- 费用、股息、税、利息、公司行动等券商活动；
- 明确的估值时点、交易日历和现金流时点规则。

Tiingo 历史价格只补足“证券值多少钱”这一输入。入金、出金、转仓、成交、费用等必须来自券商活动或经审计的用户导入，不能由价格序列推断。

### 8.2 计算与完整性

- 服务端是估值、NAV 和 TWR 的唯一权威计算方；Web/App 不重复实现财务公式。
- TWR 必须按外部现金流切分子区间，并记录所用方法版本和现金流时点约定。
- 余额曲线不等于收益曲线；`NAV_t - NAV_(t-1)` 同时混合市场变动和现金流，不能直接当作收益。
- 任一关键价格、FX、持仓、现金流覆盖或公司行动待核对时，当日 point 的 `quality` 为 `partial`，无法计算的十进制字段为 `null`；覆盖无法判断时 `coverage.status` 为 `unknown`。
- `coverage.status` 不是 `complete` 时，仍能可靠计算的 `total_value`、`cash_value` 和 `holdings_value` 可以作为部分估值展示，但 `daily_pnl`、`daily_return` 和 `cumulative_twr` 必须为 `null`，且 TWR 链从该日中断，不能跨缺口继续连乘。
- 允许展示部分估值时，必须同时给出缺失证券、缺失币种、来源和影响范围，不得把部分值标为完整净值。
- `source_mix` 只记录行情和 FX 来源；券商活动来源及其 fetch/normalize/reconcile 状态只记录在 `coverage.activity_windows`。
- 主源恢复或活动修订后，按影响区间重算。新旧计算版本应能说明输入来源变化，而非只保留最后数字。

### 8.3 结果状态

Core API 必须使用以下固定枚举，不能由客户端增加同义状态：

- point `quality`：`official` 表示按正式历史来源完整计算，`estimated` 表示当日或允许的临时回退估值，`partial` 表示缺价格、FX 或其他关键输入；
- point `finality`：`eod` 表示日终点，`intraday` 表示盘中点；
- `coverage.status`：`complete` 表示获取、规范化和对账均完整，`normalized` 表示获取和规范化完整但对账未完全通过，`partial` 表示已知覆盖缺口，`unknown` 表示无法判断覆盖；
- 金额和比率：十进制字符串或 `null`。coverage 非 complete 时，可靠的 total/cash/holdings 仍可为字符串；PnL、日收益和 TWR 必须为 `null` 并中断收益链。缺失值不得用 `"0"` 填补。

`license_blocked` 和 `source_revoked` 是稳定错误/任务状态，不是 `quality`、`finality` 或 `coverage.status` 的枚举值。许可阻断时不得生成看似有效的新 point。

## 9. 端到端验收矩阵

### 9.1 通用前置条件

- 使用测试账户或经用户明确授权的账户；不得为验收向实盘账户提交订单。
- 固定测试证券、交易日、基础币种和预期行情权限；包含股票、ETF、一个故意不存在的证券和至少一个跨币种持仓。
- 预先准备合成券商活动：入金、买入、费用、股息、卖出、出金，以及一条待核对活动。
- 记录每个来源的账户类型、套餐、市场数据权限、预期实时/延迟状态和测试时间。
- 抓取证据时只保存脱敏状态、时间、来源和结果；不保存 Token、原始响应或完整账户标识。
- 每个场景都验证 Core 结果、API 来源字段、Web/App 文案、日志脱敏、指标和重算行为。

### 9.2 来源 × 故障场景矩阵

| 场景 | IBKR | Schwab | Alpaca | Tiingo BYO | Yahoo 临时冗余 | 统一通过条件 |
|---|---|---|---|---|---|---|
| 实时行情 | 在已订阅市场验证 `realtime` | 在有权限账户验证实时标记 | 在匹配 feed/套餐验证实时标记 | 不作为当日实时主源 | 不能假定实时 | UI/API 与上游权限一致，市场时间可见 |
| 延迟行情 | 使用无实时订阅但可返回延迟数据的证券 | 验证响应的 realtime/延迟信息 | 验证 feed 和套餐差异 | 历史/EOD 标为 `end_of_day` | 状态不明时为 `unknown` | 绝不把 delayed/unknown 显示为实时 |
| 无权限 | 模拟/真实 entitlement 拒绝 | 使用无行情权限账户/证券 | 使用套餐不覆盖的 feed | 无对应数据集权限 | 不适用或关闭 | 返回 `not_entitled`，触发允许的回退，不重试风暴 |
| 断线/401 | Gateway/session 失效 | OAuth Token 失效 | API key 失效 | Token 撤销/失效 | 网络断开 | 保留上次状态但标 stale；秘密不出现在错误中 |
| 限流/429 | 触发受控限流 fixture | 同左 | 同左 | 同左 | 同左 | 指数退避和抖动；尊重 Retry-After；不放大请求 |
| 证券缺失 | 未知 conid/symbol | 未知 symbol/CUSIP | 未知 symbol | 未覆盖 ticker | 未覆盖 ticker | 明确 `instrument_missing`，不猜代码、不以 0 替代 |
| 价格缺失 | 有证券但 quote 字段缺失 | 数值缺失/哨兵值 | 空或不完整 quote | 交易日缺 bar | 空 chart/quote | 当日/该证券估值不完整，列出缺口 |
| FX 缺失 | 跨币种账户且无适用 FX | 同左 | 同左 | Tiingo 价格币种与基础币种不同 | 回退价格币种不同 | 保留原币值，point 标 `partial`，组合 NAV/TWR 为 `null` |
| 主源恢复 | Gateway 恢复后返回券商价 | OAuth 恢复后返回券商价 | key/feed 恢复后返回券商价 | Token/服务恢复后补历史价格 | 退出回退 | 只重算受影响区间，版本和来源变化可审计 |
| 来源冲突 | 券商价与回退价显著不同 | 同左 | 同左 | 历史价与临时价不同 | 与主源不同 | 不平均混合；按优先级选源并报警 |
| 部署范围与未来租户隔离 | 单租户只读凭据 | 同左 | 同左 | 当前一份部署/工作区 BYO Token | 部署/工作区内临时冗余 | 当前 UI 明示部署级；多租户隔离未实现前商业模式关闭 |

如果某一真实提供方无法安全制造错误，使用契约测试或本地 fixture 注入相同状态；必须另行保留至少一次真实只读连通和权限状态证据。合成故障测试不能冒充真实提供方端到端验收。

### 9.3 收益曲线验收用例

| 用例 | 输入变化 | 预期结果 |
|---|---|---|
| 只有价格上涨 | 无外部现金流，价格上涨 | NAV 上涨，TWR 反映市场收益 |
| 单日入金 | 有入金活动，价格不变 | NAV 增加，但 TWR 不把入金当收益 |
| 单日出金 | 有出金活动，价格不变 | NAV 减少，但 TWR 不把出金当亏损 |
| 费用/税 | 券商活动包含费用或税 | 按既定方法影响收益，来源可追溯 |
| 股息 | 股息现金活动和除息价格 | 不漏算、不重复算，现金与价格各司其职 |
| 拆股/公司行动 | 数量变化及活动待核对 | 未确认时 `partial`，不得伪造成本或收益 |
| 非完整 coverage | coverage 为 `normalized`、`partial` 或 `unknown` | 可显示可靠的部分 total/cash/holdings；PnL、日收益、TWR 为 `null` 且链中断 |
| 缺历史价格 | 一个持仓某日无价格 | 该日及依赖区间 `partial`，受影响估值为 `null`，PnL/收益/TWR 为 `null` |
| 缺 FX | 外币持仓有价格但无 FX | 原币估值可见，基础币种 NAV/TWR 不完整 |
| Yahoo 临时回退 | 当日券商断线 | 当日标 `estimated/intraday` 和 Yahoo；主源恢复后重算 |
| Tiingo 恢复补算 | 历史价格先缺失后恢复 | 只补受影响日期，计算版本递增，现金流不变 |
| Token 撤销 | 历史补算中撤销 Token | DELETE 清 Token、禁用、删除 Tiingo 依赖的持久派生后缀并 mark dirty；仅在途请求取消/代次失效仍为阻断 |

### 9.4 可重复执行步骤

1. 在独立单租户测试部署中重启服务，确认本收益链路没有 Tiingo/Yahoo 持久行情或任务缓存残留。
2. 导入固定合成活动和账户快照，记录覆盖区间与 fixture 版本。
3. 分别连接三家券商只读测试凭据，记录权限与实时时态。
4. 配置工作区 Tiingo Token，确认所有有权限管理员看到同一脱敏状态、默认 `transient`、统一归因和撤销入口。
5. 逐一执行第 9.2 节场景；每个场景保存脱敏 API 状态、页面截图和指标快照。
6. 计算第 9.3 节收益用例，核对现金流切分、来源、缺口和计算版本。
7. 恢复主源，确认回退退出和受影响区间重算；比较新旧来源及结果差异。
8. 删除/撤销 Token，确认 Token 已清除、provider 已禁用、未来请求失败、Tiingo 依赖的持久派生后缀被删除且边界 mark dirty；明确记录在途请求取消/代次失效尚未实现。
9. 运行仓库测试和 `git diff --check`，由数据、产品、安全和运维负责人共同签署验收记录。

日度收益 API 的 `from`、`to` 都是可选参数：省略 `to` 时使用当前日期，省略 `from` 时从账户最早可用活动日开始。无论是否省略，响应都必须遵守第 8.3 节固定枚举和十进制字符串或 `null` 规则。

目标 API 字段和自动化命令见[Core-Web API 契约](market-data-performance-api-contract.zh-CN.md)。实际 Core/Web 实现、真实凭据输出和截图路径仍需在验收后回填；未回填前，本节是验收合同草案，不是已通过证明。

## 10. 上线、监控、回滚与清理

### 10.1 上线清单

- [ ] Tiingo 对第 12 节全部问题给出书面答复，内部许可记录完整。
- [ ] Yahoo 的临时使用边界已确认；未确认则生产关闭 Yahoo。
- [ ] 公共行情 `license_mode=transient` 与 performance retention 独立；派生结果只有在 `TRAIO_PERFORMANCE_RETENTION_MODE=licensed_persistence`、`TRAIO_MARKET_DATA_PERSISTENCE_LICENSED=true` 和书面许可同时成立时才落库。
- [ ] Token 只在秘密存储中，API 不回显，日志/追踪/错误系统完成脱敏测试。
- [ ] 单租户 UI 明示 Tiingo 配置作用于整个部署/工作区；多租户商业模式在租户隔离实现前关闭。
- [ ] 本收益链路的 Tiingo/Yahoo 原始响应和规范化价格不进入数据库、持久日志、分析、对象存储或备份；券商 `candle_cache` 有独立授权记录。
- [ ] 来源、市场时间、实时/延迟、回退、stale 和完整性在 API/UI 可见。
- [ ] 收益服务端权威；客户端没有重复的 NAV/TWR 计算。
- [ ] 四条 Tiingo 配置接口和两条 account-scoped performance 接口通过 Core-Web 契约测试。
- [ ] 历史活动同步提交后自动触发受影响日期区间重算，而不是等待用户访问页面。
- [ ] 三家券商、Tiingo 和 Yahoo 完成第 9 节矩阵并保留脱敏证据。
- [ ] DELETE 清 Token、禁用、删除 Tiingo 依赖的持久派生后缀并 mark dirty 已验收；在途请求取消/代次失效仍未完成，属于商业上线阻断。
- [ ] 主源恢复重算、计算版本和差异审计完成演练。
- [ ] 支持文档说明 Tiingo 只提供估值价格，券商活动/现金流才是收益事实来源。

### 10.2 监控

建议按来源、环境和许可模式聚合，不按用户或完整 symbol 暴露：

- 请求成功率、401/403、429、5xx 和超时率；
- 行情延迟分布、stale 数量和实时/延迟/未知占比；
- `instrument_missing`、`price_missing`、`fx_missing` 数量；
- 主源/回退使用占比及连续回退时长；
- point `official`、`partial`、`estimated`，finality `eod`、`intraday`，以及 coverage `complete`、`normalized`、`partial`、`unknown` 的数量；另行统计 `license_blocked` 错误；
- 重算任务积压、受影响日期、版本差异阈值告警；
- Token 撤销到清除凭据、禁用 provider 和阻止新请求的时长；在途请求仍单独标记未实现；
- 部署级配置审计和敏感日志扫描结果；未来多租户实现后再增加租户隔离哨兵。

不得把监控变成逐用户 API 使用分析。任何逐用户诊断必须符合第 5.2 节的 opt-in 与最小化要求。

### 10.3 回滚

按影响从小到大：

1. 关闭 performance `licensed_persistence`，停止新增派生估值/收益结果写入，保留待清理清单；不要把 Tiingo `license_mode` 当作该开关。
2. 关闭 Yahoo 回退，缺价时显式返回 `partial`，相关十进制字段为 `null`。
3. 关闭 Tiingo 新请求，保留券商活动、现金流和账户快照读取。
4. 暂停收益重算和发布，继续展示最后一次结果但标记 stale/blocked。
5. 回滚应用版本；数据库只使用经过验证且不会重新启用已撤销 Token 的版本。

回滚不能把 Yahoo 升格为永久主源，也不能用旧缓存填平许可或数据缺口。出现疑似 Token 泄露时，先停止请求和吊销 Token，再进行日志、备份和事件响应检查。

### 10.4 数据清理

- 按部署/工作区和来源枚举内存、持久表、对象存储、队列、日志、追踪、分析和备份，而不是只删 provider 配置。
- 删除任务必须幂等、可重试，并产生不含价格和秘密的完成证明。
- 公共行情 `license_mode=transient` 下若发现本收益链路的 Tiingo/Yahoo 原始响应或规范化价格落盘，视为事件：停止来源、隔离数据、确认影响范围并完成删除。不要把另受券商授权管理的 `candle_cache` 自动归类为该事件。
- `licensed_persistence` 派生结果的删除以许可期限和部署/工作区所有者撤销中更严格者为准；若有法定保留冲突，交由负责人书面处理。
- 删除 Tiingo 数据不删除券商活动、现金流或其他合法独立来源；重新计算时必须尊重当前许可状态。
- 备份到期前若不能物理删除单条记录，必须记录不可访问、不会恢复到生产的控制，并在备份恢复演练中验证再删除。

## 11. 故障处理速查

| 故障 | 用户可见状态 | 系统行为 | 禁止行为 |
|---|---|---|---|
| 券商断线 | 主源断线、上次时间、可能的临时来源 | 保留券商事实快照，允许合规回退 | 把 Yahoo 标成券商实时价 |
| 无行情权限 | 无权限 | 不重试风暴；提示用户检查套餐 | 把权限错误写成证券不存在 |
| Tiingo 401/403 | Token 失效/无权限 | 停止请求，进入撤销流程 | 记录 Token 或完整错误 payload |
| 429 | 来源限流 | 尊重 Retry-After、退避、合并请求 | 多实例同步重试放大流量 |
| 证券缺失 | 证券无覆盖 | 标记单证券缺口 | 猜测相似 symbol |
| 价格为零/空/哨兵 | 价格不可用 | 作为缺失处理 | 当成真实 0 估值 |
| FX 缺失 | 基础币种结果不完整 | 保留原币信息，阻止完整聚合 | 使用静态 1:1 或过期未知 FX |
| Yahoo 不可用 | 临时冗余不可用 | 返回不完整，等待主源 | 再接入未审查抓取源 |
| 主源恢复 | 正在补算/已更新 | 重算影响区间并记录版本 | 无痕覆盖旧结果 |
| 许可不明确/到期 | 授权阻断 | 停止相关处理/持久化并清理 | 以业务连续性为由继续使用 |

## 12. Tiingo 许可确认邮件草稿

收件人建议：`sales@tiingo.com`，并可抄送 `support@tiingo.com`

主题：Written confirmation request for Traio BYO-token market data processing and derived portfolio analytics

```text
Hello Tiingo team,

We are preparing a Tiingo integration for Traio, a portfolio and long-term
wealth-management application. We are not asking Tiingo to endorse Traio.
Today, one owner of a single-tenant Traio deployment or workspace would create
a Tiingo account and configure one API token for that deployment. The current
implementation is not per-end-user and would not be enabled as a multi-tenant
commercial service until tenant-level isolation and licensing are complete.
Traio would never ask for or proxy the owner's Tiingo password.

Our intended data flow is:

1. Tiingo supplies historical valuation prices only.
2. Broker connections (IBKR, Schwab, or Alpaca) supply holdings, cash,
   transactions, fees, dividends, taxes, transfers, and external cash flows.
3. Traio's server combines those independent broker facts with valuation
   prices to calculate daily portfolio valuation, NAV, and time-weighted
   returns (TWR).
4. Tiingo attribution would be displayed as "Data sourced by Tiingo" with a
   link to https://www.tiingo.com, unless you approve different wording.
5. Raw Tiingo responses and normalized prices are transient within that
   deployment and are not persisted by this performance pipeline. They are
   not shared across separate customer deployments.

Before launch, could you please confirm in writing the following points and
identify the plan or agreement that would apply?

A. BYO token and server-side processing
- May Traio accept a single-tenant deployment/workspace owner's API token and
  use it from Traio's server for that deployment/workspace?
- May the server normalize and hold the response in an isolated in-memory
  cache only for the time needed to serve the request and perform valuation?
- Are there required cache TTLs, geographic restrictions, security controls,
  or user-consent language?

B. Persistence
- Under a free, trial, Basic, or Power individual plan, may any raw or
  normalized Tiingo prices be persisted? If so, which fields and for how long?
- What Commercial or redistribution license would be required for a future
  multi-tenant Traio service, even if every tenant supplied its own token?
- For that future model, must credentials, requests, raw responses, normalized
  prices, caches, tasks, and deletion all remain isolated per tenant?

C. Derived portfolio results
- Are daily portfolio valuation, NAV, and TWR considered permitted Derived
  Products when they combine Tiingo prices with a user's broker holdings,
  cash, and external cash flows?
- May Traio retain and display those daily derived series long term? Please
  specify any granularity, anti-reconstruction, attribution, export, or
  retention restrictions.
- May the user export their NAV/TWR series if no Tiingo price is included?

D. Subscription cancellation, token revocation, and deletion
- When a deployment/workspace owner revokes the token, downgrades, or cancels
  Tiingo, what data or derived results must Traio delete, and within what time?
- May previously calculated NAV/TWR results remain after cancellation? If so,
  under what conditions and for how long?
- How should backups containing licensed persistent data be handled?

E. Attribution and records
- Is the proposed "Data sourced by Tiingo" linked attribution sufficient, and
  on which screens must it appear?
- May Traio retain minimal operational metadata such as status category,
  latency, and record counts, without tokens, symbols, prices, or raw payloads?

Please treat every point above as a request for confirmation, not as our
interpretation of the current terms. We would appreciate a written response
or the relevant contract language that specifically covers this architecture.

Company/product: Traio
Website: [insert URL]
Company size: [insert size]
Commercial entity and jurisdiction: [insert legal entity and jurisdiction]
Technical contact: [insert name and email]
Billing/licensing contact: [insert name and email]

Thank you,
[name]
```

发送前由用户补齐公司主体、网址、规模、地区和联系人，并确认实际产品流程与邮件描述一致。此草稿不会由 Traio 或 Codex 自动发送。

## 13. 剩余授权问题与责任人

| 问题 | 当前状态 | 上线影响 | 建议责任人 |
|---|---|---|---|
| 单租户部署/工作区 BYO Token 是否可由 Traio 服务端调用 | **待书面确认** | 阻断 Tiingo 生产调用 | 产品/法务/数据负责人 |
| `transient` 内存处理和允许 TTL | **待书面确认** | 阻断默认模式定稿 | 数据负责人 |
| 免费/试用/个人套餐能否保存任何价格 | **待书面确认** | 默认按禁止持久化 | 法务/数据负责人 |
| NAV/TWR 是否为允许派生结果及可保留粒度 | **待书面确认** | 阻断日度曲线持久化 | 产品/法务 |
| 取消订阅后原始/规范化价格处理 | **待书面确认** | 阻断删除 SLA | 法务/运维 |
| 取消订阅后 NAV/TWR 是否可保留 | **待书面确认** | 阻断历史展示策略 | 产品/法务 |
| Tiingo 归因位置和文案 | **待书面确认** | 阻断 UI 最终验收 | 产品/设计 |
| Yahoo 作为生产临时冗余的授权边界 | **待书面确认** | 未确认则关闭 Yahoo | 法务/数据负责人 |
| 券商各套餐的实时/延迟权限 | 待真实账户逐项验收 | 阻断“实时”标签 | 集成/运维 |
| Core/Web 与目标 API 契约、截图和自动化证据 | 目标契约已定义，实现与证据待验收 | 阻断交付验收闭环 | Core/Web/QA |
| 多用户 Tiingo BYO Token、缓存和任务隔离 | 待实现并完成双用户测试 | 阻断多用户生产启用 | Core/安全/QA |

## 14. 参考资料

- [Tiingo Terms of Use](https://api.tiingo.com/tos/)
- [Tiingo General API Documentation](https://www.tiingo.com/documentation/general)
- [Tiingo Developer Program](https://www.tiingo.com/documentation/appendix/developers)
- [Yahoo Developer Network Guidelines](https://legal.yahoo.com/us/en/yahoo/guidelines/ydn/index.html)
- [账户活动账本：实现与验收记录](activity-ledger-implementation-status.zh-CN.md)
- [券商账户同步架构](broker-sync.md)
- [Schwab Market Data REST API notes](schwab/market-data-notes.md)
- [行情与日度收益 Core-Web API 契约及端到端验收](market-data-performance-api-contract.zh-CN.md)

外部条款可能变化。上线前必须记录复核日期和适用版本；链接只供核对，不替代个别书面许可。
