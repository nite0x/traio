# 首次创建实例与镜像更新

## 新部署

全新数据卷只启动 Manager，`config.json` 中为 `"gateways": {}`。不会创建
`primary`、启动 Java 或下载 Gateway。管理用户名、密码仍须通过启动配置提供。

1. 登录 `/manager/`，点击「新建 Gateway」。
2. 填写实例 ID；第一个建议为 `primary`，也可修改。默认使用共享安装。
3. 表单自动生成独立的 Proxy Token，可显示、复制或重新生成。该密钥供
   Traio 等客户端访问此实例使用，与管理 API Token、IBKR 登录凭据无关。
4. 保存。勾选自动启动时立即启动，否则使用卡片上的启动按钮。
5. 从实例卡片打开登录入口，完成 IBKR 登录和双重验证。

编辑实例时 Token 留空会保留原值。管理 API 创建实例时若未提供 Token，
服务器也会生成并保存；普通配置读取不会返回密钥，需要使用可见的密钥时，
可在管理页面编辑该实例并重新生成、复制和保存。

删除最后一个实例后允许保持为空，重启不会恢复默认实例。删除操作停止实例并
移除其注册配置，保留磁盘文件。配置和状态都位于数据卷，更新镜像时继续挂载原卷。

## Gateway 安装与第三方软件

默认镜像包含 Manager 和 Java，不包含 IBKR Gateway 发行包。首次启动实例时，
Manager 从 IBKR 官方地址下载，并按固定版本的文件大小和 SHA-256 校验后安装到数据卷。
共享实例复用程序文件，配置和状态各自独立。下载或校验失败时停止安装，不跳过校验。

已有程序优先复用；镜像更新不会自动替换已安装的 Gateway。需要升级时使用管理页面的
升级功能。可通过 `bundled_gateway_dir` 指定自行取得并挂载的模板，相关软件仍遵循
其自身条款，详见 [第三方声明](https://github.com/nite0x/ibkr-gateway-manager/blob/main/THIRD_PARTY_NOTICES.md)。

从旧的内置 Gateway 镜像迁移时，先备份数据卷。在启动配置中清除旧的
`bundled_gateway_dir: "/opt/ibkr-gateway"`，并移除 `IBKR_GATEWAY_BUNDLED_DIR`
环境变量；已有安装无需重新下载。若仍需离线安装，应挂载自己准备的模板并更新路径。
不要删除原有数据卷。

## 构建并发布新版本

```sh
docker build --platform linux/amd64 -t ibkr-gateway-manager:local .
docker tag ibkr-gateway-manager:local ghcr.io/<owner>/ibkr-gateway-manager:<version>
docker login ghcr.io
docker push ghcr.io/<owner>/ibkr-gateway-manager:<version>
```

替换 `<owner>` 和 `<version>` 后执行。构建仅生成本地镜像；推送成功后，再将 Railway 服务的镜像
地址更新到实际发布的标签并重新部署。私有镜像仍需配置 Registry 读取凭据。

Railway 只需配置以下四项（端口省略时默认 `8088`）：

```dotenv
IBKR_GATEWAY_MANAGER_USERNAME=admin
IBKR_GATEWAY_MANAGER_PASSWORD=替换成管理密码
IBKR_GATEWAY_MANAGER_PORT=8088
IBKR_GATEWAY_PUBLIC_DOMAIN=ibkr.example.com
```

域名填基础域名，不带协议、端口或 `manager.` 前缀。管理地址自动为
`https://manager.ibkr.example.com/manager/`，实例地址为 `https://{id}.ibkr.example.com`。
程序监听 `0.0.0.0:8088`，由 Railway 的 HTTPS 入口转发并保留原始 `Host`。
端口是容器内 HTTP 端口，不会追加到公网 HTTPS 地址；修改端口时同步修改平台目标端口。
管理与实例子域名仍需在托管平台和 DNS 中配置，也可使用覆盖这些子域名的通配域名和证书。
设置 `public_domain` 后会重新生成已保存的监听和 URL 配置；继承全局默认值的实例地址同步更新，实例数据与 Token 保留。
旧的 `MANAGER_LISTEN`、`MANAGER_PUBLIC_URL`、`SHARED_LISTEN`、`PROXY_PUBLIC_URL_TEMPLATE` 和 TLS 环境变量可移除；如继续设置，它们作为高级覆盖项优先。
新部署无需预设 `IBKR_GATEWAY_PROXY_TOKENS`，也无需本地 CA。
保留原数据卷挂载路径和运行用户配置，避免程序读到另一个空配置目录。

## 从已有部署升级

已有实例不会被清空，已有 Token 不会被重新生成。如果旧版在第一次配置校验时就
因 `primary` 缺少 Token 退出、还没有写入配置，新版会正常以空列表启动。

如果数据卷已保存了 `primary`，但其 Token 为空，仍按已有配置处理。不要删除数据卷。
先为该实例设置随机长密钥，例如通过环境变量
`IBKR_GATEWAY_PROXY_TOKENS={"primary":"替换为随机长密钥"}`，启动后在管理页面保存
配置；确认密钥已保存后可移除该覆盖变量。随后可以管理该实例，或手动删除它保持为空。
