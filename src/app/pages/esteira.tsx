import { useEffect, useState } from "react";
import {
  Power, PowerOff, Pause, Play, Scale, Cog, Camera, AlertTriangle, RefreshCw, Loader2, Clock,
} from "lucide-react";
import { toast } from "sonner";
import api from "../lib/api";
import { useDemo } from "../lib/demo";
import { DEMO } from "../lib/demoData";
import { useEsteira, ESTADO_TEXTO, sevCaixa, type EsteiraState, type CaixaEsteira } from "../lib/esteira";
import { fotoUrl } from "../lib/painel";
import { kg, n0, n1, hora, data as fmtData } from "../lib/fmt";
import { Card, Button, Leds, Stepper, Row, Badge, Empty, ResultadoBadge, Switch, type TomBadge } from "../components/smartia/ui";

// Tempo entre dois instantes, em texto curto: "2 h 15 min"
function duracao(de: string, ate?: string | null) {
  const ms = (ate ? new Date(ate).getTime() : Date.now()) - new Date(de).getTime();
  if (!isFinite(ms) || ms < 0) return "—";
  const min = Math.round(ms / 60000);
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")} min`;
}
const seg = (ms: number | null | undefined) => (ms == null ? "—" : `${n1(ms / 1000)} s`);

interface Turno {
  id: number; iniciado_em: string; encerrado_em: string | null;
  caixas: number; verdes: number; laranjas: number; vermelhos: number; duracao_media_ms: number | null;
}

