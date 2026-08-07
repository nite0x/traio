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

当前使用本地 mock 数据，不包含真实券商授权、后端同步或持久化。
