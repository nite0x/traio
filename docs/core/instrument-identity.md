# Traio 统一资产身份与 `instrument_id`

本文是 Traio 统一资产身份的权威实现说明，覆盖券商数据进入 Core 后如何被识别、持久化、聚合并通过 API 提供给客户端。

## 1. 设计结论

Traio 使用自增整数 `instrument_id` 作为内部唯一资产标识。它不等同于 ticker，也不等同于任何单一券商的资产 ID。

- `symbol` 是面向用户和市场的公开代码，例如 `AAPL`，适合展示、搜索和报价查询。
- `instrument_id` 是 Traio 内部稳定主键，适合关联持仓、交易、行情、观察列表和后续分析数据。
- 券商永久资产 ID 是识别证据，例如 IBKR conid、Schwab CUSIP、Alpaca asset ID。
- 同一真实资产在多个券商中的持仓最终指向同一个 `instrument_id`。

`symbol` 不能单独承担唯一键职责，因为相同代码可能出现在不同市场、不同资产类型或不同合约中，代码也可能发生变更。Traio 仍保留并规范化 symbol，但只把它作为资产身份的一部分。

## 2. 名词与 ID 边界

| 字段 | 范围 | 稳定性 | 用途 |
|---|---|---|---|
| `instrument_id` | Traio 全局 | 稳定 | 统一资产主键和跨券商关联 |
| `provider_code + external_id` | 单一券商 | 由券商保证 | 将券商资产映射到统一资产 |
| `symbol` | 市场公开认知 | 可能变化或冲突 | 展示、搜索、行情查询 |
| `position_id` | Traio 组合持仓 | 由 `instrument_id` 派生 | 页面路由和持仓详情查询 |
| `asset_key` | 单一券商账户投影 | 投影内部稳定 | 保证账户内持仓写入幂等，不作为统一资产 ID |

当前聚合持仓的 `position_id` 格式为：

```text
position:<instrument_id>
```

例如 `instrument_id = 42` 时，持仓 ID 为 `position:42`。

## 3. 总体数据流

```mermaid
flowchart LR
    A["券商持仓响应"] --> B["Broker Adapter\n标准化 Position"]
    B --> C["Instrument Resolver\n解析统一身份"]
    C --> D["instruments\n统一资产"]
    C --> E["broker_instruments\n券商映射"]
    D --> F["broker_asset_positions\n账户持仓投影"]
    E --> F
    F --> G["Portfolio Aggregator\n按 instrument_id 分组"]
    G --> H["Portfolio Page APIs"]
    H --> I["Desktop / App / MCP"]
```

强制约束如下：

1. 券商持仓写入前必须成功解析 `instrument_id`。
2. `broker_asset_positions.instrument_id` 为 `NOT NULL` 外键。
3. 聚合层只按 `instrument_id` 分组。
4. 缺少 `instrument_id` 时直接失败，不回退到 symbol、conid 或账户级临时键。
5. 客户端只消费页面级统一持仓 API，不再读取券商原始持仓 API。

## 4. 数据模型

### 4.1 `instruments`

`instruments` 保存 Traio 管理的统一资产。

| 字段 | 含义 |
|---|---|
| `id` | `instrument_id` 主键 |
| `asset_type` | 规范化资产类型 |
| `market` | 规范化市场 |
| `symbol` | 当前展示代码 |
| `normalized_symbol` | 参与唯一键匹配的代码 |
| `name` | 资产名称 |
| `currency` | 计价币种 |
| `status` | 当前状态，默认 `active` |
| `created_at` / `updated_at` | 创建和更新时间 |

唯一约束为：

```text
(asset_type, market, normalized_symbol)
```

这意味着 `US / stock / ABC` 和 `HK / stock / ABC` 是两个资产；`US / stock / ABC` 和 `US / option / ABC` 也是两个资产。

### 4.2 `broker_instruments`

`broker_instruments` 保存券商永久资产 ID 到统一资产的映射。

