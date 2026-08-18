# 券商、连接与账户 API

本文档描述 Traio 本地服务中的券商配置、连接管理、账户发现、认证和同步接口。

当前数据模型为：

```text
券商（broker provider）
  └─ 多个连接（broker connection）
       └─ 多个券商账户（broker account）
```

同一个券商账户可能被同一券商下的多个连接发现。账户实体只保存一份，连接与账户之间通过多对多关系记录。

## 基础约定

### 地址

开发模式默认地址：

```text
http://127.0.0.1:38181
```

桌面发布版默认地址：

```text
http://127.0.0.1:38180
```

所有本文接口的公共前缀为：

```text
/api/v1
```

### 认证

正常运行时，请求需要携带本地 API Token：

```http
Authorization: Bearer <api-token>
```

示例：

```bash
TOKEN="$(tr -d '\n' < api-token)"

curl -sS \
  -H "Authorization: Bearer ${TOKEN}" \
  http://127.0.0.1:38181/api/v1/brokers
```

API 只接受本机回环地址。Token 错误返回 `401`；Host 不是本机回环地址时返回 `421`。

### 错误格式

普通错误统一返回：

```json
{
  "error": "错误说明"
}
```

配置已经写入数据库、但运行时重新加载失败时返回 `500`：

```json
{
  "error": "broker configuration saved but runtime reload failed",
  "details": "具体错误"
}
```

### 敏感字段

- 请求通过 `secrets` 写入敏感配置。
- 响应永远不返回 secret 的值。
- 响应中的 `configured_secret_keys` 只表示哪些密钥已经配置。
- 更新时省略 `secrets` 会保留已有密钥；传入空对象 `{}` 会清空全部密钥。

## 接口总览

| 方法 | 路径 | 说明 |
|---|---|---|
| `GET` | `/api/v1/brokers` | 获取券商定义及字段描述 |
| `PUT` | `/api/v1/brokers/:code` | 更新券商级配置 |
| `GET` | `/api/v1/broker-connections` | 获取连接列表 |
| `GET` | `/api/v1/broker-connections/:connection_id` | 获取连接详情 |
| `POST` | `/api/v1/brokers/:code/connections` | 创建连接 |
| `PUT` | `/api/v1/broker-connections/:connection_id` | 更新连接 |
| `POST` | `/api/v1/broker-connections/:connection_id/login` | 开始或检查连接认证 |
| `POST` | `/api/v1/broker-connections/:connection_id/oauth/exchange` | 完成 Schwab OAuth |
| `POST` | `/api/v1/broker-connections/:connection_id/sync` | 同步指定连接 |
| `GET` | `/api/v1/broker-connections/:connection_id/accounts` | 获取连接可访问的账户 |
| `GET` | `/api/v1/broker-accounts` | 获取全部券商账户 |
| `GET` | `/api/v1/broker-connections/:connection_id/delete-impact` | 查询删除连接的影响 |
| `DELETE` | `/api/v1/broker-connections/:connection_id` | 删除连接 |
| `POST` | `/api/v1/portfolio/sync` | 同步全部启用的连接 |
| `GET` | `/api/v1/portfolio/sync-status` | 获取各项同步状态 |

## 数据结构

### BrokerProvider

```json
{
  "code": "SCHWAB",
  "name": "Charles Schwab",
  "display_name": "Charles Schwab",
  "display_info": {
    "short_name": "Schwab"
  },
  "capabilities": ["accounts", "oauth"],
  "provider_fields": [
    {
      "key": "client_id",
      "label": "Client ID",
      "type": "string",
      "secret": true,
      "required": true
    }
  ],
  "connection_fields": [],
  "config": {
    "redirect_uri": "https://127.0.0.1/callback"
  },
  "configured_secret_keys": ["client_id", "client_secret"]
}
```

字段说明：

