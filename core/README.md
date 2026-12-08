# Traio Core

Go API、行情、账户、持仓、券商接入和数据存储。Go module 路径保持不变；工作目录为本目录。

```bash
go mod download
go run ./cmd/server
go test ./...
go vet ./...
make build-server
```

默认开发 API：`http://127.0.0.1:38181`。可复制 `config.yaml.example` 配置本地服务；敏感配置不提交。

Core 独立发布使用根目录 `.github/workflows/release-core.yml`，继续接受 `vX.Y.Z` 标签。从仓库根运行：

```bash
python3 core/scripts/build-core-release.py --version v0.1.0 --output dist/core
```

脚本要求工作区干净、输出目录不存在。`--allow-dirty` 仅用于本地验证，正式桌面包不能使用这类产物。
`cmd/mcp` 是独立部署的开发期适配器；标准 Core 与桌面安装包只包含 `cmd/server`。

- [架构](../docs/core/server-architecture.md)
- [启动配置与 Infisical](../docs/core/startup-configuration.md)
- [券商接入](../docs/core/broker-integrations.md)
- [认证与授权](../docs/core/authentication-authorization.md)
- [根目录开发与发布入口](../README.md)

Docker 构建上下文为仓库根，配置位于 `deploy/`；IBKR Gateway Manager 仍是外部独立服务。
