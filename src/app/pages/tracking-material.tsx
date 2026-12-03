import { useState, useEffect, useMemo } from "react";
import {
  ScanLine, CheckCircle2, XCircle, Percent, RefreshCw, Trash2, CheckCheck, Truck, AlertTriangle, Brain,
} from "lucide-react";
import { toast } from "sonner";
import api from "../lib/api";
import { socket } from "../lib/socket";
import { PushButton } from "../components/notification-settings";
import { useDemo } from "../lib/demo";
import { DEMO } from "../lib/demoData";
import { fotoUrl } from "../lib/painel";
import { kg, n0, n1, dataHora, pct } from "../lib/fmt";
import { Card, Kpi, Badge, ResultadoBadge, Tabs, Banner, Button, Empty } from "../components/smartia/ui";

interface Validacao {
  id: number;
  resultado: "aprovado" | "reprovado";
  motivo_divergencia: string | null;
  peso_medido: number | string | null; // DECIMAL do MySQL chega como texto ("1.696")
  qrcode_lido: string | null;
  imagem_url?: string | null;
  produto_nome: string | null;
  produto_sku: string | null;
  criado_em: string;
  resolvido: number | boolean;
  resolvido_em: string | null;
  status_entrega: "expedido" | "entregue" | "retido";
  entregue_em: string | null;
  posto_nome?: string | null;
  origem?: "web" | "mqtt";
  origem_peso?: "balanca" | "manual";
  imagem_confere?: number | null;
  imagem_confianca?: number | string | null;
  ia_item?: string | null;
  ia_confianca?: number | string | null;
  tipo_resolucao?: "corrigida" | "descartada" | null;
  cliente_nome?: string | null;
  lote_codigo?: string | null;
  volume?: number | null;
  volumes_total?: number | null;
}

interface Residuo {
  id: number;
  material_name: string;
  material_category: string;
  peso: number;
  setor_origem: string;
  destino: string;
  status: string;
  analise_ia_id: number | null;
  prejuizo_descarte: number;
  valor_economizado: number;
  criado_em: string;
}

interface Stats { total: number; aprovadas: number; reprovadas: number; taxa_aprovacao: number; tempo_medio_resolucao_min?: number | null }

type Aba = "todas" | "aprovadas" | "reprovadas" | "retidas" | "residuos";

const STATUS_RESIDUO: Record<string, string> = {
  producao: "Produção", separacao: "Separação", armazenamento: "Armazenamento",
  reaproveitamento: "Reaproveitamento", descarte: "Descarte",
};
const DESTINO_RESIDUO: Record<string, string> = {
  reaproveitamento: "Reaproveitamento interno", reciclagem: "Reciclagem externa",
  descarte: "Descarte controlado", venda: "Venda para terceiros",
};

const num = (v: unknown) => (v === null || v === undefined || v === "" || isNaN(Number(v)) ? null : Number(v));

function Foto({ url, alt }: { url?: string | null; alt: string }) {
  const [erro, setErro] = useState(false);
  const src = fotoUrl(url);
  if (!src || erro) return <span className="sx-mut">—</span>;
  return (
    <a href={src} target="_blank" rel="noreferrer" title="Abrir a foto">
      <img src={src} alt={alt} loading="lazy" onError={() => setErro(true)}
        style={{ width: 44, height: 44, objectFit: "cover", borderRadius: 8, border: "1px solid #E2E8F0" }} />
    </a>
  );
}

// Linha da tabela, igual para exemplo e dados reais
interface Linha {
  id: number; foto: string | null; produto: string; sku: string | null; destino: string | null; qr: string | null;
  peso: number | null; ia: string | null; conf: number | null; resultado: "aprovado" | "reprovado"; motivo: string | null;
  aberta: boolean; resolucao: string | null; entrega: string; origem: string | null; data: string;
}

