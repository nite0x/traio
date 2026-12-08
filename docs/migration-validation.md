# Monorepo 迁移验证

本地验证日期：2026-12-08。来源 commit 见 `migration-sources.json`。

## 已通过

- 四个来源 commit 均为迁移分支 HEAD 的祖先，保留完整历史。
- Core 的 cmd/internal/go.mod/go.sum（225 文件）、Web 的 src/src-tauri/package 与锁文件（108 文件）、Mobile 的 src/入口/应用配置/package 与锁文件（21 文件）逐文件对比来源 commit，内容一致。
- 两个前端均独立执行 `npm ci` 成功，移动端原有 patch-package 补丁应用成功。
- Core：`go test ./...`、`go vet ./...`。
- Core 六平台：以 `v0.0.0-monorepo-check --allow-dirty` 构建 macOS/Linux/Windows 的 x64、ARM64，全部成功；逐项验证 manifest、文件大小与 SHA256SUMS 一致。这些是含 dirty 标记的本地验证产物，不作为正式 Release。
- Web：`make check-web`，类型检查、Vite Web 构建和 29 项现有测试全部通过。
- Desktop：`make check-desktop`，从 `core/` 本地编译 sidecar、前端生产构建、Rust/Tauri cargo check 全部通过。
- Mobile：TypeScript 类型检查、`make build-mobile-web`（Expo Web 导出）。
- CI 作用域：在临时真实 Git 仓库中验证文档、Mobile、Web、Core 四种 diff 对应的任务范围。
- 所有 GitHub Actions 配置通过 actionlint v1.7.7；维护入口文档的本地链接检查通过；`git diff --check` 通过。

## 已知限制

- `make check-mobile` 的 Expo doctor 为 20/21；原依赖中 expo、metro-runtime、expo-font、expo-secure-store、react-native 补丁版本落后于当前 SDK 推荐值。package 与锁文件均和原仓库一致，未通过忽略检查或顺带升级来隐藏此问题。该问题仍会阻止 Mobile 的完整 CI/发布检查，需要单独处理。
- 本机无 Docker，未在本地执行容器构建或启动验证；CI 已配置两类镜像构建和整包 health 检查。
- 未执行真实 GitHub Release、GHCR 推送、站点部署切换、原生安装包签名/商店发布或多平台实机验收。桌面 Core 固定版本初始仍为 null，正式发布前必须选择已存在的 Core Release。
