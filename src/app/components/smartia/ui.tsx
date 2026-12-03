import type { ReactNode, ElementType, ButtonHTMLAttributes } from "react";
import { Check, Info } from "lucide-react";

// ── Cartão ──────────────────────────────────────────────────
export function Card({ title, subtitle, action, children, flush, className = "", footer }: {
  title?: ReactNode; subtitle?: ReactNode; action?: ReactNode; children?: ReactNode;
  flush?: boolean; className?: string; footer?: ReactNode;
}) {
  return (
    <section className={`sx-card ${flush ? "sx-card-flush" : ""} ${className}`}>
      {(title || action) && (
        <div className="sx-card-h">
          <div>
            {title && <h3>{title}</h3>}
            {subtitle && <p>{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
      {footer && <div className="sx-card-foot">{footer}</div>}
    </section>
  );
}

// ── KPI ─────────────────────────────────────────────────────
export type Tom = "blue" | "violet" | "green" | "red" | "orange";

export function Kpi({ icon: Icon, tone = "blue", label, value, unit, sub }: {
  icon: ElementType; tone?: Tom; label: string; value: ReactNode; unit?: string; sub?: ReactNode;
}) {
  return (
    <div className="sx-card sx-kpi">
      <div className="sx-kpi-top">
        <span className={`sx-ico ${tone}`}><Icon aria-hidden="true" /></span>
        <span className="sx-kpi-label">{label}</span>
      </div>
      <div className="sx-kpi-val">
        {value}
        {unit && value !== "—" && <small>{unit}</small>}
      </div>
      {sub && <div className="sx-kpi-sub">{sub}</div>}
    </div>
  );
}

// ── Selo de status ──────────────────────────────────────────
export type TomBadge = "ok" | "err" | "warn" | "info" | "mute";
export function Badge({ tone, children }: { tone: TomBadge; children: ReactNode }) {
  return <span className={`sx-badge ${tone}`}>{children}</span>;
}

export function ResultadoBadge({ resultado }: { resultado: string }) {
  return resultado === "aprovado"
    ? <Badge tone="ok">Aprovada</Badge>
    : <Badge tone="err">Reprovada</Badge>;
}

const STATUS_LOTE: Record<string, [TomBadge, string]> = {
  em_preparo: ["info", "Em preparo"],
  expedido: ["warn", "Expedido"],
  entregue: ["ok", "Entregue"],
};
export function LoteBadge({ status }: { status: string }) {
  const [t, l] = STATUS_LOTE[status] || ["mute", status];
  return <Badge tone={t}>{l}</Badge>;
}

export function Chip({ children, icon: Icon }: { children: ReactNode; icon?: ElementType }) {
  return <span className="sx-chip">{Icon && <Icon aria-hidden="true" />}{children}</span>;
}

// ── Botão ───────────────────────────────────────────────────
export function Button({ variant = "secondary", size, icon: Icon, children, className = "", ...rest }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "danger"; size?: "sm"; icon?: ElementType }) {
  return (
    <button type="button" className={`sx-btn ${variant === "secondary" ? "" : variant} ${size || ""} ${className}`} {...rest}>
      {Icon && <Icon aria-hidden="true" />}
      {children}
    </button>
  );
}

// ── Interruptor ─────────────────────────────────────────────
export function Switch({ checked, onChange, label }: { checked: boolean; onChange?: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} className="sx-switch" onClick={() => onChange?.(!checked)}>
      <i aria-hidden="true" />
      {label}
    </button>
  );
}

// ── Abas ────────────────────────────────────────────────────
export function Tabs<T extends string>({ tabs, value, onChange }: {
  tabs: { id: T; label: string; count?: number }[]; value: T; onChange: (v: T) => void;
}) {
  return (
    <div className="sx-tabs" role="tablist">
      {tabs.map((t) => (
        <button key={t.id} type="button" role="tab" aria-selected={value === t.id} className="sx-tab" onClick={() => onChange(t.id)}>
          {t.label}
          {t.count !== undefined && <b>{t.count}</b>}
        </button>
      ))}
    </div>
  );
}

// ── Faixa informativa ───────────────────────────────────────
export function Banner({ children, tone }: { children: ReactNode; tone?: "warn" }) {
  return (
    <div className={`sx-banner ${tone || ""}`} role="note">
      <Info aria-hidden="true" />
      <div>{children}</div>
    </div>
  );
}

// ── Etapas ──────────────────────────────────────────────────
export function Stepper({ steps, current }: { steps: { title: string; hint: string }[]; current: number }) {
  return (
    <ol className="sx-steps" style={{ listStyle: "none", margin: 0, padding: 0 }}>
      {steps.map((s, i) => {
        const estado = i < current ? "done" : i === current ? "now" : "next";
        return (
          <li key={s.title} className={`sx-step ${estado}`} aria-current={estado === "now" ? "step" : undefined}>
            <span className="sx-dot">{estado === "done" ? <Check aria-hidden="true" /> : i + 1}</span>
            <b>{s.title}</b>
            <small>{s.hint}</small>
          </li>
        );
      })}
    </ol>
  );
}

// ── LEDs ────────────────────────────────────────────────────
export type CorLed = "verde" | "laranja" | "vermelho" | "apagado" | null | undefined;
export function Leds({ aceso }: { aceso: CorLed }) {
  const leds: [Exclude<CorLed, "apagado" | null | undefined>, string][] = [["verde", "Verde"], ["laranja", "Laranja"], ["vermelho", "Vermelho"]];
  return (
    <div className="sx-leds">
      {leds.map(([cor, nome]) => (
        <span key={cor} className={`sx-led ${cor} ${aceso === cor ? "on" : ""}`}>
          <i aria-hidden="true" />
          {nome}
          <span className="sr-only">{aceso === cor ? " (aceso)" : " (apagado)"}</span>
        </span>
      ))}
    </div>
  );
}

// ── Linha chave/valor ───────────────────────────────────────
export function Row({ icon: Icon, label, children }: { icon?: ElementType; label: ReactNode; children: ReactNode }) {
  return (
    <div className="sx-row">
      <span>{Icon && <Icon aria-hidden="true" />}{label}</span>
      <span>{children}</span>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="sx-empty">{children}</div>;
}