| 字段 | 说明 |
|---|---|
| `code` | 券商稳定代码，当前为 `IBKR`、`SCHWAB`、`ALPACA` |
| `capabilities` | 券商支持的能力 |
| `provider_fields` | 券商级配置字段定义 |
| `connection_fields` | 连接级配置字段定义 |
| `config` | 已保存的非敏感券商配置 |
| `configured_secret_keys` | 已配置的券商级敏感字段名 |

### BrokerConnection

```json
{
  "id": 10,
  "provider_code": "SCHWAB",
  "connection_key": "schwab-user-1",
  "name": "Schwab 主连接",
  "provider_user_id": "user-1",
  "username": "user@example.com",
  "environment": "live",
  "auth_type": "oauth",
  "config": {
    "expires_at": "2026-08-10T12:00:00Z"
  },
  "configured_secret_keys": ["access_token", "refresh_token"],
  "enabled": true,
  "status": "connected",
  "last_authenticated_at": "2026-08-10T11:00:00Z"
}
```

重要字段：

| 字段 | 说明 |
|---|---|
| `connection_key` | 同一券商内稳定且唯一的连接标识；创建后不能通过 ID 更新接口修改 |
| `provider_user_id` | 券商侧用户标识，可选 |
| `username` | 登录用户名或便于识别连接的用户名，可选 |
| `environment` | 环境，例如 `paper`、`live`；默认 `default` |
| `auth_type` | 认证方式，例如 `interactive`、`oauth`、`api_key` |
| `enabled` | 是否加入运行时和自动同步 |
| `status` | 当前连接状态，通常为 `disconnected` 或 `connected` |

### BrokerAccount

`provider_account_id` 是券商返回的真实账户标识，例如 IBKR 的 `U00001`，不是 Traio 内部连接 ID。

```json
{
  "id": 31,
  "broker": "IBKR",
  "provider_account_id": "U00001",
  "first_discovered_connection_id": 10,
  "primary_connection_id": 10,
  "connection_ids": [10, 20],
  "masked_account_number": "U***01",
  "display_name": "个人账户",
  "account_type": "INDIVIDUAL",
  "status": "open",
  "base_currency": "USD",
  "first_discovered_at": "2026-08-10T10:00:00Z",
  "last_seen_at": "2026-08-10T11:00:00Z",
  "synced_at": "2026-08-10T11:00:00Z"
}
```

账户唯一性由以下组合确定：

```text
(provider_code, provider_account_id)
```

因此两个 IBKR 连接同时发现 `U00001` 时，`broker_accounts` 中仍然只有一条记录：

```json
{
  "provider_account_id": "U00001",
  "primary_connection_id": 10,
  "connection_ids": [10, 20]
}
```

字段说明：

| 字段 | 说明 |
|---|---|
| `first_discovered_connection_id` | 第一次发现该账户的连接；如果该连接被删除，此字段变为 `null` |
| `primary_connection_id` | 当前负责写入账户详情、现金、持仓和表现投影的连接 |
| `connection_ids` | 当前所有能够访问该账户的连接，可用于前端显示重复发现提示 |

删除或禁用主连接时，系统会从剩余连接中选择新的主连接。没有任何剩余连接时，账户及其投影会被删除。

## 券商定义接口

### 获取券商列表

```http
GET /api/v1/brokers
```

成功返回 `200` 和 `BrokerProvider[]`。

前端应使用返回的 `provider_fields` 和 `connection_fields` 生成配置表单，不要在客户端重复维护字段定义。

### 更新券商级配置

```http
PUT /api/v1/brokers/:code
Content-Type: application/json
```

请求结构：

```json
{
  "config": {},
  "secrets": {}
}
```

Schwab 示例：

```bash
curl -sS -X PUT \
  -H "Authorization: Bearer ${TOKEN}" \
  -H "Content-Type: application/json" \
  -d '{
    "config": {
      "redirect_uri": "https://127.0.0.1/callback"
    },
    "secrets": {
      "client_id": "client-id",
      "client_secret": "client-secret"
    }
  }' \
  http://127.0.0.1:38181/api/v1/brokers/SCHWAB
```

