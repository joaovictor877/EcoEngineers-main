import { useNavigate } from "react-router-dom";
import { Package, CheckCircle2, XCircle, Timer, Factory, AlertTriangle, ArrowRight } from "lucide-react";
import { Card, Kpi, ResultadoBadge, Button, Leds, Row, Empty, Badge } from "../components/smartia/ui";
import { LineArea } from "../components/smartia/charts";
import { useDemo } from "../lib/demo";
import { DEMO } from "../lib/demoData";
import { usePainel } from "../lib/painel";
import { useEsteira, ESTADO_TEXTO } from "../lib/esteira";
import { n0, n1, kg, hora } from "../lib/fmt";
import { useFinanceiro, montarFinanceiro, brl } from "../lib/financeiro";

const COMO_FUNCIONA = [
  { t: "Caixa no sensor", d: "O sensor de presença para a esteira quando a caixa chega no posto." },
  { t: "Pesagem", d: "A balança mede o peso e compara com o peso cadastrado do produto, dentro da tolerância." },
  { t: "Foto e IA", d: "A câmera fotografa a caixa e a IA confere se o item é o mesmo da etiqueta." },
  { t: "Decisão", d: "Peso, imagem e QR code batendo, a caixa segue. Se não, fica retida para correção." },
];

export function Dashboard() {
  const { demo } = useDemo();
  const navigate = useNavigate();
  const { dados, erro } = usePainel(!demo);
  const est = useEsteira(!demo);
  const finReal = useFinanceiro(!demo);
  const fin = demo ? montarFinanceiro(DEMO.financeiro.meses, { valor_em_risco: DEMO.financeiro.valor_em_risco }) : finReal.dados;

  // Os mesmos campos, vindos do exemplo ou do banco
  const hoje = demo ? DEMO.dashboard.hoje : dados?.hoje;
  const porHora = demo ? DEMO.dashboard.porHora : dados?.hoje.por_hora ?? [];
  const ultimas = demo
    ? DEMO.registros.slice(0, 5).map((r) => ({ id: r.id, produto: r.produto, peso: r.peso, resultado: r.resultado, quando: r.data }))
    : (dados?.registros ?? []).slice(0, 5).map((r) => ({ id: r.id, produto: r.produto, peso: r.peso, resultado: r.resultado, quando: r.criado_em }));
  const alertas = demo
    ? DEMO.dashboard.alertas
    : (dados?.alertas ?? []).map((a) => ({ titulo: a.titulo, detalhe: a.detalhe || "", hora: hora(a.criado_em), tom: "err" as const }));

  const e = est.state;
  const posto = demo ? DEMO.esteira.posto : e?.posto?.nome || "Posto de Embalagem";
  const estado = demo ? ESTADO_TEXTO[DEMO.esteira.estado] : e ? ESTADO_TEXTO[e.estado] : "—";
  const led = demo ? DEMO.esteira.led : e?.led;
  const turnoCaixas = demo ? DEMO.esteira.turno.caixas : e?.turno?.caixas;
  const peso = demo ? DEMO.esteira.balanca.peso : e?.dispositivos.balanca.peso;
  const motorTexto = demo
    ? DEMO.esteira.motor.estado
    : e ? (e.dispositivos.motor.online ? (e.dispositivos.motor.rodando ? "Girando" : "Parado") : "Offline") : "—";

  return (
    <div className="sx-stack">
      {erro && !demo && <p className="sx-note" role="alert" style={{ color: "#B42318" }}>{erro}</p>}

      <div className="sx-grid sx-g4">
        <Kpi icon={Package} tone="blue" label="Caixas conferidas hoje" value={n0(hoje?.total)} sub="Desde o início do dia" />
        <Kpi icon={CheckCircle2} tone="green" label="Taxa de aprovação" value={n1(hoje?.taxa_aprovacao)} unit="%"
          sub={hoje ? `${n0(hoje.aprovadas)} aprovadas` : undefined} />
        <Kpi icon={XCircle} tone="red" label="Reprovadas hoje" value={n0(hoje?.reprovadas)} sub="Retidas para correção" />
        <Kpi icon={Timer} tone="violet" label="Tempo médio por caixa" value={n1(hoje?.tempo_medio_s)} unit="s"
          sub={hoje?.tempo_medio_s == null && !demo ? "Medido nas caixas da esteira (do sensor à decisão)" : "Do sensor até a decisão"} />
      </div>

      <div className="sx-grid sx-g-2-1">
        <Card title="Validações por hora" subtitle="Caixas conferidas em cada hora de hoje">
          <LineArea data={porHora} height={300} vazio="Nenhuma caixa conferida hoje." />
        </Card>

        <Card title="Estado da esteira" subtitle={posto}
          footer={<Button variant="primary" size="sm" icon={Factory} onClick={() => navigate("/esteira")}>Abrir painel da esteira</Button>}>
          <div className="sx-stack" style={{ gap: 14 }}>
            <Leds aceso={led} />
            <div className="sx-rows">
              <Row label="Situação"><b>{estado}</b></Row>
              <Row label="Caixas no turno">{n0(turnoCaixas)}</Row>
              <Row label="Motor">{motorTexto}</Row>
              <Row label="Balança"><span className="sx-mono">{kg(peso)} kg</span></Row>
            </div>
          </div>
        </Card>
      </div>

      <div className="sx-grid sx-g-2-1">
        <Card title="Últimas validações" flush
          action={<button type="button" className="sx-link" onClick={() => navigate("/tracking")}>Ver todas <ArrowRight size={14} aria-hidden="true" /></button>}>
          {ultimas.length === 0 ? <Empty>Nenhuma validação registrada.</Empty> : (
            <div className="sx-table-wrap">
              <table className="sx-table">
                <thead><tr><th>Caixa</th><th>Produto</th><th className="n">Peso (kg)</th><th>Resultado</th><th className="n">Hora</th></tr></thead>
                <tbody>
                  {ultimas.map((r) => (
                    <tr key={r.id}>
                      <td className="sx-mono nw">#{r.id}</td>
                      <td>{r.produto || "Não identificado"}</td>
                      <td className="n sx-mono">{kg(r.peso)}</td>
                      <td><ResultadoBadge resultado={r.resultado} /></td>
                      <td className="n sec">{hora(r.quando)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title="Alertas recentes">
          {alertas.length === 0 ? <Empty>Nenhum alerta.</Empty> : (
            <div className="sx-list">
              {alertas.map((a, i) => (
                <div key={i}>
                  <span className={`sx-ico ${a.tom === "err" ? "red" : "orange"}`} style={{ flex: "none" }}>
                    <AlertTriangle aria-hidden="true" />
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <b>{a.titulo}</b>
                    <p>{a.detalhe}</p>
                  </div>
                  <time>{a.hora}</time>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Card title="Ganhos do processo" subtitle="Material reaproveitado em vez de descartado, desde o início dos registros"
        action={<button type="button" className="sx-link" onClick={() => navigate("/financeiro")}>Ganhos e perdas <ArrowRight size={14} aria-hidden="true" /></button>}>
        <div className="sx-stats">
          <div style={{ ["--c" as string]: "#12B76A" }}><small>Economia gerada</small><b>{brl(fin?.economia)}</b><span>Já descontado o custo</span></div>
          <div style={{ ["--c" as string]: "#F04438" }}><small>Perda com descarte</small><b>{brl(fin?.prejuizo)}</b><span>Material que foi para o lixo</span></div>
          <div style={{ ["--c" as string]: "#2F6BFF" }}><small>Material reaproveitado</small><b>{n0(fin?.peso_reaproveitado)} kg</b><span>{fin?.taxa_reaproveitamento_kg != null ? `${n1(fin.taxa_reaproveitamento_kg)}% do registrado` : "Nada registrado ainda"}</span></div>
          <div style={{ ["--c" as string]: "#7C5CFF" }}><small>Prejuízo evitado</small><b>{n1(fin?.taxa_prejuizo_evitado)}%</b><span>Do que poderia virar perda</span></div>
        </div>
      </Card>

      <Card title="Como a conferência funciona" action={<Badge tone="info">4 etapas</Badge>}>
        <div className="sx-how">
          {COMO_FUNCIONA.map((s, i) => (
            <div key={s.t}>
              <span>{i + 1}</span>
              <b>{s.t}</b>
              <p>{s.d}</p>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
