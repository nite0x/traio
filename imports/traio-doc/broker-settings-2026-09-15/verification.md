# Schwab 与 Alpaca 设置重构验证

日期：2026-09-15

## 实现

- 设置页复用现有 IBKR 的摘要卡与右侧设置面板设计方向。
- Schwab 分为应用配置、账户授权两步；已授权时收起回调表单；重新授权不再提交配置保存请求。
- Alpaca 根据实际 API 地址显示实盘、模拟盘或自定义连接；选择标准环境时自动填入地址。
- API Key / Secret 与 Client ID / Secret 均不回填。保存已有配置时，两项留空保留原凭据；替换必须成对提交。
- Alpaca 使用后端 authenticated 字段判断连接，不把 configured 当作成功。配置保存成功与账户验证失败分别反馈。
- 设置主体拆为 SchwabSettingsPanel、AlpacaSettingsPanel，共享摘要、侧栏与反馈组件；删除旧表单样式。

## 已通过

- npm run build:web（包含 TypeScript 编译）。
- node scripts/check-broker-settings.mjs：环境识别、凭据成对校验、URL 约束、账户掩码。
- node scripts/check-ibkr-settings.mjs：IBKR 账户归并、来源优先级、覆盖范围与部分失败状态回归。
- git diff --check。
- 浏览器：已连接摘要、Schwab 首次配置到授权、重新授权与回调完成、Alpaca 首次表单、凭据部分输入阻止提交、切换模拟盘后地址和标签更新、留空保留凭据、保存失败保留表单、保存成功但账户验证失败的明确提示。
- 1440×1024 桌面与 390×844 手机视觉检查；原生 dialog 可通过 Escape 关闭并再次打开。
- 测试请求记录确认重新授权未调用配置保存，模拟盘保存使用 paper-api 地址，保留凭据时发送两个空字段。

## 范围与限制

交互测试使用 127.0.0.1:1422 与本机 38291 虚构 API；未更改真实券商配置，未提交真实授权或金融操作。localhost 上实际应用仅只读确认新版摘要已加载。本轮没有后端改动。

补拍侧栏及额外控制台检查时，浏览器自动审批因服务容量不足拒绝操作，因此未将这些额外检查计入通过项。临时浏览器尺寸已重置。以下现有截图来自虚构数据测试环境。

- desktop-summary.png：桌面摘要卡。
- mobile-summary.png：手机摘要卡。
- mobile-alpaca.png：手机首次配置侧栏。
