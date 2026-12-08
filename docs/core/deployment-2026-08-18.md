# Traio EC2 Docker 部署复盘与运维配置

本文档记录 2026-08-18 将 Traio 部署到 AWS EC2 的实际过程、最终配置、部署包、问题处理和后续运维方法。文档中的 Ticket、Session 和管理员密码均已省略。

## 1. 部署结果

| 项目 | 当前值 |
|---|---|
| 服务器 | `ec2-13-208-216-36.ap-northeast-3.compute.amazonaws.com` |
| 公网 IP | `13.208.216.36` |
| 操作系统 | Ubuntu 26.04 LTS |
| CPU 架构 | `x86_64` / `linux/amd64` |
| Docker Engine | 29.1.3 |
| Docker Compose | 2.40.3 |
| Caddy | 2.11.4 |
| Traio 镜像 | `traio-server:20260818-065504-amd64` |
| 容器状态 | `healthy` |
| Web/API | `https://traio-app.nite0x.com` |
| IBKR 登录代理 | `https://traio-ibkr.nite0x.com` |
| 容器数据目录 | `/var/lib/traio` |
| Docker 数据卷 | `traio-deploy-20260818-065504-amd64_traio-data` |
| 服务器部署目录 | `/home/ubuntu/traio-deploy-20260818-065504-amd64` |

Traio 服务只发布到服务器回环地址 `127.0.0.1:8080`，公网访问必须经过 Cloudflare 与 Caddy。IBKR Gateway 的 `5680` 端口没有发布到宿主机或公网。

## 2. 最终架构

```mermaid
flowchart LR
    browser["浏览器"] --> cf["Cloudflare"]
    cf -->|"traio-app.nite0x.com"| caddy["Caddy :443"]
    cf -->|"traio-ibkr.nite0x.com"| caddy
    caddy -->|"127.0.0.1:8080"| traio["Traio Go + Web 容器"]
    traio -->|"内部 HTTPS localhost:5680"| gateway["IBKR Client Portal Gateway"]
    traio --> volume["traio-data 数据卷"]
```

两个公网域名都转发到同一个 Traio Go 服务。Go 服务根据原始 `Host` 区分普通 Web/API 请求和 IBKR 登录代理请求。

IBKR 登录流程：

```text
用户在 Traio 券商连接页面点击登录
  → POST /api/v1/broker-connections/{id}/login
  → Go 服务签发一分钟有效、单次使用的 Ticket
  → https://traio-ibkr.nite0x.com/login?ticket=<redacted>
  → Go 验证 Ticket 并创建 HttpOnly 代理 Session
  → 302 /sso/Login
  → Go 转发到容器内 https://localhost:5680/sso/Login
```

数据库中保存的 `gateway_url=https://localhost:5680` 是容器内部连接地址，属于正确配置。浏览器不应直接打开该地址。

## 3. 部署包

本地部署包目录：

```text
/Users/nite/open/traio-deploy-20260818-065504-amd64
```

文件清单：

| 文件 | 作用 |
|---|---|
| `traio-server-20260818-065504-amd64.tar.gz` | 完整 `linux/amd64` Docker 镜像，约 112 MiB |
| `traio-server-20260818-065504-amd64.tar.gz.sha256` | 镜像 SHA-256 校验文件 |
| `compose.yaml` | Traio 容器编排、安全限制和持久化卷配置 |
| `.env` | 本地部署配置，包含初始化凭据，权限为 `600` |
| `credentials.txt` | 管理员凭据的本地副本，权限为 `600`，未上传服务器 |
| `deploy.sh` | 加载镜像、启动容器并等待健康检查 |
| `finalize-deployment.sh` | 验证登录、清除远端初始化明文凭据并验证持久化 |
| `Caddyfile` | Web/API 与 IBKR 登录代理的双域名配置 |
| `DEPLOY.md` | 通用 Docker 打包、备份、升级和故障排查手册 |
| `README.md` | 部署包快速使用说明 |