// Histórico de turnos da esteira: quando começou, quanto durou, caixas e
// tempo médio por caixa. No modo demonstração a API devolve exemplos.
function HistoricoTurnos({ demo }: { demo: boolean }) {
  // No exemplo, o turno aberto vai até a última caixa de exemplo (não até hoje)
  const agoraDemo = "2026-11-30T09:41:00";
  const [turnos, setTurnos] = useState<Turno[] | null>(null);
  useEffect(() => {
    api.get<Turno[]>("/api/esteira/turnos").then((r) => setTurnos(r.data)).catch(() => setTurnos([]));
  }, []);
  return (
    <Card title="Histórico de turnos" subtitle="Últimos 30 turnos da esteira" flush>
      {!turnos ? <Empty>Carregando…</Empty> : turnos.length === 0 ? <Empty>Nenhum turno registrado ainda.</Empty> : (
        <div className="sx-table-wrap">
          <table className="sx-table">
            <thead><tr><th>Dia</th><th>Início</th><th>Fim</th><th className="n">Duração</th><th className="n">Caixas</th><th className="n">Aprovadas</th><th className="n">Divergências</th><th className="n">Erros graves</th><th className="n">Tempo médio/caixa</th></tr></thead>
            <tbody>
              {turnos.map((t) => (
                <tr key={t.id}>
                  <td className="nw">{fmtData(t.iniciado_em)}</td>
                  <td className="sx-mono">{hora(t.iniciado_em)}</td>
                  <td className="sx-mono">{t.encerrado_em ? hora(t.encerrado_em) : <Badge tone="info">Aberto</Badge>}</td>
                  <td className="n nw">{duracao(t.iniciado_em, t.encerrado_em ?? (demo ? agoraDemo : null))}</td>
                  <td className="n sx-mono"><b>{n0(t.caixas)}</b></td>
                  <td className="n sx-mono">{n0(t.verdes)}</td>
                  <td className="n sx-mono">{n0(t.laranjas)}</td>
                  <td className="n sx-mono">{n0(t.vermelhos)}</td>
                  <td className="n sx-mono">{seg(t.duracao_media_ms)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

// Simulação da balança: o servidor usa o peso cadastrado de cada caixa (ou um
// peso errado, quando "próxima caixa com divergência" está armado) e a ponte
// mostra esse peso na telinha da esteira.
function SimulacaoBalanca({ sim, onState }: { sim: NonNullable<EsteiraState["simulacao"]>; onState: (s: EsteiraState) => void }) {
  const [enviando, setEnviando] = useState(false);
  const mandar = async (campos: Partial<NonNullable<EsteiraState["simulacao"]>>, msg?: string) => {
    setEnviando(true);
    try {
      const r = await api.post<EsteiraState>("/api/esteira/simulacao", campos);
      onState(r.data);
      if (msg) toast.success(msg);
    } catch (e: any) {
      toast.error(e?.response?.data?.error || "Não foi possível mudar a simulação.");
    } finally {
      setEnviando(false);
    }
  };
  return (
    <Card title="Simulação da balança" subtitle="Peso de cada caixa vem do cadastro do produto; a telinha mostra o mesmo peso"
      action={<Badge tone={sim.ativa ? "warn" : "mute"}>{sim.ativa ? "Ligada" : "Desligada"}</Badge>}>
      <div className="sx-stack" style={{ gap: 14 }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 18 }}>
          <Switch checked={sim.ativa} label="Peso simulado" onChange={(v) => mandar({ ativa: v }, v ? "Simulação ligada" : "Simulação desligada: peso real da balança")} />
          <Switch checked={sim.ignorarImagem} label="Câmera (IA) não decide" onChange={(v) => mandar({ ignorarImagem: v })} />
        </div>
        {sim.divergir ? (
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
            <Badge tone="warn">A próxima caixa vai dar DIVERGÊNCIA de peso</Badge>
            <Button size="sm" disabled={enviando} onClick={() => mandar({ divergir: false }, "Divergência cancelada")}>Cancelar</Button>
          </div>
        ) : (
          <button type="button" disabled={enviando} onClick={() => mandar({ divergir: true }, "Próxima caixa vai dar divergência")}
            className="sx-btn" style={{ minHeight: 56, fontSize: 16, fontWeight: 700, color: "#fff", border: 0, background: "linear-gradient(180deg,#F79009 0%,#DC6803 100%)" }}>
            <AlertTriangle aria-hidden="true" /> Próxima caixa com DIVERGÊNCIA
          </button>
        )}
        <p className="sx-note" style={{ margin: 0 }}>
          Ligada, a balança física é ignorada. Sem o botão, a caixa sai com o peso certo (aprova); com o botão, sai com peso fora da tolerância,
          a esteira para no laranja e espera Retomar. Reiniciar o servidor desliga a simulação.
        </p>
      </div>
    </Card>
  );
}

type Acao = "ligar" | "desligar" | "pausar" | "retomar" | "zerar-balanca";

const ETAPAS = [
  { title: "Caixa no sensor", hint: "Esteira para no posto" },
  { title: "Pesagem", hint: "Balança compara com o cadastro" },
  { title: "Foto e IA", hint: "Câmera confere o item" },
  { title: "Decisão", hint: "Segue ou fica retida" },
];

const SEV: Record<string, [TomBadge, string]> = {
  verde: ["ok", "Aprovada"], laranja: ["warn", "Divergência"], vermelho: ["err", "Erro grave"],
};

function etapaAtual(s: EsteiraState) {
  if (s.estado === "conferindo") {
    if (s.etapa === "pesando") return 1;
    if (s.etapa === "fotografando" || s.etapa === "analisando") return 2;
    return 0;
  }
  if (s.estado === "parada_alerta") return 3;
  return s.dispositivos.motor.sensor ? 0 : -1;
}

function Foto({ url, alt, size }: { url: string | null; alt: string; size: number }) {
  const [erro, setErro] = useState(false);
  const src = fotoUrl(url);
  if (!src || erro) return null;
  return (
    <a href={src} target="_blank" rel="noreferrer" style={{ flex: "none" }}>
      <img src={src} alt={alt} onError={() => setErro(true)}
        style={{ width: size, height: size, objectFit: "cover", borderRadius: 10, border: "1px solid #E2E8F0" }} />
    </a>
  );
}

const Online = ({ on }: { on: boolean }) => <Badge tone={on ? "ok" : "err"}>{on ? "Online" : "Offline"}</Badge>;

export function Esteira() {
  const { demo } = useDemo();
  const { state, setState, erro, carregando, carregar } = useEsteira(!demo);
  const [enviando, setEnviando] = useState<Acao | null>(null);

  const executar = async (acao: Acao) => {
    if (demo) { toast.info("Modo demonstração: nenhum comando é enviado à esteira."); return; }
    if (acao === "desligar" && !window.confirm("Desligar a esteira e encerrar o turno?")) return;
    setEnviando(acao);
    try {
      const r = await api.post<EsteiraState>(`/api/esteira/${acao}`);
      if (r.data && typeof r.data === "object" && "estado" in r.data) setState(r.data);
      else carregar();
      const msg: Record<Acao, string> = {
        ligar: "Esteira ligada", desligar: "Esteira desligada e turno encerrado", pausar: "Esteira pausada",
        retomar: "Esteira retomada", "zerar-balanca": "Balança zerada",
      };
      toast.success(msg[acao]);
    } catch (e: any) {
      toast.error(e?.response?.data?.error || "Não foi possível executar o comando.");
    } finally {
      setEnviando(null);
    }
  };

  if (!demo && carregando && !state) {
    return <div className="sx-card sx-empty" role="status"><Loader2 className="animate-spin" size={18} style={{ display: "inline", marginRight: 8 }} aria-hidden="true" />Carregando estado da esteira…</div>;
  }
  if (!demo && !state) {
    return (
      <Card title="Não foi possível carregar a esteira">
        <p className="sx-note" role="alert" style={{ marginTop: 0 }}>{erro || "Erro ao carregar a esteira."}</p>
        <Button variant="primary" icon={RefreshCw} onClick={carregar} style={{ marginTop: 12 }}>Tentar novamente</Button>
      </Card>
    );
  }

  // ── Dados normalizados (exemplo ou reais) ─────────────────
  const d = DEMO.esteira;
  const s = state;
  const estado = demo ? d.estado : s!.estado;
  const ligada = demo ? true : s!.ligada;
  const led = demo ? d.led : s!.led;
  const etapa = demo ? d.etapaAtual : etapaAtual(s!);
  const posto = demo ? d.posto : s!.posto?.nome || "Posto sem nome";
  const alerta = !demo && (s!.estado === "parada_alerta" || !!s!.alerta_texto);
  const turno = demo
    ? { inicio: d.turno.iniciado, aberto: "2 h 39 min", medio: 14200 as number | null | undefined, caixas: d.turno.caixas, ok: d.turno.aprovadas, div: 0, err: d.turno.reprovadas }
    : s!.turno ? {
      inicio: hora(s!.turno.iniciado_em), aberto: duracao(s!.turno.iniciado_em), medio: s!.turno.duracao_media_ms,
      caixas: s!.turno.caixas, ok: s!.turno.verdes, div: s!.turno.laranjas, err: s!.turno.vermelhos,
    } : null;
  const motor = demo
    ? { online: true, txt: d.motor.estado, det: d.motor.detalhe }
    : { online: s!.dispositivos.motor.online, txt: s!.dispositivos.motor.rodando ? "Girando" : "Parado", det: s!.dispositivos.motor.sensor ? "caixa no sensor" : "" };
  const balanca = demo
    ? { online: true, peso: d.balanca.peso, det: `zerada às ${d.balanca.zerada}` }
    : { online: s!.dispositivos.balanca.online, peso: s!.dispositivos.balanca.peso, det: s!.dispositivos.balanca.estavel ? "estável" : "oscilando" };
  const camera = demo ? { nome: d.camera.nome, det: d.camera.local } : { nome: s!.posto?.camera_nome || null, det: s!.posto?.nome || "" };
  const ultima = demo
    ? { id: d.ultima.id, produto: d.ultima.produto, resultado: d.ultima.resultado, sev: "verde", ia: `${d.ultima.camera} (${d.ultima.confianca}%)`, peso: d.ultima.peso, qr: d.ultima.qr, motivo: null as string | null, foto: null as string | null, quando: "09:41" }
    : s!.ultima ? {
      id: s!.ultima.id, produto: s!.ultima.produto_nome || "Produto não identificado", resultado: s!.ultima.resultado, sev: sevCaixa(s!.ultima),
      ia: null as string | null, peso: s!.ultima.peso_medido, qr: s!.ultima.qrcode_lido, motivo: s!.ultima.motivo_divergencia, foto: s!.ultima.imagem_url, quando: hora(s!.ultima.criado_em),
    } : null;
  const lista: { id: number; produto: string; peso: number | string | null; resultado: string; sev: string; motivo: string | null; foto: string | null; destino: string; quando: string }[] = demo
    ? DEMO.registros.map((r) => ({ id: r.id, produto: r.produto, peso: r.peso, resultado: r.resultado, sev: r.resultado === "aprovado" ? "verde" : "vermelho", motivo: r.motivo, foto: null, destino: `${r.cliente} · ${r.lote}`, quando: hora(r.data) }))
    : (s!.ultimas ?? []).map((c: CaixaEsteira) => ({
      id: c.id, produto: c.produto_nome || "Não identificado", peso: c.peso_medido, resultado: c.resultado, sev: sevCaixa(c), motivo: c.motivo_divergencia, foto: c.imagem_url,
      destino: [c.cliente_nome, c.lote_codigo && `lote ${c.lote_codigo}`, c.volume != null && `caixa ${c.volume}${c.volumes_total != null ? `/${c.volumes_total}` : ""}`].filter(Boolean).join(" · "),
      quando: hora(c.criado_em),
    }));

  const ocupado = enviando !== null;
  const podeRetomar = estado === "parada_alerta" || estado === "pausada";
  const spin = (a: Acao, Icon: typeof Play) => (enviando === a ? Loader2 : Icon);

  return (
    <div className="sx-stack">
      {!demo && erro && <p className="sx-note" role="alert" style={{ color: "#B42318", marginTop: 0 }}>Sem conexão com o servidor; exibindo o último estado conhecido.</p>}

      {alerta && (
        <div className={`sx-banner ${s!.alerta_severidade === "vermelho" ? "err" : "warn"}`} role="alert">
          <AlertTriangle aria-hidden="true" />
          <div>
            <b>{s!.alerta_severidade === "vermelho" ? "Erro grave" : "Divergência"}</b>
            {s!.alerta_texto && <> · {s!.alerta_texto}</>}
            <br />Retire a caixa da esteira, confira e aperte Retomar.
          </div>
        </div>
      )}

      <div className="sx-grid sx-g-2-1">
        <Card title="Controle da esteira" subtitle={posto}
          action={<Badge tone={estado === "andando" ? "ok" : estado === "parada_alerta" ? "err" : estado === "pausada" ? "warn" : estado === "conferindo" ? "info" : "mute"}>{ESTADO_TEXTO[estado]}</Badge>}>
          <div className="sx-stack" style={{ gap: 18 }}>
            <div>
              <p className="sx-kpi-label" style={{ margin: "0 0 8px" }}>LEDs da máquina</p>
              <Leds aceso={led} />
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
              {podeRetomar && <Button variant="primary" icon={spin("retomar", Play)} disabled={ocupado} onClick={() => executar("retomar")}>Retomar</Button>}
              {!ligada && <Button variant="primary" icon={spin("ligar", Power)} disabled={ocupado} onClick={() => executar("ligar")}>Ligar esteira</Button>}
              {estado === "andando" && <Button icon={spin("pausar", Pause)} disabled={ocupado} onClick={() => executar("pausar")}>Pausar</Button>}
              <Button icon={spin("zerar-balanca", Scale)} disabled={ocupado || estado === "conferindo"} onClick={() => executar("zerar-balanca")}>Zerar balança</Button>
              {ligada && <Button variant="danger" icon={spin("desligar", PowerOff)} disabled={ocupado} onClick={() => executar("desligar")}>Desligar</Button>}
            </div>
            <Stepper steps={ETAPAS} current={etapa} />
          </div>
        </Card>

        <Card title="Turno atual" subtitle={turno ? `Iniciado às ${turno.inicio}` : undefined}>
          {turno ? (
            <div className="sx-rows">
              <Row icon={Clock} label="Caixas conferidas"><b>{n0(turno.caixas)}</b></Row>
              <Row label="Aprovadas"><Badge tone="ok">{n0(turno.ok)}</Badge></Row>
              {!demo && <Row label="Divergências"><Badge tone="warn">{n0(turno.div)}</Badge></Row>}
              <Row label={demo ? "Reprovadas" : "Erros graves"}><Badge tone="err">{n0(turno.err)}</Badge></Row>
              <Row label="Turno aberto há">{turno.aberto}</Row>
              <Row label="Tempo médio por caixa"><span className="sx-mono">{seg(turno.medio)}</span></Row>
            </div>
          ) : <Empty>Nenhum turno aberto. Ligue a esteira para começar.</Empty>}
        </Card>
      </div>

      {!demo && s?.simulacao && <SimulacaoBalanca sim={s.simulacao} onState={setState} />}

      <div className="sx-grid sx-g3">
        <Card title="Motor" action={<Online on={motor.online} />}>
          <div className="sx-kpi-val" style={{ fontSize: 24 }}><Cog size={20} aria-hidden="true" style={{ display: "inline", marginRight: 8, color: "#64748B" }} />{motor.txt}</div>
          {motor.det && <p className="sx-note" style={{ marginTop: 4 }}>{motor.det}</p>}
        </Card>
        <Card title="Balança" action={<Online on={balanca.online} />}>
          <div className="sx-kpi-val sx-mono" style={{ fontSize: 24 }}>{kg(balanca.peso)}<small>kg</small></div>
          <p className="sx-note" style={{ marginTop: 4 }}>{balanca.det}</p>
        </Card>
        <Card title="Câmera" action={camera.nome ? <Badge tone="info"><Camera size={13} aria-hidden="true" /> Vinculada</Badge> : <Badge tone="warn">Sem câmera</Badge>}>
          <div style={{ fontWeight: 600 }}>{camera.nome || "Nenhuma câmera vinculada ao posto"}</div>
          <p className="sx-note" style={{ marginTop: 4 }}>{camera.nome ? camera.det : "Vincule em Cadastros → Postos e Linhas"}</p>
        </Card>
      </div>

      <div className="sx-grid sx-g-side">
        <Card title="Última caixa" subtitle={ultima ? `Caixa #${ultima.id} · ${ultima.quando}` : undefined}
          action={ultima && <Badge tone={SEV[ultima.sev]?.[0] || "mute"}>{SEV[ultima.sev]?.[1] || ultima.resultado}</Badge>}>
          {ultima ? (
            <div style={{ display: "flex", gap: 16, alignItems: "flex-start" }}>
              <Foto url={ultima.foto} alt={`Foto da caixa ${ultima.id}`} size={112} />
              <div className="sx-rows" style={{ flex: 1, minWidth: 0 }}>
                <Row label="Produto"><b>{ultima.produto}</b></Row>
                {ultima.ia && <Row label="Câmera (IA)">{ultima.ia}</Row>}
                <Row label="Peso"><span className="sx-mono">{kg(ultima.peso)} kg</span></Row>
                <Row label="QR code"><span className="sx-mono">{ultima.qr || "—"}</span></Row>
                {ultima.motivo && <Row label="Motivo"><span style={{ color: "#B42318" }}>{ultima.motivo}</span></Row>}
              </div>
            </div>
          ) : <Empty>Nenhuma caixa conferida ainda.</Empty>}
        </Card>

        <Card title="Últimas caixas do turno" flush>
          {lista.length === 0 ? <Empty>Nenhuma caixa neste turno.</Empty> : (
            <div className="sx-table-wrap">
              <table className="sx-table">
                <thead><tr>{!demo && <th>Foto</th>}<th>Caixa</th><th>Produto</th><th className="n">Peso (kg)</th><th>Resultado</th><th className="n">Hora</th></tr></thead>
                <tbody>
                  {lista.map((c) => (
                    <tr key={c.id}>
                      {!demo && <td>{c.foto ? <Foto url={c.foto} alt={`Foto da caixa ${c.id}`} size={40} /> : <span className="sx-mut">—</span>}</td>}
                      <td className="sx-mono nw">#{c.id}</td>
                      <td>
                        {c.produto}
                        {(c.destino || c.motivo) && <div className="sec">{c.motivo || c.destino}</div>}
                      </td>
                      <td className="n sx-mono">{kg(c.peso)}</td>
                      <td>{c.sev === "laranja" ? <Badge tone="warn">Divergência</Badge> : <ResultadoBadge resultado={c.resultado} />}</td>
                      <td className="n sec">{c.quando}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      <HistoricoTurnos demo={demo} />
    </div>
  );
}