| 字段 | 含义 |
|---|---|
| `provider_code` | 券商代码，如 `IBKR`、`SCHWAB`、`ALPACA` |
| `external_id` | 该券商的永久资产 ID |
| `instrument_id` | 对应的 Traio 统一资产 ID |
| `broker_symbol` | 券商本次返回的 symbol |
| `broker_exchange` | 券商本次返回的交易所 |
| `last_seen_at` | 最近一次观察时间 |

主键为 `(provider_code, external_id)`，因此不同券商可以使用相同格式甚至相同文本的外部 ID，仍不会互相冲突。

删除策略：

- 删除券商 Provider 时，对应映射可级联删除。
- 已被持仓或其他业务数据引用的 `instrument` 不允许被直接删除。

### 4.3 `broker_asset_positions`

这是账户级持仓投影。统一身份相关字段为：

| 字段 | 约束 | 含义 |
|---|---|---|
| `account_id` | 外键、非空 | Traio 券商账户 |
| `instrument_id` | 外键、非空 | 统一资产 ID |
| `external_id` | 非空，允许空字符串 | 券商永久资产 ID 原值 |
| `asset_type` | 非空 | 标准化资产类型 |
| `asset_key` | 账户内唯一 | 投影幂等写入键 |
| `symbol` | 展示字段 | 券商本次返回的公开代码 |

`asset_key` 的优先级是 external ID、conid、symbol。它只解决同一账户投影替换时的行唯一性，不能用于跨券商聚合。

## 5. 标准化规则

### 5.1 Symbol

`NormalizeInstrumentSymbol` 当前执行：

1. 去掉首尾空白。
2. 转为大写。
3. 将 `/` 替换为 `.`。
4. 将中间连续空白折叠并以 `.` 连接。

示例：

| 输入 | 输出 |
|---|---|
| ` aapl ` | `AAPL` |
| `BRK/B` | `BRK.B` |
| `BRK B` | `BRK.B` |

这能统一常见的类别股代码写法，但不会把不同市场或不同资产类型合并。

### 5.2 资产类型

当前标准化映射包括：

| 上游值 | 规范值 |
|---|---|
| 空、`SECURITY`、`EQUITY`、`US_EQUITY`、`STOCK` | `stock` |
| `OPTION`、`OPTION_CONTRACT` | `option` |
| `ETF` | `etf` |
| `MUTUAL_FUND`、`MUTUALFUND` | `mutual_fund` |
| `FIXED_INCOME`、`BOND` | `bond` |
| `CRYPTO`、`CRYPTOCURRENCY` | `crypto` |

未知值转为小写后保留，避免静默丢失上游分类。

### 5.3 市场

市场解析顺序：

1. 优先使用适配器明确给出的 `market`。
2. 若缺失，NASDAQ、NYSE、NYSEARCA、ARCA、AMEX、BATS、IEX 映射为 `US`。
3. 若交易所仍无法判断，USD 映射为 `US`。
4. 其他已知币种暂以币种代码作为市场。
5. 全部缺失时使用 `UNKNOWN`。

币种推断市场是缺少上游市场字段时的最低限度策略，不应替代后续更精确的交易所和上市地数据。

## 6. 券商映射

### IBKR

- `provider_code`: `IBKR`
- `external_id`: conid 的十进制字符串
- `asset_type`: 当前持仓适配为 `stock`
- `market`: 根据持仓币种规范化
- `symbol`: `contractDesc`

conid 是 IBKR 合约身份。它参与 IBKR 映射，但不会直接成为 Traio 的全局主键。

### Charles Schwab

- `provider_code`: `SCHWAB`
- `external_id`: 优先 CUSIP；缺失时使用 Schwab `instrumentId`
- `asset_type`: Schwab `assetType`
- `market`: 当前美股账户适配为 `US`
- `symbol`: Schwab instrument symbol

### Alpaca

