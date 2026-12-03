import { useEffect, useState } from "react";
import { FileDown, FileSpreadsheet, Printer, Package, CheckCircle2, XCircle, Percent } from "lucide-react";
import { toast } from "sonner";
import api from "../lib/api";
import { useDemo } from "../lib/demo";
import { DEMO } from "../lib/demoData";
import { usePainel, type FiltroPainel } from "../lib/painel";
import { n0, n1, kg, dataHora, data as fmtData, pct } from "../lib/fmt";
import { Card, Kpi, Button, ResultadoBadge, Empty } from "../components/smartia/ui";
import { StackedBars, Donut, HBars, CORES } from "../components/smartia/charts";
import { useFinanceiro, montarFinanceiro, brl } from "../lib/financeiro";

const hojeISO = () => new Date().toLocaleDateString("en-CA");
const diasAtras = (n: number) => new Date(Date.now() - n * 86400000).toLocaleDateString("en-CA");

const COR_MOTIVO: Record<string, string> = {
  peso: CORES.laranja, camera: CORES.violeta, nao_reconhecido: CORES.azul, qr: CORES.ciano, outros: CORES.cinza,
};
const SERIES_MES = [
  { chave: "aprovadas", nome: "Aprovadas", cor: CORES.azul },
  { chave: "reprovadas", nome: "Reprovadas", cor: CORES.vermelho },
];

const escHtml = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

