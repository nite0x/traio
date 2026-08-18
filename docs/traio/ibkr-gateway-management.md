# IBKR Client Portal Gateway 管理手册

本文说明 Traio 当前如何安装、启动、认证、监控、升级、回滚和排查 IBKR
Client Portal Gateway。内容以仓库当前实现为准，适用于开发环境和 macOS
桌面发布版。

> Gateway 默认只允许本机访问，Traio 也只监听 `127.0.0.1`。不要把 Traio API
> 或 Gateway 的 5680 端口暴露到局域网或公网。

## 1. 管理边界

Traio 把“连接到 Gateway”和“管理本机 Gateway 进程”分成两层。Broker
connection 只保存 `gateway_url`，可以连接当前服务器、本机其他进程或另一台
服务器提供的 Gateway；只有显式创建在 `ibkr_gateways` 中的实例才由 Traio
负责生命周期。

对于独立创建的本机 Gateway，Traio 负责：

- 安装并校验 Gateway 发布包；
- 生成和维护本地 `conf.yaml`；
- 启动、停止、重连、升级和回滚 Gateway 进程；
- 校验 PID、命令行和工作目录，避免误杀其他 Java 进程；
- 定期 tickle、健康检查、权限收紧、日志清理；
- 暴露本地管理 API，并记录脱敏审计日志。

Traio 不负责：

- 接收、保存或代填 IBKR 用户名、密码和 2FA；
- 保存或读取经过可选登录代理的 IBKR 凭据；代理仅转发 loopback Gateway 的登录页面；
- 绕过 IBKR 的会话、账户或 Client Portal API 权限限制；
- 根据 `gateway_proxy_host` 切换实盘或模拟盘。账户类型由实际登录的 IBKR
  会话决定，默认远端始终是官方 `https://api.ibkr.com`。
- 启动、停止或升级 connection 的 `gateway_url` 所指向的远端 Gateway。

登录必须在 Gateway 自己托管的本地页面中手动完成：

```text
https://localhost:5680/sso/Login
```

## 2. 组件与调用关系

```mermaid
flowchart LR
    UI["Traio 桌面端 / curl"] -->|"Bearer Token\n127.0.0.1:38180/38181"| API["traio-server"]
    API --> REG["独立 Gateway Registry"]
    REG --> GM["GatewayManager 1..N"]
    GM -->|"进程、PID、锁、配置"| GW["IBKR Gateway\nhttps://localhost:5680"]
    API --> CONN["IBKR Connection\ngateway_url only"]
    CONN --> GW
    CONN -.-> REMOTE["远端 Gateway"]
    Browser["本机浏览器"] -->|"用户名、密码、2FA"| GW
    GW -->|"HTTPS"| IBKR["IBKR API"]
    API --> DB["SQLite 持仓快照"]
```

Traio API 和 Gateway 是两个不同的服务：

| 服务 | 开发环境 | 桌面发布版 | 用途 |
|---|---:|---:|---|
| Traio API | `127.0.0.1:38181` | `127.0.0.1:38180` | 管理 Gateway、同步账户 |
| IBKR Gateway | 自动分配 `5680–5699` | 自动分配 `5780–5799` | IBKR 登录与 Client Portal API |

`TRAIO_SERVER_PORT` 可以覆盖 Traio API 端口。每个受管 Gateway 资源有独立的
`gateway_port` 和 `gateway_url`；两者必须指向同一个实例。创建时会跳过数据库已配置和
系统正在监听的端口。`TRAIO_IBKR_GATEWAY_PORT` 可覆盖分配范围的起始端口；已保存实例
不会随环境默认值自动改写。

## 3. 运行目录与文件

### 3.1 默认运行目录

| 场景 | 运行目录 |
|---|---|
| 仓库开发模式 | 仓库根目录，例如 `/Users/nite/open/traio` |
| 服务端模式 | `/var/lib/traio` |
| macOS `.app` | `~/Library/Application Support/Traio` |
| 自定义 | `TRAIO_RUNTIME_DIR` 指定的绝对目录 |