- `provider_code`: `ALPACA`
- `external_id`: Alpaca `asset_id`
- `asset_type`: Alpaca `asset_class`
- `market`: 当前适配为 `US`
- `exchange`: Alpaca position exchange
- `symbol`: Alpaca symbol

## 7. Resolver 算法

解析在单个数据库事务中完成，算法如下：

```text
normalize(identity)

if provider_code and external_id are present:
    mapping = broker_instruments[provider_code, external_id]
    if mapping exists:
        refresh broker_symbol, broker_exchange, last_seen_at
        return mapping.instrument_id

instrument = instruments[asset_type, market, normalized_symbol]
if instrument does not exist:
    create it
else:
    only fill currently empty name/currency metadata

if provider_code and external_id are present:
    create broker_instruments mapping

return instrument.id
```

关键性质：

- 已存在的券商映射优先于 symbol，即使券商后来修改代码，仍返回原 `instrument_id`。
- 新券商资产第一次出现时，才使用规范化 `(asset_type, market, symbol)` 寻找已有统一资产。
- 建立映射后，后续同步不再依赖 symbol 猜测。
- `broker_instruments` 冲突更新只刷新券商 symbol、交易所和观察时间，不自动改写到另一个 `instrument_id`。

## 8. 同步与事务边界

每个券商账户的持仓同步步骤为：

1. 券商 Adapter 返回标准 `broker.Position`，包含 external ID、资产类型、市场、symbol、数量、成本和市值等字段。
2. Store 找到对应的 Traio `broker_account` 和 Provider。
3. 在事务中删除该账户上一版持仓投影。
4. 对每条非零持仓调用 Resolver。
5. Resolver 创建或读取 `instrument`，并维护 `broker_instruments`。
6. 使用解析出的非空 `instrument_id` 写入 `broker_asset_positions`。
7. 记录本次持仓同步成功状态并提交事务。

任意一条持仓解析或写入失败，整个账户本次持仓事务回滚。这样不会产生一半使用新身份、一半缺少身份的投影。

同步会跳过空 symbol 或数量为零的上游行；symbol 缺失但数量非零的资产不能创建统一身份。

## 9. 聚合算法

组合层读取 `broker_asset_positions` 时使用 `JOIN instruments`，因此每条业务持仓都必须关联真实资产。随后执行：

1. 按 `instrument_id` 分组。
2. 数量、市值、未实现盈亏和已实现盈亏求和。
3. 成本基础优先使用 `quantity × avg_cost`；平均成本缺失时使用 `market_value - unrealized_pnl` 推导。
4. 聚合平均成本为 `总成本基础 / 总数量`。
5. 聚合市场价为 `总市值 / 总数量`。
6. 组合权重为 `持仓市值 / 组合净值 × 100`。
7. 当日盈亏仅汇总提供了该字段的 legs。
8. `brokers` 去重并排序，`legs` 按券商和账户排序。
9. 最终持仓按市值降序排列。

每个聚合结果保留账户级 `legs`，用于解释“这个统一持仓由哪些券商账户构成”，但客户端不能切回以 legs 作为主持仓列表。

如果读取到 `instrument_id <= 0` 的持仓，聚合立即返回错误，不使用 symbol 回退分组。

## 10. API 契约

当前组合数据只通过页面级接口提供：

| 方法 | 路径 | 用途 |
|---|---|---|
| `GET` | `/api/v1/portfolio/overview` | 总览、券商分配、警告 |
| `GET` | `/api/v1/portfolio/positions` | 按 `instrument_id` 聚合的持仓 |
| `GET` | `/api/v1/portfolio/positions/:position_id` | 单个统一持仓详情 |
| `GET` | `/api/v1/portfolio/cash` | 现金汇总和账户拆分 |
| `POST` | `/api/v1/portfolio/sync` | 触发统一同步 |
| `GET` | `/api/v1/portfolio/sync-status` | 查询同步状态 |

已删除的旧接口：

- `GET /api/v1/positions`
- `GET /api/v1/portfolio/snapshot`
- `POST /api/v1/brokers/sync`
- `GET /api/v1/brokers/sync-status`

