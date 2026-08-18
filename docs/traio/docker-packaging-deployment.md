# Traio Docker 打包与部署说明

本文档说明如何将 Traio 的 Web 前端与 Go 服务打包为一个 Docker 镜像，并使用 Docker Compose 完成启动、验证、离线分发、升级、回滚和数据备份。

## 1. 打包产物与运行结构

Docker 构建使用两个相邻的源码仓库：

```text
open/
├── traio/           # Go 服务、Dockerfile、compose.yaml
└── traio-desktop/   # React Web 前端
```

`traio/Dockerfile` 是多阶段构建：

| 阶段 | 基础镜像 | 作用 |
|---|---|---|
| `web-build` | Node.js 22 | 从 `traio-desktop` 安装依赖并执行 `npm run build:web` |
| `server-build` | Go 1.26 | 编译 Linux 静态二进制 `traio-server` |
| `runtime` | Debian Bookworm Slim | 装入服务端二进制、Web 静态文件、Java 运行时和健康检查工具 |

最终镜像中的关键路径：

```text
/usr/local/bin/traio-server  # 服务入口
/opt/traio/web               # Web 静态资源
/var/lib/traio               # SQLite、Token、配置和 IBKR Gateway 运行数据
```

容器以非 root 用户 `10001:10001` 运行，监听 `0.0.0.0:8080`。根文件系统只读，只有 `/var/lib/traio` 数据卷和 `/tmp` tmpfs 可写。

> 标准镜像只包含核心服务和 Web 前端，不包含独立部署的 MCP 服务，也不打包 `third_party/clientportal.gw`。IBKR Gateway 可在运行时下载或使用另外挂载的安装目录。

## 2. 环境要求

- Docker Engine 或 Docker Desktop，且支持 BuildKit。
- Docker Buildx 与 Docker Compose v2。
- `traio` 和 `traio-desktop` 位于同一父目录。
- 构建机器能够访问 npm、Go Module 和 Debian 软件源。
- 目标服务器建议至少保留镜像、数据卷和备份所需的磁盘空间。

检查工具：

```bash
docker version
docker buildx version
docker compose version
```

所有构建命令都应在 `traio` 仓库根目录执行。

## 3. 构建镜像

### 3.1 构建当前机器可运行的镜像

```bash
cd /path/to/open/traio

docker buildx build \
  --build-context frontend=../traio-desktop \
  --tag traio-server:local \
  --load \
  .
```

`frontend` 是 Dockerfile 使用的 BuildKit 命名上下文，不能省略。`--load` 会把构建结果载入本机 Docker 镜像库。

### 3.2 为指定服务器架构构建

常见云服务器使用 `linux/amd64`：

```bash
docker buildx build \
  --platform linux/amd64 \
  --build-context frontend=../traio-desktop \
  --tag traio-server:20260818 \
  --load \
  .
```

ARM64 服务器改用：

```bash
docker buildx build \
  --platform linux/arm64 \
  --build-context frontend=../traio-desktop \
  --tag traio-server:20260818-arm64 \
  --load \
  .
```

在 Apple Silicon 上构建 EC2 常用的 amd64 镜像时，Buildx 会通过跨架构模拟完成构建，耗时通常高于本机架构构建。

### 3.3 覆盖构建版本

Dockerfile 默认使用 Node.js 22 和 Go 1.26。如需固定具体版本，可以传入构建参数：

```bash
docker buildx build \
  --platform linux/amd64 \
  --build-arg NODE_VERSION=22 \
  --build-arg GO_VERSION=1.26 \
  --build-context frontend=../traio-desktop \
  --tag traio-server:20260818 \
  --load \
  .
```

### 3.4 发布多架构镜像到镜像仓库

多架构镜像不能用 `--load` 一次载入本机，应直接推送到镜像仓库：