开发环境默认 Gateway 目录是：

```text
/Users/nite/open/traio/ibkr-gateways/<gateway_key>
```

桌面发布版默认 Gateway 目录是：

```text
~/Library/Application Support/Traio/ibkr-gateways/<gateway_key>
```

服务端模式默认 Gateway 目录是
`/var/lib/traio/ibkr-gateways/<gateway_key>`。请求中显式传入绝对
`gateway_dir` 时使用指定目录。

### 3.2 文件布局

设运行目录为 `$RUNTIME_DIR`，Gateway 目录为 `$GATEWAY_DIR`：

```text
$RUNTIME_DIR/
├── api-token                         # Traio 本地 API Token，0600
├── traio-server.pid                  # Traio 服务 PID，0600
├── traio-server.lock                 # Traio 单实例 OS 锁，0600
├── data/traio.db                     # 设置和同步后的账户快照
└── ibkr-gateways/
    ├── local/                        # gateway_key=local 当前版本，0700
    │   ├── .traio-install.json       # 安装来源和校验状态，0600
    │   ├── gateway.pid               # Gateway PID，0600
    │   ├── bin/run.sh
    │   ├── root/run.jar
    │   ├── root/conf.yaml            # Gateway 配置，0600
    │   ├── root/vertx.jks            # 本地 TLS 证书库，0600
    │   ├── .vertx/                   # Gateway 缓存，目录 0700/文件 0600
    │   └── logs/                     # Gateway 日志，目录 0700/文件 0600
    ├── local.rollback/               # 上一版 Gateway
    ├── local.manager.lock            # Gateway 管理器 OS 锁，0600
    ├── local.audit.jsonl             # 管理审计，0600
    └── local.audit.jsonl.1           # 上一份轮转审计，0600
```

锁文件在解锁后仍然存在是正常现象。真正的互斥状态由操作系统文件锁维护；进程
崩溃或退出后会自动释放。不要通过删除锁文件来“解锁”。

建议额外确认运行目录本身只有当前用户可访问：

```bash
chmod 700 "$RUNTIME_DIR"
```

## 4. 配置

Gateway 实例保存在 SQLite 的 `ibkr_gateways` 表中，通过
`/api/v1/ibkr/gateways` 管理。与安装来源有关的共享设置仍属于 IBKR provider。
旧 IBKR connection 中同时存在 `gateway_url`、`gateway_dir` 和 `gateway_port`
时，服务启动会将该本地实例一次性导入 `ibkr_gateways`，随后从 connection 中移除
目录和端口字段；connection 继续保留 `gateway_url` 作为访问地址。

受管 Gateway 字段：

| 字段 | 默认值 | 说明 |
|---|---|---|
| `gateway_key` | 无 | 稳定且唯一的实例标识 |
| `gateway_dir` | `<runtime>/ibkr-gateways/<gateway_key>` | Traio 管理的活动目录；可指定其他绝对路径，实例之间不可重复 |
| `gateway_port` | 开发/服务端 `5680–5699`；桌面发布版 `5780–5799` 中自动选择 | 本地监听端口；实例之间不可重复 |
| `gateway_url` | 按默认端口生成 | 该受管实例的 HTTP(S) origin |
| `lifecycle` | 服务端 `managed`；桌面端 `persistent` | `managed` 或 `persistent` |
| `enabled` | `true` | 是否加载到本机 Gateway registry |

IBKR connection 只保留访问与数据同步配置：

| 字段 | 说明 |
|---|---|
| `config.gateway_url` | 必填；可访问的本地或远端 Gateway origin |
| `secrets.flex_token` / `config.flex_query_id` | 可选 IBKR Flex 配置 |

Provider 共享配置包括 `bundled_gateway_dir`、`download_proxy`、
`gateway_proxy_host` 和 `gateway_allow_ips`。

Traio 只会改写 `conf.yaml` 中的三个受管字段：`listenPort`、
`proxyRemoteHost` 和 `ips.allow`，其他内容保持不变。

