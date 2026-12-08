# IBKR Gateway Manager：Railway + Cloudflare 部署记录

本文记录 `ibkr-gateway-manager` 从本地项目适配、创建私有仓库，到使用 Railway 和 Cloudflare 部署 `*.ib.nite0x.com` 的完整过程。内容以本次实际部署为准，同时整理了真实遇到的问题、误导性现象和排查方法。

> 安全说明：本文不会记录管理 Token 或 Gateway Token 的实际值。所有密钥只保存在 Railway Variables 中。

## 1. 最终结果

| 项目 | 当前值 |
|---|---|
| GitHub 仓库 | `https://github.com/nite0x/ibkr-gateway-manager`（Private） |
| 默认/部署分支 | `codex/railway-deploy` |
| Railway 项目 | `ibkr-gateway-manager` |
| Railway 环境 | `production` |
| Railway 服务 | `ibkr-gateway-manager` |
| Railway Region | EU West / Amsterdam |
| 副本数 | `1` |
| 容器端口 | `8088` |
| 自定义域名 | `*.ib.nite0x.com` |
| 管理页面 | `https://manager.ib.nite0x.com/manager/` |
| Primary Gateway | `https://primary.ib.nite0x.com/` |
| 持久卷挂载点 | `/root/.config/ibkr-gateway-manager` |
| 首个成功部署 | `8875924d-3f61-48f5-a9d8-36d89d97a057` |
| 成功部署代码 | `361fb3f` |

最终验证结果：

- `https://manager.ib.nite0x.com/healthz` 返回 `200` 和 `{"status":"ok"}`；
- `https://manager.ib.nite0x.com/manager/` 返回 `200`；
- `https://primary.ib.nite0x.com/` 在未提供凭据时返回预期的 `401`；
- `https://primary.ib.nite0x.com/healthz` 返回 `200`；
- HTTPS 证书验证通过；
- Railway Volume 成功挂载；
- IBKR Client Portal Gateway 已下载、校验、安装并启动；
- Gateway 当前等待用户手动完成 IBKR 登录，这是正常状态。

## 2. 部署架构

```text
浏览器 / API 客户端
        │ HTTPS :443
        ▼
*.ib.nite0x.com
Cloudflare DNS（仅 DNS，不代理）
        │
        ▼
Railway Edge
TLS 终止 + 通配符证书
        │ HTTP :8088
        ▼
ibkr-gateway-manager（单容器、单副本）
        ├── Host: manager.ib.nite0x.com
        │     └── /manager/、/management/v1/*
        ├── Host: primary.ib.nite0x.com
        │     └── Primary IBKR Gateway 反向代理
        └── Host: <gateway-id>.ib.nite0x.com
              └── 对应 Gateway 实例

持久数据 ── Railway Volume
             /root/.config/ibkr-gateway-manager
```

Railway 负责公网 TLS，Go 服务在容器内部只监听 HTTP `0.0.0.0:8088`。应用仍把对外地址视为 HTTPS，因此登录 Cookie 保持 `Secure` 属性。

`*.ib.nite0x.com` 在 Railway 中只占用一个自定义域名额度，但可以承载多个一级 Gateway 主机名，例如：

- `primary.ib.nite0x.com`
- `paper.ib.nite0x.com`
- `account2.ib.nite0x.com`

它不覆盖 `foo.bar.ib.nite0x.com` 这类多层主机名。

## 3. 代码适配

原始服务假设自己直接提供 HTTPS，并要求容器内存在 TLS 证书。Railway 在边缘终止 TLS，所以增加了反向代理 TLS 终止模式。

主要改动包括：

1. 增加 `proxy_tls_terminated` / `ProxyTLSTerminated` 配置。
2. TLS 终止模式下，共享监听器在容器内使用 HTTP。
3. 公网 URL 仍使用 HTTPS，并继续生成 Secure Cookie。
4. 允许公网 `443` 映射到容器内 `8088`。
5. TLS 终止模式不再要求容器内证书和私钥。
6. `/healthz` 不依赖 Host，方便 Railway Healthcheck。
7. 管理页面和各 Gateway 仍按 Host 分流，避免不同实例的浏览器 Cookie 相互污染。
8. 增加 Railway 所需的环境变量覆盖能力。

新增或使用的环境变量：