成功返回 `200` 和更新后的 `BrokerProvider`。

注意：

- `code` 不区分大小写。
- `config` 是完整替换；省略或传 `{}` 会清空非敏感配置。
- 省略 `secrets` 会保留已有密钥。
- 保存成功后会立即重新加载运行时券商客户端。

## 券商配置字段

### IBKR

券商级 `config`：

| 字段 | 类型 | 说明 |
|---|---|---|
| `bundled_gateway_dir` | path | 内置 Gateway 目录 |
| `download_proxy` | URL | Gateway 下载代理 |
| `gateway_proxy_host` | URL | Gateway 上游地址 |
| `gateway_allow_ips` | string[] | 允许访问 Gateway 的 IP |

连接级字段：

| 位置 | 字段 | 说明 |
|---|---|---|
| 顶层 | `username` | IBKR 登录用户名 |
| `config` | `gateway_url` | Gateway 地址 |
| `config` | `flex_query_id` | Flex Query ID |
| `config` | `flex_base_url` | Flex API 地址，可选 |
| `secrets` | `flex_token` | Flex Token |

### Schwab

券商级字段：

| 位置 | 字段 | 说明 |
|---|---|---|
| `config` | `redirect_uri` | Schwab Developer Portal 登记的回调地址 |
| `secrets` | `client_id` | 一份应用 Client ID，可供多个用户连接使用 |
| `secrets` | `client_secret` | 一份应用 Client Secret，可供多个用户连接使用 |

连接级字段：

| 位置 | 字段 | 说明 |
|---|---|---|
| 顶层 | `username` | Schwab 登录用户名或连接标识 |
| `secrets` | `access_token` | OAuth Access Token，通常由 OAuth 接口自动保存 |
| `secrets` | `refresh_token` | OAuth Refresh Token，通常由 OAuth 接口自动保存 |
| `config` | `expires_at` | Token 过期时间，由 OAuth 流程自动保存 |

Schwab 的应用密钥属于券商级配置；每个用户获得的 OAuth Token 属于连接级配置。

### Alpaca

券商级 `config`：

| 字段 | 说明 |
|---|---|
| `paper_base_url` | Paper API 地址 |
| `live_base_url` | Live API 地址 |

连接级字段：

| 位置 | 字段 | 说明 |
|---|---|---|
| `secrets` | `api_key` | Alpaca API Key |
| `secrets` | `api_secret` | Alpaca API Secret |
| `config` | `base_url` | 此连接的 API 地址覆盖，可选 |
| 顶层 | `environment` | `paper` 或 `live`，用于选择券商级默认地址 |

## 连接接口

### 获取连接列表

```http
GET /api/v1/broker-connections
GET /api/v1/broker-connections?provider=IBKR
```

`provider` 可选且不区分大小写。成功返回 `200` 和 `BrokerConnection[]`。

### 获取连接详情

```http
GET /api/v1/broker-connections/:connection_id
```

成功返回 `200` 和 `BrokerConnection`。

### 创建连接

```http
POST /api/v1/brokers/:code/connections
Content-Type: application/json
```

请求结构：

```json
{
  "connection_key": "stable-key",
  "name": "显示名称",
  "provider_user_id": "券商侧用户 ID",
  "username": "登录用户名",
  "environment": "default",
  "auth_type": "interactive",
  "config": {},
  "secrets": {},
  "enabled": true
}
```

必填字段只有 `connection_key`。`environment` 默认 `default`，`auth_type` 默认 `interactive`，`enabled` 默认 `true`。

Alpaca Paper 连接示例：

```bash
curl -sS -X POST \
  -H "Authorization: Bearer ${TOKEN}" \
  -H "Content-Type: application/json" \
  -d '{
    "connection_key": "alpaca-paper-main",
    "name": "Alpaca Paper",
    "environment": "paper",
    "auth_type": "api_key",
    "secrets": {
      "api_key": "key",
      "api_secret": "secret"
    },
    "enabled": true
  }' \
  http://127.0.0.1:38181/api/v1/brokers/ALPACA/connections
```

