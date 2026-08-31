# IBKR Gateway Manager 使用与运维手册

本文说明如何安装、配置和运维独立的 `ibkr-gateway-manager`，以及如何把 Traio
连接到它所管理的 IBKR Client Portal Gateway。内容以当前多 Gateway 实现为准。

> 不要把原始 Gateway 端口（例如 `5680`、`5681`）发布到局域网或公网。原始
> Gateway 必须只监听 loopback，Traio 和浏览器都应通过 Manager 创建的实例代理访问。

## 1. 先区分三类地址和两类 Token

一个 Manager 进程可以管理多个相互独立的 Gateway。每个实例都有自己的安装目录、
Java 进程、IBKR 会话、原始端口和代理入口。

```text
运维人员 / 管理页面
        │  Manager api_token
        ▼
Manager origin，例如 http://127.0.0.1:8088
  ├─ /manager/
  ├─ /healthz
  └─ /management/v1/*
        │
        ├── primary ── proxy origin :18081 ── raw Gateway :5680 (loopback)
        └── paper   ── proxy origin :18082 ── raw Gateway :5681 (loopback)
                         ▲
                         │ 每实例 proxy_token
                    Traio / 浏览器
```

| 名称 | 示例 | 使用者 | 凭据 |
|---|---|---|---|
| Manager origin | `http://127.0.0.1:8088` | 管理页面、管理 API | 全局 `api_token` |
| Gateway proxy origin | `http://127.0.0.1:18081` | Traio、浏览器、Client Portal API 客户端 | 实例 `proxy_token` |
| Raw Gateway origin | `https://127.0.0.1:5680` | 仅 Manager 内部 | 不对外使用 |

因此，Traio IBKR connection 的配置必须是：

- `gateway_url`：所选实例的 `proxy_public_url`；
- `gateway_token`：同一实例的 `proxy_token`；
- 不要把 Manager 的 `public_url` 或全局 `api_token` 填进 Traio connection。

## 2. 本地快速开始

### 2.1 从源码运行

本地需要 Go 1.26 和可用的 Java 运行环境。进入 `ibkr-gateway-manager` 仓库后执行：

```bash
go test ./...
go run ./cmd/ibkr-gateway-manager
```

首次启动会创建权限为 `0600` 的配置文件：

- macOS：`~/Library/Application Support/ibkr-gateway-manager/config.json`
- Linux：`~/.config/ibkr-gateway-manager/config.json`

也可以显式指定配置文件：

```bash
go run ./cmd/ibkr-gateway-manager \
  -config /var/lib/ibkr-gateway-manager/config.json
```

启动后打开管理页面：

```text
http://127.0.0.1:8088/manager/
```

如果配置了 `api_token`，点击页面中的“访问密钥”并输入 Token。Token 只保存在当前
浏览器标签页中。

### 2.2 Docker Compose

```bash
cp .env.example .env
# 编辑 .env，至少替换 IBKR_GATEWAY_MANAGER_TOKEN
docker compose up -d --build
docker compose ps
curl --fail http://127.0.0.1:8088/healthz
```

默认 Compose 只把 Manager 的 `8088` 端口发布到宿主机 loopback，不会让宿主机上的
Traio 访问容器内的实例代理。生产部署推荐使用第 7.2 节的共享 HTTPS 入口。

如果选择发布独立实例代理端口，除增加端口映射外，还必须把容器内的
`proxy_listen_host` 改为 `0.0.0.0`，为每个实例配置 HTTPS public URL，并提供 TLS
证书和私钥。例如 Compose 端口映射可以是：

```yaml
ports:
  - "127.0.0.1:8088:8088"
  - "127.0.0.1:18081:18081"
  - "127.0.0.1:18082:18082"
```

仅增加上述映射而不修改监听地址和 TLS 配置是不可用的。不要发布 `5680`、`5681`
等原始 Gateway 端口。Gateway 安装、配置、进程记录、审计日志和 rollback 目录应保存
在持久卷中。

## 3. 配置多 Gateway

以下是当前完整配置格式的典型示例：