| 变量 | 作用 |
|---|---|
| `IBKR_GATEWAY_MANAGER_LISTEN` | 管理/共享服务监听地址 |
| `IBKR_GATEWAY_MANAGER_PUBLIC_URL` | 管理页面公网 Origin |
| `IBKR_GATEWAY_SHARED_LISTEN` | 启用共享 Host 路由监听器 |
| `IBKR_GATEWAY_PROXY_PUBLIC_URL_TEMPLATE` | 根据 Gateway ID 生成公网 URL |
| `IBKR_GATEWAY_PROXY_TLS_TERMINATED` | 声明 TLS 已由 Railway 终止 |
| `IBKR_GATEWAY_MANAGER_TOKEN` | 管理 API Token |
| `IBKR_GATEWAY_PROXY_TOKENS` | Gateway ID 到 Proxy Token 的 JSON 映射 |

适配代码提交：

- `cfc438f feat: support Railway wildcard deployment`
- `361fb3f fix: remove Docker volume directive for Railway`

部署前执行过：

```sh
go test ./...
docker build -t ibkr-gateway-manager:railway-test .
```

同时进行了本地容器烟雾测试，确认：

- 任意 Host 请求 `/healthz` 都能得到 `200`；
- `Host: manager.ib.nite0x.com` 能进入管理路由；
- Gateway Host 能进入对应的 Gateway 反向代理。

## 4. GitHub 私有仓库

创建私有仓库并推送部署分支：

```sh
git switch -c codex/railway-deploy
git add .
git commit -m "feat: support Railway wildcard deployment"
git remote add origin https://github.com/nite0x/ibkr-gateway-manager.git
git push -u origin codex/railway-deploy
```

当前仓库的默认分支也是 `codex/railway-deploy`。

Railway Source 配置：

```text
Repository: nite0x/ibkr-gateway-manager
Branch:     codex/railway-deploy
Builder:    Dockerfile
Path:       Dockerfile
```

私有仓库需要 Railway GitHub App 至少具备该仓库的读取权限。若 Source 页面显示 `GitHub Repo not found`，但手动部署仍能读取 commit，通常说明基本拉取权限存在，但仓库列表或 webhook 权限不完整。为保证后续 push 自动部署，建议在 GitHub 的 Railway App 设置中明确授权这个私有仓库，并再次测试一次 push。

## 5. Railway 配置

### 5.1 服务变量

```dotenv
PORT=8088
RAILWAY_RUN_UID=0

IBKR_GATEWAY_MANAGER_LISTEN=0.0.0.0:8088
IBKR_GATEWAY_MANAGER_PUBLIC_URL=https://manager.ib.nite0x.com
IBKR_GATEWAY_SHARED_LISTEN=0.0.0.0:8088
IBKR_GATEWAY_PROXY_PUBLIC_URL_TEMPLATE=https://{id}.ib.nite0x.com
IBKR_GATEWAY_PROXY_TLS_TERMINATED=true

IBKR_GATEWAY_MANAGER_TOKEN=<随机长密钥>
IBKR_GATEWAY_PROXY_TOKENS={"primary":"<随机长密钥>"}
```

注意事项：

- `IBKR_GATEWAY_MANAGER_TOKEN` 和 `IBKR_GATEWAY_PROXY_TOKENS` 不应提交到 Git。
- `IBKR_GATEWAY_PROXY_TOKENS` 必须是合法 JSON 对象，不能使用单引号。
- 当前 Railway Volume 挂载在 `/root/...`，因此设置了 `RAILWAY_RUN_UID=0`。在非 Railway 的 Compose 部署中，镜像仍使用非 root 用户和 `/home/gateway/...`。

### 5.2 Volume

创建 Railway Volume：

```text
Name:       ibkr-gateway-manager-config
Mount path: /root/.config/ibkr-gateway-manager
```

此目录包含：

- Manager 配置文件；
- Gateway 安装目录；
- IBKR 运行配置；
- PID、锁和会话相关文件；
- 版本及回滚信息。

必须保持单副本。IBKR Gateway 是有状态进程，同一个 Volume 和同一个 IBKR Session 不适合被多个副本并发使用；Railway 也不允许带同一 Volume 的服务横向扩展。

### 5.3 Healthcheck 和运行策略

```text
Healthcheck path:    /healthz
Healthcheck timeout: 300 seconds
Replicas:            1
Region:              EU West / Amsterdam
Restart policy:      On Failure
Max retries:         10
Serverless/Sleeping: Disabled
Target port:         8088
```

禁用 Sleeping 是为了避免 IBKR 登录会话和 Java Gateway 进程被平台主动休眠。

## 6. Railway 自定义域名

在服务的 Public Networking 中添加：

```text
Domain:      *.ib.nite0x.com
Target port: 8088
```

