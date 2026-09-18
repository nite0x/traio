import { useEffect, useId, useRef, type ReactNode } from "react";
import { Settings2, X } from "lucide-react";
import { Button, Card, StatusPill } from "../components/ui";
import "./BrokerSettings.css";

export function BrokerSummary({ name, subtitle, status, healthy, loading, onSettings, children, footer }: {
  name: string; subtitle: string; status: string; healthy: boolean; loading: boolean;
  onSettings(): void; children: ReactNode; footer: ReactNode;
}) {
  return <Card className="settings-card broker-card">
    <header className="broker-card-header">
      <div><h2>{name}</h2><p>{subtitle}</p></div>
      <Button variant="ghost" className="broker-settings-button" icon={<Settings2 size={17} />} disabled={loading} aria-label={`${name} 连接设置`} onClick={onSettings}>连接设置</Button>
    </header>
    <div className="broker-summary-status"><StatusPill label={status} variant={healthy ? "up" : "muted"} /></div>
    <div className="broker-facts">{children}</div>
    <footer className="broker-card-footer">{footer}</footer>
  </Card>;
}

export function BrokerFact({ label, children }: { label: string; children: ReactNode }) {
  return <div className="broker-fact"><span>{label}</span><strong>{children}</strong></div>;
}

export function BrokerDrawer({ title, subtitle, onClose, children }: {
  title: string; subtitle: string; onClose(): void; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const element = ref.current;
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    element?.showModal();
    return () => { element?.close(); trigger?.focus(); };
  }, []);
  return <dialog ref={ref} className="broker-drawer" aria-labelledby={id} onCancel={onClose} onClick={(e) => {
    if (e.target === e.currentTarget && e.clientX < e.currentTarget.getBoundingClientRect().left) onClose();
  }}>
    <header className="broker-drawer-header"><div><h2 id={id}>{title}</h2><p>{subtitle}</p></div><Button variant="ghost" aria-label="关闭连接设置" icon={<X size={20} />} onClick={onClose} /></header>
    {children}
  </dialog>;
}

export function BrokerFeedback({ message, error = false }: { message: string; error?: boolean }) {
  return <p className={`broker-feedback${error ? " broker-feedback--error" : ""}`} role={error ? "alert" : "status"}>{message}</p>;
}
