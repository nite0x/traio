# Traio Web

Traio 的独立 Web 前端，基于 React、TypeScript 和 Vite，同时支持通过 Tauri 打包为桌面应用。桌面模式启动时会运行打包在应用内的 `traio-server` sidecar。

## 仓库边界

- 本仓库包含 Web UI、Web 构建配置，以及 Rust/Tauri 桌面壳、图标和桌面端构建配置。
- Go 后端保留在独立的 `traio` 仓库中，不复制到本仓库。
- 设计参考、视觉 QA 报告和截图统一保存在 [`traio-doc`](https://github.com/nite0x/traio-doc) 中。
- 桌面模式开发和打包时，`Makefile` 会从后端仓库编译 sidecar；默认后端路径为相邻目录 `../traio`。

## 环境要求

- Node.js 20+

桌面模式额外需要：

- Rust stable
- Go 1.24+
- Tauri 当前平台所需的系统依赖
- Traio 后端仓库

## 开发

安装依赖并启动 Web 前端：

```bash
npm ci
npm run dev:web
```

桌面模式需要后端仓库。当两个仓库位于同一父目录时：

```text
open/
├── traio/             # Go 后端
└── traio-web/         # 本仓库
```

安装依赖并启动桌面应用：

```bash
make deps
make dev
```

也可以分别启动 Web 或桌面模式：

```bash
npm run dev:web       # 普通浏览器，未配置 API 时进入明确的 Demo 模式
npm run dev:desktop   # Tauri，继续启动本地 sidecar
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

```bash
make check
make build
npm run build:web
npm run check
```

Web 构建产物位于 `dist/`，桌面发布产物位于 `src-tauri/target/release/bundle/`。生成的 sidecar、前端产物、Rust target 和 `node_modules` 均不会提交到 Git。