Railway Trial 计划只有一个自定义域名额度，通配符域名作为一个域名使用，符合本部署方案。

## 7. Cloudflare DNS

Railway 最终要求三条记录。全部位于 `nite0x.com` Zone：

| 类型 | Cloudflare Name | 完整域名 | Value | Proxy |
|---|---|---|---|---|
| CNAME | `*.ib` | `*.ib.nite0x.com` | `zs67imx2.up.railway.app` | 仅 DNS |
| CNAME | `_acme-challenge.ib` | `_acme-challenge.ib.nite0x.com` | `zs67imx2.authorize.railwaydns.net` | 仅 DNS |
| TXT | `_railway-verify.ib` | `_railway-verify.ib.nite0x.com` | `railway-verify=58c19853ed5bdf6bd4b0a6674f05cd33a3eef40114632172c578453b6d74b8ef` | 仅 DNS |

必须特别注意：

- `_acme-challenge` 必须关闭 Cloudflare Proxy；
- 本例是嵌套通配符 `*.ib.nite0x.com`，主 CNAME 也使用“仅 DNS”，让 Railway 直接提供通配符证书；
- TXT 不是密钥，但必须与 Railway 页面给出的值完全一致；
- Railway 的 API/连接器在本次创建域名时只返回了两条 CNAME，遗漏了 TXT，最终以 Railway Dashboard 的 **Show DNS records** 为准。

DNS 验证命令：

```sh
dig @1.1.1.1 +noall +answer CNAME '*.ib.nite0x.com'
dig @1.1.1.1 +noall +answer CNAME _acme-challenge.ib.nite0x.com
dig @1.1.1.1 +noall +answer TXT _railway-verify.ib.nite0x.com

dig @8.8.8.8 +short TXT _railway-verify.ib.nite0x.com
```

不要只检查本机缓存。至少使用两个公共 DNS Resolver，必要时直接查询权威 DNS。

## 8. 部署与上线验证

### 8.1 观察 Railway Deployment

部署成功应满足：

1. Build 完成并成功推送镜像；
2. Container 启动；
3. Volume 日志出现 `Mounting volume`；
4. `/healthz` 通过；
5. Deployment 状态变为 `SUCCESS` / `Active`；
6. 日志出现 Gateway 安装和 Java 进程启动信息。

本次关键运行日志包括：

```text
Mounting volume on: ...
Starting Container
IBKR Gateway Manager available through shared origin https://manager.ib.nite0x.com
IBKR shared HTTP behind TLS-terminating proxy proxy listening at 0.0.0.0:8088
[IBKR] gateway installed at /root/.config/ibkr-gateway-manager/gateways/primary
[IBKR] gateway Java process started
[IBKR] authentication pending: manual authentication required
```

`authentication pending` 表示需要用户在浏览器中登录 IBKR，不表示服务启动失败。

### 8.2 公网验证

```sh
curl -sS -D - https://manager.ib.nite0x.com/healthz

curl -sS -o /dev/null \
  -w 'status=%{http_code} tls=%{ssl_verify_result}\n' \
  https://manager.ib.nite0x.com/manager/

curl -sS -D - https://primary.ib.nite0x.com/

curl -sS -o /dev/null \
  -w 'status=%{http_code} tls=%{ssl_verify_result}\n' \
  https://primary.ib.nite0x.com/healthz
```

期望结果：

| URL | 期望结果 |
|---|---|
| `manager.../healthz` | `200` |
| `manager.../manager/` | `200`，`tls=0` |
| `primary.../`（无凭据） | `401`，带 `WWW-Authenticate: Basic realm="IBKR Gateway"` |
| `primary.../healthz` | `200`，`tls=0` |

在 curl 中，`ssl_verify_result=0` 表示证书验证成功。

## 9. 访问与认证

### 9.1 管理页面

地址：

```text
https://manager.ib.nite0x.com/manager/
```

页面中的“访问密钥”使用 Railway Variables 里的：

```text
IBKR_GATEWAY_MANAGER_TOKEN
```

Token 只保存在当前浏览器 Tab 的页面状态中。

### 9.2 Gateway 浏览器登录

访问：

```text
https://primary.ib.nite0x.com/sso/Login
```

HTTP Basic Auth：

```text
Username: gateway
Password: IBKR_GATEWAY_PROXY_TOKENS 中 primary 对应的 Token
```

也可以通过管理 API 创建两分钟有效、只能使用一次的 login ticket，再跳转到 Gateway 登录页。

程序化调用可使用：

```http
Authorization: Bearer <primary-proxy-token>
```

