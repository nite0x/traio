# Monorepo 开发与发布

## 边界

主仓库为 `nite0x/traio`。Core、Web/桌面壳、移动端、文档合仓；Go module、两个 npm package 和 Cargo package 保持独立。第一轮不引入 JS workspace 或共享 UI/API 包，不改业务实现与接口。

根 Makefile 提供便捷入口；每个组件仍能在自己的目录直接构建。只开发 Core 不需要 Node/Rust，只开发移动端不需要 Go/Rust。前端各自保留锁文件与依赖版本。

## 历史与迁移基准

准确的四个来源提交见 [migration-sources.json](migration-sources.json)。Core 先通过独立提交移动，其他三个仓库使用 `git subtree add` 导入，未 squash 或重写来源历史。文档再通过独立移动整理目录，历史截图全部保留，未做历史瘦身。追查迁移前路径可以使用 `git log --follow` 或直接检出来源提交。

旧仓库与旧 Releases 保留；迁移提交不会自动迁移 Issues、PR、Secrets、Webhook 或托管平台连接。旧仓库暂不归档，待新仓库在线验收后再处理。

## CI

`scripts/ci-scope.py` 根据完整 Git diff 判断影响范围；首次推送、手工与定期运行检查全部组件。Core 改动保守触发所有客户端和容器检查；Web 改动触发 Web、桌面和整包容器；Mobile 改动只触发移动端；文档改动跳过构建，但运行秘密扫描。根配置改动检查全部组件。

分支保护应使用固定的 `CI / required` 汇总任务。各作用域任务失败或取消均会阻止汇总成功。前端和 Rust 的审计分别在对应任务运行；秘密扫描覆盖整个仓库。

## 版本与发布

- Core：保留 `vX.Y.Z` 标签、六平台文件名、`core-manifest.json` 与 SHA-256 协议。
- Web：`web/vX.Y.Z` 必须匹配 `apps/web/package.json`。
- Desktop：`desktop/vX.Y.Z` 必须同时匹配 Tauri 配置和 Cargo package 版本。
- Mobile：`mobile/vX.Y.Z` 必须匹配 Expo `app.json`，当前自动产物仅为 Expo Web 导出。原生端继续在 `apps/mobile/` 使用 Expo 工具；签名和商店发布后续单独配置。
- Server：`server/vX.Y.Z` 构建该标签下 Core + Web 的 linux/amd64 镜像，推送 GHCR 的独立版本标签，不更新 `latest`。

各标签只发布自己的产物；发布前必须让该提交的 CI 通过。客户端工作流将构建与发布分开，所有目标成功后才创建 Release，预发布标签标记 prerelease，客户端不占用 GitHub latest。桌面三系统工作流按 runner 原生架构构建，尚未接入签名/公证，也不代表全部六个平台已实机验证。

Core 版本不随客户端自动升级。桌面正式发布前必须在 `apps/web/core-release.json` 固定已经存在的 Core 标签；当前初始值 `null` 会明确阻止正式打包。下载继续检查来源、版本、commit、目标、大小和 SHA-256。本地联调默认编译 `../../core`，可通过 `TRAIO_BACKEND_DIR` 覆盖。

Web/Mobile 导出包内含 `build-info.json`，记录组件、标签和 commit。桌面包内保留 `core-build.json`。Server OCI 标签记录整包源码 commit；该 commit 可同时定位 Core 与 Web 源码。

## 部署切换

合仓不自动切换任何线上服务。切换前逐项核对：

1. Web 站点连接主仓库，项目根目录设置 `apps/web`；移动端 Web 站点设置 `apps/mobile`。分别保留原环境变量、域名和发布策略，使用各端 `vercel.json`。
2. 核对平台构建忽略规则，只让对应应用及其依赖变化触发部署；无需变动 API 域名。
3. Railway 使用仓库根作为构建上下文，Dockerfile 路径为 `deploy/Dockerfile.railway`；配置、数据库、域名保持原值。
4. Docker 整包从根构建 `docker build -f deploy/Dockerfile .`，不再传 `--build-context frontend=...`。
5. Compose 配置移至 `deploy/`。已有部署必须保持原 project name、volume 名称、环境文件和数据库，先用 `docker compose config` 核对。不要因为目录变化新建空数据库卷。
6. 先建立预览并验证登录、账户/持仓、历史记录、同步，以及 WebSocket；再切换正式构建来源。
7. 验收后才停止旧仓库写入、更新其 README 并归档。

平台项目根目录、凭证、签名配置及分支保护需要在对应服务配置；本地迁移没有执行这些外部变更。

## 回滚

源码迁移在专用分支进行，迁移前 `main` 和来源仓库不变。部署回滚时使用之前的镜像摘要、站点部署或安装包，保留原配置与数据卷。此次没有数据库结构迁移。旧 Core Releases 继续作为固定下载来源，不删除、不覆盖。

## 后续共享代码

合仓稳定后再抽取 `packages/api-client`，先统一接口类型、请求封装与错误模型，保留浏览器 Session、桌面本地 Token、移动安全存储各自的适配。单独评估 workspace；不与此次目录迁移混在一个改动中。
