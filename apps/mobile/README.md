> 本文命令在 `apps/mobile/` 运行。统一入口与独立发布规则见 [根 README](../../README.md) 和 [monorepo 说明](../../docs/monorepo.md)。

# Traio 多券商聚合应用

基于 React Native + Expo 的只读多券商资产聚合 MVP，按 iPhone 16 Pro（402 × 874）设计稿实现。

## 已实现

- 总览：总资产、当日盈亏、现金入口、券商占比、金额隐藏与下拉刷新
- 持仓：券商筛选、合并持仓列表、单行手风琴展开、持仓详情跳转
- 现金：按货币和按券商拆分、闲置现金提示
- 交易：Core 统一活动时间线、服务端分页、账户/类型筛选、原币分录、修订详情与有权限的历史同步
- 设置：账户状态、安全开关、更新授权和添加账户反馈
- Expo iOS / Android / Web 运行支持

## 本地运行

```bash
npm install
npm run ios
```

也可以运行 `npm run android` 或 `npm run web`。

## 校验

```bash
npm run check
npx expo export --platform web
```

App 默认连接 `https://traio-app.nite0x.com`。可以在“设置与安全 → 服务端”中测试并保存
自定义 Core 地址和 API Token；原生端 Token 使用系统安全存储，Web 端保存在浏览器本地存储。
线上 Core 当前使用密码认证，App 会在启动时读取 `/auth/mode` 并显示对应登录界面；也可以
直接配置 API Token。登录前同样可以修改服务端配置。

开发时也可以通过环境变量提供首次启动的默认配置：

```bash
EXPO_PUBLIC_TRAIO_API_BASE=http://127.0.0.1:38181 \
EXPO_PUBLIC_TRAIO_API_TOKEN=your-local-token \
npm run ios
```

只有需要展示本地样例时才显式设置 `EXPO_PUBLIC_TRAIO_DEMO_MODE=true`。默认始终读取 Core；
接口空数据、错误、不支持或未配置时不会回退到演示交易。

真机调试需要将 `127.0.0.1` 替换为运行 Core 的局域网地址。App 内保存的配置优先于
环境变量；点击“恢复默认”会回到环境变量或线上默认域名。App 的 API client 与桌面端
共用同一套 Core 契约，覆盖认证、工作区、关注列表、行情、聚合资产、券商连接、同步、
IBKR Gateway、设置和服务状态等接口。

界面当前会直接使用以下真实数据：

- 总览、持仓和现金并行读取 `/api/v1/portfolio/*`，下拉刷新先触发同步；
- 持仓详情读取 `/api/v1/portfolio/positions/:position_id`；
- 设置页读取券商连接、同步状态与服务端设置，并支持重新授权和立即同步；
- 交易页读取 `/api/v1/transactions`、详情、修订和覆盖接口，并跟踪有权限用户创建的历史同步任务；
- 配置 Core 后不会再回退到本地演示资产或演示交易。

## 文档与设计资产

设计参考和视觉 QA 截图分别保存在仓库根目录的 [design/traio-app/](../../design/traio-app/) 与 [artifacts/traio-app/](../../artifacts/traio-app/) 目录。本仓库的 `assets/` 仅保留应用运行和打包所需资源。