```json
{
  "listen_addr": "127.0.0.1:8088",
  "public_url": "http://127.0.0.1:8088",
  "api_token": "replace-with-a-long-random-secret",
  "gateway_root_dir": "gateways",
  "bundled_gateway_dir": "",
  "download_proxy": "",
  "gateway_proxy_host": "https://api.ibkr.com",
  "gateway_allow_ips": ["127.0.0.1"],
  "proxy_listen_host": "127.0.0.1",
  "shared_proxy_listen_addr": "",
  "proxy_tls_terminated": false,
  "proxy_public_url_template": "http://127.0.0.1:{port}",
  "proxy_tls_cert_file": "",
  "proxy_tls_key_file": "",
  "gateways": {
    "primary": {
      "use_global_defaults": true,
      "auto_start": true,
      "proxy_port": 18081,
      "proxy_token": "replace-with-a-primary-proxy-token",
      "gateway_port": 5680,
      "gateway_lifecycle": "managed"
    },
    "paper": {
      "use_global_defaults": true,
      "auto_start": false,
      "proxy_port": 18082,
      "proxy_token": "replace-with-a-paper-proxy-token",
      "gateway_port": 5681,
      "gateway_lifecycle": "persistent"
    }
  }
}
```

### 3.1 全局字段

| 字段 | 说明 |
|---|---|
| `listen_addr` | Manager 管理入口监听地址，默认 `127.0.0.1:8088` |
| `public_url` | Manager 的公开 origin，用于管理页面、管理 API 和 Host 路由 |
| `api_token` | 保护管理页面和 `/management/v1/*` 的全局 Token |
| `gateway_root_dir` | 使用全局默认值时，各实例安装目录的父目录 |
| `bundled_gateway_dir` | 可选的已解压 Gateway 模板目录；为空时下载固定版本 |
| `download_proxy` | 仅下载 Gateway 压缩包时使用的 HTTP(S) 代理 |
| `gateway_proxy_host` | 写入 Gateway `conf.yaml` 的 IBKR 上游，通常不修改 |
| `gateway_allow_ips` | 写入 Gateway 的允许来源；默认仅 `127.0.0.1` |
| `proxy_listen_host` | 每实例独立代理的监听主机，默认 loopback |
| `proxy_public_url_template` | 实例代理 origin 模板，支持 `{id}` 和 `{port}` |
| `shared_proxy_listen_addr` | 可选的共享入口；按 Host 分发 Manager 和各 Gateway |
| `proxy_tls_terminated` | 共享入口前是否已有可信反向代理完成 TLS |
| `proxy_tls_cert_file` / `proxy_tls_key_file` | Manager 自己终止 TLS 时使用的证书和私钥 |

### 3.2 实例字段

| 字段 | 说明 |
|---|---|
| `use_global_defaults` | 根据全局字段推导目录、URL、监听地址和下载设置 |
| `auto_start` | Manager 启动时是否自动启动该实例 |
| `gateway_port` | 原始 Gateway 的私有 loopback 端口，实例间必须唯一 |
| `proxy_port` | 该实例独立代理的端口，实例间必须唯一 |
| `proxy_token` | 保护该实例代理；也是 Traio 的 `gateway_token` |
| `gateway_lifecycle` | `managed` 或 `persistent` |

启用 `use_global_defaults` 后，Manager 会推导：

- `gateway_dir = <gateway_root_dir>/<id>`；
- `gateway_url = https://127.0.0.1:<gateway_port>`；
- `proxy_listen_addr = <proxy_listen_host>:<proxy_port>`；
- `proxy_public_url` 由模板替换 `{id}`、`{port}` 得到。

每个实例必须使用不同的 `gateway_dir`、`gateway_port` 和 `proxy_port`。旧版单实例
`gateway` + `auto_start` 配置会在内存中迁移为 `primary`，下一次更新配置时保存为新格式。

### 3.3 Lifecycle

- `managed`：Manager 正常退出时停止 Gateway；
- `persistent`：Manager 退出时分离进程，尽量保留 IBKR 会话；
- `stop?keep_session=true`：无论实例默认 lifecycle 是什么，都停止监控并分离当前
  Java 进程，供受信任的本机管理者接管。

### 3.4 安全校验

- `gateway_url` 必须是 `localhost` 或 loopback IP 的 HTTP(S) origin；
- `gateway_url` 的端口必须等于 `gateway_port`；
- Manager 或实例代理监听非 loopback 地址时必须配置相应 Token；
- 非 loopback 实例代理必须使用 `https://` 公开 URL；
- Manager 自己终止 TLS 时必须同时配置证书和私钥；
- 真实 Token 不应提交到 Git。

### 3.5 环境变量覆盖

常用覆盖项如下：

