# Traio 认证与授权设计

本文档定义 Traio 在桌面本地运行和远程服务端部署下的统一认证与授权模型。

## 1. 背景与约束

Traio 支持两种运行方式：

- 桌面本地模式：Tauri 启动本地 `traio-server` sidecar，数据仅属于当前运行目录。
- 服务端模式：一套部署对应一份共享数据，可以分配给一个或多个登录用户使用。

服务端模式不是多租户 SaaS。一套部署中的用户默认看到相同的业务数据，因此持仓、行情、券商账户、订单和同步投影等业务表不增加 `user_id`。用户身份只用于登录、功能授权和未来可选的券商账户级授权。

## 2. 设计结论

1. HTTP API 统一使用 `Authorization: Bearer <token>`，客户端无需为不同运行模式使用不同协议。
2. 增加显式的 `local` 和 `server` 部署模式，不根据 Host、端口或运行路径推断。
3. 本地模式不显示登录页，由服务首次启动时生成本地随机 Token，并映射为拥有全部权限的虚拟 `local-admin`。
4. 服务端模式必须登录，使用短期 Access Token 和可轮换、可撤销的 Refresh Token。
5. 服务端用户共享业务数据；仅认证相关表包含 `user_id`。
6. 授权先实现实例级角色，未来通过独立关联表增加券商账户级权限，不修改业务数据表的归属模型。

## 3. 非目标

- 不实现一套部署内的多租户数据隔离。
- 不在每张业务表中增加 `user_id`。
- 不让本地桌面模式依赖远程登录服务。
- 第一阶段不实现按券商账户授权，但接口和权限上下文需要为其预留扩展点。
- 不把 CORS、Host 校验或网络边界当作身份认证的替代品。

## 4. 运行模式

通过环境变量显式选择模式：

```bash
# 桌面 sidecar 和本地开发实例
TRAIO_DEPLOYMENT_MODE=local

# 远程服务端部署
TRAIO_DEPLOYMENT_MODE=server
```

未配置时默认为 `local`，以保持现有桌面端和开发流程兼容。服务端部署必须显式设置 `server`。

| 能力 | `local` | `server` |
|---|---|---|
| 监听地址 | 仅回环地址 | 可配置，生产环境通过 HTTPS 反向代理暴露 |
| 是否需要登录 | 否 | 是 |
| Bearer Token 来源 | 运行目录自动生成 | 登录或刷新接口签发 |
| 请求身份 | 虚拟 `local-admin` | 数据库用户和角色 |
| Token 存储 | `api-token`，权限 `0600` | 客户端 Keychain；服务端只存 Hash |
| 业务数据 | 当前运行目录数据 | 当前部署的共享数据 |
| Host 限制 | 强制 loopback | 不执行 loopback Host 限制 |

## 5. 请求流程

```mermaid
flowchart LR
    subgraph local["桌面本地模式"]
        desktop["Tauri 原生层"] -->|"读取 api-token"| tokenFile["运行目录 / api-token"]
        desktop -->|"Bearer 本地 Token"| localServer["127.0.0.1 traio-server"]
        localServer --> localPrincipal["local-admin / 全部权限"]
    end

    subgraph remote["远程服务端模式"]
        client["桌面、移动或 Web 客户端"] -->|"用户名和密码"| login["/api/v1/auth/login"]
        login -->|"Access Token + Refresh Token"| client
        client -->|"Bearer Access Token"| remoteServer["HTTPS traio-server"]
        remoteServer --> principal["用户 / 角色 / 账户范围"]
    end
```

## 6. 服务端组件

将现有同时处理本地 Host 和 Token 的中间件拆为独立职责：

```text
CORS middleware
  -> Host policy middleware
  -> Authentication middleware
  -> Route authorization middleware
  -> Handler
```

核心接口：

```go
type DeploymentMode string

const (
    DeploymentLocal  DeploymentMode = "local"
    DeploymentServer DeploymentMode = "server"
)

type Principal struct {
    UserID string
    Role   string
    Local  bool
}

type Authenticator interface {
    Authenticate(ctx context.Context, bearerToken string) (Principal, error)
}
```

实现：

- `LocalTokenAuthenticator`：验证运行目录的固定随机 Token，成功后返回 `local-admin`。
- `SessionAuthenticator`：查询服务端 Session，验证 Token Hash、有效期、用户启用状态和撤销状态。