成功返回 `201` 和新建的 `BrokerConnection`。

同一券商重复使用相同 `connection_key` 会更新已有连接，因此客户端应生成并长期保存稳定的 key。

### 更新连接

```http
PUT /api/v1/broker-connections/:connection_id
Content-Type: application/json
```

请求字段与创建连接相同，但：

- `connection_key` 会被忽略并保留原值。
- `enabled` 省略时保留原值。
- `config` 省略时保留原值；传 `{}` 会清空配置。
- `secrets` 省略时保留原值；传 `{}` 会清空密钥。
- 其他顶层字段按 `PUT` 完整替换语义更新，调用方应发送当前完整值。

成功返回 `200` 和更新后的 `BrokerConnection`。

### 删除连接前查询影响

```http
GET /api/v1/broker-connections/:connection_id/delete-impact
```

响应示例：

```json
{
  "connection_id": 10,
  "shared_accounts": [
    {
      "account_id": 31,
      "provider_account_id": "U00001",
      "remaining_connections": 1
    }
  ],
  "orphan_accounts": [
    {
      "account_id": 32,
      "provider_account_id": "U00002",
      "remaining_connections": 0
    }
  ]
}
```

- `shared_accounts`：删除连接后仍能通过其他连接访问的账户。
- `orphan_accounts`：删除连接后没有任何连接的账户，会连同账户投影一起删除。

### 删除连接

无关联账户时：

```http
DELETE /api/v1/broker-connections/:connection_id
```

存在共享或孤立账户时，未确认的请求返回 `409`：

```json
{
  "error": "connection_has_accounts",
  "impact": {
    "connection_id": 10,
    "shared_accounts": [],
    "orphan_accounts": []
  }
}
```

前端展示影响并由用户确认后调用：

```http
DELETE /api/v1/broker-connections/:connection_id?confirm=true
```

删除成功返回 `204 No Content`。

## 认证接口

### 开始或检查连接认证

```http
POST /api/v1/broker-connections/:connection_id/login
Content-Type: application/json
```

请求体可省略。Schwab 可以传入 OAuth state：

```json
{
  "state": "前端生成并校验的随机值"
}
```

响应结构：

```json
{
  "url": "https://broker.example/authorize?...",
  "authenticated": false,
  "account_id": "可选账户 ID"
}
```

| 券商 | 行为 |
|---|---|
| IBKR | 返回本地 Gateway 登录地址和当前认证状态 |
| Schwab | 返回 OAuth 授权地址和当前 Token 状态 |
| Alpaca | API Key 已配置时返回 `authenticated: true`，通常没有跳转地址 |

连接不存在、已禁用或认证初始化失败时返回 `502`。

### 完成 Schwab OAuth

```http
POST /api/v1/broker-connections/:connection_id/oauth/exchange
Content-Type: application/json
```

可以直接提交授权码：

```json
{
  "code": "authorization-code"
}
```

也可以提交浏览器最终回调地址：

```json
{
  "callback_url": "https://127.0.0.1/callback?code=authorization-code&state=..."
}
```

成功返回：

```json
{
  "status": "authenticated"
}
```

Access Token、Refresh Token 和过期时间会自动保存到对应连接。非 Schwab 连接调用此接口返回 `502`。

## 账户接口

### 获取全部券商账户

```http
GET /api/v1/broker-accounts
```

成功返回 `200` 和去重后的 `BrokerAccount[]`。

### 获取指定连接可访问的账户

```http
GET /api/v1/broker-connections/:connection_id/accounts
```

成功返回 `200` 和该连接能够访问的 `BrokerAccount[]`。

虽然结果按照指定连接筛选，但每个账户的 `connection_ids` 仍然返回该账户的全部连接关系。前端可以据此提示：

