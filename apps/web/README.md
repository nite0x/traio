> 本文命令在 `apps/web/` 运行。统一入口与独立发布规则见 [根 README](../../README.md) 和 [monorepo 说明](../../docs/monorepo.md)。

# Traio Web

Traio 的 Web 前端，基于 React、TypeScript 和 Vite，同时支持通过 Tauri 打包为桌面应用。桌面模式启动时会运行打包在应用内的 `traio-server` sidecar。

## 仓库边界

- 本仓库包含 Web UI、Web 构建配置，以及 Rust/Tauri 桌面壳、图标和桌面端构建配置。
- Go 后端位于同一仓库的 `core/`。
- 设计参考、视觉 QA 报告和截图统一保存在 [仓库文档](../../docs/) 中。
- 桌面打包默认下载 Core 仓库指定版本的二进制并校验 SHA-256，只需本目录及仓库配置。
- 本地联调模式会从 `core/` 编译 sidecar；默认后端路径为 `../../core`。

## 环境要求

- Node.js 20.19+（或 22.12+）

桌面模式额外需要：

- Rust stable
- Tauri 当前平台所需的系统依赖

仅本地编译 Core 时需要源码和其 `go.mod` 指定的 Go 版本。

## 开发

安装依赖并启动 Web 前端：

```bash
npm ci
npm run dev:web
```

以下命令在 `apps/web/` 目录运行，桌面联调直接编译同一仓库的 `core/`。

安装依赖并启动桌面应用：

```bash
make deps
make dev
```

也可以分别启动 Web 或桌面模式：

```bash
npm run dev:web       # 普通浏览器，未配置 API 时进入明确的 Demo 模式
npm run dev:desktop   # 重新编译本地 Core，再启动 Tauri
```

Web 模式连接真实服务时设置 `VITE_API_BASE` 和 `VITE_DEMO_MODE=false`。
服务端 Web 版本支持内置账号或 OIDC Session 登录。`VITE_API_TOKEN` 仅供可信本地调试使用，不能写入公网构建产物。
页面不会在浏览器中调用 Tauri API，也不会启动 sidecar。

后端位于其他位置时：

```bash
make dev TRAIO_BACKEND_DIR=/absolute/path/to/traio
```

开发模式使用 `127.0.0.1:38181`；生产包让系统为 sidecar 分配空闲 loopback 端口，并从运行目录发现实际 API 地址。Tauri 会自动启动 sidecar，并通过本地 API token 保护 HTTP 和 WebSocket 接口。桌面包仅包含 `traio-server`，不携带或启动 MCP 服务。

## 构建与检查

### 使用预编译 Core 打包（只需本目录及仓库配置）

先安装依赖，在 `core-release.json` 中把 `version` 设置为已经发布的固定标签。
也可以通过环境变量临时指定：

```bash
npm ci
CORE_VERSION=v0.1.0 npm run build:desktop
# macOS/Linux 上也可以：
make build CORE_VERSION=v0.1.0
```

PowerShell 中使用 `$env:CORE_VERSION="v0.1.0"`，再执行 `npm run build:desktop`。
上述版本号是示例，需先在 `nite0x/traio` 发布对应标签；当前配置 `version: null`
会明确提示选择版本，不会自动选择 `latest` 或使用目录里的旧 Core。

脚本按 Rust host target 下载 `core-manifest.json`、`SHA256SUMS` 和对应二进制，
验证仓库、版本、提交、平台、大小及 SHA-256 后写入 `src-tauri/binaries/`。
后续构建可离线复用匹配版本且重新校验通过的缓存；`CORE_REFRESH=1` 可强制重新下载。
下载或校验失败会中止构建，本地编译产物不能冒充下载缓存。

公开仓库直接通过 HTTPS 下载，不需要 Go 或 GitHub CLI。私有仓库先 `gh auth login`，
再设置 `CORE_USE_GH=1`，脚本会通过 GitHub CLI 下载；CI 也可提供只读 `GH_TOKEN`。

可以单独准备 Core，或指定目标架构（本机仍需具备该目标的 Rust 和系统构建工具）：

```bash
CORE_VERSION=v0.1.0 npm run prepare:core
CORE_VERSION=v0.1.0 npm run build:desktop -- --target aarch64-apple-darwin
```

支持 macOS、Linux GNU、Windows MSVC 的 x64/ARM64 六个 target；暂不支持
`universal-apple-darwin` 和 musl。脚本会明确拒绝未发布的目标。

### 从本地源码打包和检查

```bash
make check
make build-local
# 或 npm run build:desktop:local
npm run test:packaging
npm run build:web
npm run check
```

`TRAIO_BACKEND_DIR` 可以覆盖后端源码路径。`make check` 和 CI 仍编译本地源码，
不依赖已经发布的 Core。正式打包入口是 `make build` / `npm run build:desktop`；
直接调用 `tauri build` 会绕过 Core 准备和校验，应使用上述包装命令。

Web 构建产物位于 `dist/`，桌面发布产物位于 `src-tauri/target/release/bundle/`。生成的 sidecar、前端产物、Rust target 和 `node_modules` 均不会提交到 Git。
安装包资源中包含 `core-build.json`，可追溯本次 Core 来源、版本、commit 和 SHA-256；
本地构建还会记录是否包含未提交修改。
