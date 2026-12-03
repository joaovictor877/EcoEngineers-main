import { useEffect, useState } from "react";
import { PiggyBank, TrendingDown, Wallet, ShieldCheck } from "lucide-react";
import { Card, Kpi, Row, Banner, Empty } from "../components/smartia/ui";
import { GroupedBars, LineArea, HBars, CORES } from "../components/smartia/charts";
import { useDemo } from "../lib/demo";
import { DEMO } from "../lib/demoData";
import { useFinanceiro, montarFinanceiro, brl } from "../lib/financeiro";
import api from "../lib/api";
import type { ClienteComResumo } from "../lib/clientes";
import { n0, n1 } from "../lib/fmt";

const SERIES = [
  { chave: "economia", nome: "Ganho (economia)", cor: CORES.verde },
  { chave: "prejuizo", nome: "Perda (descarte)", cor: CORES.vermelho },
];

interface Expedicao { valor_total: number; valor_aproveitado: number; valor_perdido: number }

// Valor das caixas expedidas, somando o resumo de cada cliente
function useExpedicao(ativo: boolean) {
  const [exp, setExp] = useState<Expedicao | null>(null);
  useEffect(() => {
    if (!ativo) return;
    api.get<ClienteComResumo[]>("/api/clientes")
      .then(({ data }) => {
        const soma = (k: keyof Expedicao) => data.reduce((s, c) => s + (Number(c.resumo?.[k]) || 0), 0);
        setExp({ valor_total: soma("valor_total"), valor_aproveitado: soma("valor_aproveitado"), valor_perdido: soma("valor_perdido") });
      })
      .catch(() => setExp(null));
  }, [ativo]);
  return exp;
}