中间件只负责生成 `Principal` 并写入请求上下文。Service 层通过统一的授权服务判断功能权限，避免 Handler 自行解释 Token。

## 7. Token 设计

### 7.1 本地 Token

- 使用密码学安全随机数生成至少 32 字节随机值。
- 首次启动写入 `<runtime-dir>/api-token`，权限设为 `0600`。
- 后续启动读取同一 Token，避免桌面端和 MCP 每次重新配对。
- Tauri Rust 层读取 Token；WebView 不写入 `localStorage`、URL、日志或前端构建配置。
- `TRAIO_API_TOKEN` 仅作为本地或单用户受管实例的覆盖项，不作为服务端用户认证方案。

当前 `internal/runtime/api_token.go` 已实现主要生成与文件保护逻辑，应继续复用。

### 7.2 服务端 Token

第一阶段采用不透明随机 Token，避免引入 JWT 签名密钥和撤销同步问题：

```text
traio_at_<session-id>.<random-secret>  # Access Token
traio_rt_<session-id>.<random-secret>  # Refresh Token
```

- Access Token 默认有效期 30 分钟。
- Refresh Token 默认有效期 30 天，每次刷新时轮换。
- Token secret 至少 32 字节随机值。
- 数据库只保存 Token Hash，不保存完整明文。
- 对高熵随机 Token 使用 SHA-256 或 HMAC-SHA-256；密码仍必须使用 Argon2id 或 bcrypt。
- 注销、禁用用户或修改密码时撤销相关 Session。
- API 响应、应用日志、审计日志和错误信息不得记录完整 Token。

## 8. 数据模型

只增加认证与授权相关表：

```text
users
- id
- username                  UNIQUE
- display_name
- password_hash
- role                      admin | trader | viewer
- enabled
- created_at
- updated_at

auth_sessions
- id
- user_id                   REFERENCES users(id)
- access_token_hash
- refresh_token_hash
- access_expires_at
- refresh_expires_at
- revoked_at
- last_used_at
- created_at

user_account_permissions    第二阶段可选
- user_id                   REFERENCES users(id)
- broker_account_id         REFERENCES broker_accounts(id)
- can_view
- can_trade
- can_manage
```

持仓、现金、行情、订单、券商账户及同步状态等现有业务表不增加 `user_id`。

初始管理员通过本机 CLI 创建，例如：

```bash
traio-server user create --username admin --role admin
```

CLI 应从终端安全读取密码，不接受把明文密码直接放在命令行参数中。

## 9. 登录 API

公开接口：

```text
POST /api/v1/auth/login
POST /api/v1/auth/refresh
```

需要登录：

```text
POST /api/v1/auth/logout
GET  /api/v1/auth/me
```

登录请求：

```json
{
  "username": "admin",
  "password": "..."
}
```

登录成功：

```json
{
  "access_token": "traio_at_...",
  "token_type": "Bearer",
  "expires_in": 1800,
  "refresh_token": "traio_rt_...",
  "user": {
    "id": "...",
    "username": "admin",
    "role": "admin"
  }
}
```

桌面客户端连接远程服务时，将 Refresh Token 存入系统 Keychain，将 Access Token 仅保存在内存中。

## 10. 实例级授权

第一阶段角色：

| 角色 | 查看共享数据 | 提交交易 | 管理券商与设置 | 管理用户 |
|---|---:|---:|---:|---:|
| `viewer` | 是 | 否 | 否 | 否 |
| `trader` | 是 | 是 | 否 | 否 |
| `admin` | 是 | 是 | 是 | 是 |
| `local-admin` | 是 | 是 | 是 | 不适用 |

推荐权限名称：

```text
portfolio:read
orders:create
brokers:manage
settings:manage
users:manage
server:control
```

角色到权限的映射由服务端集中维护。`local-admin` 拥有全部本地权限，但远程服务端的进程关闭等运维接口不应仅凭普通用户 Token 开放。

## 11. 未来的券商账户级权限

需要账户隔离时，通过 `user_account_permissions` 计算允许访问的 `broker_account_id` 集合，不修改业务表归属：

```go
type AccountAuthorizer interface {
    AllowedAccountIDs(ctx context.Context, principal Principal, action string) ([]int64, error)
}
```

持仓、现金、净值和交易历史等聚合服务统一接收账户范围。账户过滤应放在 Service 或 Repository 包装层，避免每个 Handler 重复实现。管理员和本地模式可返回全部账户。

