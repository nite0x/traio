# 2026-09-10 Git 历史重置与公开发布

用户已授权重新初始化 Git 历史并公开仓库。

## 已完成

- 用当前脱敏源码创建独立的初始提交 `6574c8b77b457d360d2c4d5ab9aea78f49fc1765`，共 82 个文件。
- 新提交密钥扫描、私人部署信息检查、本地文档链接及 Git 完整性检查通过。
- 原 GitHub 仓库改名为 `nite0x/ibkr-gateway-manager-private-backup-20260910`，保留私有可见性、旧提交和旧 PR。
- 在 `nite0x/ibkr-gateway-manager` 创建全新独立仓库，推送唯一 main 分支。未复用旧仓库对象或 PR。
- 本地工作区文件逐字节核对后，将 Git 元数据切换到新历史；工作区干净，origin 指向新仓库。
- 原 `.git` 完整备份在源码仓库被忽略的 `dist/open-source-release/git-metadata-before-reset-20260910/`，其 origin 已改为私有备份地址。
- 新初始提交另提供 `dist/open-source-release/public-initial.bundle` 和 `public-initial.tar.gz`。

## 发布验证

首次 CI：[运行记录](https://github.com/nite0x/ibkr-gateway-manager/actions/runs/34427904753)。
首次 CI 全部通过：Go race 测试、vet、构建、漏洞扫描、密钥扫描、文档链接、JS 语法、Compose 校验，以及 Linux Docker 镜像构建和 HTTP/HTTPS 冒烟测试。

仓库已切换为 Public，并启用私密漏洞反馈。匿名访问 GitHub API 已验证：

- 仓库公开、独立创建而非 fork，MIT 许可已识别。
- 只有 main 分支和一个初始提交 `6574c8b77b457d360d2c4d5ab9aea78f49fc1765`。
- 没有旧 PR；旧部署提交及旧 PR #1 在新仓库下无法访问。
- 原备份仓库仍为 Private。
- 本地工作区干净，全部可达提交计数为 1。

公开地址：[IBKR Gateway Manager](https://github.com/nite0x/ibkr-gateway-manager)。

CI 仅有旧版 checkout/setup-go Action 的 Node.js 20 弃用提示；检查均成功，可在后续维护中升级 Action。

## 文档与备份

详细文档继续放在 traio-doc；该文档仓库仍保持私有，本次不发布它。
原仓库的旧 PR、CI、安装关联等留在私有备份中，新仓库不会自动继承原有集成。
不得将私有备份重新合并或推送到公开仓库。
本次不发布容器镜像、不部署服务、不登录真实 IBKR 账户。
