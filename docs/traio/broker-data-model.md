# 券商账户数据模型

本文说明 `broker_*` 表中 provider、connection、account 与账户投影之间的关系。
模型的核心是把“账户身份”和“访问账户的连接”分开。

## 一句话理解

- `broker_providers`：接入的是哪一种券商。
- `broker_connections`：用哪一套认证和配置访问该券商。
- `broker_accounts`：券商真实账户的唯一身份。
- `broker_account_connections`：哪些连接可以访问哪些账户，以及哪个连接负责同步。
- `broker_account_balances`、`broker_asset_positions`、`broker_account_performance`：账户的最新数据投影。

## ER 关系

```mermaid
erDiagram
    broker_providers ||--o{ broker_connections : "提供连接"
    broker_providers ||--o{ broker_accounts : "命名账户"
    broker_connections ||--o{ broker_account_connections : "可访问"
    broker_accounts ||--o{ broker_account_connections : "可被访问"
    broker_accounts ||--o{ broker_account_balances : "拥有余额"
    broker_accounts ||--o{ broker_asset_positions : "拥有持仓"
    broker_accounts ||--o| broker_account_performance : "拥有当日表现"
    broker_connections ||--o{ broker_sync_status : "执行同步"
    broker_accounts ||--o{ broker_sync_status : "记录账户同步"

    broker_providers {
        TEXT code PK
        TEXT name
    }

    broker_connections {
        INTEGER id PK
        TEXT provider_code FK
        TEXT connection_key
        TEXT status
        INTEGER enabled
    }

    broker_accounts {
        INTEGER id PK
        TEXT provider_code FK
        TEXT provider_account_id
        INTEGER first_discovered_connection_id FK
        TEXT currency
        TEXT synced_at
    }

    broker_account_connections {
        INTEGER account_id PK,FK
        INTEGER connection_id PK,FK
        INTEGER is_primary
        TEXT status
        TEXT first_seen_at
        TEXT last_seen_at
    }

    broker_account_balances {
        INTEGER account_id PK,FK
        TEXT currency PK
        REAL total_cash_value
        TEXT synced_at
    }

    broker_asset_positions {
        INTEGER account_id PK,FK
        TEXT asset_key PK
        TEXT symbol
        REAL quantity
        REAL market_value
        TEXT synced_at
    }

    broker_account_performance {
        INTEGER account_id PK,FK
        REAL daily_pnl
        REAL net_liquidation
        TEXT synced_at
    }
```

## 各类 ID 的职责

| 字段 | 含义 | 是否由 Traio 生成 |
|---|---|---|
| `provider_code` | 券商接入类型，例如 `IBKR`、`SCHWAB`、`ALPACA` | 否，由应用定义 |
| `connection_id` | 一套登录凭证、会话或连接配置 | 是 |
| `account_id` | Traio 内部的标准账户主键 | 是 |
| `provider_account_id` | 券商返回的真实账户编号，例如 `U00001` | 否 |

不要把 `provider_account_id` 当作内部外键。其他业务表统一引用
`broker_accounts.id`，这样可以隐藏不同券商账户编号格式的差异。

## 为什么 account 同时关联 provider 和 connection

这两条关系表达的是不同事实，并不重复：

1. `broker_accounts.provider_code` 决定账户身份所在的命名空间。账户唯一键是
   `(provider_code, provider_account_id)`。
2. `broker_account_connections` 表达访问路径。同一个账户可能被同一 provider
   下的多个 connection 发现，因此 connection 与 account 是多对多关系。

例如两个 IBKR 登录都能看到 `U00001`：

```text
broker_accounts:             1 条 U00001
broker_account_connections:  2 条访问关系
balances / positions:        各保留 1 份账户投影
```

`is_primary = 1` 的关系表示当前由哪个 connection 写入账户详情、余额、持仓和
表现。主连接被禁用或删除后，系统会从剩余关系中选择新的主连接。

## 为什么余额和表现只使用 account_id

余额、持仓和表现描述的是账户本身，不是登录连接。它们使用 `account_id` 可以：

- 避免同一账户通过多个 connection 被重复统计；
- 在切换主 connection 时保留最新投影；
- 让聚合查询只依赖标准账户主键。

各投影的粒度如下：

| 表 | 粒度 / 主键 |
|---|---|
| `broker_account_balances` | 一个账户的一种币种：`(account_id, currency)` |
| `broker_asset_positions` | 一个账户的一项资产：`(account_id, asset_key)` |
| `broker_account_performance` | 一个账户一条当前日表现：`account_id` |

查询结果中的 connection ID 是当前主同步连接，是通过
`broker_account_connections.is_primary` 派生出来的，不是这些投影表自身的归属字段。

## 约束与生命周期

- provider 删除受 `ON DELETE RESTRICT` 保护，存在 connection 或 account 时不能删除。
- connection 删除时，其访问关系级联删除。
- account 没有任何剩余访问关系时，由 Store 删除；余额、持仓、表现随 account 级联删除。
- account 仍有其他访问关系时不会删除，只会重新选择主 connection。
- 应用写入关系时必须保证 account 与 connection 属于同一个 provider。

## 命名规则

新增代码统一使用以下名字：

- `accountID`：`broker_accounts.id`；
- `connectionID`：`broker_connections.id`；
- `providerCode`：`broker_providers.code`；
- `providerAccountID`：券商返回的账户标识。

不要再使用含义不明确的 `externalID` 或单独的 `account` 表示数据库主键。

## 何时可以改成一对多

只有产品明确保证“一个券商账户永远只属于一个 connection”，并且不再需要共享账户
去重、主连接切换与删除连接后保留投影时，才适合将 `connection_id` 直接放入
`broker_accounts` 并删除中间表。当前同步逻辑和测试都依赖多对多模型，因此不采用该简化。

## 代码入口

| 文件 | 内容 |
|---|---|
| `internal/store/broker_catalog.go` | provider、connection、建表定义和连接生命周期 |
| `internal/store/broker_projections.go` | account 发现、访问关系和账户投影写入 |
| `internal/store/account_balances.go` | 余额投影读取 |
| `internal/store/positions.go` | 持仓投影读取 |
| `internal/store/sync_status.go` | connection/account 维度的同步状态 |
