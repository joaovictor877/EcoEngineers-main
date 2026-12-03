import { useNavigate } from "react-router-dom";
import { CheckCircle2, Brain, AlertTriangle, ShieldAlert, ArrowRight } from "lucide-react";
import { Card, Kpi } from "../components/smartia/ui";
import { StackedBars, Donut, LineArea, HBars, CORES } from "../components/smartia/charts";
import { useDemo } from "../lib/demo";
import { DEMO } from "../lib/demoData";
import { usePainel } from "../lib/painel";
import { n0, n1 } from "../lib/fmt";
import { useFinanceiro, montarFinanceiro, brl } from "../lib/financeiro";

const COR_MOTIVO: Record<string, string> = {
  peso: CORES.laranja, camera: CORES.violeta, nao_reconhecido: CORES.azul, qr: CORES.ciano, outros: CORES.cinza,
};

const SERIES_MES = [
  { chave: "aprovadas", nome: "Aprovadas", cor: CORES.azul },
  { chave: "reprovadas", nome: "Reprovadas", cor: CORES.vermelho },
];

export function ProcessAnalysis() {
  const { demo } = useDemo();
  const { dados, erro } = usePainel(!demo);
  const navigate = useNavigate();
  const finReal = useFinanceiro(!demo);
  const fin = demo ? montarFinanceiro(DEMO.financeiro.meses, { valor_em_risco: DEMO.financeiro.valor_em_risco }) : finReal.dados;
  const a = DEMO.analise;

  const k = demo
    ? { taxa: a.aprovacao_pct, aprovadas: a.aprovadas, total: a.total, conf: a.confianca_media, div: a.divergencias, esc: a.escapes as number | null }
    : dados ? {
      taxa: dados.periodo.taxa_aprovacao, aprovadas: dados.periodo.aprovadas, total: dados.periodo.total,
      conf: dados.periodo.confianca_media, div: dados.periodo.reprovadas, esc: dados.periodo.escapes,
    } : null;

  const mensal = demo ? a.mensal : dados?.mensal ?? [];
  const motivos = (demo ? a.motivos : dados?.motivos ?? []).map((m) => ({ rotulo: m.rotulo, valor: m.valor, cor: COR_MOTIVO[m.chave] || CORES.cinza }));
  const detectores = demo ? a.detectores : dados?.detectores ?? [];
  const confianca = mensal.map((m) => ({ rotulo: m.rotulo, valor: m.confianca }));
  const totalMotivos = motivos.reduce((s, m) => s + m.valor, 0);

  return (
    <div className="sx-stack">
      {erro && !demo && <p className="sx-note" role="alert" style={{ color: "#B42318", marginTop: 0 }}>{erro}</p>}

      <div className="sx-grid sx-g4">
        <Kpi icon={CheckCircle2} tone="green" label="Taxa de aprovação" value={n1(k?.taxa)} unit="%"
          sub={k ? `${n0(k.aprovadas)} de ${n0(k.total)} caixas` : undefined} />
        <Kpi icon={Brain} tone="violet" label="Confiança média da IA" value={n1(k?.conf)} unit="%" sub="Na identificação do item pela câmera" />
        <Kpi icon={AlertTriangle} tone="orange" label="Divergências barradas" value={n0(k?.div)} sub="Caixas retidas antes de sair" />
        <Kpi icon={ShieldAlert} tone="red" label="Escapes para o cliente" value={n0(k?.esc)} sub="Problemas encontrados pelo cliente" />
      </div>

      <div className="sx-grid sx-g-2-1">
        <Card title="Conferências por mês" subtitle="Aprovadas e reprovadas nos últimos 5 meses">
          <StackedBars data={mensal} series={SERIES_MES} height={260} />
        </Card>
        <Card title="Motivos de reprovação" subtitle="Por que as caixas foram retidas">
          <Donut data={motivos} centro={n0(totalMotivos)} centroRotulo="reprovações" />
        </Card>
      </div>

      <div className="sx-grid sx-g2">
        <Card title="Confiança da IA por mês" subtitle="Média da confiança na identificação do item">
          <LineArea data={confianca} height={230} cor={CORES.violeta} sufixo="%" casas={1} vazio="Sem leituras da IA no período." />
        </Card>
        <Card title="Quem detectou a divergência" subtitle="Qual conferência barrou cada caixa reprovada">
          <HBars data={detectores.map((d, i) => ({ ...d, cor: [CORES.laranja, CORES.violeta, CORES.ciano][i] }))} vazio="Nenhuma reprovação no período." />
          <p className="sx-note">Cada reprovação conta uma vez, pelo primeiro motivo registrado.</p>
        </Card>
      </div>

      <div className="sx-grid sx-g-2-1">
        <Card title="Desperdício e economia" subtitle="Material que sobra da produção, registrado pela equipe"
          action={<button type="button" className="sx-link" onClick={() => navigate("/financeiro")}>Ganhos e perdas <ArrowRight size={14} aria-hidden="true" /></button>}>
          <div className="sx-stats">
            <div style={{ ["--c" as string]: "#F04438" }}><small>Desperdício real</small><b>{n1(fin?.taxa_desperdicio)}%</b><span>Do valor em risco, o que virou perda</span></div>
            <div style={{ ["--c" as string]: "#12B76A" }}><small>Economia gerada</small><b>{n1(fin?.taxa_economia)}%</b><span>Do valor em risco, o que foi recuperado</span></div>
            <div style={{ ["--c" as string]: "#7C5CFF" }}><small>Prejuízo evitado</small><b>{n1(fin?.taxa_prejuizo_evitado)}%</b><span>Do que poderia ter sido perdido</span></div>
            <div style={{ ["--c" as string]: "#F79009" }}><small>Desperdício sem o processo</small><b>{n1(fin?.taxa_sem_processo)}%</b><span>Simulação: tudo descartado</span></div>
          </div>
        </Card>
        <Card title="Com o processo × sem o processo" subtitle="Perda em R$">
          <HBars formato={(v) => brl(v)} data={[
            { rotulo: "Com o processo (real)", valor: fin?.prejuizo ?? 0, cor: CORES.vermelho },
            { rotulo: "Sem o processo (simulado)", valor: fin?.perda_sem_processo ?? 0, cor: "#FDA29B" },
          ]} />
        </Card>
      </div>
    </div>
  );
}