镜像 SHA-256：

```text
d99c69119caf56861a6212448db4d657d33dbfde8e9be5c6820351cd8c441c60
```

校验命令：

```bash
cd /path/to/traio-deploy-20260818-065504-amd64
sha256sum -c traio-server-20260818-065504-amd64.tar.gz.sha256
```

## 4. Docker 构建配置

构建机器是 Apple Silicon，目标 EC2 是 `x86_64`，因此必须显式构建 `linux/amd64`：

```bash
cd /Users/nite/open/traio

docker buildx build \
  --platform linux/amd64 \
  --build-context frontend=../traio-desktop \
  --tag traio-server:20260818-065504-amd64 \
  --load \
  .
```

镜像包含：

- React Web 前端构建产物。
- Go `traio-server` 静态二进制。
- Java Runtime，用于受管 IBKR Client Portal Gateway。
- `curl`、`bash`、`lsof`、`procps` 等运行和健康检查工具。

镜像以非 root 用户 `10001:10001` 运行，根文件系统只读。

## 5. Cloudflare DNS

Cloudflare Zone：`nite0x.com`

| 类型 | 名称 | 目标 | Cloudflare Proxy | TTL |
|---|---|---|---|---|
| A | `traio-app.nite0x.com` | `13.208.216.36` | 开启 | Auto |
| A | `traio-ibkr.nite0x.com` | `13.208.216.36` | 开启 | Auto |

`traio-ibkr.nite0x.com` 的记录备注为 `Traio IBKR login proxy`。

## 6. Caddy 配置

服务器配置文件：`/etc/caddy/Caddyfile`

```caddy
traio-app.nite0x.com {
    reverse_proxy 127.0.0.1:8080
}

traio-ibkr.nite0x.com {
    reverse_proxy 127.0.0.1:8080
}
```

原始单域名配置备份：

```text
/etc/caddy/Caddyfile.backup-20260818-ibkr
```

修改后的检查和加载命令：

```bash
sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
sudo systemctl reload caddy
systemctl is-active caddy
```

不要将 `traio-ibkr.nite0x.com` 直接反向代理到 `5680`。当前 Go 代理额外提供一次性 Ticket、用户绑定、目标限制、路径白名单、Cookie 修正和重定向修正。

## 7. Traio 环境变量

服务器文件：

```text
/home/ubuntu/traio-deploy-20260818-065504-amd64/.env
```

当前关键配置：

```dotenv
TRAIO_IMAGE=traio-server:20260818-065504-amd64

TRAIO_AUTH_MODE=password
TRAIO_BOOTSTRAP_ADMIN_USERNAME=
TRAIO_BOOTSTRAP_ADMIN_PASSWORD=
TRAIO_BOOTSTRAP_ADMIN_PASSWORD_FILE=
TRAIO_COOKIE_SECURE=true
TRAIO_SESSION_TTL=12h

TRAIO_ALLOWED_API_HOSTS=traio-app.nite0x.com
TRAIO_IBKR_PROXY_URL=https://traio-ibkr.nite0x.com
```

Compose 另外固定设置：

```dotenv
GIN_MODE=release
TRAIO_DEPLOYMENT_MODE=server
TRAIO_RUNTIME_DIR=/var/lib/traio
TRAIO_LISTEN_ADDR=0.0.0.0:8080
TRAIO_WEB_DIR=/opt/traio/web
TRAIO_IBKR_GATEWAY_LIFECYCLE=managed
```

首次启动使用随机的 64 位管理员密码创建 `owner`。初始化完成后，服务器 `.env` 中的初始化用户名和密码已清空；密码 Hash 保存在持久化数据库中。随机密码只保存在本地部署包的 `credentials.txt`。

## 8. Compose 安全与持久化

关键配置：