```bash
docker login registry.example.com

docker buildx build \
  --platform linux/amd64,linux/arm64 \
  --build-context frontend=../traio-desktop \
  --tag registry.example.com/traio/traio-server:20260818 \
  --tag registry.example.com/traio/traio-server:latest \
  --push \
  .
```

## 4. 本地启动与验收

### 4.1 准备环境变量

```bash
cp docker.env.example .env
chmod 600 .env
```

至少修改以下配置：

```dotenv
TRAIO_IMAGE=traio-server:local
TRAIO_AUTH_MODE=password
TRAIO_BOOTSTRAP_ADMIN_USERNAME=owner
TRAIO_BOOTSTRAP_ADMIN_PASSWORD=替换为足够长的随机密码
TRAIO_COOKIE_SECURE=false
```

内置密码只用于首次创建 Owner，数据库保存的是 Argon2id Hash，不保存明文。首次成功启动并确认能够登录后，可以从 `.env` 删除初始化用户名和密码。不要提交 `.env`。

如需在 Compose 配置中检查变量是否正确展开，可执行：

```bash
docker compose --env-file .env config
```

该命令的输出可能包含密钥，不要将输出粘贴到工单、聊天或公开日志。

### 4.2 启动服务

```bash
docker compose up -d --no-build
docker compose ps
curl --fail http://127.0.0.1:8080/health
```

浏览器打开 `http://127.0.0.1:8080`。Compose 默认只发布到宿主机回环地址 `127.0.0.1:8080`，不会直接暴露到局域网或公网。

### 4.3 验收清单

- `docker compose ps` 显示容器为 `running` 和 `healthy`。
- `/health` 返回成功状态。
- Web 首页可以打开，刷新前端子路由不会返回 404。
- 使用初始化 Owner 能够登录。
- 创建或修改配置后，重启容器数据仍然存在。
- 如使用 IBKR Gateway，确认 Java 进程、登录页和连接状态正常。

查看日志：

```bash
docker compose logs --tail=200 traio
docker compose logs -f traio
```

停止或重新启动：

```bash
docker compose stop
docker compose start
```

删除容器但保留数据卷：

```bash
docker compose down
```

> 不要随意执行 `docker compose down -v`；`-v` 会删除保存 SQLite、Token、配置和 Gateway 数据的 `traio-data` 卷。

## 5. 离线分发到服务器

### 5.1 导出镜像

```bash
docker save traio-server:20260818 | gzip > traio-server-20260818-linux-amd64.tar.gz
```

传输镜像与部署配置：

```bash
ssh ubuntu@SERVER 'mkdir -p ~/traio-deploy'
scp \
  traio-server-20260818-linux-amd64.tar.gz \
  compose.yaml \
  docker.env.example \
  ubuntu@SERVER:~/traio-deploy/
```

### 5.2 在服务器加载并启动

```bash
ssh ubuntu@SERVER
cd ~/traio-deploy

gunzip -c traio-server-20260818-linux-amd64.tar.gz | docker load
cp docker.env.example .env
```

编辑 `.env`，将镜像名和首次启动凭证改为实际值：

```dotenv
TRAIO_IMAGE=traio-server:20260818
TRAIO_BOOTSTRAP_ADMIN_PASSWORD=替换为足够长的随机密码
```

然后启动并验证：

```bash
docker compose up -d --no-build
docker compose ps
curl --fail http://127.0.0.1:8080/health
```

## 6. 生产环境接入

### 6.1 HTTPS 反向代理

生产环境建议保持 Compose 的 `127.0.0.1:8080:8080`，由同一台服务器上的 Nginx、Caddy 或云负载均衡器提供 HTTPS。不要直接把 Traio 容器端口改为 `0.0.0.0:8080` 并暴露到公网。

通过 HTTPS 访问时至少设置：

```dotenv
TRAIO_COOKIE_SECURE=true
TRAIO_ALLOWED_API_HOSTS=traio.example.com
```

反向代理需要保留原始 `Host`、`X-Forwarded-Proto`，并支持 WebSocket Upgrade。

