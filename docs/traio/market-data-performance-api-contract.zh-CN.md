# 行情与日度收益 Core-Web API 契约及端到端验收

状态：目标契约，尚未完成生产验收

更新日期：2026-09-20

本文把 Core 与 Web 必须共同遵守的路径、字段、安全边界和可执行验收步骤固定下来。它是集成目标，不是“能力已上线”的证明。任一必需接口、商业多租户隔离、真实凭据验证或书面许可未完成时，相关功能保持关闭或标记为未完成。

授权、保留期限和来源规则见[行情来源、Tiingo BYO 授权、收益曲线运维与验收](market-data-authorization-operations-acceptance.zh-CN.md)。

## 1. 不可变边界

- 历史估值按 `Tiingo -> Yahoo` 选择来源；Yahoo 只在其临时使用边界已确认且开关启用时参与回退，否则返回显式缺口。
- 当日估值优先使用持仓所属券商的行情；券商断线、无权限或无价格时，才允许使用已获准的 Yahoo 临时回退。
- NAV、每日盈亏、每日收益率和 TWR 只由 Core 计算。Web/App 不实现第二套财务公式。
- 默认 Tiingo 归因统一使用 `Data sourced by Tiingo` 并链接 `https://www.tiingo.com`；只有取得 Tiingo 书面批准后才能改用其他文案。
- 本收益链路读取的 Tiingo/Yahoo 公共行情响应及其规范化价格不得落库，也不得进入持久队列、日志、追踪 payload、对象存储或备份。现有券商兼容 `candle_cache` 不在这一断言范围内，其使用和保存必须另按对应券商行情授权管理。
- Tiingo 配置中的 `license_mode` 只描述 Tiingo/Yahoo 公共行情原始响应和规范化价格的处理模式，不等于收益结果 retention。派生账户日度估值和 TWR 是否落库由 `TRAIO_PERFORMANCE_RETENTION_MODE` 单独控制；启用 `licensed_persistence` 还必须同时设置 `TRAIO_MARKET_DATA_PERSISTENCE_LICENSED=true` 并持有适用书面许可。
- 当前 Tiingo 凭据是部署/工作区级配置，不是每用户配置。单租户部署可以使用；允许多个租户共享同一部署的商业模式，必须先实现租户级凭据、请求、缓存、任务和删除隔离，否则 Tiingo 生产功能不得上线。

## 2. 通用 HTTP 约定

- 所有路径使用 `/api/v1` 前缀，并执行现有 Traio 认证与授权检查。
- Tiingo 配置接口当前读写部署/工作区级 provider 配置；有配置权限的身份会看到同一份脱敏状态。不得把它描述为当前用户自己的配置。
- 账户收益接口按 `{account_id}` 查询当前部署可见账户。当前单租户部署没有账户到用户的租户级隔离；商业多租户启用前必须补齐账户归属授权和不可见账户不泄露存在性的检查。
- JSON 请求使用 `Content-Type: application/json`。成功响应不得包含 Token、上游请求 URL 或原始响应。
- `400` 表示请求字段无效，`401` 表示未登录，`403` 表示当前身份无权限，`404` 表示资源不可见，`409` 表示许可/状态冲突，`429` 表示受控限流，`502/503` 表示上游或服务暂时不可用。
- 错误至少返回稳定的 `error` 代码；Web 只能根据稳定代码决定交互，不解析上游原文。

## 3. Tiingo BYO 配置接口

### 3.1 `GET /api/v1/market-data/providers/tiingo`

读取当前部署/工作区的脱敏配置。

```json
{
  "scope": "deployment",
  "base_url": "https://api.tiingo.com",
  "enabled": true,
  "token_configured": true,
  "available": true,
  "license_mode": "transient",
  "last_verified_at": "2026-09-20T03:04:05Z"
}
```

`token_configured` 只说明当前部署/工作区已有秘密；接口绝不返回 Token。`available` 只说明配置当前可用，不代表历史覆盖完整或取得展示/持久化许可。

### 3.2 `PUT /api/v1/market-data/providers/tiingo`

创建或更新当前部署/工作区配置。

