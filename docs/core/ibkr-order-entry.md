# IBKR 下单接入

更新：2026-09-15。代码位于 Traio Service 与 traio-web，页面入口为「交易 → 创建交易」(`/transactions/new`)。

## 使用流程

1. 选择已启用的 IBKR Gateway 连接。使用现有 `gateway_url` 与该实例的 `gateway_token`，不需要新增环境变量。
2. 页面通过 `/iserver/accounts` 获取有交易权限的账户，并显示 IBKR 返回的 Paper/Live 环境。Flex 报表连接不提供下单。
3. 搜索股票或 ETF，选择具体合约。服务端使用 Conid 再次读取合约类型、代码及币种，避免把同名股票或衍生品混用。选中后展示该连接的 IBKR 最新价、买卖报价、涨跌、行情状态及更新时间，支持手动刷新并每 10 秒更新。
4. 输入方向、数量、价格和有效期，点击预览。先请求 IBKR 行情快照，再调用 What-if，展示券商返回的费用、金额、保证金及持仓变化。
5. 核对订单后明确提交。如果 IBKR 返回风险提示，逐轮阅读、同意或拒绝。应用不自动确认，也不抑制券商警告。
6. 通过订单列表跟踪状态。撤单按钮会再次核对订单；接口受理只表示撤单请求已收到，最终结果由后续券商状态确认。

## 支持范围

- 股票和 ETF（IBKR `STK`）。市价 `MKT`、限价 `LMT`、止损 `STP`、止损限价 `STP LMT`。
- `DAY`、`GTC`；`IOC` 仅对限价单开放。盘前盘后选项仅对限价单开放。
- 按股数下单。账户声明支持碎股时允许小数数量，合约具体权限仍由 IBKR 校验。
- 止损单使用 `price` 作为触发价；止损限价单使用 `price` 作为限价、`auxPrice` 作为触发价。
- 期权、期货、组合订单、追踪止损、按金额下单和需要人工订单时间戳的账户不在本次范围内。
- 下单、预览、确认、撤单需要 `trade.execute` 权限。现有角色中 Owner/Admin 有该权限。

## HTTP 接口

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| GET | `/api/v1/trading/accounts?connection_id=7` | 当前 Gateway 可交易账户 |
| GET | `/api/v1/trading/instruments?connection_id=7&q=AAPL` | 股票/ETF 搜索 |
| GET | `/api/v1/trading/instruments/265598?connection_id=7` | 确认合约信息 |
| GET | `/api/v1/trading/instruments/265598/quote?connection_id=7` | 读取该连接的 IBKR 行情快照 |
| POST | `/api/v1/orders/preview` | 券商 What-if 预览 |
| POST | `/api/v1/orders` | 单次提交；201 为已有订单 ID，202 为等待风险确认 |
| POST | `/api/v1/orders/reply/:reply_id` | 显式确认或拒绝一轮提示 |
| GET | `/api/v1/orders/attempts/:client_order_id?connection_id=7&account_id=DU1` | 只读恢复提交结果 |
| GET | `/api/v1/orders?connection_id=7&account_id=DU1&refresh=1` | 券商当前会话可见订单 |
| GET | `/api/v1/orders/:order_id?connection_id=7&account_id=DU1` | 单笔订单状态 |
| DELETE | `/api/v1/orders/:order_id?connection_id=7&account_id=DU1` | 核对账户归属后请求撤单 |

预览与下单使用同一请求结构，例如：

```json
{
  "connection_id": 7,
  "account_id": "DU1",
  "client_order_id": "unique-order-reference",
  "symbol": "AAPL",
  "instrument_id": "265598",
  "asset_class": "equity",
  "currency": "USD",
  "side": "buy",
  "order_type": "limit",
  "quantity": 2,
  "limit_price": 150,
  "time_in_force": "day",
  "extended_hours": false
}
```

`client_order_id` 对 IBKR 必填，长度 1–64，只允许字母、数字、下划线和连字符，原样作为 IBKR `cOID`。相同编号与相同参数返回已记录结果；相同编号修改参数会拒绝。每个新的明确交易意图使用新的编号。