```bash
IBKR_GATEWAY_MANAGER_LISTEN=0.0.0.0:8088
IBKR_GATEWAY_MANAGER_PUBLIC_URL=https://manager.ibkr.example.com
IBKR_GATEWAY_MANAGER_TOKEN=replace-with-a-long-random-secret
IBKR_GATEWAY_SHARED_LISTEN=0.0.0.0:8088
IBKR_GATEWAY_PROXY_PUBLIC_URL_TEMPLATE=https://{id}.ibkr.example.com
IBKR_GATEWAY_PROXY_TLS_TERMINATED=true
IBKR_GATEWAY_PROXY_TLS_CERT=/run/secrets/tls.crt
IBKR_GATEWAY_PROXY_TLS_KEY=/run/secrets/tls.key
IBKR_GATEWAY_PROXY_TOKENS='{"primary":"primary-secret","paper":"paper-secret"}'
```

`IBKR_GATEWAY_PROXY_TOKENS` 是按 Gateway ID 索引的 JSON 对象。不要把它写成逗号分隔
字符串。

## 4. 日常管理

推荐先通过 `/manager/` 完成日常操作。命令行和自动化使用管理 API。

```bash
MANAGER='http://127.0.0.1:8088'
MANAGER_TOKEN='replace-with-manager-api-token'
GATEWAY_ID='primary'
```

### 4.1 查看全部实例

```bash
curl -sS \
  -H "Authorization: Bearer ${MANAGER_TOKEN}" \
  "${MANAGER}/management/v1/gateways" | jq
```

返回内容包含每个实例的 `proxy_public_url`、代理监听状态、是否已配置代理 Token，
以及 Gateway 运行和认证状态。

### 4.2 查看一个实例

```bash
curl -sS \
  -H "Authorization: Bearer ${MANAGER_TOKEN}" \
  "${MANAGER}/management/v1/gateways/${GATEWAY_ID}/status" \
  | jq '{state,running,authenticated,account,lifecycle,last_error,installed_version,rollback_available}'
```

`running=true`、`authenticated=false` 是正常的“等待登录”状态，不表示 Java 进程故障。

### 4.3 启动、停止和重连

```bash
# 首次启动会先安装 Gateway
curl -sS -X POST \
  -H "Authorization: Bearer ${MANAGER_TOKEN}" \
  "${MANAGER}/management/v1/gateways/${GATEWAY_ID}/start"

# 完全停止
curl -sS -X POST \
  -H "Authorization: Bearer ${MANAGER_TOKEN}" \
  "${MANAGER}/management/v1/gateways/${GATEWAY_ID}/stop"

# 分离但保留 Java 会话
curl -sS -X POST \
  -H "Authorization: Bearer ${MANAGER_TOKEN}" \
  "${MANAGER}/management/v1/gateways/${GATEWAY_ID}/stop?keep_session=true"

# 完整重启
curl -sS -X POST \
  -H "Authorization: Bearer ${MANAGER_TOKEN}" \
  "${MANAGER}/management/v1/gateways/${GATEWAY_ID}/reconnect"
```

这些接口等待操作完成，并直接返回成功状态或具体错误。

### 4.4 浏览器登录

先创建两分钟有效、单次使用且绑定实例的登录票据：

```bash
curl -sS -X POST \
  -H "Authorization: Bearer ${MANAGER_TOKEN}" \
  "${MANAGER}/management/v1/gateways/${GATEWAY_ID}/login-ticket" \
  | jq -r .url
```

在浏览器中打开返回的 URL，完成 IBKR 用户名、密码和 2FA。Manager 不接收、不保存、
也不会自动填写这些 IBKR 凭据。票据消费后，实例代理设置独立的 HttpOnly Session
Cookie，并跳转到 `/sso/Login`。

也可以在实例代理上使用 HTTP Basic Authentication：用户名固定为 `gateway`，密码为
该实例的 `proxy_token`。日常使用更推荐单次登录票据。

> 浏览器 Cookie 按域名而不是端口隔离。需要同时保持多个 IBKR 登录会话时，应为每个
> Gateway 使用不同主机名，例如 `primary.ibkr.example.com` 和
> `paper.ibkr.example.com`；只使用同一主机的不同端口可能发生 Cookie 冲突。

### 4.5 升级与回滚

```bash
curl -sS -X POST \
  -H "Authorization: Bearer ${MANAGER_TOKEN}" \
  "${MANAGER}/management/v1/gateways/${GATEWAY_ID}/upgrade"

curl -sS -X POST \
  -H "Authorization: Bearer ${MANAGER_TOKEN}" \
  "${MANAGER}/management/v1/gateways/${GATEWAY_ID}/rollback"
```

升级和回滚会停止 Gateway，当前 IBKR 会话可能失效。执行前应暂停依赖该会话的任务，
并预留重新登录与同步时间。

## 5. 管理 API 总览

除 `/healthz` 外，配置了 `api_token` 后的 Manager 接口都要求：

```http
Authorization: Bearer <api_token>
```

