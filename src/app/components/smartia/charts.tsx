import { useEffect, useId, useRef, useState } from "react";

// Gráficos em SVG puro, desenhados na largura real do contêiner.

const GRADE = "#E8EDF4";
const EIXO = "#64748B";
const fmtNum = (v: number, casas = 0) => v.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });

function useLargura<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

function escala(max: number, passos = 4) {
  if (max <= 0) return { max: passos, passo: 1 };
  const bruto = max / passos;
  const mag = 10 ** Math.floor(Math.log10(bruto));
  const passo = (mag === 1 ? [1, 2, 3, 4, 5, 10] : [1, 2, 2.5, 5, 10]).map((m) => m * mag).find((p) => p >= bruto) || bruto;
  return { max: passo * passos, passo };
}

export interface Ponto { rotulo: string; valor: number | null }

// ── Linha com área em degradê ───────────────────────────────
export function LineArea({ data, height = 220, cor = "#2F6BFF", min, max, sufixo = "", casas = 0, vazio = "Sem dados no período." }: {
  data: Ponto[]; height?: number; cor?: string; min?: number; max?: number; sufixo?: string; casas?: number; vazio?: string;
}) {
  const [ref, w] = useLargura<HTMLDivElement>();
  const id = useId().replace(/:/g, "");
  const validos = data.filter((d) => d.valor !== null) as { rotulo: string; valor: number }[];
  if (!validos.length) return <div className="sx-empty" style={{ height }}>{vazio}</div>;

  const L = 34, R = 12, T = 12, B = 26;
  const iw = Math.max(w - L - R, 10), ih = height - T - B;
  const lo = min ?? 0;
  const { max: hiAuto, passo } = escala(Math.max(...validos.map((d) => d.valor)) - lo);
  const hi = max ?? lo + hiAuto;
  const ticks = max !== undefined ? [0, 1, 2, 3].map((i) => lo + ((hi - lo) / 3) * i) : Array.from({ length: Math.round(hiAuto / passo) + 1 }, (_, i) => lo + i * passo);
  const x = (i: number) => L + (data.length === 1 ? iw / 2 : (iw * i) / (data.length - 1));
  const y = (v: number) => T + ih - ((v - lo) / (hi - lo || 1)) * ih;
  const pts = data.map((d, i) => (d.valor === null ? null : [x(i), y(d.valor)] as const)).filter(Boolean) as (readonly [number, number])[];
  const linha = pts.map(([px, py], i) => `${i ? "L" : "M"}${px.toFixed(1)},${py.toFixed(1)}`).join(" ");
  const area = `${linha} L${pts[pts.length - 1][0].toFixed(1)},${T + ih} L${pts[0][0].toFixed(1)},${T + ih} Z`;
  const pularRotulo = w < 420 && data.length > 6 ? 2 : 1;

  return (
    <div ref={ref} className="sx-chart" style={{ height }}>
      {w > 0 && (
        <svg width={w} height={height} role="img" aria-label={data.map((d) => `${d.rotulo}: ${d.valor ?? "sem dado"}${sufixo}`).join(", ")}>
          <defs>
            <linearGradient id={`g${id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={cor} stopOpacity=".28" />
              <stop offset="100%" stopColor={cor} stopOpacity="0" />
            </linearGradient>
          </defs>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={L} x2={L + iw} y1={y(t)} y2={y(t)} stroke={GRADE} />
              <text x={L - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill={EIXO}>{fmtNum(t, casas && t % 1 ? casas : 0)}</text>
            </g>
          ))}
          <path d={area} fill={`url(#g${id})`} />
          <path d={linha} fill="none" stroke={cor} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
          {pts.map(([px, py], i) => <circle key={i} cx={px} cy={py} r="3.5" fill="#fff" stroke={cor} strokeWidth="2" />)}
          {data.map((d, i) => (i % pularRotulo === 0 ? (
            <text key={d.rotulo} x={x(i)} y={height - 6} textAnchor="middle" fontSize="11.5" fill={EIXO}>{d.rotulo}</text>
          ) : null))}
        </svg>
      )}
    </div>
  );
}

// ── Barras empilhadas ───────────────────────────────────────
export interface Serie { chave: string; nome: string; cor: string }
export function StackedBars({ data, series, height = 240, vazio = "Sem dados no período." }: {
  data: ({ rotulo: string } & Record<string, number | string>)[]; series: Serie[]; height?: number; vazio?: string;
}) {
  const [ref, w] = useLargura<HTMLDivElement>();
  const total = (d: Record<string, number | string>) => series.reduce((s, x) => s + (Number(d[x.chave]) || 0), 0);
  const maior = Math.max(0, ...data.map(total));
  const legenda = (
    <div className="sx-legend">
      {series.map((s) => <span key={s.chave}><i style={{ background: s.cor }} />{s.nome}</span>)}
    </div>
  );
  if (!data.length || maior === 0) return <><div className="sx-empty" style={{ height }}>{vazio}</div>{legenda}</>;

  const L = 34, R = 8, T = 10, B = 26;
  const iw = Math.max(w - L - R, 10), ih = height - T - B;
  const { max, passo } = escala(maior);
  const ticks = Array.from({ length: Math.round(max / passo) + 1 }, (_, i) => i * passo);
  const slot = iw / data.length;
  const bw = Math.min(44, slot * 0.56);
  const y = (v: number) => T + ih - (v / max) * ih;

  return (
    <>
      <div ref={ref} className="sx-chart" style={{ height }}>
        {w > 0 && (
          <svg width={w} height={height} role="img" aria-label={data.map((d) => `${d.rotulo}: ${series.map((s) => `${s.nome} ${d[s.chave]}`).join(", ")}`).join("; ")}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={L} x2={L + iw} y1={y(t)} y2={y(t)} stroke={GRADE} />
                <text x={L - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill={EIXO}>{fmtNum(t)}</text>
              </g>
            ))}
            {data.map((d, i) => {
              const cx = L + slot * i + slot / 2;
              let acc = 0;
              const partes = series.map((s) => ({ s, v: Number(d[s.chave]) || 0 })).filter((p) => p.v > 0);
              return (
                <g key={d.rotulo}>
                  {partes.map(({ s, v }, k) => {
                    const y0 = y(acc), y1 = y(acc + v);
                    acc += v;
                    const topo = k === partes.length - 1;
                    const h = Math.max(y0 - y1, 1);
                    return topo
                      ? <path key={s.chave} d={`M${cx - bw / 2},${y0} V${y1 + 5} Q${cx - bw / 2},${y1} ${cx - bw / 2 + 5},${y1} H${cx + bw / 2 - 5} Q${cx + bw / 2},${y1} ${cx + bw / 2},${y1 + 5} V${y0} Z`} fill={s.cor}><title>{`${d.rotulo} · ${s.nome}: ${v}`}</title></path>
                      : <rect key={s.chave} x={cx - bw / 2} y={y1} width={bw} height={h} fill={s.cor}><title>{`${d.rotulo} · ${s.nome}: ${v}`}</title></rect>;
                  })}
                  <text x={cx} y={height - 6} textAnchor="middle" fontSize="11.5" fill={EIXO}>{w < 420 && d.rotulo.length > 8 ? d.rotulo.slice(-4) : d.rotulo}</text>
                </g>
              );
            })}
          </svg>
        )}
      </div>
      {legenda}
    </>
  );
}