export function Financeiro() {
  const { demo } = useDemo();
  const real = useFinanceiro(!demo);
  const expReal = useExpedicao(!demo);

  const f = demo ? montarFinanceiro(DEMO.financeiro.meses, { valor_em_risco: DEMO.financeiro.valor_em_risco }) : real.dados;
  const exp = demo ? DEMO.financeiro.expedicao : expReal;

  const barras = [
    ...(f?.meses ?? []).map((m) => ({ rotulo: m.rotulo, economia: m.economia, prejuizo: m.prejuizo })),
    ...(f?.projecao ?? []).map((p) => ({ rotulo: p.rotulo, economia: p.economia, prejuizo: p.prejuizo, projetado: true })),
  ];
  const resultadoMes = (f?.meses ?? []).map((m) => ({ rotulo: m.rotulo, valor: m.economia - m.prejuizo }));
  const semDados = !!f && f.meses.length === 0 && f.economia === 0 && f.prejuizo === 0;
  const evitado = f ? f.perda_sem_processo - f.prejuizo : null;

  return (
    <div className="sx-stack">
      {real.erro && !demo && <p className="sx-note" role="alert" style={{ color: "#B42318", marginTop: 0 }}>{real.erro}</p>}
      {semDados && !demo && (
        <Banner>
          Ainda não há material registrado. Os ganhos e perdas aparecem aqui conforme a equipe usa <b>Registrar Material</b>:
          o peso de cada sobra × o valor por kg do material cadastrado, e o destino (reaproveitar ou descartar).
          Para ver como a tela fica com dados, ligue a chave <b>Demonstração</b>.
        </Banner>
      )}

      <div className="sx-grid sx-g4">
        <Kpi icon={PiggyBank} tone="green" label="Economia gerada" value={brl(f?.economia)} sub="Reaproveitado, já descontado o custo" />
        <Kpi icon={TrendingDown} tone="red" label="Perda com descarte" value={brl(f?.prejuizo)} sub="Valor do material que foi para o lixo" />
        <Kpi icon={Wallet} tone="blue" label="Resultado líquido" value={brl(f?.resultado)} sub="Economia menos perda" />
        <Kpi icon={ShieldCheck} tone="violet" label="Prejuízo evitado" value={n1(f?.taxa_prejuizo_evitado)} unit="%"
          sub="Do que poderia virar perda, quanto foi salvo" />
      </div>

      <div className="sx-grid sx-g-2-1">
        <Card title="Ganhos e perdas por mês" subtitle="Últimos meses e projeção dos próximos 3 (média mensal), em R$">
          <GroupedBars data={barras} series={SERIES} height={280} formato={(v) => brl(v)}
            vazio="Nenhum material registrado nos últimos meses." />
        </Card>

        <Card title="Com o processo × sem o processo" subtitle="Quanto se perderia se tudo fosse descartado">
          <HBars formato={(v) => brl(v)} data={[
            { rotulo: "Perda real, com o processo", valor: f?.prejuizo ?? 0, cor: CORES.vermelho },
            { rotulo: "Perda simulada, sem o processo", valor: f?.perda_sem_processo ?? 0, cor: "#FDA29B" },
          ]} />
          <div className="sx-rows" style={{ marginTop: 16 }}>
            <Row label="Perda evitada pelo processo"><b style={{ color: "#067647" }}>{brl(evitado)}</b></Row>
            <Row label="Valor total em risco">{brl(f?.valor_em_risco)}</Row>
            <Row label="Desperdício real">{f?.taxa_desperdicio == null ? "—" : `${n1(f.taxa_desperdicio)}%`}</Row>
            <Row label="Desperdício sem o processo">{f?.taxa_sem_processo == null ? "—" : `${n1(f.taxa_sem_processo)}%`}</Row>
          </div>
        </Card>
      </div>

      <div className="sx-grid sx-g2">
        <Card title="Resultado líquido por mês" subtitle="Economia menos perda, em R$">
          <LineArea data={resultadoMes} height={230} cor={CORES.azul} vazio="Sem meses com registro." />
        </Card>

        <Card title="Material e expedição" subtitle="De onde vem o resultado">
          <div className="sx-rows">
            <Row label="Material registrado"><span className="sx-mono">{n0(f?.peso_total)} kg</span></Row>
            <Row label="Reaproveitado"><span className="sx-mono">{n0(f?.peso_reaproveitado)} kg ({n1(f?.taxa_reaproveitamento_kg)}%)</span></Row>
            <Row label="Custo de reaproveitar">{brl(f?.custo)}</Row>
            <Row label="Valor das caixas expedidas">{exp ? brl(exp.valor_total) : "—"}</Row>
            <Row label="Chegaram bem ao cliente">{exp ? brl(exp.valor_aproveitado) : "—"}</Row>
            <Row label="Perdido na expedição"><b style={{ color: exp?.valor_perdido ? "#B42318" : undefined }}>{exp ? brl(exp.valor_perdido) : "—"}</b></Row>
          </div>
          <p className="sx-note">Expedição: preço da caixa (cadastro do produto) × caixas. Perdido = caixas descartadas ou com problema no cliente.</p>
        </Card>
      </div>

      <Card title="Resumo mensal" flush>
        {!f || f.meses.length === 0 ? <Empty>Nenhum mês com material registrado.</Empty> : (
          <div className="sx-table-wrap">
            <table className="sx-table">
              <thead>
                <tr><th>Mês</th><th className="n">Economia</th><th className="n">Custo de reaproveitar</th><th className="n">Perda</th><th className="n">Resultado</th><th className="n">Reaproveitado</th></tr>
              </thead>
              <tbody>
                {f.meses.map((m) => (
                  <tr key={m.mes}>
                    <td className="nw">{m.rotulo}/{m.mes.slice(0, 4)}</td>
                    <td className="n sx-mono">{brl(m.economia)}</td>
                    <td className="n sx-mono sec">{brl(m.custo)}</td>
                    <td className="n sx-mono">{brl(m.prejuizo)}</td>
                    <td className="n sx-mono"><b style={{ color: m.economia - m.prejuizo >= 0 ? "#067647" : "#B42318" }}>{brl(m.economia - m.prejuizo)}</b></td>
                    <td className="n sx-mono sec">{m.peso ? `${n1((m.peso_reaproveitado / m.peso) * 100)}%` : "—"}</td>
                  </tr>
                ))}
                <tr>
                  <td><b>Total</b></td>
                  <td className="n sx-mono"><b>{brl(f.economia)}</b></td>
                  <td className="n sx-mono"><b>{brl(f.custo)}</b></td>
                  <td className="n sx-mono"><b>{brl(f.prejuizo)}</b></td>
                  <td className="n sx-mono"><b>{brl(f.resultado)}</b></td>
                  <td className="n sx-mono"><b>{f.taxa_reaproveitamento_kg == null ? "—" : `${n1(f.taxa_reaproveitamento_kg)}%`}</b></td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