export function TrackingMaterial() {
  const { demo } = useDemo();
  const [aba, setAba] = useState<Aba>("todas");
  const [validacoes, setValidacoes] = useState<Validacao[]>([]);
  const [residuos, setResiduos] = useState<Residuo[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [resolvendoId, setResolvendoId] = useState<number | null>(null);
  const [entregandoId, setEntregandoId] = useState<number | null>(null);

  async function loadData() {
    setLoading(true);
    try {
      const [r, v, s] = await Promise.all([
        api.get<Residuo[]>("/api/residuos"),
        api.get<Validacao[]>("/api/validacoes"),
        api.get<Stats>("/api/validacoes/stats"),
      ]);
      setResiduos(r.data);
      setValidacoes(v.data);
      setStats(s.data);
    } catch {
      toast.error("Falha ao carregar as validações");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (demo) return;
    loadData();
    const upsert = (v: Validacao) => setValidacoes((prev) => {
      const i = prev.findIndex((p) => p.id === v.id);
      if (i === -1) return [v, ...prev];
      const next = [...prev];
      next[i] = { ...next[i], ...v };
      return next;
    });
    socket.connect();
    socket.on("validacao_concluida", upsert);
    socket.on("validacao_resolvida", upsert);
    socket.on("validacao_entregue", upsert);
    return () => {
      socket.off("validacao_concluida", upsert);
      socket.off("validacao_resolvida", upsert);
      socket.off("validacao_entregue", upsert);
    };
  }, [demo]);

  // corrigida  -> a caixa volta para o posto e só é liberada se aprovar de novo
  // descartada -> a caixa não tem conserto e conta como perda do lote/cliente
  async function resolver(id: number, tipo: "corrigida" | "descartada") {
    if (demo) { toast.info("Modo demonstração: nada é gravado."); return; }
    if (tipo === "descartada" && !window.confirm("Descartar esta caixa? Ela vai contar como perda do lote e do cliente.")) return;
    setResolvendoId(id);
    try {
      const { data } = await api.put<Validacao>(`/api/validacoes/${id}/resolver`, { tipo });
      setValidacoes((prev) => prev.map((v) => (v.id === id ? { ...v, ...data } : v)));
      toast.success(tipo === "descartada"
        ? "Caixa descartada e contabilizada como perda."
        : "Marcada como corrigida. A caixa só é liberada após nova validação aprovada.");
    } catch {
      toast.error("Falha ao tratar a reprovação");
    } finally {
      setResolvendoId(null);
    }
  }

  async function entregar(id: number) {
    if (demo) { toast.info("Modo demonstração: nada é gravado."); return; }
    setEntregandoId(id);
    try {
      const { data } = await api.put<Validacao>(`/api/validacoes/${id}/entregar`);
      setValidacoes((prev) => prev.map((v) => (v.id === id ? { ...v, ...data } : v)));
      toast.success("Caixa marcada como entregue.");
    } catch (error: any) {
      toast.error(error?.response?.data?.error || "Falha ao marcar como entregue");
    } finally {
      setEntregandoId(null);
    }
  }

  const linhas: Linha[] = useMemo(() => demo
    ? DEMO.registros.map((r) => ({
      id: r.id, foto: null, produto: r.produto, sku: null, destino: `${r.cliente} · ${r.lote}`, qr: r.qr, peso: r.peso,
      ia: r.ia_item, conf: r.ia_confianca, resultado: r.resultado, motivo: r.motivo, aberta: r.resultado === "reprovado",
      resolucao: null, entrega: r.resultado === "aprovado" ? "expedido" : "retido", origem: null, data: r.data,
    }))
    : validacoes.map((v) => ({
      id: v.id, foto: v.imagem_url ?? null, produto: v.produto_nome || "Não identificado", sku: v.produto_sku,
      destino: v.cliente_nome ? `${v.cliente_nome} · ${v.lote_codigo} · cx ${v.volume}/${v.volumes_total}` : null,
      qr: v.qrcode_lido, peso: num(v.peso_medido),
      ia: v.ia_item || (Number(v.imagem_confere) === 1 ? v.produto_nome : null),
      conf: num(v.imagem_confianca) ?? num(v.ia_confianca),
      resultado: v.resultado, motivo: v.motivo_divergencia, aberta: v.resultado === "reprovado" && !v.resolvido,
      resolucao: v.resolvido ? (v.tipo_resolucao === "descartada" ? "Descartada (perda)" : "Corrigida") : null,
      entrega: v.status_entrega, origem: v.origem === "mqtt" ? "via posto (MQTT)" : v.origem_peso === "manual" ? "peso manual" : null,
      data: v.criado_em,
    })), [demo, validacoes]);

  const tot = demo
    ? DEMO.validacao
    : stats ? { total: Number(stats.total), aprovadas: Number(stats.aprovadas), reprovadas: Number(stats.reprovadas), taxa_aprovacao: Number(stats.taxa_aprovacao) } : null;
  // Da reprovação até a caixa ser corrigida ou descartada
  const tempoCorrecao = demo ? 6.5 : stats?.tempo_medio_resolucao_min ?? null;
  const abertas = linhas.filter((l) => l.aberta);
  const filtradas = aba === "aprovadas" ? linhas.filter((l) => l.resultado === "aprovado")
    : aba === "reprovadas" ? linhas.filter((l) => l.resultado === "reprovado")
    : aba === "retidas" ? abertas : linhas;

  const tabs: { id: Aba; label: string; count?: number }[] = [
    { id: "todas", label: "Todas", count: linhas.length },
    { id: "aprovadas", label: "Aprovadas", count: linhas.filter((l) => l.resultado === "aprovado").length },
    { id: "reprovadas", label: "Reprovadas", count: linhas.filter((l) => l.resultado === "reprovado").length },
    { id: "retidas", label: "Retidas", count: abertas.length },
  ];
  if (!demo) tabs.push({ id: "residuos", label: "Resíduos", count: residuos.length });

  return (
    <div className="sx-stack">
      <div className="sx-grid sx-g4">
        <Kpi icon={ScanLine} tone="blue" label="Caixas validadas" value={n0(tot?.total)} sub="Total registrado" />
        <Kpi icon={CheckCircle2} tone="green" label="Aprovadas" value={n0(tot?.aprovadas)} sub="Liberadas para envio" />
        <Kpi icon={XCircle} tone="red" label="Reprovadas" value={n0(tot?.reprovadas)}
          sub={tempoCorrecao == null ? "Retidas na conferência" : `Retidas · correção leva ${n1(tempoCorrecao)} min em média`} />
        <Kpi icon={Percent} tone="violet" label="Taxa de aprovação" value={n1(tot ? tot.taxa_aprovacao ?? pct(tot.aprovadas, tot.total) : null)} unit="%" sub="Aprovadas ÷ validadas" />
      </div>

      <Banner>
        Cada caixa é conferida por <b>peso</b>, <b>imagem (IA)</b> e <b>QR code</b>. Se algum não bater, ela fica retida:
        marque <b>Corrigida</b> para validar de novo no posto ou <b>Descartar</b> para registrar a perda.
      </Banner>

      {abertas.length > 0 && aba !== "residuos" && (
        <Card title={`${abertas.length} ${abertas.length === 1 ? "caixa retida" : "caixas retidas"}`} subtitle="Corrija antes de enviar"
          action={<Badge tone="err"><AlertTriangle size={13} aria-hidden="true" /> Ação necessária</Badge>}>
          <div className="sx-list">
            {abertas.slice(0, 6).map((l) => (
              <div key={l.id} style={{ alignItems: "center", flexWrap: "wrap" }}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <b>#{l.id} · {l.produto}</b>
                  <p>{l.motivo || "Verifique esta caixa."}{l.destino && <> · {l.destino}</>}</p>
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <Button size="sm" icon={resolvendoId === l.id ? RefreshCw : CheckCheck} disabled={resolvendoId === l.id}
                    title="A caixa foi arrumada e volta para o posto para ser validada de novo" onClick={() => resolver(l.id, "corrigida")}>Corrigida</Button>
                  <Button size="sm" variant="danger" icon={Trash2} disabled={resolvendoId === l.id}
                    title="A caixa não tem conserto: conta como perda do lote" onClick={() => resolver(l.id, "descartada")}>Descartar</Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12, justifyContent: "space-between" }}>
        <Tabs tabs={tabs} value={aba} onChange={setAba} />
        {!demo && (
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <PushButton />
            <Button size="sm" icon={RefreshCw} onClick={loadData} disabled={loading}>Atualizar</Button>
          </div>
        )}
      </div>

      {aba === "residuos" ? (
        <Card title="Resíduos registrados" subtitle={`${residuos.length} registros`} flush>
          {residuos.length === 0 ? <Empty>Nenhum resíduo registrado. Use “Registrar Material” para começar.</Empty> : (
            <div className="sx-table-wrap">
              <table className="sx-table">
                <thead><tr><th>ID</th><th>Material</th><th className="n">Peso (kg)</th><th>Setor</th><th>Status</th><th>Destino</th><th>Origem</th><th className="n">Impacto</th><th>Data</th></tr></thead>
                <tbody>
                  {residuos.map((r) => (
                    <tr key={r.id}>
                      <td className="sx-mono nw">#{String(r.id).padStart(4, "0")}</td>
                      <td>{r.material_name || "—"}{r.material_category && <div className="sec">{r.material_category}</div>}</td>
                      <td className="n sx-mono">{kg(r.peso)}</td>
                      <td>{r.setor_origem || "—"}</td>
                      <td><Badge tone={r.status === "descarte" ? "err" : r.status === "reaproveitamento" ? "ok" : "info"}>{STATUS_RESIDUO[r.status] || r.status}</Badge></td>
                      <td>{DESTINO_RESIDUO[r.destino] || r.destino || "—"}</td>
                      <td>{r.analise_ia_id ? <Badge tone="info"><Brain size={12} aria-hidden="true" /> IA</Badge> : <span className="sec">Manual</span>}</td>
                      <td className="n">
                        {r.destino === "descarte" && Number(r.prejuizo_descarte) > 0
                          ? <span style={{ color: "#B42318" }}>− R$ {Number(r.prejuizo_descarte).toFixed(2)}</span>
                          : Number(r.valor_economizado) !== 0 ? <span style={{ color: "#067647" }}>+ R$ {Number(r.valor_economizado).toFixed(2)}</span> : <span className="sec">—</span>}
                      </td>
                      <td className="sec nw">{dataHora(r.criado_em)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : (
        <Card title="Histórico de validações" subtitle={`${filtradas.length} registros`} flush>
          {!demo && loading ? <Empty>Carregando…</Empty> : filtradas.length === 0 ? (
            <Empty>{linhas.length === 0 ? "Nenhuma validação registrada. Ligue a esteira ou use o Posto de Validação." : "Nada nesta aba."}</Empty>
          ) : (
            <div className="sx-table-wrap">
              <table className="sx-table">
                <thead>
                  <tr>
                    <th>ID</th>{!demo && <th>Foto</th>}<th>Produto</th><th>QR code</th><th className="n">Peso (kg)</th>
                    <th>Câmera (IA)</th><th>Resultado</th><th>Motivo</th><th>Envio</th><th>Data</th>
                  </tr>
                </thead>
                <tbody>
                  {filtradas.map((l) => (
                    <tr key={l.id} style={l.aberta ? { background: "#FFF6F5" } : undefined}>
                      <td className="sx-mono nw">#{l.id}</td>
                      {!demo && <td><Foto url={l.foto} alt={`Foto da validação #${l.id}`} /></td>}
                      <td>
                        <b style={{ fontWeight: 600 }}>{l.produto}</b>
                        {(l.sku || l.destino) && <div className="sec">{[l.sku, l.destino].filter(Boolean).join(" · ")}</div>}
                      </td>
                      <td className="sx-mono sec">{l.qr || "—"}</td>
                      <td className="n sx-mono">{kg(l.peso)}</td>
                      <td>
                        {l.ia || <span className="sec">—</span>}
                        {l.conf !== null && <div className="sec">{n0(Math.round(l.conf))}% de confiança</div>}
                      </td>
                      <td>
                        <ResultadoBadge resultado={l.resultado} />
                        {l.resolucao && <div className="sec" style={{ marginTop: 4 }}>{l.resolucao}</div>}
                      </td>
                      <td className="sec">{l.motivo || "—"}</td>
                      <td className="nw">
                        {l.resultado === "aprovado" ? (
                          l.entrega === "entregue" ? <Badge tone="info"><CheckCheck size={12} aria-hidden="true" /> Entregue</Badge> : (
                            <Button size="sm" icon={Truck} disabled={entregandoId === l.id} onClick={() => entregar(l.id)}>
                              {entregandoId === l.id ? "…" : "Marcar entregue"}
                            </Button>
                          )
                        ) : <Badge tone="err">Retida</Badge>}
                        {l.origem && <div className="sec" style={{ marginTop: 4, fontSize: 12 }}>{l.origem}</div>}
                      </td>
                      <td className="sec nw">{dataHora(l.data)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