```text
账户 U00001 同时存在于连接 10、20
```

这个接口只读取 SQLite，不会实时请求券商。需要刷新时先调用连接同步接口。

## 同步接口

### 同步指定连接

```http
POST /api/v1/broker-connections/:connection_id/sync
```

成功返回：

```json
{
  "status": "synced",
  "connection_id": 10
}
```

同步顺序：

1. 从指定连接发现账户。
2. 更新账户与连接的对应关系。
3. 对该连接负责的主账户同步账户详情。
4. 同步现金余额。
5. 同步持仓。
6. 同步当日表现。

如果某个账户同时属于多个连接，只有 `primary_connection_id` 对应的连接写入该账户投影，避免重复统计。其他连接仍会更新账户发现关系。

当前连接级同步支持 IBKR、Schwab 和 Alpaca。券商请求或任一资源同步失败时返回 `502`，已保存的上一版成功投影会继续保留。

全局 `broker_sync.enabled` 关闭时，同步接口不会访问券商，但仍返回成功。

### 同步全部连接

```http
POST /api/v1/portfolio/sync
```

同步所有已启用且已加载的连接。成功返回：

```json
{
  "status": "synced"
}
```

### 获取同步状态

```http
GET /api/v1/portfolio/sync-status
```

响应示例：

```json
[
  {
    "connection_id": 10,
    "broker": "IBKR",
    "data_type": "accounts",
    "synced_at": "2026-08-10T11:00:00Z",
    "last_attempt_at": "2026-08-10T11:00:00Z",
    "item_count": 2
  },
  {
    "connection_id": 10,
    "account_id": 31,
    "broker": "IBKR",
    "account": "U00001",
    "data_type": "positions",
    "synced_at": "2026-08-10T11:00:00Z",
    "last_attempt_at": "2026-08-10T11:05:00Z",
    "last_error": "broker request failed",
    "item_count": 8
  }
]
```

`data_type` 可能为：

- `accounts`
- `account_details`
- `cash_balances`
- `positions`
- `daily_performance`

同步失败只更新 `last_attempt_at` 和 `last_error`；`synced_at`、`item_count` 及上一版投影保持为最后一次成功结果。

## 推荐前端调用流程

### 新建连接

1. `GET /api/v1/brokers` 获取字段定义。
2. 如有券商级字段，调用 `PUT /api/v1/brokers/:code`。
3. 调用 `POST /api/v1/brokers/:code/connections` 创建连接。
4. 调用连接 `login` 接口；Schwab 完成 OAuth exchange。
5. 调用连接 `sync` 接口发现账户。
6. 调用连接 `accounts` 接口显示账户和重复连接提示。

### 删除连接

1. 调用 `delete-impact`。
2. 展示共享账户、会被删除的孤立账户及剩余连接数量。
3. 用户确认后调用 `DELETE ...?confirm=true`。
4. 重新加载连接和账户列表。

## 常见状态码

| 状态码 | 说明 |
|---|---|
| `200` | 查询、更新、认证或同步成功 |
| `201` | 连接创建成功 |
| `204` | 连接删除成功 |
| `400` | 参数或 JSON 无效 |
| `401` | API Token 无效 |
| `403` | Origin 不在允许列表 |
| `404` | 券商、连接或其他资源不存在 |
| `409` | 删除连接前需要确认账户影响 |
| `421` | 请求 Host 不是本机回环地址 |
| `500` | 数据库错误，或保存后运行时重载失败 |
| `502` | 券商登录、OAuth 或同步失败 |
| `503` | 券商存储、运行时或同步服务不可用 |

## 实现边界

- 当前券商模型和本文接口以 SQLite 实现为准。
- 不包含旧结构兼容与数据迁移。
- API 响应不暴露任何 secret 值。
- 账户与连接关系由同步发现，前端不直接创建 `broker_accounts` 或连接关系。

券商同步的后台任务、失败隔离与投影读取方式见[券商账户同步架构](broker-sync.md)。
