import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { APIError, api, authLoginURL, type AuthPrincipal } from "../api/client";
import { LoadingState } from "../components/design-system";
import { isDemoMode } from "../platform";

export type Permission =
  | "view"
  | "watchlist.write"
  | "broker.manage"
  | "broker.sync"
  | "settings.manage"
  | "members.manage"
  | "workspace.owner"
  | "system.manage"
  | "trade.execute";

interface AuthState {
  principal: AuthPrincipal | null;
  mode: "local" | "oidc" | "password" | "disabled-dev" | null;
  loading: boolean;
  error: string | null;
  can(permission: Permission): boolean;
  login(returnTo?: string): Promise<void>;
  passwordLogin(username: string, password: string, returnTo?: string): Promise<void>;
  logout(): Promise<void>;
  refresh(): Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

function allows(role: AuthPrincipal["role"], permission: Permission): boolean {
  if (role === "owner") return true;
  if (role === "admin") return permission !== "workspace.owner";
  if (role === "member") return ["view", "watchlist.write", "broker.sync"].includes(permission);
  return permission === "view";
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [principal, setPrincipal] = useState<AuthPrincipal | null>(null);
  const [mode, setMode] = useState<AuthState["mode"]>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    if (isDemoMode) {
      setMode("disabled-dev");
      setPrincipal({ user_id: 0, workspace_id: 1, name: "Demo", role: "owner", source: "disabled-dev" });
      setLoading(false);
      return;
    }
    try {
      const modeResult = await api.auth.mode();
      setMode(modeResult.mode);
      try {
        setPrincipal(await api.auth.me());
      } catch (authError) {
        if (authError instanceof APIError && authError.status === 401) {
          setPrincipal(null);
        } else {
          throw authError;
        }
      }
    } catch (requestError) {
      setPrincipal(null);
      setError(requestError instanceof Error ? requestError.message : String(requestError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    const unauthorized = () => { queryClient.clear(); setPrincipal(null); };
    window.addEventListener("traio:unauthorized", unauthorized);
    return () => window.removeEventListener("traio:unauthorized", unauthorized);
  }, [queryClient]);

  const value = useMemo<AuthState>(() => ({
    principal,
    mode,
    loading,
    error,
    can: (permission) => principal ? allows(principal.role, permission) : false,
    login: async (returnTo = "/") => { window.location.assign(await authLoginURL(returnTo)); },
    passwordLogin: async (username, password, returnTo = "/") => {
      queryClient.clear();
      await api.auth.passwordLogin(username, password, returnTo);
      setPrincipal(await api.auth.me());
    },
    logout: async () => {
      await api.auth.logout();
      queryClient.clear();
      setPrincipal(null);
      window.location.assign("/login");
    },
    refresh,
  }), [principal, mode, loading, error, refresh, queryClient]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}

export function ProtectedRoute() {
  const auth = useAuth();
  const location = useLocation();
  if (auth.loading) return <div className="route-loading"><LoadingState /></div>;
  if (!auth.principal) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  return <Outlet />;
}

export function PermissionRoute({ permission }: { permission: Permission }) {
  const auth = useAuth();
  if (!auth.can(permission)) return <Navigate to="/forbidden" replace />;
  return <Outlet />;
}