| 方法 | 路径 | 说明 |
|---|---|---|
| `GET` | `/healthz` | 只表示 Manager 进程存活 |
| `GET` | `/management/v1/gateways` | 获取全部实例状态 |
| `GET` | `/management/v1/gateways/{id}/status` | 获取一个实例状态 |
| `GET` | `/management/v1/config` | 获取已脱敏的有效配置 |
| `PUT` | `/management/v1/config` | 持久化配置并协调全部实例 |
| `POST` | `/management/v1/gateways/{id}/login-ticket` | 创建实例登录 URL |
| `POST` | `/management/v1/gateways/{id}/start` | 安装并启动实例 |
| `POST` | `/management/v1/gateways/{id}/stop` | 停止实例 |
| `POST` | `/management/v1/gateways/{id}/stop?keep_session=true` | 分离并保留会话 |
| `POST` | `/management/v1/gateways/{id}/reconnect` | 重启实例 |
| `POST` | `/management/v1/gateways/{id}/upgrade` | 校验并原子升级实例 |
| `POST` | `/management/v1/gateways/{id}/rollback` | 切换到保留版本 |

全局 `api_token` 和每实例 `proxy_token` 都是只写字段，`GET /management/v1/config`
不会返回明文。

## 6. Traio 接入

在 Traio 创建或更新 IBKR connection 时，选择一个 Manager 实例，不要只填写 Manager
本身的地址。以 `primary` 为例：

```json
{
  "provider_code": "IBKR",
  "connection_key": "ibkr-primary",
  "name": "IBKR Primary",
  "environment": "live",
  "auth_type": "interactive",
  "config": {
    "gateway_url": "http://127.0.0.1:18081"
  },
  "secrets": {
    "gateway_token": "replace-with-a-primary-proxy-token"
  },
  "enabled": true
}
```

连接前可以直接检查实例代理：

```bash
GATEWAY_PROXY='http://127.0.0.1:18081'
PROXY_TOKEN='replace-with-a-primary-proxy-token'

curl -sS \
  -H "Authorization: Bearer ${PROXY_TOKEN}" \
  "${GATEWAY_PROXY}/v1/api/tickle" | jq
```

Manager 会在请求转发给 IBKR 前删除 Bearer 或 Basic 凭据，因此代理 Token 不会发送给
IBKR。Flex 配置仍按 Traio IBKR connection 的 `flex_token`、`flex_query_id` 和
`flex_base_url` 单独保存，与 Gateway Manager 无关。

## 7. 独立代理与共享入口

### 7.1 本机或内网反向代理后的独立端口

每个实例默认拥有自己的代理监听端口。这种方式简单，适合 Traio 与 Manager 位于同一
主机，或由受信任的本机反向代理统一提供 HTTPS。

程序客户端直接使用实例 `proxy_token` 访问 `/v1/api/*`。实例代理还会原样代理
`/sso/Login`、`/Authenticator`、重定向和 WebSocket Upgrade，使 IBKR 登录应用看到的
始终是根路径。

### 7.2 共享 Host 入口

需要一个端口承载 Manager 和多个 Gateway 时，可配置共享监听：

```json
{
  "shared_proxy_listen_addr": "127.0.0.1:8081",
  "public_url": "https://manager.ibkr.example.com",
  "proxy_public_url_template": "https://{id}.ibkr.example.com",
  "proxy_tls_cert_file": "tls/proxy.crt",
  "proxy_tls_key_file": "tls/proxy.key"
}
```

共享监听按 `Host` 分发请求。启用后，它会替代独立的 Manager listener 和实例兼容
listener，进程只暴露共享端口；证书必须覆盖 Manager 和所有实例主机名。

如果 Railway、Nginx、Caddy 或云负载均衡器已经完成 TLS，可设置：

```bash
IBKR_GATEWAY_SHARED_LISTEN=0.0.0.0:8088
IBKR_GATEWAY_MANAGER_PUBLIC_URL=https://manager.ibkr.example.com
IBKR_GATEWAY_PROXY_PUBLIC_URL_TEMPLATE=https://{id}.ibkr.example.com
IBKR_GATEWAY_PROXY_TLS_TERMINATED=true
```

只有 `/healthz` 不依赖 Host；管理请求和 Gateway 请求仍必须使用各自配置的公开主机名。
生产环境必须只有一个 Manager 副本，因为 Gateway 进程、目录锁和登录会话都是有状态的。

## 8. 安装、进程所有权与审计

首次启动实例时按以下顺序选择安装来源：