Desktop、App 和 MCP 均直接消费 `/api/v1/portfolio/positions`。客户端不再包含 `aggregated_positions` 优先、原始 `positions` 回退或按 symbol 自行合并的逻辑。

## 11. 直接切换与旧数据库处理

本次实现采用直接切换，不在运行时自动迁移或回填旧持仓：

- 新数据库一次创建 `instruments`、`broker_instruments` 和带非空 `instrument_id` 的 `broker_asset_positions`。
- 发现旧 `broker_asset_positions` 缺少 `instrument_id` 或 `external_id` 时，Core 启动失败并给出备份、重建或显式迁移提示。
- 发现 `instruments` 或 `broker_instruments` 缺失时，Core 启动失败。
- 不生成 `instrument_id = 0`，不使用旧行的 symbol 自动回填。

当前开发阶段推荐流程：

1. 如需保留旧数据，先备份数据库。
2. 重建本地数据库。
3. 重新连接券商并执行全量同步。
4. 确认所有持仓已生成 `instrument_id`。

生产环境若需要保留历史交易或用户维护数据，应另写一次性、可审计的离线迁移工具，而不是恢复运行时兼容分支。

## 12. 冲突与异常处理

当前自动 Resolver 不能可靠处理所有金融产品边界，下列情况必须保持为不同 `instrument_id`，或进入后续人工校正流程：

- ADR 与原始普通股。
- 同一公司的不同上市地或双重上市。
- A/B 类等不同类别股。
- 股票与期权、债券、基金等不同资产类型。
- 期权的不同行权价、到期日、看涨/看跌方向。
- 券商错误复用、改变或撤销 external ID。

当前数据模型通过资产类型、市场以及券商永久 ID 降低误合并风险。后续可增加：

- 标准标识符：ISIN、CUSIP、FIGI 等。
- `instrument_aliases` 历史代码表。
- 映射冲突审计记录。
- 人工合并、拆分和冻结映射的管理接口。
- 公司实体与可交易证券分层，避免把“苹果公司”和“苹果某一上市证券”混为一层。

## 13. 验收标准

实现满足以下条件才算完整：

- 同一 AAPL 美股经 IBKR、Schwab 和 Alpaca 同步后得到相同 `instrument_id`。
- 相同 symbol 但不同 market 或 asset type 不会合并。
- 相同券商 external ID 再次出现时保持原 `instrument_id`。
- 持仓投影不存在空 `instrument_id`。
- 聚合结果的 `position_id` 可稳定定位详情。
- 旧持仓与旧 snapshot API 返回 404。
- Desktop、App 和 MCP 不引用旧 API 或原始持仓回退字段。
- SQLite 和 PostgreSQL 对旧 schema 都拒绝自动兼容。
- Core 全量测试、Desktop 类型检查和 App 类型检查通过。

## 14. 代码位置

| 责任 | 位置 |
|---|---|
| 统一资产模型与 Resolver | `traio/internal/store/instruments.go` |
| SQLite / PostgreSQL 表结构 | `traio/internal/store/broker_catalog.go` |
| 旧 schema 拒绝逻辑 | `traio/internal/store/store.go`、`traio/internal/store/postgres.go` |
| 券商账户持仓投影 | `traio/internal/store/broker_projections.go` |
| 持仓读取 | `traio/internal/store/positions.go` |
| 券商标准持仓模型 | `traio/internal/broker/broker.go` |
| IBKR / Schwab / Alpaca 映射 | `traio/internal/broker/*` |
| 组合聚合 | `traio/internal/portfolio/aggregate.go` |
| 页面快照计算 | `traio/internal/portfolio/snapshot.go` |
| HTTP API | `traio/internal/api/router.go` |
| Desktop 消费端 | `traio-desktop/src/api/client.ts`、`src/data/adapters.ts` |
| App 消费端 | `traio-app/src/data/api.ts` |
