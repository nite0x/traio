import { useEffect, useRef } from "react";
import { NavLink, Outlet } from "react-router-dom";
import {
  Blocks,
  Briefcase,
  CircleDollarSign,
  Landmark,
  ArrowLeftRight,
  Settings,
  Users,
  LogOut,
} from "lucide-react";
import { useBackendStatus } from "../hooks/useBackend";
import { isDemoMode, startWindowDrag } from "../platform";
import { useAuth, type Permission } from "../auth/AuthContext";
import "./Layout.css";

const NAV: Array<{ to: string; icon: typeof Blocks; label: string; permission?: Permission }> = [
  { to: "/", icon: Blocks, label: "资产总览" },
  { to: "/holdings", icon: Briefcase, label: "持仓" },
  { to: "/cash", icon: CircleDollarSign, label: "现金" },
  { to: "/brokers", icon: Landmark, label: "券商" },
  { to: "/transactions", icon: ArrowLeftRight, label: "交易" },
  { to: "/settings", icon: Settings, label: "设置", permission: "settings.manage" },
  { to: "/settings/members", icon: Users, label: "成员", permission: "members.manage" },
];

function BackendIndicator() {
  const status = useBackendStatus();
  const effectiveStatus = isDemoMode ? "demo" : status;
  const label = isDemoMode ? "Demo 数据" : status === "online" ? "数据已连接" : status === "offline" ? "数据离线" : "正在连接";
  return (
    <div className={`backend-indicator backend-indicator--${effectiveStatus}`}>
      <i />
      <span>{label}</span>
    </div>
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
          {NAV.filter(({ permission }) => !permission || auth.can(permission)).map(({ to, icon: Icon, label }) => (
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