历史设置中的 `ibkr.password` 和 `ibkr.totp_secret` 已废弃；设置加载时会从
数据库中清除。不要再把 IBKR 凭据写入 Traio 配置、环境变量或脚本。

## 5. 首次启动与登录 SOP

以下示例默认使用开发端口。桌面发布版把 `38181` 改为 `38180`。

### 5.1 确认 Traio 服务

开发环境先在仓库根目录启动：

```bash
make server
```

桌面发布版由 Traio 应用启动本地服务。随后在另一个终端检查：

```bash
curl -sS -i http://127.0.0.1:38181/health
```

预期返回 `200 OK` 和：

```json
{"service":"traio","status":"ok"}
```

### 5.2 读取本地 API Token

开发模式：

```bash
RUNTIME_DIR="/Users/nite/open/traio"
TOKEN="$(tr -d '\n' < "$RUNTIME_DIR/api-token")"
BASE="http://127.0.0.1:38181"
```

桌面发布版：

```bash
RUNTIME_DIR="$HOME/Library/Application Support/Traio"
TOKEN="$(tr -d '\n' < "$RUNTIME_DIR/api-token")"
BASE="http://127.0.0.1:38180"
```

Token 至少 32 个字符，首次启动时随机生成并以 `0600` 保存。受管部署可使用
`TRAIO_API_TOKEN` 指定固定值，Traio 会把它同步写入 `api-token`。

### 5.3 启动 Gateway

首次使用先创建独立 Gateway 资源，并保存返回的 `id`：

```bash
GATEWAY_ID="$(curl -sS -X POST \
  -H "Authorization: Bearer ${TOKEN}" \
  -H 'Content-Type: application/json' \
  --data '{"gateway_key":"local","name":"Local Gateway","gateway_url":"https://localhost:5680","gateway_dir":"/absolute/path/to/ibkr-gateway","gateway_port":5680,"lifecycle":"managed","enabled":true}' \
  "$BASE/api/v1/ibkr/gateways" | jq -r .id)"
```

```bash
curl -sS -i -X POST \
  -H "Authorization: Bearer ${TOKEN}" \
  "$BASE/api/v1/ibkr/gateways/$GATEWAY_ID/start"
```

启动接口会同步等待安装和进程就绪，最长启动等待为 30 秒。Gateway 已在线但
尚未登录时，启动仍成功，状态会进入 `authentication_required`。

### 5.4 打开登录页

浏览器直接打开：

```text
http://127.0.0.1:38181/api/v1/ibkr/gateways/{gateway_id}/login
```

该地址返回 `302`，只重定向到 `https://localhost:5680/sso/Login`。和其他
`/api/v1` 接口一样需要 Bearer Token；它不会自动启动 Gateway。

也可以直接打开：

```bash
open https://localhost:5680/sso/Login
```

浏览器提示自签名证书“不安全”是本地 Gateway 的常见表现。只应在确认地址是
`localhost:5680` 时继续，不能把忽略证书校验扩展到远程主机。

### 5.5 确认认证状态

优先查询 Traio 聚合状态：

```bash
curl -sS \
  -H "Authorization: Bearer ${TOKEN}" \
  "$BASE/api/v1/ibkr/gateways/$GATEWAY_ID/status" | jq
```

成功登录的关键字段应为：

```json
{
  "running": true,
  "authenticated": true,
  "state": "running",
  "login_mode": "manual"
}
```

直接诊断 Gateway 时可使用：

```bash
curl -sk -i https://localhost:5680/v1/api/iserver/auth/status

curl -sk -i -X POST \
  -H 'Content-Type: application/json' \
  --data '{}' \
  https://localhost:5680/v1/api/tickle
```

`-k` 只用于本机自签名证书诊断。`tickle` 必须是带 `{}` JSON body 的 POST。

### 5.6 主动同步账户

```bash
curl -sS -i -X POST \
  -H "Authorization: Bearer ${TOKEN}" \
  "$BASE/api/v1/portfolio/sync"
```

预期返回：

```json
{"status":"synced"}
```

## 6. 管理 API 总表

