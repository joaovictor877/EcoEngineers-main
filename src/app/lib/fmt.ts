// Formatação em português do Brasil

export const n0 = (v: number | null | undefined) =>
  v === null || v === undefined || isNaN(Number(v)) ? "—" : Number(v).toLocaleString("pt-BR");

export const n1 = (v: number | null | undefined) =>
  v === null || v === undefined || isNaN(Number(v)) ? "—" : Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export const kg = (v: number | string | null | undefined) =>
  v === null || v === undefined || v === "" || isNaN(Number(v)) ? "—" : Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 3 });

export const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : null);

// "2026-11-30T09:41" -> "30/11/2026 09:41"
export const dataHora = (s: string | null | undefined) => {
  if (!s) return "—";
  const d = new Date(s);
  if (isNaN(d.getTime())) return "—";
  return `${d.toLocaleDateString("pt-BR")} ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
};

export const hora = (s: string | null | undefined) => {
  if (!s) return "—";
  const d = new Date(s);
  return isNaN(d.getTime()) ? "—" : d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
};

export const data = (s: string | null | undefined) => {
  if (!s) return "—";
  const d = new Date(s.length === 10 ? `${s}T12:00:00` : s);
  return isNaN(d.getTime()) ? "—" : d.toLocaleDateString("pt-BR");
};

export const iniciais = (nome: string) =>
  nome.split(/\s+/).filter(Boolean).map((p) => p[0]).filter((_, i, a) => i === 0 || i === a.length - 1).join("").toUpperCase() || "?";

export const hojePorExtenso = () => {
  const s = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return s.charAt(0).toUpperCase() + s.slice(1);
};