应用会在转发给 IBKR 前移除 Manager/Gateway 的 Bearer 或 Basic 凭据。

## 10. 本次遇到的问题及解决过程

### 问题一：配置看似完成，但 Railway 没有任何 Deployment

现象：

- Railway Agent 报告仓库已经绑定并触发部署；
- `latestDeployment` 仍为 `null`；
- Deployment 列表为空；
- 服务保持 Offline。

真正原因：

Railway 页面顶部仍显示 `Apply 5 changes`。Source、Volume 和部分服务配置只是暂存状态，没有提交到 production 环境。

解决：

1. 打开 Railway Project Architecture 页面；
2. 检查是否出现 `Apply N changes`；
3. 点击 `Deploy` / `Apply changes`；
4. 再确认 Deployment 列表确实出现新的记录。

经验：

不能只相信“操作已触发”的返回值。部署操作完成的最低证据是：出现 Deployment ID，并且状态进入 `INITIALIZING`、`BUILDING` 或 `DEPLOYING`。

### 问题二：构建在约 5 秒后失败，但常规日志只有调度信息

现象：

```text
scheduling build on Metal builder "builder-yswpim"
```

之后直接 `FAILED`，连接器没有返回真正的错误。

最初曾怀疑 Railway 错用了 Railpack，并把 Builder 显式改为 Dockerfile。但第二次构建仍然失败，说明这个判断不完整。

最终在 Railway Dashboard 的 Deployment → Build Logs 中找到真正错误：

```text
dockerfile invalid: docker VOLUME at Line 16 is not supported, use Railway Volumes
```

原因：

Railway 的 Dockerfile Builder 不支持 Dockerfile 中的 `VOLUME` 指令，要求使用 Railway Volume。

解决：

从 Dockerfile 删除：

```dockerfile
VOLUME ["/home/gateway/.config/ibkr-gateway-manager"]
```

然后：

```sh
docker build -t ibkr-gateway-manager:railway-test .
git add Dockerfile
git commit -m "fix: remove Docker volume directive for Railway"
git push origin codex/railway-deploy
```

Railway 侧继续使用已经创建的 Volume，不依赖 Dockerfile 的 `VOLUME` 声明。

经验：

- 如果构建在镜像步骤开始前快速失败，必须检查 Railway UI 的完整 Build Logs；
- 连接器或聚合日志可能漏掉 Snapshot 阶段产生的校验错误；
- 修改 Builder 后仍失败时，不要继续围绕原假设重试，应寻找第一条真实错误。

### 问题三：服务部署成功，但 HTTPS 证书不匹配且域名返回 404

现象：

```text
curl: (60) SSL: no alternative certificate subject name matches target host name
```

使用 `curl -k` 时得到：

```json
{"status":"error","code":404,"message":"Application not found"}
```

Railway UI 显示：

```text
Waiting for DNS update
```

原因：

创建域名的 API 只返回了通配符 CNAME 和 ACME CNAME，没有返回 Railway Dashboard 中实际要求的第三条 TXT 所有权验证记录。

遗漏记录：

```text
TXT _railway-verify.ib
railway-verify=58c19853ed5bdf6bd4b0a6674f05cd33a3eef40114632172c578453b6d74b8ef
```

解决：

1. Railway Service Settings → Public Networking；
2. 在域名旁点击 `Show DNS records`；
3. 逐条核对 Dashboard 显示的全部记录；
4. 在 Cloudflare 补上 TXT；
5. 用 1.1.1.1 和 8.8.8.8 验证；
6. 等待 Railway 重新验证并签发证书。

经验：

域名创建接口返回的记录不能替代 Dashboard 的最终核对。看到 `Waiting for DNS update` 时，应检查 CNAME、ACME CNAME 和 TXT 三类记录。

### 问题四：DNS 已正确，但 Railway 仍短暂显示 Waiting for DNS update

原因：

Railway 可能在 TXT 创建前查询过该域名并缓存了 NXDOMAIN。即使公共 Resolver 已经查到新记录，Railway 自己的负缓存仍可能需要几分钟过期。

排查方法：

```sh
dig @1.1.1.1 +short TXT _railway-verify.ib.nite0x.com
dig @8.8.8.8 +short TXT _railway-verify.ib.nite0x.com
```

如果两个 Resolver 都返回完全一致的正确值，而且 Railway 所需的两个 CNAME 也正确，先等待 5～10 分钟，不要立刻删除并重建域名。删除重建可能生成新的验证值，反而延长恢复时间。

本次等待缓存过期后，Railway 自动完成验证和证书签发，无需重新部署应用。