```json
{
  "scope": "deployment",
  "api_token": "user-supplied-secret",
  "base_url": "https://api.tiingo.com",
  "enabled": true,
  "license_mode": "transient"
}
```

- `api_token` 为空或省略表示保留已有秘密；不得解释为删除。
- `scope` 当前固定为 `deployment`，只是明确声明现有作用域，不是可由客户端切换的租户选择器；PUT 响应仍以服务端返回的 `deployment` 为准。
- `license_mode` 仅描述 Tiingo/Yahoo 公共行情原始数据处理；当前只接受 `transient`。它不会启用或关闭派生日度结果持久化。
- 请求与响应日志必须移除 `api_token`。响应格式与 GET 相同。

### 3.3 `POST /api/v1/market-data/providers/tiingo/test`

执行最小只读验证，不保存价格。请求可包含待验证的 `api_token`，省略时使用当前部署/工作区已保存的秘密。

```json
{
  "api_token": "optional-candidate-secret"
}
```

```json
{
  "connected": true,
  "status": "connected",
  "checked_at": "2026-09-20T03:04:05Z"
}
```

`status` 只允许 `connected`、`not_configured`、`unauthorized`、`rate_limited` 或 `unavailable`。非连接状态返回 `connected: false`，可选字段 `checked_at` 表示实际检查时间，可选字段 `error_code` 提供稳定的分类代码；不得返回上游 payload、完整 URL 或 Token。验证候选 Token 不得隐式覆盖已保存 Token。

### 3.4 `DELETE /api/v1/market-data/providers/tiingo`

删除当前部署/工作区 Token、将 Tiingo 设为禁用并阻止后续新请求，成功返回 `204 No Content`。当前实现还会查找 `source_mix` 依赖 Tiingo 的持久派生结果：从每个受影响账户最早 Tiingo 日期起删除该日及之后的派生后缀，并把该边界标记为 dirty，避免后续沿用已撤销来源的 TWR 链。当前没有 Tiingo 持久行情库，也没有 Tiingo 专用任务缓存可清理。

DELETE 不删除独立的券商活动、现金流、持仓或现金事实。剩余上线阻断是已发出在途请求的取消/代次失效，以及商业多租户的租户级隔离；不得宣称这两项已经完成。

## 4. 账户日度收益接口

### 4.1 `GET /api/v1/performance/accounts/{account_id}/daily`

查询参数：

- `from=YYYY-MM-DD`，可选；省略时从账户最早可用活动日开始；
- `to=YYYY-MM-DD`，可选；省略时使用当前日期，提供时不得早于 `from`；
- `base_currency=USD`，可选；省略时使用账户基础币种。

响应示例：

```json
{
  "account_id": 42,
  "base_currency": "USD",
  "retention_mode": "transient",
  "as_of": "2026-09-20T03:04:05Z",
  "coverage": {
    "status": "complete",
    "requested_from": "2026-01-01",
    "requested_to": "2026-09-19",
    "recalculated_from": "2026-01-01",
    "activity_windows": [
      {
        "source": "alpaca",
        "from": "2026-01-01",
        "to": "2026-09-19",
        "fetch_status": "complete",
        "normalize_status": "complete",
        "reconcile_status": "passed"
      }
    ]
  },
  "points": [
    {
      "date": "2026-09-19",
      "total_value": "10500.00",
      "cash_value": "500.00",
      "holdings_value": "10000.00",
      "external_cash_flow": "0.00",
      "daily_pnl": "100.00",
      "daily_return": "0.00961538",
      "cumulative_twr": "0.05000000",
      "quality": "official",
      "finality": "eod",
      "missing_prices": [],
      "missing_fx": [],
      "source_mix": ["tiingo"],
      "calculation_version": "daily-performance-v1"
    }
  ],
  "calculation_version": "daily-performance-v1",
  "activity_generation": 7
}
```

所有金额与比率字段均为十进制字符串或 `null`，避免客户端浮点重算。`quality` 只允许 `official`、`partial`、`estimated`，`finality` 只允许 `eod`、`intraday`，`coverage.status` 只允许 `complete`、`normalized`、`partial`、`unknown`。