- 端口仅发布为 `127.0.0.1:8080:8080`。
- 使用命名卷 `traio-data:/var/lib/traio`。
- 根文件系统 `read_only: true`。
- `/tmp` 使用限制为 256 MiB 的 tmpfs。
- `no-new-privileges:true`。
- 删除全部 Linux capabilities：`cap_drop: ALL`。
- PID 上限 512。
- 重启策略 `unless-stopped`。
- 日志轮转：单文件 10 MiB，最多 3 个文件。
- 健康检查访问 `http://127.0.0.1:8080/health`。

不要执行：

```bash
docker compose down -v
```

其中 `-v` 会删除 SQLite、认证信息、配置和受管 Gateway 数据。

## 9. 本次遇到的问题

### 9.1 服务器没有 Docker

症状：首次连接后 `docker` 和 `docker compose` 均不存在。

处理：安装 Ubuntu 仓库中的 `docker.io` 与 `docker-compose-v2`，启用 Docker 服务，并将 `ubuntu` 加入 `docker` 用户组。

结果：Docker 29.1.3、Compose 2.40.3，Docker 服务已设置开机启动。

### 9.2 本机构建架构与服务器不同

症状：本机为 ARM64，EC2 为 `x86_64`。

风险：直接构建本机架构会导致服务器出现 `exec format error`。

处理：使用 Buildx 显式指定 `--platform linux/amd64`。

### 9.3 域名打开后提示 `API host is not allowed`

症状：Web 页面可以加载，但 `/auth/me` 返回 HTTP 421：

```json
{"error":"API host is not allowed"}
```

原因：新部署的 `.env` 中 `TRAIO_ALLOWED_API_HOSTS` 为空，后端只允许回环 Host。

处理：

```dotenv
TRAIO_ALLOWED_API_HOSTS=traio-app.nite0x.com
TRAIO_COOKIE_SECURE=true
```

结果：未登录 `/auth/me` 返回正常的 401，密码登录返回 204，Session Cookie 包含 `Secure` 和 `HttpOnly`。

### 9.4 IBKR 登录仍返回 `https://localhost:5680/sso/Login`

症状：服务端点击 IBKR 登录后，浏览器收到容器内部地址。

原因：转发代码存在，但 `.env` 中 `TRAIO_IBKR_PROXY_URL` 为空，因此 Go 服务没有创建 `IBKRLoginProxy`，保留了 Gateway 原始登录地址。

处理：

1. 新增 `traio-ibkr.nite0x.com` Cloudflare DNS。
2. Caddy 将新域名转发到同一个 `127.0.0.1:8080`。
3. 设置：

```dotenv
TRAIO_IBKR_PROXY_URL=https://traio-ibkr.nite0x.com
```

结果：容器启动日志显示：

```text
IBKR login proxy enabled at https://traio-ibkr.nite0x.com
```

### 9.5 是否复用同一域名

讨论过三种方案：

| 方案 | 结论 |
|---|---|
| 同域名、同端口、只改 Caddy 路径 | 不采用；Traio 与 Gateway 都使用根路径、Cookie 和重定向，容易冲突 |
| 同域名、不同端口 `8443` | 可行但需要额外端口和安全组配置，URL 也包含端口 |
| 独立 `traio-ibkr` 子域名 | 最终采用；不改代码、不开放 5680，安全边界最清楚 |

### 9.6 是否让 Caddy 直接访问 5680

技术上可以，但未采用，原因包括：

- 需要将容器内 `5680` 发布到宿主机。
- Gateway 使用自签名 TLS，Caddy 需要特殊上游 TLS 配置。
- Gateway 页面使用 `/sso/`、`/images/`、`/css/`、`/scripts/` 等根路径。
- 需要自行处理 Cookie Domain、Cookie Path 和 `Location` 重定向。
- 会绕过 Go 的一次性 Ticket、用户身份绑定、Session、路径白名单和 loopback 目标校验。

最终选择让 Caddy 的两个域名都转发到 Go 服务 `8080`。

## 10. 已完成的验证

