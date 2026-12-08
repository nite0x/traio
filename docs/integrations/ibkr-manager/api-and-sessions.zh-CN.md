# 管理登录与外部 API

管理用户名和密码与 IBKR 账户无关；从启动 JSON 或环境变量读取，修改后重启生效。未设置用户名／密码时服务拒绝启动。页面通过 HttpOnly Cookie 登录；退出、到期或 Manager 重启后需重新登录。启动配置中的 `public_url` 必须与浏览器访问的 Origin 一致，包括协议和端口。

登录管理页面后，点击「API Token」→「生成 / 轮换 Token」。服务使用安全随机数生成密钥并以 `0600` 权限保存到配置文件中的 `api_token`，完整值仅在生成响应中返回。轮换后旧值立即失效；「撤销」会关闭管理 API 的 token 访问。该 token 不受页面 30 分钟有效期影响，持续有效直到轮换／撤销。

```sh
curl -H "Authorization: Bearer $MANAGER_API_TOKEN" \
  http://127.0.0.1:8088/management/v1/gateways

curl -H "Authorization: Bearer $INSTANCE_PROXY_TOKEN" \
  -X POST https://primary.ibkr.example.com/v1/api/iserver/auth/status
```

保留实例 `proxy_token`：管理 API token 能管理所有实例，实例 token 只能访问对应实例的 IBKR 代理。给 Traio 等只需访问账户的客户端配置实例 token，可避免授予修改配置、启停和删除其他实例的权限。一个实例的 token 泄露或轮换不影响其他实例。二者都只接受 Bearer，不接受 Basic 或 URL 查询参数；没有 token 时拒绝匿名 API 访问，包括本机入口。

浏览器仍使用一次性登录链接打开 IBKR 页面，无需输入实例 token。由管理登录创建的代理浏览器凭据随本次管理会话到期／退出失效；这与 IBKR 的 SSO 和交易会话是不同状态，不会自动退出 IBKR。

点击「打开登录」后，服务端会等待最多 10 分钟完成 SSO 登录；确认 SSO 有效后，在 2 分钟内自动尝试最多 3 次券商会话初始化，无需手动调用 API。成功页通知仅加速检查，未收到通知时后台也会检测 SSO。本次主动登录的初始化及有限重试均使用 `compete=true`，可能接管同一用户在其他平台的券商连接；成功后立即清除这次权限，之后的后台保活和恢复不会自动抢占其他连接。刷新成功页不会延长时限或重置次数。只有券商认证、连接和会话建立均成功后才显示「交易就绪」；初始化失败会显示具体原因，需要再次接管时可点击「接管连接」。