// ── Barras lado a lado (ex.: ganhos × perdas por mês) ───────
// Itens com projetado: true saem mais claros e tracejados.
export function GroupedBars({ data, series, height = 260, formato = (v: number) => fmtNum(v), vazio = "Sem dados no período." }: {
  data: ({ rotulo: string; projetado?: boolean } & Record<string, number | string | boolean | undefined>)[];
  series: Serie[]; height?: number; formato?: (v: number) => string; vazio?: string;
}) {
  const [ref, w] = useLargura<HTMLDivElement>();
  const maior = Math.max(0, ...data.flatMap((d) => series.map((s) => Number(d[s.chave]) || 0)));
  const temProj = data.some((d) => d.projetado);
  const legenda = (
    <div className="sx-legend">
      {series.map((s) => <span key={s.chave}><i style={{ background: s.cor }} />{s.nome}</span>)}
      {temProj && <span><i style={{ background: "#CBD5E1" }} />Projeção (média dos meses)</span>}
    </div>
  );
  if (!data.length || maior === 0) return <><div className="sx-empty" style={{ height }}>{vazio}</div>{legenda}</>;

  const L = 52, R = 8, T = 10, B = 26;
  const iw = Math.max(w - L - R, 10), ih = height - T - B;
  const { max, passo } = escala(maior);
  const ticks = Array.from({ length: Math.round(max / passo) + 1 }, (_, i) => i * passo);
  const slot = iw / data.length;
  const gap = 4;
  const bw = Math.min(26, (slot * 0.7 - gap * (series.length - 1)) / series.length);
  const y = (v: number) => T + ih - (v / max) * ih;
  const curto = (v: number) => (v >= 1000 ? `${fmtNum(v / 1000, v % 1000 ? 1 : 0)} mil` : fmtNum(v));

  return (
    <>
      <div ref={ref} className="sx-chart" style={{ height }}>
        {w > 0 && (
          <svg width={w} height={height} role="img" aria-label={data.map((d) => `${d.rotulo}${d.projetado ? " (projeção)" : ""}: ${series.map((s) => `${s.nome} ${formato(Number(d[s.chave]) || 0)}`).join(", ")}`).join("; ")}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={L} x2={L + iw} y1={y(t)} y2={y(t)} stroke={GRADE} />
                <text x={L - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill={EIXO}>{curto(t)}</text>
              </g>
            ))}
            {data.map((d, i) => {
              const total = series.length * bw + (series.length - 1) * gap;
              const x0 = L + slot * i + (slot - total) / 2;
              return (
                <g key={d.rotulo + i}>
                  {series.map((s, k) => {
                    const v = Number(d[s.chave]) || 0;
                    const x = x0 + k * (bw + gap), y1 = y(v), y0 = y(0);
                    const r = Math.min(4, bw / 2, (y0 - y1) / 2);
                    return (
                      <path key={s.chave} d={`M${x},${y0} V${y1 + r} Q${x},${y1} ${x + r},${y1} H${x + bw - r} Q${x + bw},${y1} ${x + bw},${y1 + r} V${y0} Z`}
                        fill={s.cor} fillOpacity={d.projetado ? 0.3 : 1} stroke={d.projetado ? s.cor : "none"} strokeDasharray={d.projetado ? "3 2" : undefined}>
                        <title>{`${d.rotulo}${d.projetado ? " (projeção)" : ""} · ${s.nome}: ${formato(v)}`}</title>
                      </path>
                    );
                  })}
                  <text x={L + slot * i + slot / 2} y={height - 6} textAnchor="middle" fontSize="11.5" fill={d.projetado ? "#94A3B8" : EIXO}>{d.rotulo}</text>
                </g>
              );
            })}
          </svg>
        )}
      </div>
      {legenda}
    </>
  );
}