1. 已存在且完整的实例 `gateway_dir`；
2. 完整的 `bundled_gateway_dir`；
3. 代码内固定版本、大小和 SHA-256 的 IBKR 官方 Gateway 压缩包。

网络安装会在同一父目录的私有 staging 目录中完成下载、大小和 SHA-256 校验、解压、
结构检查、`conf.yaml` 配置和权限收紧，再通过目录 rename 原子激活。校验失败不会替换
现有活动版本。

升级时会：

1. 获取 `<gateway_dir>.manager.lock`；
2. 停止监控和当前进程；
3. 下载并验证固定版本；
4. 把当前版本保存为 `<gateway_dir>.rollback`；
5. 激活并启动新版本；
6. 新版本启动失败时自动恢复旧版本。

手动 rollback 会交换 active 与 rollback，因此再次 rollback 相当于受控 roll-forward。

Manager 同时使用目录锁和 `gateway-process.json` 记录来判断进程归属，并联合检查 PID、
命令、工作目录与监听端口。只有证据全部匹配时才会接管或终止进程，不会扫描并关闭
机器上的其他 Java 服务。

管理事件写入 `<gateway_dir>.audit.jsonl`，达到 5 MiB 时轮转为
`.audit.jsonl.1`。日志会对 Authorization、Cookie、密码、TOTP 和 Token 等内容脱敏。

```bash
tail -n 50 "${GATEWAY_DIR}.audit.jsonl" | jq -c .
jq -c 'select(.result == "error")' "${GATEWAY_DIR}.audit.jsonl"
```

## 9. 状态检查与故障排查

### Manager 存活但 Gateway 不可用

`GET /healthz` 只检查 Manager 进程。继续查询实例 status，重点查看：

- `state`、`last_error`、`state_updated_at`；
- `running`、`authenticated`、`auth_message`；
- `installed_version`、`install_verified`、`rollback_available`；
- 实例列表中的 `proxy_listening`。

### `authentication_required` 或 `authenticated=false`

Java Gateway 通常已经正常运行，只是尚未登录或 IBKR 会话已失效。创建新的 login
ticket，在浏览器完成登录；不要把升级或反复重启当作认证修复手段。

### `401 unauthorized`

先确认请求发往哪类地址：

- `/management/v1/*` 使用全局 `api_token`；
- Gateway proxy 的 `/v1/api/*` 使用该实例的 `proxy_token`；
- Traio 的 `gateway_token` 必须等于该实例的 `proxy_token`。

### `another process is already managing gateway directory`

另一 Manager 正在持有 `<gateway_dir>.manager.lock`。检查是否重复启动了服务，或两个实例
是否错误地使用了同一目录。不要只删除锁文件；先停止重复的 Manager。

### `gateway port ... is occupied by an unowned process`

Manager 发现端口被不属于该实例的进程占用。先做只读确认：

```bash
lsof -nP -iTCP:5680 -sTCP:LISTEN
ps -p <PID> -o pid=,ppid=,command=
lsof -a -p <PID> -d cwd -Fn
```

确认进程归属后，再由操作者显式停止它或更改实例端口。Manager 不会自动杀死未知进程。

### 浏览器登录互相覆盖

多个实例若使用同一主机名、只改变端口，IBKR Cookie 可能互相覆盖。为每个实例配置
不同主机名并重新签发 login ticket。

### 共享入口返回错误实例或 404

确认请求 URL 的 Host 与 `public_url` 或某个实例推导出的 `proxy_public_url` 完全一致，
并确认反向代理保留了原始 `Host`、`X-Forwarded-Proto` 和 WebSocket Upgrade。

### 升级下载大小或 SHA-256 不匹配

停止操作，不要绕过校验。可能是代理/CDN 返回错误页，或官方发布包已变化。由维护者
独立验证来源、大小和 SHA-256 后更新 Manager 内置发布清单。

## 10. 日常运维清单

每次使用前：

1. 检查 `/healthz`；
2. 查询 `/management/v1/gateways`；
3. 确认目标实例 `proxy_listening=true`；
4. 若未认证，通过 login ticket 登录；
5. 确认 `running=true` 且 `authenticated=true`；
6. 在 Traio 主动同步一次并检查同步结果。

变更配置前：

1. 记录实例 ID、目录、原始端口、代理端口和 status；
2. 确认新目录与端口不和其他实例重复；
3. 确认 Traio 使用的是实例 proxy origin 和 `proxy_token`；
4. 保存后重新查询实例列表和 status；
5. 必要时重新登录并同步。

Gateway 版权归 Interactive Brokers。不要把下载的压缩包、解压后的发行目录、真实
Token、证书私钥或运行日志提交到代码仓库。