除 `/health` 和无副作用的登录跳转外，所有 `/api/v1` 接口都要求：

```http
Authorization: Bearer <api-token>
```

| 方法与路径 | 成功结果 | 用途 |
|---|---|---|
| `GET /health` | `200` | Traio 存活检查，不需要 Token |
| `GET /api/v1/ibkr/gateways` | `200` | 列出独立受管 Gateway 资源 |
| `POST /api/v1/ibkr/gateways` | `201` | 创建受管 Gateway；不会创建 broker connection |
| `GET /api/v1/ibkr/gateways/:id/status` | `200` | 查询指定实例的进程、认证、版本和生命周期 |
| `GET /api/v1/ibkr/gateways/:id/login` | `302` | 跳转到指定实例登录页 |
| `POST /api/v1/ibkr/gateways/:id/start` | `200 {"status":"started"}` | 安装并启动；不会代替用户登录 |
| `POST /api/v1/ibkr/gateways/:id/stop` | `200 {"status":"stopped"}` | 停止指定的受管进程 |
| `POST /api/v1/ibkr/gateways/:id/stop?keep_session=true` | `200` | 停止监控但保留 Java 进程和会话 |
| `POST /api/v1/ibkr/gateways/:id/reconnect` | `200 {"status":"reconnected"}` | 完整重启指定实例 |
| `POST /api/v1/ibkr/gateways/:id/upgrade` | `200 {"status":"upgraded"}` | 升级指定实例 |
| `POST /api/v1/ibkr/gateways/:id/rollback` | `200 {"status":"rolled_back"}` | 回滚指定实例 |
| `POST /api/v1/portfolio/sync` | `200 {"status":"synced"}` | 立即执行一次账户同步 |
| `GET /api/v1/portfolio/sync-status` | `200` | 查看各账户各资源同步结果 |

常用操作：

```bash
# 状态
curl -sS -H "Authorization: Bearer ${TOKEN}" \
  "$BASE/api/v1/ibkr/gateways/$GATEWAY_ID/status" | jq

# 重连
curl -sS -i -X POST -H "Authorization: Bearer ${TOKEN}" \
  "$BASE/api/v1/ibkr/gateways/$GATEWAY_ID/reconnect"

# 保留会话并解除 Traio 管理
curl -sS -i -X POST -H "Authorization: Bearer ${TOKEN}" \
  "$BASE/api/v1/ibkr/gateways/$GATEWAY_ID/stop?keep_session=true"

# 完全停止
curl -sS -i -X POST -H "Authorization: Bearer ${TOKEN}" \
  "$BASE/api/v1/ibkr/gateways/$GATEWAY_ID/stop"
```

管理操作是同步串行执行的。重复点击或并发调用不会启动多个安装、升级或停止
流程。

常见管理接口错误码：

| 状态码 | 含义 |
|---:|---|
| `401` | 缺少或使用了错误的 Traio API Token |
| `403` | 浏览器 Origin 不在本地允许列表 |
| `409` | 停止操作因进程归属校验等冲突被拒绝 |
| `421` | 请求 Host 不是 loopback |
| `502` | Gateway 生命周期操作失败，或券商同步失败 |
| `503` | Gateway 或同步服务未配置 |

错误响应通常为 `{"error":"..."}`。先保存完整响应，再结合 status 和审计日志
定位；不要只根据 502 判断一定是网络代理问题。

## 7. 状态字段与状态机

`GET /api/v1/ibkr/gateways/:id/status` 返回：

| 字段 | 含义 |
|---|---|
| `running` | 5680 上的 Gateway 能否响应 tickle |
| `authenticated` | 当前 Client Portal 会话是否已认证 |
| `account` | Gateway 返回的账户或用户标识，可能为空 |
| `session_age_seconds` | Traio 本进程观察到认证后的时长，不是 IBKR 官方到期倒计时 |
| `login_mode` | 当前固定为 `manual` |
| `login_url` | 本地 Gateway 登录地址 |
| `auth_message` | IBKR 验证接口返回的认证提示 |
| `state` | Traio 生命周期状态 |
| `last_error` | 最近一次生命周期错误，已做审计级脱敏 |
| `state_updated_at` | 状态变更的 UTC RFC3339 时间 |
| `installed_version` | 活动目录安装清单中的版本 |
| `pinned_version` | Traio 当前允许安装的固定版本 |
| `install_verified` | 活动目录是否来自大小和 SHA-256 均通过的网络包 |
| `rollback_available` | `<gateway_dir>.rollback` 是否可用 |