当 `coverage.status != complete` 时，已能可靠计算的 `total_value`、`cash_value` 和 `holdings_value` 可以作为部分估值展示，但 point 必须标为 `partial`；`daily_pnl`、`daily_return` 和 `cumulative_twr` 必须为 `null`。收益链从首个非 complete 日期中断，后续点不得继续复用此前 TWR 链，直到完整输入和可信锚点恢复。缺少价格或 FX 时，受影响的估值组成也必须为 `null`，不得写成 `"0"`。

`source_mix` 只列出用于估值的行情和 FX 来源，例如 `tiingo`、`yahoo`、`broker_ibkr` 或 FX provider；券商活动来源和覆盖状态只出现在 `coverage.activity_windows`，不得混入 `source_mix`。Web 只能格式化并展示 Core 结果，不得自行从余额变化推导收益。

### 4.2 `POST /api/v1/performance/accounts/{account_id}/recalculate`

查询参数与 GET 相同。该接口显式请求重算并返回同一响应结构；它用于修复和验收，不代替自动重算。

Core 在历史活动同步原子提交后必须按最早受影响日期标记 dirty 并调度重算。活动修订、Tiingo 主源恢复、Yahoo 回退退出或估值方法版本变化也必须只重算受影响区间。若任务异步执行，可返回 `202` 和不可泄密的任务 ID；若同步执行则返回 `200`。

## 5. 来源选择与结果状态

| 估值日 | 主来源 | 回退来源 | 必需状态 |
|---|---|---|---|
| 历史交易日 | 当前部署/工作区的 Tiingo | Yahoo 临时回退 | 主源为 `official/eod`；回退为 `estimated/eod` |
| 当日且券商可用 | 持仓所属券商 | Yahoo 临时回退 | `estimated/intraday`，另保留行情的实时/延迟元数据 |
| 当日且券商不可用 | — | Yahoo 临时回退 | `estimated/intraday` 并给出回退原因 |
| 任一必需价格或 FX 缺失 | — | — | `partial`；受影响估值字段和全部收益字段为 `null`，缺失列表非空 |
| 许可不允许处理/保留 | — | — | 不生成新的 point；返回稳定的 `license_blocked` 错误代码 |

当日来源始终是 `owning broker -> Yahoo`，Tiingo 只参与历史日期，不得作为当日回退。Yahoo 未获准时不得执行回退；结果为 `partial`。来源恢复后不得静默把旧回退结果继续标为 `official`。

## 6. 可执行契约检查

以下命令中的 `BASE_URL`、登录方式和账户 ID 由测试环境提供。证据必须脱敏。

```bash
curl -fsS "$BASE_URL/api/v1/market-data/providers/tiingo"
curl -fsS -X PUT -H 'Content-Type: application/json' \
  --data '{"scope":"deployment","enabled":true,"license_mode":"transient","api_token":"REDACTED"}' \
  "$BASE_URL/api/v1/market-data/providers/tiingo"
curl -fsS -X POST -H 'Content-Type: application/json' --data '{}' \
  "$BASE_URL/api/v1/market-data/providers/tiingo/test"
curl -fsS "$BASE_URL/api/v1/performance/accounts/$ACCOUNT_ID/daily?from=2026-01-01&to=2026-01-31"
curl -fsS -X POST "$BASE_URL/api/v1/performance/accounts/$ACCOUNT_ID/recalculate?from=2026-01-01&to=2026-01-31"
```

不要在 shell 历史、CI 日志或验收附件中放真实 Token；PUT 应由秘密注入或 UI 完成，以上 `REDACTED` 只是路径和 JSON 结构示例。

### 6.1 Core-Web 契约清单

