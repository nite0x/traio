import { useEffect, useRef } from "react";
import { NavLink, Outlet } from "react-router-dom";
import {
  Blocks,
  Briefcase,
  CircleDollarSign,
  Landmark,
  ArrowLeftRight,
  History,
  Settings,
  Users,
  LogOut,
} from "lucide-react";
import { useBackendStatus } from "../hooks/useBackend";
import { useBrokerAccounts } from "../data/queries";
import type { BrokerAccount, BrokerId } from "../domain/portfolio";
import { isDemoMode, isDesktop, startWindowDrag } from "../platform";
import { useAuth, type Permission } from "../auth/AuthContext";
import { fmt } from "../utils/fmt";
import "./Layout.css";

const NAV: Array<{ to: string; icon: typeof Blocks; label: string; permission?: Permission }> = [
  { to: "/", icon: Blocks, label: "资产总览" },
  { to: "/holdings", icon: Briefcase, label: "持仓" },
  { to: "/cash", icon: CircleDollarSign, label: "现金" },
  { to: "/brokers", icon: Landmark, label: "账户" },
  { to: "/transactions", icon: History, label: "交易记录" },
  { to: "/trade", icon: ArrowLeftRight, label: "下单交易" },
  { to: "/settings", icon: Settings, label: "设置", permission: "settings.manage" },
  { to: "/settings/members", icon: Users, label: "成员", permission: "members.manage" },
];

function BackendIndicator() {
  const status = useBackendStatus();
  const effectiveStatus = isDemoMode ? "demo" : status;
  const label = isDemoMode ? "Demo 数据" : status === "online" ? "Traio 服务在线" : status === "offline" ? "Traio 服务离线" : "正在连接服务";
  return (
    <div className={`backend-indicator backend-indicator--${effectiveStatus}`}>
      <i />
      <span>{label}</span>
    </div>
  );
}

const SIDEBAR_BROKERS: Array<{ id: Exclude<BrokerId, "unknown">; label: string }> = [
  { id: "ibkr", label: "IBKR" },
  { id: "schwab", label: "Schwab" },
  { id: "alpaca", label: "Alpaca" },
];

function connectionLabel(broker: Exclude<BrokerId, "unknown">, account?: BrokerAccount) {
  if (!account) return "状态不可用";
  if (broker === "ibkr") return account.status === "connected" ? "在线" : "未登录";
  if (broker === "schwab") return account.status === "connected" ? "已授权" : "未授权";
  return account.status === "connected" ? "已配置" : "未配置";
}

function BrokerStatusList() {
  const accounts = useBrokerAccounts();
  return (
    <section className="sidebar-brokers" aria-labelledby="sidebar-brokers-title">
      <div className="sidebar-brokers__header">
        <span id="sidebar-brokers-title">账户状态</span>
        <NavLink to="/brokers">管理</NavLink>
      </div>
      <ul>
        {SIDEBAR_BROKERS.map((broker) => {
          const account = accounts.data?.find((item) => item.broker === broker.id);
          const state = connectionLabel(broker.id, account);
          const syncLabel = account?.syncedAt ? `最近同步 ${fmt.relativeTime(account.syncedAt)}` : "尚未同步";
          const accessibleLabel = `${broker.label}，${state}，${syncLabel}`;
          return (
            <li key={broker.id}>
              <NavLink className="sidebar-broker" to="/brokers" aria-label={accessibleLabel} title={accessibleLabel}>
                <i className={account?.syncedAt ? "has-data" : "no-data"} />
                <span className="sidebar-broker__copy">
                  <span><strong>{broker.label}</strong><em>{accounts.isLoading ? "读取中" : state}</em></span>
                  <small>{accounts.isLoading ? "正在读取状态…" : syncLabel}</small>
                </span>
              </NavLink>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export default function Layout() {
  const dragRef = useRef<HTMLDivElement>(null);
  const auth = useAuth();

  useEffect(() => {
    const el = dragRef.current;
    if (!el) return;
    const onMouseDown = (e: MouseEvent) => {
      if (e.buttons === 1) void startWindowDrag();
    };
    el.addEventListener("mousedown", onMouseDown);
    return () => el.removeEventListener("mousedown", onMouseDown);
  }, []);

  return (
    <div className="layout">
      {/* Full-width drag bar pinned to top of window */}
      <div className="titlebar-drag" ref={dragRef} />
      <nav className="sidebar">
        <div className="sidebar__header">
          <span className="sidebar__logo">
            <img src="/traio-icon-ui.png" alt="" aria-hidden="true" />
          </span>
          <span className="sidebar__identity">
            <strong>Traio</strong>
            <small>资产台 · 多券商聚合</small>
          </span>
        </div>

        <div className="sidebar__section-label">工作区</div>
        <ul className="sidebar__nav">
          {NAV.filter(({ to, permission }) =>
            (!isDesktop || to !== "/settings/members") && (!permission || auth.can(permission))
          ).map(({ to, icon: Icon, label }) => (
            <li key={to}>
              <NavLink
                to={to}
                end={to === "/"}
                className={({ isActive }) => `nav-item${isActive ? " nav-item--active" : ""}`}
              >
                <Icon size={16} />
                <span>{label}</span>
              </NavLink>
            </li>
          ))}
        </ul>

        <div className="sidebar__bottom">
          {auth.principal && (auth.principal.source === "oidc" || auth.principal.source === "password") && (
            <div className="sidebar-user">
              <span><strong>{auth.principal.name || auth.principal.email || "用户"}</strong><small>{auth.principal.role}</small></span>
              <button aria-label="退出登录" title="退出登录" onClick={() => void auth.logout()}><LogOut size={15} /></button>
            </div>
          )}
          <BrokerStatusList />
          <BackendIndicator />
        </div>
      </nav>

      {/* Main content */}
      <main className="content">
        <div className="content__inner"><Outlet /></div>
      </main>
    </div>
  );
}
