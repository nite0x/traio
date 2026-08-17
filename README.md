# Traio 多券商聚合应用

基于 React Native + Expo 的只读多券商资产聚合 MVP，按 iPhone 16 Pro（402 × 874）设计稿实现。

## 已实现

- 总览：总资产、当日盈亏、现金入口、券商占比、金额隐藏与下拉刷新
- 持仓：券商筛选、合并持仓列表、单行手风琴展开、持仓详情跳转
- 现金：按货币和按券商拆分、闲置现金提示
- 交易：统一时间线和买入 / 卖出 / 分红筛选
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

未配置服务端地址时使用本地 mock 数据。连接 Traio Core 时设置：

```bash
EXPO_PUBLIC_TRAIO_API_BASE=http://127.0.0.1:38181 \
EXPO_PUBLIC_TRAIO_API_TOKEN=your-local-token \
npm run ios
```

真机调试需要将 `127.0.0.1` 替换为运行 Core 的局域网地址。App 会并行读取
`/api/v1/portfolio/overview`、`/api/v1/portfolio/positions` 和
`/api/v1/portfolio/cash`；下拉刷新时调用 `/api/v1/portfolio/sync`。持仓接口只返回
服务端按 `instrument_id` 聚合后的统一持仓，不再消费券商原始持仓或旧 snapshot 响应。

## 文档与设计资产

设计参考和视觉 QA 截图统一保存在 [`traio-doc`](https://github.com/nite0x/traio-doc) 的 `design/traio-app/` 与 `artifacts/traio-app/` 目录。本仓库的 `assets/` 仅保留应用运行和打包所需资源。