// ── Rosca ───────────────────────────────────────────────────
export function Donut({ data, centro, centroRotulo, tamanho = 168, vazio = "Nenhuma reprovação no período." }: {
  data: { rotulo: string; valor: number; cor: string }[]; centro: string | number; centroRotulo: string; tamanho?: number; vazio?: string;
}) {
  const total = data.reduce((s, d) => s + d.valor, 0);
  const r = tamanho / 2 - 14, c = 2 * Math.PI * r;
  let acc = 0;
  return (
    <div className="sx-donut">
      <svg width={tamanho} height={tamanho} viewBox={`0 0 ${tamanho} ${tamanho}`} role="img" aria-label={data.map((d) => `${d.rotulo}: ${d.valor}`).join(", ")} style={{ flex: "none" }}>
        <circle cx={tamanho / 2} cy={tamanho / 2} r={r} fill="none" stroke="#EEF2F7" strokeWidth="22" />
        {total > 0 && data.filter((d) => d.valor > 0).map((d) => {
          const len = (d.valor / total) * c;
          const el = (
            <circle key={d.rotulo} cx={tamanho / 2} cy={tamanho / 2} r={r} fill="none" stroke={d.cor} strokeWidth="22"
              strokeDasharray={`${Math.max(len - 2, 0.5)} ${c}`} strokeDashoffset={-acc}
              transform={`rotate(-90 ${tamanho / 2} ${tamanho / 2})`}>
              <title>{`${d.rotulo}: ${d.valor}`}</title>
            </circle>
          );
          acc += len;
          return el;
        })}
        <text x="50%" y="48%" textAnchor="middle" fontSize="30" fontWeight="700" fill="#0F172A">{centro}</text>
        <text x="50%" y="62%" textAnchor="middle" fontSize="12" fill={EIXO}>{centroRotulo}</text>
      </svg>
      <div className="sx-donut-leg">
        {total === 0 && <p className="sx-mut" style={{ margin: 0, fontSize: 14 }}>{vazio}</p>}
        {data.map((d) => (
          <div key={d.rotulo}><i style={{ background: d.cor }} />{d.rotulo}<b>{d.valor}</b></div>
        ))}
      </div>
    </div>
  );
}

// ── Barras horizontais de progresso ─────────────────────────
export function HBars({ data, max, cor = "#2F6BFF", sufixo = "", formato = (v: number) => fmtNum(v), vazio = "Sem dados no período." }: {
  data: { rotulo: string; valor: number; cor?: string }[]; max?: number; cor?: string; sufixo?: string; formato?: (v: number) => string; vazio?: string;
}) {
  const topo = max ?? Math.max(0, ...data.map((d) => d.valor));
  if (!data.length) return <div className="sx-empty">{vazio}</div>;
  return (
    <div className="sx-hbars">
      {data.map((d) => (
        <div key={d.rotulo}>
          <div className="sx-hbar-top"><span>{d.rotulo}</span><b>{formato(d.valor)}{sufixo}</b></div>
          <div className="sx-hbar-track" role="img" aria-label={`${d.rotulo}: ${formato(d.valor)}${sufixo}`}>
            <i style={{ width: `${topo ? (d.valor / topo) * 100 : 0}%`, background: d.cor || cor }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export const CORES = {
  azul: "#2F6BFF", ciano: "#22D3EE", violeta: "#7C5CFF", verde: "#12B76A", laranja: "#F79009", vermelho: "#F04438", cinza: "#94A3B8",
};