export function Reports() {
  const { demo } = useDemo();
  const [clientes, setClientes] = useState<{ id: number; nome: string }[]>([]);
  const [form, setForm] = useState<FiltroPainel>({ de: diasAtras(150), ate: hojeISO(), cliente_id: "", resultado: "" });
  const [filtro, setFiltro] = useState<FiltroPainel>(form);
  const { dados, erro, carregando } = usePainel(!demo, filtro);
  const [baixando, setBaixando] = useState<string | null>(null);
  const finReal = useFinanceiro(!demo);
  const fin = demo ? montarFinanceiro(DEMO.financeiro.meses, { valor_em_risco: DEMO.financeiro.valor_em_risco }) : finReal.dados;

  useEffect(() => {
    if (demo) return;
    api.get<{ id: number; nome: string }[]>("/api/clientes").then((r) => setClientes(r.data)).catch(() => {});
  }, [demo]);

  // ── Dados normalizados ────────────────────────────────────
  const a = DEMO.analise;
  const k = demo
    ? { total: a.total, aprovadas: a.aprovadas, reprovadas: a.divergencias, taxa: a.aprovacao_pct as number | null }
    : dados ? { total: dados.periodo.total, aprovadas: dados.periodo.aprovadas, reprovadas: dados.periodo.reprovadas, taxa: dados.periodo.taxa_aprovacao } : null;
  const mensal = demo ? a.mensal : dados?.mensal ?? [];
  const motivos = (demo ? a.motivos : dados?.motivos ?? []).map((m) => ({ rotulo: m.rotulo, valor: m.valor, cor: COR_MOTIVO[m.chave] || CORES.cinza }));
  const porProduto = demo ? DEMO.relatorios.porProduto : dados?.por_produto ?? [];
  const registros = demo
    ? DEMO.registros.map((r) => ({ id: r.id, produto: r.produto, qr: r.qr, peso: r.peso as number | null, resultado: r.resultado, motivo: r.motivo, cliente: r.cliente as string | null, lote: r.lote as string | null, quando: r.data }))
    : (dados?.registros ?? []).map((r) => ({ id: r.id, produto: r.produto || "Não identificado", qr: r.qr, peso: r.peso, resultado: r.resultado, motivo: r.motivo, cliente: r.cliente, lote: r.lote, quando: r.criado_em }));
  const periodoTxt = demo
    ? `${fmtData(DEMO.relatorios.de)} a ${fmtData(DEMO.relatorios.ate)}`
    : `${fmtData(filtro.de)} a ${fmtData(filtro.ate)}`;

  const baixar = async (formato: "csv" | "xlsx") => {
    if (demo) { toast.info("Modo demonstração: desligue a chave para exportar os dados reais."); return; }
    setBaixando(formato);
    try {
      const params = { ...Object.fromEntries(Object.entries(filtro).filter(([, v]) => v)), formato };
      const r = await api.get("/api/painel/resumo", { params, responseType: "blob" });
      const url = URL.createObjectURL(r.data as Blob);
      const el = document.createElement("a");
      el.href = url;
      el.download = `smartia-validacoes-${hojeISO()}.${formato}`;
      el.click();
      URL.revokeObjectURL(url);
      toast.success(formato === "csv" ? "CSV exportado." : "Planilha Excel exportada.");
    } catch {
      toast.error("Falha ao exportar.");
    } finally {
      setBaixando(null);
    }
  };

  // Exportação antiga dos resíduos (registros_residuos), mantida
  const baixarResiduos = async (formato: "csv" | "excel") => {
    if (demo) { toast.info("Modo demonstração: desligue a chave para exportar os dados reais."); return; }
    setBaixando("res-" + formato);
    try {
      const params: Record<string, string> = {};
      if (filtro.de) params.startDate = filtro.de;
      if (filtro.ate) params.endDate = filtro.ate;
      const r = await api.get(`/api/reports/export/${formato}`, { params, responseType: "blob" });
      const url = URL.createObjectURL(r.data as Blob);
      const el = document.createElement("a");
      el.href = url;
      el.download = `smartia-residuos-${hojeISO()}.${formato === "csv" ? "csv" : "xlsx"}`;
      el.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error("Falha ao exportar os resíduos.");
    } finally {
      setBaixando(null);
    }
  };

  const imprimir = () => {
    if (!k || registros.length === 0) { toast.error("Nenhum dado para imprimir"); return; }
    const win = window.open("", "_blank");
    if (!win) { toast.error("Pop-up bloqueado. Permita pop-ups e tente novamente."); return; }
    const linhas = registros.map((r) => `<tr><td class="m">#${r.id}</td><td>${escHtml(r.produto)}</td><td class="m">${escHtml(r.qr || "—")}</td>
      <td class="n">${kg(r.peso)}</td><td class="${r.resultado === "aprovado" ? "ok" : "err"}">${r.resultado === "aprovado" ? "Aprovada" : "Reprovada"}</td>
      <td>${escHtml(r.motivo || "—")}</td><td>${escHtml(dataHora(r.quando))}</td></tr>`).join("");
    const mot = motivos.map((m) => `<tr><td>${escHtml(m.rotulo)}</td><td class="n">${m.valor}</td></tr>`).join("");
    const impactos = fin ? `<h2>Principais impactos (desde o início dos registros de material)</h2>
<div class="kpis">
  <div class="kpi"><small>Economia gerada</small><b>${brl(fin.economia)}</b></div>
  <div class="kpi"><small>Perda com descarte</small><b>${brl(fin.prejuizo)}</b></div>
  <div class="kpi"><small>Resultado líquido</small><b>${brl(fin.resultado)}</b></div>
  <div class="kpi"><small>Prejuízo evitado</small><b>${n1(fin.taxa_prejuizo_evitado)}%</b></div>
</div>
<p>Sem o processo, a perda simulada seria de <b>${brl(fin.perda_sem_processo)}</b>; com ele foi de <b>${brl(fin.prejuizo)}</b>.
Material reaproveitado: <b>${n0(fin.peso_reaproveitado)} kg</b> de ${n0(fin.peso_total)} kg registrados.</p>
${fin.meses.length ? `<table><thead><tr><th>Mês</th><th class="n">Economia</th><th class="n">Custo</th><th class="n">Perda</th><th class="n">Resultado</th></tr></thead><tbody>${fin.meses.map((m) => `<tr><td>${m.rotulo}/${m.mes.slice(0, 4)}</td><td class="n">${brl(m.economia)}</td><td class="n">${brl(m.custo)}</td><td class="n">${brl(m.prejuizo)}</td><td class="n">${brl(m.economia - m.prejuizo)}</td></tr>`).join("")}</tbody></table>` : ""}` : "";
    const prod = porProduto.map((p) => `<tr><td>${escHtml(p.rotulo)}</td><td class="n">${p.valor}</td></tr>`).join("");
    win.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Relatório SmartIA</title>
<style>
  body{font-family:Inter,Arial,sans-serif;font-size:12px;color:#0F172A;margin:24px}
  h1{font-size:20px;margin:0 0 4px}.sub{color:#64748B;margin-bottom:20px}
  .kpis{display:flex;gap:12px;margin-bottom:20px}.kpi{flex:1;border:1px solid #E2E8F0;border-radius:12px;padding:10px 14px}
  .kpi small{color:#64748B;display:block}.kpi b{font-size:20px}
  h2{font-size:13px;margin:18px 0 6px}
  table{width:100%;border-collapse:collapse;margin-bottom:12px}th{text-align:left;font-size:10px;text-transform:uppercase;letter-spacing:.05em;color:#64748B;border-bottom:1px solid #E2E8F0;padding:6px}
  td{padding:6px;border-bottom:1px solid #EEF2F7}.n{text-align:right}.m{font-family:'JetBrains Mono',monospace}
  .ok{color:#067647;font-weight:600}.err{color:#B42318;font-weight:600}
  .foot{margin-top:24px;color:#94A3B8;font-size:10px;text-align:center}
</style></head><body>
<h1>Relatório de conferência de expedição · SmartIA</h1>
<div class="sub">Período: ${periodoTxt} · gerado em ${new Date().toLocaleString("pt-BR")}${demo ? " · DADOS DE EXEMPLO" : ""}</div>
<div class="kpis">
  <div class="kpi"><small>Caixas validadas</small><b>${n0(k.total)}</b></div>
  <div class="kpi"><small>Aprovadas</small><b>${n0(k.aprovadas)}</b></div>
  <div class="kpi"><small>Reprovadas</small><b>${n0(k.reprovadas)}</b></div>
  <div class="kpi"><small>Taxa de aprovação</small><b>${n1(k.taxa ?? pct(k.aprovadas, k.total))}%</b></div>
</div>
${impactos}
<h2>Motivos de reprovação</h2><table><thead><tr><th>Motivo</th><th class="n">Caixas</th></tr></thead><tbody>${mot}</tbody></table>
<h2>Validações por produto</h2><table><thead><tr><th>Produto</th><th class="n">Caixas</th></tr></thead><tbody>${prod}</tbody></table>
<h2>Registros recentes</h2><table><thead><tr><th>Caixa</th><th>Produto</th><th>QR code</th><th class="n">Peso (kg)</th><th>Resultado</th><th>Motivo</th><th>Data</th></tr></thead><tbody>${linhas}</tbody></table>
<div class="foot">© ${new Date().getFullYear()} SmartIA · relatório gerado automaticamente</div>
<script>window.onload=()=>{window.print();}</script></body></html>`);
    win.document.close();
  };

  return (
    <div className="sx-stack">
      <Card title="Filtros" subtitle={`Período: ${periodoTxt}`}>
        <form onSubmit={(e) => { e.preventDefault(); setFiltro(form); }}
          style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", alignItems: "end" }}>
          <label className="sx-field">Data inicial
            <input type="date" className="sx-input" value={form.de} disabled={demo} onChange={(e) => setForm((f) => ({ ...f, de: e.target.value }))} />
          </label>
          <label className="sx-field">Data final
            <input type="date" className="sx-input" value={form.ate} disabled={demo} onChange={(e) => setForm((f) => ({ ...f, ate: e.target.value }))} />
          </label>
          <label className="sx-field">Cliente
            <select className="sx-input" value={form.cliente_id} disabled={demo} onChange={(e) => setForm((f) => ({ ...f, cliente_id: e.target.value }))}>
              <option value="">Todos os clientes</option>
              {(demo ? DEMO.clientes.lista : clientes).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </label>
          <label className="sx-field">Resultado
            <select className="sx-input" value={form.resultado} disabled={demo} onChange={(e) => setForm((f) => ({ ...f, resultado: e.target.value }))}>
              <option value="">Todos</option>
              <option value="aprovado">Aprovadas</option>
              <option value="reprovado">Reprovadas</option>
            </select>
          </label>
          <button type="submit" className="sx-btn primary" disabled={demo || carregando}>{carregando ? "Aplicando…" : "Aplicar filtros"}</button>
        </form>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 16, paddingTop: 16, borderTop: "1px solid #E2E8F0" }}>
          <Button icon={Printer} onClick={imprimir}>Exportar PDF</Button>
          <Button icon={FileDown} disabled={baixando !== null} onClick={() => baixar("csv")}>{baixando === "csv" ? "Exportando…" : "Exportar CSV"}</Button>
          <Button icon={FileSpreadsheet} disabled={baixando !== null} onClick={() => baixar("xlsx")}>{baixando === "xlsx" ? "Exportando…" : "Exportar Excel"}</Button>
          {!demo && (
            <span style={{ marginLeft: "auto", display: "flex", gap: 8, alignItems: "center" }}>
              <span className="sx-mut" style={{ fontSize: 13 }}>Resíduos:</span>
              <Button size="sm" disabled={baixando !== null} onClick={() => baixarResiduos("csv")}>CSV</Button>
              <Button size="sm" disabled={baixando !== null} onClick={() => baixarResiduos("excel")}>Excel</Button>
            </span>
          )}
        </div>
      </Card>

      {erro && !demo && <p className="sx-note" role="alert" style={{ color: "#B42318", marginTop: 0 }}>{erro}</p>}

      <div className="sx-grid sx-g4">
        <Kpi icon={Package} tone="blue" label="Caixas validadas" value={n0(k?.total)} sub="No período filtrado" />
        <Kpi icon={CheckCircle2} tone="green" label="Aprovadas" value={n0(k?.aprovadas)} sub="Liberadas para envio" />
        <Kpi icon={XCircle} tone="red" label="Reprovadas" value={n0(k?.reprovadas)} sub="Retidas na conferência" />
        <Kpi icon={Percent} tone="violet" label="Taxa de aprovação" value={n1(k ? k.taxa ?? pct(k.aprovadas, k.total) : null)} unit="%" sub="Aprovadas ÷ validadas" />
      </div>

      <Card title="Resumo econômico" subtitle="Material reaproveitado × descartado, desde o início dos registros (não segue o filtro de datas)">
        <div className="sx-stats">
          <div style={{ ["--c" as string]: "#12B76A" }}><small>Economia gerada</small><b>{brl(fin?.economia)}</b><span>Já descontado o custo</span></div>
          <div style={{ ["--c" as string]: "#F04438" }}><small>Perda com descarte</small><b>{brl(fin?.prejuizo)}</b><span>Sem o processo: {brl(fin?.perda_sem_processo)}</span></div>
          <div style={{ ["--c" as string]: "#2F6BFF" }}><small>Resultado líquido</small><b>{brl(fin?.resultado)}</b><span>Economia menos perda</span></div>
          <div style={{ ["--c" as string]: "#7C5CFF" }}><small>Prejuízo evitado</small><b>{n1(fin?.taxa_prejuizo_evitado)}%</b><span>Entra no PDF</span></div>
        </div>
      </Card>

      <div className="sx-grid sx-g-2-1">
        <Card title="Evolução mensal" subtitle="Últimos 5 meses dentro do filtro">
          <StackedBars data={mensal} series={SERIES_MES} height={250} />
        </Card>
        <Card title="Motivos de reprovação">
          <Donut data={motivos} centro={n0(motivos.reduce((s, m) => s + m.valor, 0))} centroRotulo="reprovações" />
        </Card>
      </div>

      <div className="sx-grid sx-g-side">
        <Card title="Validações por produto" subtitle="Caixas conferidas no período">
          <HBars data={porProduto} />
        </Card>
        <Card title="Registros recentes" subtitle={demo ? undefined : "Até 50 mais recentes; exporte para ver todos"} flush>
          {registros.length === 0 ? <Empty>{carregando ? "Carregando…" : "Nenhum registro para os filtros selecionados."}</Empty> : (
            <div className="sx-table-wrap">
              <table className="sx-table">
                <thead><tr><th>Caixa</th><th>Produto</th><th>Cliente / lote</th><th className="n">Peso (kg)</th><th>Resultado</th><th>Motivo</th><th>Data</th></tr></thead>
                <tbody>
                  {registros.map((r) => (
                    <tr key={r.id}>
                      <td className="sx-mono nw">#{r.id}</td>
                      <td>{r.produto}{r.qr && <div className="sec sx-mono">{r.qr}</div>}</td>
                      <td className="sec">{r.cliente ? <>{r.cliente}<div className="sx-mono">{r.lote}</div></> : "—"}</td>
                      <td className="n sx-mono">{kg(r.peso)}</td>
                      <td><ResultadoBadge resultado={r.resultado} /></td>
                      <td className="sec">{r.motivo || "—"}</td>
                      <td className="sec nw">{dataHora(r.quando)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