## 12. HTTP、CORS 与 WebSocket

- Bearer Scheme 应大小写不敏感，但必须严格解析为且仅为一个 Bearer Token。
- 缺少或无效 Token 返回 `401`，同时返回 `WWW-Authenticate: Bearer`。
- 身份有效但权限不足返回 `403`。
- CORS 只允许配置的桌面和 Web Origin，但 CORS 不承担认证职责。
- 本地模式继续限制 loopback Host；服务端模式改为显式监听地址、可信代理和允许 Origin 配置。
- 生产服务端只允许通过 HTTPS 暴露认证接口。

浏览器 WebSocket 无法自由设置 `Authorization` Header。远程模式增加一次性短期 Ticket：

```text
POST /api/v1/ws-ticket       Bearer Access Token
GET  /api/v1/ws?ticket=...   30 秒有效、单次使用
```

本地模式可在兼容期继续接受现有 `Sec-WebSocket-Protocol` Token；迁移后也应统一到 Ticket，避免长期 Token 出现在握手信息中。

## 13. 路由策略

| 路由类型 | 策略 |
|---|---|
| `/health` | 公开，只返回最小存活信息 |
| `/api/v1/auth/login`、`refresh` | 仅 `server` 模式开放 |
| 行情、持仓、净值、自选列表 | `portfolio:read` |
| 下单接口 | `orders:create` |
| 设置、券商连接与密钥管理 | `admin` 对应管理权限 |
| 用户和 Session 管理 | `users:manage` |
| `/api/v1/server/shutdown` | 默认仅 `local` 模式，远程运维交给进程管理器 |

## 14. 兼容与迁移

### 阶段一：认证基础设施

- 增加部署模式、`Principal`、`Authenticator` 和权限中间件。
- 拆分现有 `localAPIMiddleware` 的 Host、认证与授权职责。
- 本地 Token 行为和现有桌面/MCP 请求格式保持不变。

### 阶段二：服务端登录

- 增加 `users`、`auth_sessions`、初始管理员 CLI 和登录 API。
- 增加角色权限与敏感路由保护。
- 增加 Refresh Token 轮换、注销和用户禁用。

### 阶段三：客户端接入

- 桌面端根据部署目标选择本地 Token 或远程登录。
- 远程 Refresh Token 写入系统 Keychain。
- 增加 Access Token 自动刷新和登录失效处理。

### 阶段四：可选账户授权

- 增加账户权限关联表和统一账户范围过滤。
- 聚合接口和交易接口应用相同的账户范围。

## 15. 验收与测试

- 本地首次启动生成 Token，权限为 `0600`，重启后 Token 保持稳定。
- 本地合法 Token 被识别为 `local-admin`；缺少或错误 Token 返回 `401`。
- 服务端模式不会自动生成或接受本地全局 Token 作为用户身份。
- 服务端用户可以登录、刷新、注销，过期或撤销 Token 不能继续使用。
- 禁用用户后，其现有 Session 立即失效。
- `viewer` 不能下单或修改设置；`trader` 可以下单但不能管理设置；`admin` 可以管理实例。
- 本地模式继续兼容现有桌面端、MCP 和 API 测试。
- Host、CORS、HTTP/HTTPS、日志脱敏和 WebSocket Ticket 有覆盖测试。
- 业务表迁移不增加 `user_id`。

## 16. 主要代码影响范围

```text
cmd/server/                    部署模式、初始管理员 CLI、认证依赖装配
internal/api/                  登录接口、中间件、路由权限、错误响应
internal/auth/                 Principal、Authenticator、Session 与权限服务
internal/runtime/              本地 Token 兼容逻辑
internal/store/                users/auth_sessions Repository 与迁移
cmd/mcp/                       保持本地 Token；未来可增加远程凭据配置
traio-desktop                  模式选择、Keychain、登录和刷新流程
```

## 17. 安全检查清单

- 不在日志、URL、审计记录或错误中输出 Token、密码和密码 Hash。
- 密码使用 Argon2id 或 bcrypt，并对登录接口进行速率限制。
- Token 比较使用常量时间操作。
- Refresh Token 每次使用后轮换，旧 Token 重放会撤销对应 Session。
- 远程模式显式配置可信代理，不能无条件信任转发 Header。
- 管理券商 Secret 的响应继续只返回 `configured_secret_keys`，不返回 Secret 值。
- 本地 Token 文件和数据库文件只允许当前操作系统用户访问。
