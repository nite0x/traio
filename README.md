# Traio 文档与设计资产

本仓库集中管理 Traio 各项目的长期文档、设计参考和非运行时产物。应用仓库只保留源码、构建配置、运行时资源、许可证和各自的快速开始说明。

## 内容索引

| 来源项目 | 文档 | 设计参考 | QA 与过程产物 |
|---|---|---|---|
| `ibkr-gateway-manager` | [`docs/ibkr-manager/`](docs/ibkr-manager/) | — | [`artifacts/ibkr-manager/`](artifacts/ibkr-manager/) |
| `traio` | [`docs/traio/`](docs/traio/) | — | — |
| `traio-app` | [`docs/traio-app/server-api-requirements.md`](docs/traio-app/server-api-requirements.md) | [`design/traio-app/reference/`](design/traio-app/reference/) | [`artifacts/traio-app/visual-qa/`](artifacts/traio-app/visual-qa/) |
| `traio-desktop` | [`创建交易设计`](docs/traio-desktop/create-trade-design.md) · [`视觉 QA`](docs/traio-desktop/design-qa.md) | [`design/traio-desktop/reference/`](design/traio-desktop/reference/) | [`artifacts/traio-desktop/visual-qa/`](artifacts/traio-desktop/visual-qa/) |

核心架构文档：

- [`instrument_id` 统一资产身份](docs/traio/instrument-identity.md)
- [券商账户同步](docs/traio/broker-sync.md)
- [行情来源、Tiingo BYO 授权、收益曲线运维与验收](docs/traio/market-data-authorization-operations-acceptance.zh-CN.md)
- [行情与日度收益 Core-Web API 契约及端到端验收](docs/traio/market-data-performance-api-contract.zh-CN.md)
- [账户活动与交易历史完整实施计划](docs/traio/activity-ledger-implementation-plan.zh-CN.md)
- [Schwab 与 Alpaca 交易历史导入](docs/traio/schwab-alpaca-history-import.zh-CN.md)
- [嘉信与 Alpaca 下单接入](docs/traio/schwab-alpaca-order-entry.zh-CN.md)
- [IBKR Flex Query 配置指南](docs/traio/ibkr-flex-query-configuration.zh-CN.md)
- [IBKR Gateway Manager 使用与运维手册](docs/traio/ibkr-gateway-management.md)
- [数据库结构](docs/traio/database-schema.md)
- [Docker 打包与部署](docs/traio/docker-packaging-deployment.md)
- [2026-08-18 EC2 部署复盘与运维配置](docs/traio/deployment-2026-08-18.md)

## 目录约定

- `docs/<项目>/`：架构、API、集成和验证报告等长期文档。
- `design/<项目>/`：设计源图、视觉参考和产品设计输入。
- `artifacts/<项目>/`：截图、视觉回归对比和阶段性 QA 产物。
- 新增和更新的详细文档统一放在本仓库；应用仓库仅保留 README、LICENSE、安全反馈入口和必须随软件分发的第三方许可声明。
- 应用实际运行或打包使用的资源继续放在对应项目中，例如 `traio-app/assets/`、`traio-desktop/src-tauri/icons/` 和源码内资源。

新增资料时应放入对应来源项目目录，并在文档中使用相对链接，避免写入本机绝对路径。
