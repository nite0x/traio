# Traio 文档与设计资产

本仓库集中管理 Traio 各项目的长期文档、设计参考和非运行时产物。应用仓库只保留源码、构建配置、运行时资源、许可证和各自的快速开始说明。

## 内容索引

| 来源项目 | 文档 | 设计参考 | QA 与过程产物 |
|---|---|---|---|
| `traio` | [`docs/traio/`](docs/traio/) | — | — |
| `traio-app` | — | [`design/traio-app/reference/`](design/traio-app/reference/) | [`artifacts/traio-app/visual-qa/`](artifacts/traio-app/visual-qa/) |
| `traio-desktop` | [`docs/traio-desktop/design-qa.md`](docs/traio-desktop/design-qa.md) | [`design/traio-desktop/reference/`](design/traio-desktop/reference/) | [`artifacts/traio-desktop/visual-qa/`](artifacts/traio-desktop/visual-qa/) |

## 目录约定

- `docs/<项目>/`：架构、API、集成和验证报告等长期文档。
- `design/<项目>/`：设计源图、视觉参考和产品设计输入。
- `artifacts/<项目>/`：截图、视觉回归对比和阶段性 QA 产物。
- 应用实际运行或打包使用的资源继续放在对应项目中，例如 `traio-app/assets/`、`traio-desktop/src-tauri/icons/` 和源码内资源。

新增资料时应放入对应来源项目目录，并在文档中使用相对链接，避免写入本机绝对路径。