状态及建议动作：

| `state` | 含义 | 操作建议 |
|---|---|---|
| `stopped` | 已完全停止 | 调用 `start` |
| `detached` | Traio 已解除管理，Java 进程保留 | 调用 `start` 重新接管 |
| `installing` | 正在准备安装 | 等待接口返回，不要移动目录 |
| `starting` | 进程启动中 | 最长等待约 30 秒 |
| `authentication_required` | Gateway 在线但需要浏览器登录 | 打开 `login` |
| `running` | Gateway 已认证并运行 | 可执行账户同步 |
| `stopping` | 正在停止 | 等待当前操作完成 |
| `restarting` | 健康检查或手动重连中 | 等待后重新登录 |
| `upgrading` | 正在升级 | 不要关闭服务或修改目录 |
| `rolling_back` | 正在切换保留版本 | 不要关闭服务或修改目录 |
| `error` | 生命周期操作失败 | 查看 `last_error` 和审计日志 |

`running=true` 但 `authenticated=false` 是合法状态，表示本地 Java 进程健康、IBKR
会话尚未建立或已经失效。健康检查不会因为“等待登录”而反复重启进程。

## 8. 安装供应链校验

当前内置的官方 Gateway 发布清单为：

```text
version: 20230424154245
url:     https://download2.interactivebrokers.com/portal/clientportal.gw.zip
size:    10542956 bytes
sha256:  2f2d380b2f9424520ff5f9c11fe45e82ef39459329ac056258a3274bea6f76f9
```

网络安装流程：

1. 在 Gateway 同级目录创建权限为 `0700` 的临时 staging 目录；
2. 下载到权限为 `0600` 的临时 ZIP，限制最大读取长度；
3. 同时校验 HTTP Content-Length、实际字节数和 SHA-256；
4. 解压后检查 `root/conf.yaml` 以及 `root/run.jar` 或 `bin/run.sh`；
5. 写入受管配置、安装清单并收紧权限；
6. 通过同文件系统目录重命名原子激活；
7. 有活动版本时先保存为 `<gateway_dir>.rollback`。

任一校验失败都会中止，不能通过运行参数临时跳过。已有活动目录不会因下载或
摘要失败被替换。

安装来源分三类：

| `installed_version` | `install_verified` | 含义 |
|---|---:|---|
| 固定版本号 | `true` | 通过内置大小和 SHA-256 校验的网络安装 |
| `bundled` | `false` | 从应用随附目录复制，未用网络清单摘要验证 |
| `legacy-adopted` | `false` | 接管原有目录，来源不可由 Traio 证明 |

活动目录中的 `.traio-install.json` 示例：

```json
{
  "version": "20230424154245",
  "source": "https://download2.interactivebrokers.com/portal/clientportal.gw.zip",
  "archive_sha256": "2f2d380b2f9424520ff5f9c11fe45e82ef39459329ac056258a3274bea6f76f9",
  "installed_at": "2026-08-08T00:00:00Z",
  "verified": true
}
```

不要把 `third_party/clientportal.gw/`、运行目录或 IBKR 日志提交到 Git。

## 9. 升级与回滚 SOP

升级和回滚都会停止 Gateway，当前 IBKR 会话可能失效。执行前应确认没有依赖
该 API 会话的关键任务正在运行，并预留重新登录和重新同步的时间。

### 9.1 升级

```bash
curl -sS -i -X POST \
  -H "Authorization: Bearer ${TOKEN}" \
  "$BASE/api/v1/ibkr/gateways/$GATEWAY_ID/upgrade"
```

行为保证：