| 检查项 | 结果 |
|---|---|
| Docker 镜像 SHA-256 | 通过 |
| 容器健康检查 | `healthy` |
| Web 页面 | HTTP 200 |
| API 健康检查 | HTTP 200 |
| 认证模式 | `password` |
| 未登录 `/auth/me` | HTTP 401 |
| 随机密码登录 | HTTP 204 |
| HTTPS Session Cookie | `Secure`、`HttpOnly` |
| Caddy 配置校验 | 通过 |
| Caddy 服务 | `active` |
| IBKR 无 Ticket 访问 | HTTP 401，符合预期 |
| IBKR Ticket URL | `https://traio-ibkr.nite0x.com/login?ticket=<redacted>` |
| Ticket 消费 | HTTP 302 |
| Ticket 跳转 | `/sso/Login` |
| 容器重建后管理员登录 | 通过 |
| 远端明文初始化凭据 | 已清除 |
| 最近服务错误日志 | 0 |

## 11. 常用运维命令

连接服务器：

```bash
ssh -i "/Users/nite/env/ssh/traio-test-sydney.pem" \
  ubuntu@ec2-13-208-216-36.ap-northeast-3.compute.amazonaws.com
```

进入部署目录：

```bash
cd ~/traio-deploy-20260818-065504-amd64
```

查看状态：

```bash
docker compose --env-file .env ps
curl --fail http://127.0.0.1:8080/health
systemctl is-active caddy
```

查看日志：

```bash
docker compose --env-file .env logs --tail=200 traio
docker compose --env-file .env logs -f traio
sudo journalctl -u caddy --since "30 minutes ago"
```

重建容器但保留数据：

```bash
docker compose --env-file .env up -d --no-build --force-recreate
```

重启：

```bash
docker compose --env-file .env restart traio
```

公网检查：

```bash
curl --fail https://traio-app.nite0x.com/health
curl --fail https://traio-app.nite0x.com/auth/mode

# 没有 Ticket 时应返回 401
curl -I https://traio-ibkr.nite0x.com/login
```

## 12. 升级流程

1. 构建带唯一版本标签的新 `linux/amd64` 镜像。
2. 导出并上传镜像归档。
3. 升级前停止服务并备份 `traio-data`。
4. 在服务器执行 `docker load`。
5. 修改 `.env` 中的 `TRAIO_IMAGE`。
6. 执行：

```bash
docker compose --env-file .env up -d --no-build
docker compose --env-file .env ps
curl --fail http://127.0.0.1:8080/health
```

7. 验证 Web 登录、IBKR Ticket、Gateway 登录和数据持久化。

完整备份和升级命令见部署包中的 `DEPLOY.md`。

## 13. 回滚信息

容器镜像回滚：将 `.env` 的 `TRAIO_IMAGE` 改回上一版本标签，然后重新执行 `docker compose up -d --no-build`。如果新版执行过不可逆数据库迁移，应恢复升级前数据备份。

Caddy 回滚：

```bash
sudo cp /etc/caddy/Caddyfile.backup-20260818-ibkr /etc/caddy/Caddyfile
sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
sudo systemctl reload caddy
```

回滚 IBKR 登录代理时，还需要清空 `TRAIO_IBKR_PROXY_URL` 并重新创建容器。这样会恢复返回 `localhost:5680` 的旧行为，仅适合临时诊断，不适合作为远程服务端的长期配置。

## 14. 安全注意事项

- 不要将 `.env`、`credentials.txt`、登录 Ticket、Session Cookie 或 IBKR 凭据提交到 Git。
- 不要把 `8080`、`5680` 直接开放到公网。
- `traio-ibkr.nite0x.com` 无 Ticket 返回 401 是正常行为。
- 管理员密码 Hash 已持久化，服务器不需要保留初始化明文密码。
- 修改 Caddy 前先执行配置校验并保留备份。
- 删除容器不会删除命名卷；删除命名卷会永久删除业务和认证数据。
