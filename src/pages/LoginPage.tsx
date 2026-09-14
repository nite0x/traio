import { useState, type FormEvent } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { LogIn, RefreshCw, ShieldCheck } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { APIError } from "../api/client";
import { LoadingState } from "../components/design-system";
import "./LoginPage.css";

export default function LoginPage() {
  const auth = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const returnTo = (location.state as { from?: string } | null)?.from || "/";
  const callbackError = new URLSearchParams(location.search).get("error");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const submitPassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);
    setLoginError(null);
    try {
      await auth.passwordLogin(username, password, returnTo);
      navigate(returnTo, { replace: true });
    } catch (error) {
      if (error instanceof APIError && error.status === 429) {
        setLoginError("尝试次数过多，请五分钟后再试。");
      } else if (error instanceof APIError && error.status === 401 && error.path === "/auth/me") {
        setLoginError("账号密码已验证，但登录会话未能建立。请检查浏览器 Cookie 设置，并确认本地页面与服务使用相同主机名。");
      } else if (error instanceof APIError && error.status === 401) {
        setLoginError("用户名或密码不正确。");
      } else {
        setLoginError("登录暂时不可用，请稍后重试。");
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (auth.loading) return <div className="auth-screen"><LoadingState /></div>;
  if (auth.principal) return <Navigate to={returnTo} replace />;

  return (
    <main className="auth-screen">
      <section className="auth-card" aria-labelledby="auth-title">
        <span className="auth-card__icon"><ShieldCheck size={26} /></span>
        <p className="auth-card__eyebrow">TRAIO SECURE ACCESS</p>
        <h1 id="auth-title">登录资产工作区</h1>
        <p className="auth-card__copy">
          {auth.mode === "oidc"
            ? "使用组织账号继续。登录后，你只能访问当前工作区授予的功能。"
            : auth.mode === "password"
              ? "使用 Traio 内置账号登录。登录状态只保存在当前浏览器的安全会话中。"
              : "正在连接本机 Traio 服务。桌面版使用设备令牌，不需要单独登录。"}
        </p>
        {(callbackError || auth.error || loginError) && (
          <div className="auth-card__error" role="alert">
            {loginError || (callbackError ? "登录没有完成，请重新尝试。" : "无法连接 Traio 服务。")}
          </div>
        )}
        {auth.mode === "password" ? (
          <form className="auth-card__form" onSubmit={(event) => void submitPassword(event)}>
            <label>
              <span>用户名</span>
              <input
                autoFocus
                autoComplete="username"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                disabled={submitting}
                required
              />
            </label>
            <label>
              <span>密码</span>
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                disabled={submitting}
                required
              />
            </label>
            <button className="auth-card__button" type="submit" disabled={submitting}>
              <LogIn size={17} /> {submitting ? "正在登录…" : "登录"}
            </button>
          </form>
        ) : auth.mode === "oidc" ? (
          <button className="auth-card__button" onClick={() => void auth.login(returnTo)}>
            <LogIn size={17} /> 使用组织账号登录
          </button>
        ) : (
          <button className="auth-card__button" onClick={() => void auth.refresh()}>
            <RefreshCw size={17} /> 重新连接
          </button>
        )}
      </section>
    </main>
  );
}