- 只安装代码内置清单指定的版本，不追随 CDN 上未审核的新内容；
- 下载或校验失败时，活动版保持不变；
- 新目录被激活后启动失败时，自动切回旧目录并尝试启动旧版；
- 原活动版保留在 `<gateway_dir>.rollback`；
- 成功后通常仍需浏览器重新登录。

升级后检查：

```bash
curl -sS -H "Authorization: Bearer ${TOKEN}" \
  "$BASE/api/v1/ibkr/gateways/$GATEWAY_ID/status" \
  | jq '{state,running,authenticated,installed_version,pinned_version,install_verified,rollback_available,last_error}'
```

### 9.2 手动回滚

```bash
curl -sS -i -X POST \
  -H "Authorization: Bearer ${TOKEN}" \
  "$BASE/api/v1/ibkr/gateways/$GATEWAY_ID/rollback"
```

回滚使用目录交换：旧活动版成为新的 rollback 候选。因此再次调用 rollback
相当于受控前滚。若回滚版本启动失败，Traio 会尝试交换回来。

优先使用 API 回滚，不要在 Traio 或 Gateway 运行时手工 `mv`、删除活动目录或
替换 JAR。

### 9.3 更新仓库内的固定版本

这是开发维护动作，不是日常运维动作：

1. 从 IBKR 官方页面确认下载地址和版本；
2. 在隔离临时目录下载，不覆盖活动 Gateway；
3. 计算实际大小与 `shasum -a 256`；
4. 检查压缩包结构和版本信息；
5. 更新 `internal/broker/ibkr/gateway_install.go` 的版本、大小和 SHA-256；
6. 运行完整测试后再发布。

不要为了通过校验而只复制报错信息中的“实际 SHA-256”到代码；必须先独立确认
该文件确实来自预期的 IBKR 官方发布。

## 10. 进程归属、PID 与锁

Traio 不会因为某个端口被占用就杀进程。接管或停止 Gateway 前必须同时满足：

1. `$GATEWAY_DIR/gateway.pid` 能解析到存活 PID；
2. 命令行包含 `clientportal.gw`、`root/run.jar` 或 `bin/run.sh`；
3. 进程工作目录解析后与配置的 `gateway_dir` 完全一致。

这避免旧 PID 被系统复用后误杀无关 Java 进程。

两层 OS 锁分别保证：

- `$RUNTIME_DIR/traio-server.lock`：同一运行目录只允许一个 Traio 服务；
- `$GATEWAY_DIR.manager.lock`：同一 Gateway 目录只允许一个管理者。

Traio 服务正常关闭时默认保留 Gateway Java 进程和会话。服务进程退出后 OS 锁
释放；下次启动会通过 PID、命令行和工作目录重新校验并接管该进程。

`stop?keep_session=true` 会显式停止监控、释放 Gateway 管理锁，但保留 Gateway
进程。这适合暂时让其他受信任的本机工具接管；处于 detached 状态时 Traio 不再
负责 tickle、权限检查或自动恢复。

## 11. 自动监控与保留策略

Gateway 启动后 Traio 运行两个后台循环：

- 每 60 秒向 `/v1/api/tickle` POST `{}`，维持和观察会话；
- 每 30 秒收紧运行时权限并检查进程健康，离线时执行完整重启。

认证失效不等于进程不健康，所以不会仅因 `authenticated=false` 自动重启。

日志策略：

- 只自动删除 `$GATEWAY_DIR/logs` 顶层中修改时间超过 14 天的 `.log` 文件；
- 不删除其他扩展名或子目录；
- 每次健康检查会重新将日志和 `.vertx` 目录设为 `0700`、文件设为 `0600`。

## 12. 审计日志

管理事件写入：

```text
$GATEWAY_DIR.audit.jsonl
```

单条记录格式：

```json
{"timestamp":"2026-08-08T01:02:03Z","event":"gateway.upgrade","result":"success","detail":"version=20230424154245"}
```