确认请求：`{"connection_id":7,"account_id":"DU1","confirmed":true}`。拒绝时传 `false`，必须明确提供该字段。Reply ID 与订单 ID 不可互换，确认绑定原提交的账户和连接。

错误码包括 `invalid_order`、`duplicate_order`、`confirmation_pending`、`order_rejected`、`order_outcome_unknown`。HTTP 200 中的 IBKR 拒单内容也会归类为拒绝。返回给浏览器的错误不会包含 Gateway Token 或原始传输错误 URL。

## 行情与拒单展示

- 行情读取前先获取交易账户；IBKR 首次快照可能只有订阅信息，服务端会再读取一次。无数据的价格返回 `null`，页面显示「—」，不会用零代替价格。
- 区分实时、延迟、冻结、未订阅等行情状态；收盘价和停牌时的最近价使用对应标签。更新时间只使用券商返回的时间，较早报价会注明。
- 有待确认的 IBKR 风险提示时暂停行情请求，避免干扰确认流程；切换连接或合约后不会复用上一标的的报价。
- 预览失败与明确拒单展示中文原因、处理建议，原始提示默认折叠。保证金不足时可分别展示券商返回的权益（含贷款价值）和订单后初始保证金要求，不将权益误标为可用现金。
- 「修改订单」保留已填数量、价格及合约。提交结果不确定时优先提示核对 IBKR，不显示可直接重试的操作，也不自动补发订单。

## 重复提交与故障边界

- 每个连接的下单、预览和回复串行处理；待确认时阻止另一笔下单。
- 下单、确认和撤单请求不自动重试，不跟随重定向。
- 浏览器在提交前保存当前会话内的连接/账户/提交编号。刷新后只读查询先前结果，不重新发送原始订单；可继续确认尚未完成的提示。
- 服务端提交记录存在于当前连接会话内存中。服务重启、连接替换或多实例部署没有共享的持久化幂等记录。找不到原记录、网络超时或券商结果不明确时，需要先在 IBKR 核对，再明确创建另一笔订单；应用不会补发。
- 此订单列表是 IBKR 当前会话可见订单，不能代替长期活动台账或完整成交历史。

## 验证

- 服务端 `go test ./...` 全量通过。
- 新增适配器与 API 集成测试覆盖字段映射、预览不发单、多轮确认、拒绝提示、跨账户拦截、重复提交、不确定响应、Token 脱敏、刷新恢复、权限及撤单。
- 对新订单链路执行 Go race 检查通过。
- 前端 `npm run build:web` 与 `node --test tests/*.test.mjs` 通过（19 项）。
- 使用隔离的本机模拟券商进行浏览器验证：预览、两轮确认、中途刷新恢复、受理、撤单中、最终撤销。模拟服务记录一次下单、两次确认、一次撤单；无控制台错误。
- 检查桌面布局和 390px 窄屏，修复账户区横向溢出。
- 行情及拒单展示补充通过服务端 `go test ./internal/broker/... ./internal/api`；覆盖行情预热、缺失价格、状态、时间戳及连接隔离。真实连接已只读验证实时和延迟报价；模拟页面验证保证金不足、权限拒单、原文展开、保留草稿及窄屏布局。
- 未向真实 IBKR Paper/Live 账户发送订单，也未部署线上服务。真实账户的交易权限、交易所价格步长及 Gateway 会话需在使用时由券商校验。

## 官方参考

- [IBKR 下单和不同响应类型](https://www.interactivebrokers.com/docs/web-api/v1/endpoints/orders/place-order)
- [What-if 预览及行情快照前置要求](https://www.interactivebrokers.com/docs/web-api/v1/endpoints/orders/preview-order-what-if-order)
- [IBKR 行情快照字段与状态](https://ibkrcampus.com/docs/web-api/api-reference/trading/trading-market-data/get-md-snapshot)
- [订单风险确认](https://www.interactivebrokers.com/docs/web-api/trading/orders/order-reply-messages)
- [撤单请求与最终状态](https://www.interactivebrokers.com/docs/web-api/trading/orders/canceling-orders)