### 6.2 IBKR 登录代理

如需通过服务域名登录容器内的 IBKR Gateway，为 API 和 IBKR 登录代理准备两个独立 HTTPS Origin：

```dotenv
TRAIO_ALLOWED_API_HOSTS=alice.traio.example.com
TRAIO_IBKR_PROXY_URL=https://alice-ibkr.traio.example.com
```

两个域名均反向代理到同一个 Traio 容器的 `8080` 端口，并保留原始 `Host`。不要将 Gateway 的 `5680` 端口发布到宿主机或公网。

### 6.3 使用 OIDC

启用企业登录时配置：

```dotenv
TRAIO_AUTH_MODE=oidc
TRAIO_OIDC_ISSUER_URL=https://id.example.com
TRAIO_OIDC_CLIENT_ID=traio
TRAIO_OIDC_CLIENT_SECRET=替换为客户端密钥
TRAIO_OIDC_REDIRECT_URL=https://traio.example.com/auth/callback
TRAIO_SESSION_TTL=12h
TRAIO_COOKIE_SECURE=true
```

OIDC Issuer、Client ID 和 Redirect URL 缺少任意一项时，服务端会拒绝启动。

### 6.4 使用 Compose Secret 保存初始化密码

直接写入 `.env` 的环境变量可通过容器元数据被主机管理员查看。需要文件型 Secret 时，可新建不提交 Git 的 `compose.override.yaml`：

```yaml
services:
  traio:
    environment:
      TRAIO_BOOTSTRAP_ADMIN_PASSWORD: ""
      TRAIO_BOOTSTRAP_ADMIN_PASSWORD_FILE: /run/secrets/bootstrap_admin_password
    secrets:
      - bootstrap_admin_password

secrets:
  bootstrap_admin_password:
    file: ./secrets/bootstrap_admin_password.txt
```

创建 `secrets/bootstrap_admin_password.txt` 并限制宿主机文件权限后，再执行 `docker compose up -d`。首次初始化完成后可移除该 Secret 配置。

## 7. 数据持久化与备份

Compose 使用命名卷 `traio-data` 挂载到 `/var/lib/traio`，其中包含 SQLite 数据库、认证数据、API Token、配置和受管 Gateway 运行目录。重新创建容器不会删除命名卷。

为保证 SQLite 备份一致性，建议先停止服务再归档数据：

```bash
mkdir -p backups
docker compose stop traio

docker run --rm \
  --volumes-from "$(docker compose ps --all -q traio)" \
  -v "$PWD/backups:/backup" \
  alpine:3.22 \
  tar -czf /backup/traio-data-backup.tar.gz -C /var/lib/traio .

docker compose start traio
```

将备份文件复制到异机或对象存储，并定期验证归档可以解压。恢复前应再次停止服务，备份当前数据，并确认目标镜像与数据库版本兼容。

## 8. 升级与回滚

不要只使用不可追踪的 `latest` 标签。每次发布使用唯一版本标签，并在升级前备份数据。

升级流程：

```bash
# 已预先构建、加载或拉取 traio-server:20260819
# 将 .env 中的 TRAIO_IMAGE 改为 traio-server:20260819

docker compose up -d --no-build
docker compose ps
curl --fail http://127.0.0.1:8080/health
docker compose logs --tail=200 traio
```

如新版本验证失败，将 `.env` 的 `TRAIO_IMAGE` 改回上一个镜像标签，再次执行 `docker compose up -d --no-build`。如果新版本已经执行不可逆数据库迁移，仅切换旧镜像可能不安全，应使用升级前备份恢复。

清理旧镜像前先确认当前容器使用的镜像：

```bash
docker compose images
docker image ls traio-server
```

## 9. 常用环境变量