审计会脱敏 Authorization、Cookie、password、TOTP、access token、token 和 URL
userinfo。文件达到 5 MiB 时轮转为 `.audit.jsonl.1`，只保留当前文件和一份旧文件。

查看最近记录：

```bash
tail -n 50 "$GATEWAY_DIR.audit.jsonl" | jq -c .
```

按失败事件筛选：

```bash
jq -c 'select(.result == "error")' "$GATEWAY_DIR.audit.jsonl"
```

审计脱敏是纵深防护，不应把凭据故意放进错误文本或命令参数。

## 13. 权限检查

macOS 可执行：

```bash
stat -f '%Sp %N' \
  "$RUNTIME_DIR/api-token" \
  "$RUNTIME_DIR/traio-server.lock" \
  "$GATEWAY_DIR" \
  "$GATEWAY_DIR/root/conf.yaml" \
  "$GATEWAY_DIR/gateway.pid" \
  "$GATEWAY_DIR.audit.jsonl" 2>/dev/null
```

预期：Gateway 目录为 `drwx------`，敏感文件为 `-rw-------`。如果运行目录权限
过宽，先确认路径无误，再执行：

```bash
chmod 700 "$RUNTIME_DIR" "$GATEWAY_DIR"
chmod 600 "$RUNTIME_DIR/api-token" "$GATEWAY_DIR/root/conf.yaml"
```

不要对 `$HOME`、项目根目录之外的广泛路径或未展开变量执行递归 `chmod`。

## 14. 故障排查

### 14.1 Traio API 无法连接

现象：

```text
curl: (7) Failed to connect to 127.0.0.1 port 38180/38181
```

处理：

```bash
lsof -nP -iTCP:38180 -sTCP:LISTEN
lsof -nP -iTCP:38181 -sTCP:LISTEN
curl -sS -i http://127.0.0.1:38181/health
```

通常是 Traio 服务未启动或把开发端口和发布端口混用了。这不是 Gateway 5680
本身的 502。

### 14.2 Traio API 返回 401

返回：

```json
{"error":"invalid API token"}
```

重新从正在运行实例对应的运行目录读取 Token，并确认没有多余换行：

```bash
wc -c "$RUNTIME_DIR/api-token"
TOKEN="$(tr -d '\n' < "$RUNTIME_DIR/api-token")"
```

若同时运行了开发版和发布版，它们可能使用不同端口、运行目录和 Token。

### 14.3 返回 421 或 403

- `421 local API host required`：URL Host 必须是 `127.0.0.1`、`localhost` 或其他
  loopback 地址，不能使用机器名、局域网 IP 或反向代理域名；
- `403 origin is not allowed`：浏览器 Origin 只允许 Traio/Tauri 本地 Origin。
  curl 不发送 `Origin`，一般不受此限制。

### 14.4 同步返回 502：gateway not authenticated

这表示 Traio API 和 Gateway 进程通常都已工作，但 IBKR 会话未认证：

```bash
curl -sS -H "Authorization: Bearer ${TOKEN}" \
  "$BASE/api/v1/ibkr/gateways/$GATEWAY_ID/status" | jq
open https://localhost:5680/sso/Login
```

登录成功后，先确认 `authenticated=true`，再调用 `/brokers/sync`。浏览器只显示
`Client login succeeds` 不一定代表 Client Portal API 会话已经通过所有验证；以
Traio 状态、tickle 和 `iserver/auth/status` 的结果为准。

### 14.5 直接访问 Gateway 返回 401 或空响应

```bash
curl -sk -i -X POST -H 'Content-Type: application/json' --data '{}' \
  https://localhost:5680/v1/api/tickle
curl -sk -i https://localhost:5680/v1/api/iserver/auth/status
```

若 5680 能连接但仍是 401，重新打开本地登录页完成认证。若登录后持续失败，检查
账户是否允许使用 Client Portal API、是否登录了预期账户，以及 IBKR 是否要求
重新验证会话。

### 14.6 Gateway 端口被未知进程占用

错误：

```text
gateway port 5680 is occupied by an unowned process
```

只做只读确认：