- [ ] Core 与 Web 对 Tiingo 使用完全相同的四条路径和 HTTP 方法。
- [ ] 字段统一为 `api_token`；Web 不发送 `token`，Core 不返回任何秘密。
- [ ] Web 的“测试连接”只调用 `/test`，不会隐式保存或覆盖 Token。
- [ ] Web 的“移除”使用 DELETE，并在 204 后显示部署/工作区 Tiingo 已禁用；Core 删除依赖 Tiingo 的持久派生后缀并 mark dirty，但 UI 不宣称已取消在途请求。
- [ ] 收益请求始终包含账户路径参数，不使用全局 `/portfolio/performance`。
- [ ] Web 直接展示 Core 的十进制值、TWR、quality、coverage 和 source，不重复计算；coverage 非 complete 时不连接或补算收益曲线。
- [ ] 缺价格、缺 FX、延迟、回退和许可阻断都有可见状态；缺失数值为 `null`，不显示为零或实时。
- [ ] 单租户模式明确提示 Tiingo 配置作用于整个部署/工作区；界面不使用“我的 Token”暗示按用户隔离。
- [ ] 所有 Tiingo 数据展示位置默认使用完全一致的 `Data sourced by Tiingo` 归因与链接。

### 6.2 端到端验收清单

- [ ] 单租户测试确认所有获授权管理员看到同一份部署/工作区 Tiingo 脱敏状态。
- [ ] 多租户商业模式保持关闭；若未来启用，必须另行通过双租户凭据、请求、缓存、任务和删除隔离测试。
- [ ] 历史日期先命中 Tiingo；模拟 Tiingo 缺失后仅在 Yahoo 开关和许可允许时返回 Yahoo `estimated/eod`。
- [ ] 当日正常时使用对应券商行情；券商断线/无权限后才进入允许的 Yahoo 回退。
- [ ] 历史活动同步完成后自动触发最早受影响日期起的重算，无需先访问 GET。
- [ ] 入金和出金改变 NAV 但不被计为投资收益；费用、股息和税按服务端方法计入。
- [ ] 跨币种持仓缺 FX 时，point 为 `partial`、收益链为 `null`，不使用 1:1 汇率；仍可靠的现金/持仓部分估值可展示。
- [ ] coverage 为 `normalized`、`partial` 或 `unknown` 时，部分估值可见，但 PnL、日收益和 TWR 均为 `null` 且收益链中断。
- [ ] `transient` 下重启服务后没有本收益链路的 Tiingo/Yahoo 响应、规范化价格或派生结果残留；日志、队列、追踪和备份无这些公共行情 payload。
- [ ] Tiingo `license_mode` 与 performance retention 独立；只有 `TRAIO_PERFORMANCE_RETENTION_MODE=licensed_persistence` 且 `TRAIO_MARKET_DATA_PERSISTENCE_LICENSED=true` 才保存派生日度结果。
- [ ] Token 测试、401/403、429、撤销和删除全程不在响应、日志、截图或指标标签中暴露秘密。
- [ ] Core 测试、Web 类型检查/构建和 `git diff --check` 通过，并保存脱敏输出。

## 7. 当前上线阻断

以下各项必须有证据后才能勾选；本文不表示它们已经完成：

- [ ] Tiingo 对 BYO 服务端处理、派生结果、保留、删除和归因给出适用当前产品的书面许可。
- [ ] Yahoo 临时回退的使用边界已确认；否则生产环境关闭 Yahoo。
- [ ] 若要支持多租户商业部署，Tiingo 配置已经从部署/工作区级 provider 配置改为租户隔离，并通过双租户测试；完成前只允许单租户模式。
- [ ] Core 与 Web 已按本文路径和字段完成契约测试。
- [ ] 历史 Tiingo 到 Yahoo、当日券商到 Yahoo 的来源优先级已用 fixture 和真实只读凭据分别验证。
- [ ] IBKR、Schwab、Alpaca 的实际套餐、实时/延迟和无权限状态已逐项验证。
- [ ] 历史活动同步后的自动 dirty-range 重算、FX 缺失和 TWR 用例已经验收。
- [ ] 持久化数据库、日志、队列、对象存储、追踪和备份已经证明不存在本收益链路的 Tiingo/Yahoo 原始响应或规范化价格；券商 `candle_cache` 另有授权与保留证据。
- [ ] DELETE 的在途请求取消/代次失效已实现并验收；完成前不得宣传为多租户/商业就绪。持久派生后缀删除和 dirty 标记已有自动化覆盖。
