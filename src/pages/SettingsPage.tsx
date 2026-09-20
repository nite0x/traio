import { PageHeader } from "../components/design-system";
import { isDemoMode } from "../platform";
import IBKRConnectionsPanel from "./IBKRConnectionsPanel";
import SchwabSettingsPanel from "./SchwabSettingsPanel";
import AlpacaSettingsPanel from "./AlpacaSettingsPanel";
import TiingoSettingsPanel from "./TiingoSettingsPanel";
import "./SettingsPage.css";

export default function SettingsPage() {
  return (
    <div className="page">
      <PageHeader title="设置" subtitle="管理券商账户、连接与历史行情来源" />
      {isDemoMode && <div className="settings-demo-note">Web Demo 模式不读取或保存本地凭证。配置 <span className="mono">VITE_API_BASE</span> 后可连接真实服务。</div>}
      <IBKRConnectionsPanel />
      <SchwabSettingsPanel />
      <AlpacaSettingsPanel />
      <TiingoSettingsPanel />
    </div>
  );
}