### 问题五：管理域名根路径返回 404

现象：

```text
https://manager.ib.nite0x.com/  -> 404 {"error":"not found"}
```

原因：

管理页面的设计路径是 `/manager/`，根路径没有页面路由。`404` 是应用自身的预期响应，不代表 Host 分流失败。

正确地址：

```text
https://manager.ib.nite0x.com/manager/
```

排查时应同时测试：

```text
/healthz
/manager/
/management/v1/gateways
```

### 问题六：Primary 根路径返回 401

这不是故障。Gateway Proxy 在公网暴露时必须认证。

正确的未认证响应应包含：

```text
HTTP/2 401
WWW-Authenticate: Basic realm="IBKR Gateway"
```

如果未认证请求返回 `401`，而 `/healthz` 返回 `200`，说明：

- DNS 和 TLS 正常；
- Railway 已把请求转发到应用；
- Host 已正确路由到 Primary Gateway；
- Gateway Proxy 的认证保护正在工作。

### 问题七：Railway 把部分 Go 日志标为 error

运行日志里 Manager 的普通启动信息可能显示为 `severity=error`。这是因为 Go 标准 `log.Printf` 默认写入 stderr，Railway 按输出流归类，并不代表这些消息本身是错误。

应根据消息内容和 Deployment 状态判断，例如以下是正常信息：

```text
IBKR Gateway Manager available through shared origin ...
IBKR shared HTTP behind TLS-terminating proxy ...
[IBKR] gateway wrapper started ...
[IBKR] authentication pending: manual authentication required ...
```

## 11. 推荐排查顺序

遇到不可访问时，按以下顺序检查，避免同时修改多个系统：

1. **代码构建**：`go test ./...` 和本地 `docker build` 是否成功。
2. **Railway 暂存变更**：页面是否仍显示 `Apply N changes`。
3. **Deployment**：是否存在真实 Deployment ID，当前阶段是什么。
4. **Build Logs**：查找第一条失败信息，不只看最后一行。
5. **Deploy Logs**：容器、Volume、监听地址、Gateway Java 进程是否启动。
6. **Healthcheck**：Railway 是否能访问 `/healthz`。
7. **DNS 三件套**：Wildcard CNAME、ACME CNAME、Ownership TXT。
8. **证书**：普通 curl 是否通过，避免长期依赖 `-k`。
9. **Host 路由**：分别测试 manager 和具体 Gateway ID。
10. **认证语义**：区分预期 `401`、应用 `404` 与 Railway fallback `404`。

快速判断：

| 现象 | 更可能的层级 |
|---|---|
| 没有 Deployment ID | Railway 变更未应用或未真正触发 |
| BUILD_IMAGE 快速失败 | Dockerfile/Builder/Snapshot 校验 |
| Deployment SUCCESS，但域名 fallback 404 | Railway 域名未验证 |
| curl 证书主机名不匹配 | Railway 通配符证书尚未签发 |
| `/healthz` 200，Gateway `/` 401 | 正常，等待认证 |
| Manager `/` 404，但 `/manager/` 200 | 正常路径设计 |
| Gateway 502 | Gateway Java 进程未就绪、退出或上游端口异常 |

## 12. 后续运维建议

1. 定期检查 Railway 用量和 Trial 到期时间。
2. 确认 Railway GitHub App 对私有仓库具有 webhook 权限，验证 push 自动部署。
3. 不要将服务扩为多个副本。
4. 不要删除 Volume，除非已备份且确认不需要已有安装和会话。
5. 定期轮换 Manager Token 和各 Gateway Proxy Token。
6. 新增 Gateway ID 时，同时在 `IBKR_GATEWAY_PROXY_TOKENS` 中配置对应 Token。
7. 保持 `_acme-challenge.ib` 为“仅 DNS”，否则证书续期可能失败。
8. Railway 证书会自动续期；若续期异常，先检查 ACME CNAME，不要先重启应用。
9. IBKR 登录会话需要按 IBKR 的要求定期人工重新认证。

## 13. 回滚

代码层面可回滚到上一个已知提交，再重新部署：

```sh
git log --oneline
git revert <需要撤销的提交>
git push origin codex/railway-deploy
```

Railway 层面可在 Deployment History 中选择之前的成功镜像重新部署。回滚应用时保留 Volume，可以避免重新下载 Gateway，但配置格式发生破坏性变化时应先备份 Volume。

当前已知可成功构建并部署的基线提交是：

```text
361fb3f fix: remove Docker volume directive for Railway
```
