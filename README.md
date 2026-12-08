# Traio

多券商资产聚合应用的 monorepo。Core、Web、Desktop 和 Mobile 独立构建、独立版本、独立发布。

| 目录 | 职责 |
|---|---|
| [`core/`](core/) | Go API、行情、券商接入、存储；开发用 MCP 适配器 |
| [`apps/web/`](apps/web/) | React Web 与 Tauri 桌面壳 |
| [`apps/mobile/`](apps/mobile/) | Expo / React Native 移动端及其 Web 导出 |
| [`docs/`](docs/) | 架构、接口契约、开发与部署说明 |
| `design/`、`artifacts/` | 已迁入的设计参考与历史 QA 证据 |
| [`deploy/`](deploy/) | Docker 与 Compose 配置 |

## 开发

各组件使用自己的依赖和锁文件，无需安装其他端工具即可单独开发。

```bash
make deps-core server                  # Go API，127.0.0.1:38181
make deps-web                          # Web / Desktop 依赖
npm --prefix apps/web run dev:web       # 浏览器前端
npm --prefix apps/web run dev:desktop   # 编译仓库内 Core 并启动 Tauri
make deps-mobile
npm --prefix apps/mobile run ios       # 或 android / web
```

Go 版本见 `core/go.mod`；前端 CI 使用 Node 24；桌面开发另需 Rust stable 与 Tauri 系统依赖。
真实 API、登录方式和移动端服务地址配置见各端 README。

## 检查与构建

```bash
make check-core build-core
make check-web build-web
make check-desktop
make check-mobile build-mobile-web
make build-desktop                     # 下载并校验 core-release.json 固定版本
```

Core 产物在 `core/bin/`；前端导出在各端 `dist/`；桌面包在 `apps/web/src-tauri/target/release/bundle/`。
`make test` 检查 Core、Web、Mobile；桌面集成检查单独运行 `make check-desktop`。

## Docker

从仓库根目录构建，无需相邻仓库或额外 BuildKit context：

```bash
make docker-build
# 仅 Core 的镜像：
docker build -f deploy/Dockerfile.railway -t traio-core:local .
cp deploy/docker.env.example deploy/.env
# 先编辑 deploy/.env 配置登录账号等信息
docker compose --project-name traio --env-file deploy/.env -f deploy/compose.yaml up -d
```

已有部署应继续使用原来的 Compose project name 和数据卷；切换前先运行 `docker compose config` 核对卷名称。
Compose 默认只发布到 `127.0.0.1:8080`。服务端登录、Infisical 和数据库配置见 [启动配置](docs/core/startup-configuration.md)。

## 发布

| 标签 | 工作流 | 产物 |
|---|---|---|
| `vX.Y.Z` | Release Core binaries | 六平台 Core、manifest、SHA256SUMS |
| `web/vX.Y.Z` | Release web web assets | Web 静态资源压缩包 |
| `desktop/vX.Y.Z` | Release Desktop | macOS / Linux / Windows 当前 runner 架构的安装包 |
| `mobile/vX.Y.Z` | Release mobile web assets | Expo Web 导出包 |
| `server/vX.Y.Z` | Release Server image | `ghcr.io/nite0x/traio-server:vX.Y.Z`，默认 linux/amd64 |

每种标签只触发自己的发布。客户端 Release 不更新 GitHub 的 `latest` 入口；Core 下载始终指定标签。
Desktop 正式打包必须先在 `apps/web/core-release.json` 固定已发布的 Core；本地联调使用 `core/` 源码。
移动端原生签名、商店上传以及桌面签名/公证尚未接入，此次没有自动发布到应用商店或切换线上站点。

迁移过程、版本规则、部署切换及回滚见 [monorepo 运维说明](docs/monorepo.md)；本次检查结果见 [迁移验证](docs/migration-validation.md)。IBKR Gateway Manager 继续作为外部独立服务。