| 变量 | Compose 默认值 | 说明 |
|---|---|---|
| `TRAIO_IMAGE` | `traio-server:local` | Compose 使用的镜像名和标签 |
| `TRAIO_DEPLOYMENT_MODE` | `server` | Docker 固定使用服务端模式 |
| `TRAIO_LISTEN_ADDR` | `0.0.0.0:8080` | 容器内监听地址 |
| `TRAIO_RUNTIME_DIR` | `/var/lib/traio` | 持久化运行目录 |
| `TRAIO_WEB_DIR` | `/opt/traio/web` | Web 静态文件目录 |
| `TRAIO_AUTH_MODE` | `password` | `password` 或 `oidc` |
| `TRAIO_BOOTSTRAP_ADMIN_USERNAME` | 空 | 首次创建 Owner 的用户名 |
| `TRAIO_BOOTSTRAP_ADMIN_PASSWORD` | 空 | 首次创建 Owner 的密码 |
| `TRAIO_BOOTSTRAP_ADMIN_PASSWORD_FILE` | 空 | 初始化密码文件的容器内路径 |
| `TRAIO_COOKIE_SECURE` | `false` | HTTPS 部署必须改为 `true` |
| `TRAIO_SESSION_TTL` | `12h` | 登录会话有效期 |
| `TRAIO_ALLOWED_API_HOSTS` | 空 | 允许访问 API 的 Host，多个值用逗号分隔 |
| `TRAIO_IBKR_PROXY_URL` | 空 | IBKR 登录代理的独立 HTTPS Origin |
| `TRAIO_IBKR_GATEWAY_LIFECYCLE` | `managed` | Docker 中由服务管理 Gateway 生命周期 |

完整可配置项以 `traio/docker.env.example` 和 `traio/compose.yaml` 为准。

## 10. 常见问题

### `frontend` 构建上下文不存在

典型原因是两个仓库不在同一父目录，或构建时遗漏：

```bash
--build-context frontend=../traio-desktop
```

确认 `../traio-desktop/package.json` 存在，并从 `traio` 根目录执行命令。

### Dockerfile 不识别命名上下文或缓存挂载

请使用 `docker buildx build`，并升级 Docker/Buildx。该 Dockerfile 使用 BuildKit Dockerfile 1.7 语法和 `RUN --mount=type=cache`。

### 容器出现 `exec format error`

镜像架构与服务器不一致。通过以下命令核对：

```bash
uname -m
docker image inspect traio-server:20260818 --format '{{.Architecture}}/{{.Os}}'
```

`x86_64` 服务器应构建 `linux/amd64`，`aarch64` 服务器应构建 `linux/arm64`。

### 容器启动后不健康

```bash
docker compose ps
docker compose logs --tail=200 traio
docker inspect --format '{{json .State.Health}}' "$(docker compose ps -q traio)"
```

重点检查初始化账号配置、OIDC 必填项、端口占用、数据卷权限和数据库错误。

### `/var/lib/traio` 写入失败

镜像以 UID/GID `10001:10001` 运行。默认命名卷会由 Docker 正确初始化；如果改成宿主机目录绑定挂载，需要确保该目录可由 `10001:10001` 写入。不要通过改回 root 用户规避权限配置。

### 前端能够打开但 API 或 WebSocket 不通

镜像内 Web 前端默认同源访问 `/api/v1`。检查反向代理是否保留 `Host` 和 `X-Forwarded-Proto`，是否转发 WebSocket Upgrade，以及 `TRAIO_ALLOWED_API_HOSTS` 是否包含浏览器实际访问的主机名。

## 11. 发布前检查

```bash
docker buildx build \
  --platform linux/amd64 \
  --build-context frontend=../traio-desktop \
  --tag traio-server:release-candidate \
  --load \
  .

TRAIO_IMAGE=traio-server:release-candidate docker compose config --quiet
TRAIO_IMAGE=traio-server:release-candidate docker compose up -d --no-build
curl --fail http://127.0.0.1:8080/health
docker compose ps
```

确认健康检查、登录、数据持久化、WebSocket 和所需券商连接均正常后，再导出或推送正式标签。