```bash
lsof -nP -iTCP:5680 -sTCP:LISTEN
ps -p <PID> -o pid=,ppid=,command=
lsof -a -p <PID> -d cwd -Fn
```

先确认进程归属，再由操作者显式停止它或修改配置。Traio 不会自动终止未知进程。

### 14.7 PID 不受信任

错误可能为：

```text
gateway is online but is not owned by Traio; refusing to manage it
gateway PID file points to unrecognized process <PID>; refusing to manage it
PID <PID> is not a validated gateway process
```

检查 `gateway.pid`、进程命令行和 cwd 是否一致。不要直接把任意 PID 写入文件。
只有确认 PID 已不存在时，陈旧 PID 文件才可在 Gateway 停止状态下移除；正常情况
下 Traio 会自行清理。

### 14.8 管理锁冲突

错误：

```text
another Traio server is already using <runtime_dir>
another process is already managing gateway directory <gateway_dir>
```

检查是否已有 Traio 开发版、桌面版或另一个运行目录配置指向同一 Gateway：

```bash
pgrep -fl 'traio-server|clientportal|run.jar'
lsof "$RUNTIME_DIR/traio-server.lock" "$GATEWAY_DIR.manager.lock"
```

不要只删除 `.lock` 文件。先关闭重复实例；崩溃遗留的文件本身不会持有 OS 锁。

### 14.9 下载大小或 SHA-256 不匹配

停止升级，不要绕过校验。检查代理/CDN 是否返回了 HTML 错误页或新发布包；由
开发维护者按“更新仓库内固定版本”流程独立验证并发布新的 Traio 版本。

### 14.10 rollback 不可用

`rollback_available=false` 或 `no rollback gateway is available` 表示尚未完成过会
保留旧活动目录的升级。不要手工制造空的 `.rollback` 目录。

### 14.11 启动超时或 Java 不可用

```bash
java -version
test -f "$GATEWAY_DIR/root/run.jar" && echo run.jar-ok
test -f "$GATEWAY_DIR/bin/run.sh" && echo run.sh-ok
tail -n 100 "$GATEWAY_DIR"/logs/*.log 2>/dev/null
```

启动错误会进入 `state=error` 并写入 `last_error` 和审计日志。

## 15. 日常运维清单

每天或每次使用前：

1. `GET /health` 确认 Traio API；
2. 查询 Gateway status；
3. 若 `authentication_required`，在本地浏览器登录；
4. 确认 `running=true` 且 `authenticated=true`；
5. 主动同步一次并查看 `sync-status`；
6. 只在明确需要时升级，不把“升级”当作会话修复手段。

变更配置前：

1. 记录当前 `gateway_dir`、端口和 status；
2. 确认新目录不与另一 Traio 实例共用；
3. 保证 Gateway URL 仍是 loopback；
4. 保存设置后观察重新配置事件和审计；
5. 重新登录并同步。

退出时：

- 仅退出 Traio：Gateway 默认继续运行，下次 Traio 启动会校验并接管；
- 保留会话但解除管理：调用 `stop?keep_session=true`；
- 完全关闭 Gateway：调用不带参数的 `stop`。

## 16. 开发验证

修改 Gateway 管理代码后至少运行：

```bash
go test ./...
go test -race ./internal/broker/ibkr ./internal/api ./internal/runtime
go vet ./...
```

若改动涉及桌面端，再执行相应前端构建和 Tauri `cargo check`。测试不能替代一次
隔离环境中的真实安装、登录、升级失败自动恢复和手动回滚演练。

## 17. 官方资料与相关文档

- [IBKR：Launching and Authenticating the Client Portal Gateway](https://ibkrcampus.com/campus/trading-lessons/launching-and-authenticating-the-gateway/)
- [IBKR Client Portal API 文档](https://ibkrcampus.com/campus/ibkr-api-page/cpapi-v1/)
- [Traio 券商账户同步架构](broker-sync.md)

遇到文档与运行结果不一致时，以当前版本 API 的 status、审计日志和代码内固定
发布清单为准，并在变更实现时同步更新本手册。
