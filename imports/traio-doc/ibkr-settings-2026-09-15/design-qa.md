# IBKR 账户设置收敛：实现与验证

日期：2026-09-15

## 范围

在现有 traio-web 设置页实现已选效果图，接入现有账户、连接、同步状态和历史任务 API。后端在 traio 中区分自动调度与显式更新，并增加 IBKR 独立自动更新偏好。没有提交、部署或访问真实券商账户。

## 视觉依据与证据

- Source visual truth: `/Users/nite/.codex/generated_images/01a0a3db-a89f-7ed3-bc72-2854ff121fc6/exec-15e5435e-c061-40bd-a78f-a0be55e1eb1d.png`，1586 × 992 像素。此图为两个界面状态并列的设计展示板，不是完整应用截图。
- Implementation screenshots: 当前目录 `desktop-account.png`、`desktop-settings.png`（1440 × 1024）；`mobile-account.png`、`mobile-settings.png`（390 × 844）。
- Viewport: 桌面 CSS 1440 × 1024；手机 CSS 390 × 844。最终文件由原始浏览器截图保存，1:1 像素密度，无缩放、裁切或图片重绘。
- State: 同一示例账户关联 Gateway 与 Flex；健康状态；设置面板打开/关闭。手机验证包含仅 Flex 和部分完成状态。
- Full-view comparison: 对比设计展示板与实际账户页、抽屉整体截图；现有应用侧栏与其他券商设置保留，设计的双状态并列演示落实为账户页加按需展开的抽屉。
- Focused comparison: 对比账户名称和健康状态、两条数据更新行、自动更新开关、主按钮、报表两项默认输入、高级设置与管理链接。内容均可从原始截图直接清晰读取，无需额外裁切。

## 五项视觉检查

1. 字体：沿用项目 PingFang/系统无衬线字族，标题 24px、账户标题 17px、行标题 16px，次要文字 12–14px；手机标题和账户名称按可用宽度调整。
2. 间距：桌面账户面板 30px 内边距、轻分隔行、66px 账户图标区域；设置抽屉 470px 宽；手机抽屉占满宽度，无横向溢出。
3. 颜色：沿用项目暖白背景、浅灰边线、深绿主操作和健康状态；警告独立使用黄色/错误文字，非仅靠颜色表达。
4. 图标与图像：沿用现有 Lucide 图标库，无需新增栅格图像资产；未把整个效果图作为界面背景。
5. 文案：日常视图没有 Manager Token、Gateway 地址、NAV ID 或大段报表字段说明；日期来自 API，不虚构下次运行时间。只有 Gateway 近期成交时，不标为完整历史报表。

## 修复历史

- P2：桌面卡片间距受到原有 settings-card 样式覆盖。提高 IBKR 样式选择器优先级；最终 desktop-account.png 中各区块紧凑一致。
- P2：390px 下账户名称和状态竞争同一行，导致不合理换行。账户标题改为两列网格，状态固定到第二列下一行；mobile-account.png 已确认修复。
- P2：抽屉关闭时焦点未回到打开按钮。关闭时恢复原焦点，并避免 React StrictMode 清理阶段的 close 事件误关闭新抽屉；全新页面验证 Escape 后焦点回到“连接设置”。
- 取证修正：旧截图导出接口曾输出不同于 CSS viewport 的宽度；最终四张图片改为直接保存已观察的原始浏览器截图。390px DOM scrollWidth 也是 390。
- 开发期热更新增加 hook 曾留下历史控制台错误；全新标签页正常挂载和交互后无 error/warn 日志。

## 行为验证

浏览器使用独立本机模拟 API 和示例账户，未使用真实 Token 或真实 IBKR 数据。

- 同一 account id 经两个连接返回，日常页面仅显示一次。
- 已保存报表直接编辑；Token 留空请求不包含 flex_token；原 NAV ID 和回填日期保留。
- 自动更新开关仅写 broker_sync.ibkr_enabled，原 broker_sync.enabled 保持不变。
- 暂停后“立即更新”仍分别调用 Gateway/Flex 账户更新与历史任务。
- Gateway 失败后 Flex 任务仍完成，失败提示保留，结果不会笼统声称全部成功。
- 登录过期出现重新登录入口；认证恢复后自动继续更新。
- 部分历史结果显示待核对；未解析的下载不视为已就绪；Gateway 近期成交不冒充完整历史。
- 首次添加报表后自动更新，表单清空 Token；仅 Flex 模式不强制连接 Gateway。
- 非数字 Query ID 禁止提交；高级配置保持折叠。
- 账户历史链接进入交易页并选中对应账户。
- 桌面、390px 手机抽屉均可访问主操作；Escape 关闭后恢复焦点。

## 自动检查

- `npm run build:web`：通过。
- `node scripts/check-ibkr-settings.mjs`：通过，覆盖账户归并、Gateway 快照优先、账户覆盖隔离、未解析/部分数据和近期成交范围。
- `GOCACHE=/private/tmp/traio-go-cache GIN_MODE=release go test ./internal/portfolio ./internal/history ./internal/config ./internal/api ./internal/runtime ./cmd/server`：通过。
- 两仓库 `git diff --check`：通过。

## 配置与兼容

新增 `broker_sync.ibkr_enabled` 为可选值；未设置时继承原 `broker_sync.enabled`。已有凭据、连接 ID、账户关联和报表配置继续使用，无数据迁移。显式更新入口使用独立方法；自动调度遵守保存偏好，已开始的任务允许完成。

## 限制与后续

- 未进行真实 IBKR 登录/MFA、真实报表下载或线上发布验证。
- 后端没有提供准确的下一次运行时间，界面使用“按各自周期更新”。
- 与设计展示板相比，实际应用保留现有侧栏和其他券商设置；正常页面不展示演示用的异常提示条。
- 无待修复 P0/P1/P2。可继续微调 P3 图标样式，但不影响当前流程。

final result: passed
