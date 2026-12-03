import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Plus, Building2, Package, PackageCheck, Target, ShieldAlert, AlertTriangle, Star, Edit, X,
  CheckCircle2, Info, PiggyBank, TrendingDown,
} from "lucide-react";
import { toast } from "sonner";
import api from "../lib/api";
import { socket } from "../lib/socket";
import { LoteDetail } from "../components/lote-detail";
import { type ClienteComResumo, type PainelCliente } from "../lib/clientes";
import { brl } from "../lib/financeiro";
import { useDemo } from "../lib/demo";
import { DEMO } from "../lib/demoData";
import { n0, n1, data as fmtData, dataHora } from "../lib/fmt";
import { Card, Kpi, LoteBadge, Button, Empty, Badge } from "../components/smartia/ui";
import { StackedBars, CORES } from "../components/smartia/charts";

const erroApi = (e: unknown, padrao: string) =>
  (e as { response?: { data?: { error?: string } } })?.response?.data?.error || padrao;

const SERIES = [
  { chave: "aprovadas", nome: "Aprovadas na conferência", cor: CORES.azul },
  { chave: "reprovadas", nome: "Reprovadas no posto", cor: CORES.laranja },
  { chave: "cliente", nome: "Problema no cliente", cor: CORES.vermelho },
];

const ICONE_EVENTO = { sucesso: CheckCircle2, alerta: AlertTriangle, info: Info };
const TOM_EVENTO = { sucesso: "green", alerta: "red", info: "blue" } as const;

export function Clients() {
  const { demo } = useDemo();
  const [params, setParams] = useSearchParams();
  const [clientes, setClientes] = useState<ClienteComResumo[]>([]);
  const [painel, setPainel] = useState<PainelCliente | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [loteAberto, setLoteAberto] = useState<number | null>(null);
  const [modalCliente, setModalCliente] = useState<{ id?: number; nome: string; contato: string } | null>(null);
  const [salvando, setSalvando] = useState(false);

  const clienteId = Number(params.get("cliente")) || null;

  const carregarClientes = useCallback(async () => {
    try {
      const { data } = await api.get<ClienteComResumo[]>("/api/clientes");
      setClientes(data);
      return data;
    } catch {
      toast.error("Falha ao carregar clientes");
      return [];
    }
  }, []);

  const carregarPainel = useCallback(async (id: number) => {
    try {
      const { data } = await api.get<PainelCliente>(`/api/clientes/${id}/painel`);
      setPainel(data);
    } catch {
      toast.error("Falha ao carregar o painel do cliente");
    }
  }, []);

  useEffect(() => {
    if (demo) return;
    carregarClientes().then((lista) => {
      setCarregando(false);
      if (!clienteId && lista[0]) setParams({ cliente: String(lista[0].id) }, { replace: true });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demo]);

  useEffect(() => {
    if (demo) return;
    if (clienteId) carregarPainel(clienteId);
    else setPainel(null);
  }, [demo, clienteId, carregarPainel]);

  // Atualização em tempo real (validação no posto, expedição, ocorrência...)
  const timer = useRef<number | null>(null);
  useEffect(() => {
    if (demo) return;
    const atualizar = () => {
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        carregarClientes();
        if (clienteId) carregarPainel(clienteId);
      }, 600);
    };
    socket.connect();
    socket.on("lote_atualizado", atualizar);
    socket.on("validacao_concluida", atualizar);
    socket.on("validacao_resolvida", atualizar);
    return () => {
      socket.off("lote_atualizado", atualizar);
      socket.off("validacao_concluida", atualizar);
      socket.off("validacao_resolvida", atualizar);
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [demo, clienteId, carregarClientes, carregarPainel]);

  const salvarCliente = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalCliente?.nome.trim()) { toast.error("Informe o nome do cliente"); return; }
    setSalvando(true);
    try {
      const body = { nome: modalCliente.nome, contato: modalCliente.contato };
      const { data } = modalCliente.id
        ? await api.put(`/api/clientes/${modalCliente.id}`, body)
        : await api.post("/api/clientes", body);
      toast.success(modalCliente.id ? "Cliente atualizado!" : "Cliente cadastrado!");
      setModalCliente(null);
      await carregarClientes();
      setParams({ cliente: String(data.id) });
      if (modalCliente.id) carregarPainel(data.id);
    } catch (err) {
      toast.error(erroApi(err, "Falha ao salvar cliente"));
    } finally {
      setSalvando(false);
    }
  };

  // ── Dados normalizados (exemplo ou reais) ─────────────────
  const h = DEMO.clientes.honda;
  const lista = demo
    ? DEMO.clientes.lista.map((c) => ({ id: c.id, nome: c.nome, sub: `${c.lotes} lotes · ${c.caixas} caixas`, alerta: false }))
    : clientes.map((c) => ({ id: c.id, nome: c.nome, sub: `${c.resumo.lotes} lote(s) · ${c.resumo.caixas} caixa(s)`, alerta: c.resumo.retidas > 0 || c.resumo.ocorrencias_cliente > 0 }));
  const ativoId = demo ? 1 : clienteId;
  const r = painel?.resumo;
  const nome = demo ? "Honda" : painel?.cliente.nome;
  const contato = demo ? null : painel?.cliente.contato;

  const k = demo
    ? {
      lotes: h.kpis.lotes, lotesSub: `${h.kpis.entregues} entregues · ${h.kpis.em_preparo} em preparo`,
      ok: h.kpis.chegaram_ok_pct, okSub: `${h.kpis.chegaram_ok} de ${h.kpis.entregues_caixas} caixas entregues`,
      prim: h.kpis.sucesso_primeira_pct, primSub: `${h.kpis.aprovadas_primeira} de ${h.kpis.caixas} na 1ª conferência`,
      inc: h.kpis.incidentes_pct, incSub: `${h.kpis.incidentes} caixas barradas antes de sair`,
      esc: h.kpis.escape_pct, escN: h.kpis.escapes,
      sat: h.kpis.satisfacao as number | null, satSub: `${h.kpis.avaliados} lotes avaliados`,
      vTotal: DEMO.financeiro.expedicao.valor_total as number | null,
      vAprov: DEMO.financeiro.expedicao.valor_aproveitado as number | null,
      vPerd: DEMO.financeiro.expedicao.valor_perdido as number | null,
    }
    : r ? {
      lotes: r.lotes, lotesSub: `${r.lotes_entregues} entregue(s) · ${r.lotes_expedidos} em trânsito · ${r.lotes_em_preparo} em preparo`,
      ok: r.taxa_aproveitamento, okSub: `${r.aproveitadas} de ${r.caixas} caixas sem problema`,
      prim: r.taxa_sucesso_primeira, primSub: `${r.aprovadas_primeira} de ${r.validadas} na 1ª conferência`,
      inc: r.taxa_incidente_interno, incSub: `${r.caixas_com_incidente} caixa(s) barrada(s) antes de sair`,
      esc: r.taxa_escape, escN: r.ocorrencias_cliente,
      sat: r.satisfacao_media, satSub: `${r.lotes_avaliados} lote(s) avaliado(s)`,
      vTotal: r.valor_total, vAprov: r.valor_aproveitado, vPerd: r.valor_perdido,
    } : null;

  const qualidade = demo
    ? h.qualidade
    : (painel?.lotes ?? []).slice().reverse().map((l) => ({
      rotulo: l.codigo,
      aprovadas: l.metricas.aprovadas_primeira,
      reprovadas: l.metricas.caixas_com_incidente,
      cliente: l.metricas.ocorrencias_cliente,
    }));

  const lotes = demo
    ? h.lotes.map((l, i) => ({ id: -1 - i, codigo: l.codigo, data: l.data, produto: l.produto, caixas: l.caixas, status: l.status, ok: l.aprovadas, inc: l.incidentes, esc: l.escapes, nota: l.nota, retidas: 0 }))
    : (painel?.lotes ?? []).map((l) => ({
      id: l.id, codigo: l.codigo, data: l.data_producao || l.criado_em, produto: l.produto_nome || "—", caixas: l.metricas.caixas,
      status: l.status as string, ok: l.metricas.aprovadas_primeira, inc: l.metricas.caixas_com_incidente, esc: l.metricas.ocorrencias_cliente,
      nota: l.satisfacao_nota, retidas: l.metricas.retidas,
    }));

  const linhaTempo = demo
    ? h.linhaDoTempo.map((e, i) => ({ chave: i, titulo: e.titulo, detalhe: e.detalhe, quando: e.data, nivel: "info" as const, lote: null as number | null }))
    : (painel?.atualizacoes ?? []).slice(0, 12).map((e, i) => ({ chave: i, titulo: e.texto, detalhe: e.lote_codigo, quando: dataHora(e.quando), nivel: e.nivel, lote: e.lote_id }));

  return (
    <div className="sx-stack">
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "stretch" }}>
        {lista.map((c) => {
          const ativo = c.id === ativoId;
          return (
            <button key={c.id} type="button" onClick={() => !demo && setParams({ cliente: String(c.id) })}
              className="sx-card" aria-pressed={ativo}
              style={{ minWidth: 220, textAlign: "left", padding: "14px 16px", cursor: "pointer", display: "flex", gap: 12, alignItems: "center",
                borderColor: ativo ? "#2F6BFF" : undefined, boxShadow: ativo ? "0 0 0 3px rgba(47,107,255,.15)" : undefined }}>
              <span className={`sx-ico ${ativo ? "blue" : "violet"}`}><Building2 aria-hidden="true" /></span>
              <span style={{ minWidth: 0, flex: 1 }}>
                <b style={{ display: "block", fontSize: 15 }}>{c.nome}</b>
                <small className="sx-mut" style={{ fontSize: 13 }}>{c.sub}</small>
              </span>
              {c.alerta && <AlertTriangle size={16} color="#B42318" aria-label="Há caixas retidas ou problemas no cliente" />}
            </button>
          );
        })}
        {!demo && (
          <Button icon={Plus} onClick={() => setModalCliente({ nome: "", contato: "" })} style={{ alignSelf: "center" }}>Novo cliente</Button>
        )}
      </div>

      {!demo && !carregando && clientes.length === 0 && (
        <Card>
          <Empty>
            Nenhum cliente cadastrado. Cadastre quem recebe as caixas (ex.: Honda) e depois gere os lotes em Cadastros → Etiquetas.
          </Empty>
        </Card>
      )}

      {k && (
        <>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>{nome}</h2>
              {contato && <p className="sx-mut" style={{ margin: "2px 0 0", fontSize: 14 }}>{contato}</p>}
            </div>
            {!demo && painel && (
              <Button size="sm" icon={Edit} onClick={() => setModalCliente({ id: painel.cliente.id, nome: painel.cliente.nome, contato: painel.cliente.contato || "" })}>
                Editar cliente
              </Button>
            )}
          </div>

          <div className="sx-grid sx-g4">
            <Kpi icon={Package} tone="blue" label="Lotes enviados" value={n0(k.lotes)} sub={k.lotesSub} />
            <Kpi icon={PackageCheck} tone="green" label="Chegaram sem problema" value={n1(k.ok)} unit="%" sub={k.okSub} />
            <Kpi icon={Target} tone="violet" label="Sucesso de primeira" value={n1(k.prim)} unit="%" sub={k.primSub} />
            <Kpi icon={ShieldAlert} tone="orange" label="Incidentes pegos no posto" value={n1(k.inc)} unit="%" sub={k.incSub} />
            <Kpi icon={AlertTriangle} tone="red" label="Escape para o cliente" value={n1(k.esc)} unit="%" sub={`${n0(k.escN)} caixa(s) com problema no cliente`} />
            <Kpi icon={Star} tone="orange" label="Satisfação média" value={n1(k.sat)} unit="/ 5" sub={k.satSub} />
            <Kpi icon={PiggyBank} tone="green" label="Valor aproveitado" value={brl(k.vAprov)}
              sub={k.vTotal != null ? `De ${brl(k.vTotal)} enviados` : "Cadastre o preço do produto"} />
            <Kpi icon={TrendingDown} tone="red" label="Valor perdido" value={brl(k.vPerd)} sub="Caixas descartadas ou com problema no cliente" />
          </div>

          <div className="sx-grid sx-g-2-1">
            <Card title="Qualidade por lote" subtitle="Caixas de cada lote, do mais antigo ao mais recente">
              <StackedBars data={qualidade} series={SERIES} height={250} vazio="Nenhum lote para este cliente ainda." />
            </Card>
            <Card title="Linha do tempo" subtitle="Atualizações do processo">
              {linhaTempo.length === 0 ? <Empty>Sem atualizações ainda.</Empty> : (
                <div className="sx-list" style={{ maxHeight: 320, overflowY: "auto" }}>
                  {linhaTempo.map((e) => {
                    const Icon = ICONE_EVENTO[e.nivel];
                    return (
                      <div key={e.chave} onClick={() => e.lote && setLoteAberto(e.lote)} style={{ cursor: e.lote ? "pointer" : undefined }}>
                        <span className={`sx-ico ${TOM_EVENTO[e.nivel]}`} style={{ flex: "none", width: 32, height: 32 }}><Icon aria-hidden="true" /></span>
                        <div style={{ minWidth: 0 }}>
                          <b>{e.titulo}</b>
                          <p>{e.detalhe} · {e.quando}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          </div>

          <Card title="Lotes enviados" subtitle={demo ? undefined : "Clique em um lote para ver as caixas, ocorrências e avaliação"} flush>
            {lotes.length === 0 ? <Empty>Nenhum lote para este cliente ainda. Gere em Cadastros → Etiquetas.</Empty> : (
              <div className="sx-table-wrap">
                <table className="sx-table">
                  <thead>
                    <tr><th>Lote</th><th>Data</th><th>Produto</th><th className="n">Caixas</th><th>Status</th><th className="n">Aprovadas 1ª</th><th className="n">Incidentes</th><th className="n">Escapes</th><th className="n">Nota</th></tr>
                  </thead>
                  <tbody>
                    {lotes.map((l) => (
                      <tr key={l.id} className={demo ? undefined : "clk"} onClick={() => !demo && setLoteAberto(l.id)}>
                        <td className="sx-mono nw">{l.codigo}</td>
                        <td className="sec nw">{fmtData(l.data)}</td>
                        <td>{l.produto}</td>
                        <td className="n">{n0(l.caixas)}</td>
                        <td><LoteBadge status={l.status} />{l.retidas > 0 && <div className="sec" style={{ color: "#B42318", marginTop: 4 }}>{l.retidas} retida(s)</div>}</td>
                        <td className="n">{n0(l.ok)}</td>
                        <td className="n">{n0(l.inc)}</td>
                        <td className="n">{l.esc > 0 ? <Badge tone="err">{l.esc}</Badge> : "0"}</td>
                        <td className="n">{l.nota != null ? <span><Star size={13} fill="#F79009" color="#F79009" aria-hidden="true" style={{ display: "inline", marginRight: 4, verticalAlign: "-2px" }} />{n1(l.nota)}</span> : <span className="sec">—</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}

      {loteAberto && !demo && (
        <LoteDetail
          loteId={loteAberto}
          onClose={() => setLoteAberto(null)}
          onChanged={() => { carregarClientes(); if (clienteId) carregarPainel(clienteId); }}
        />
      )}

      {modalCliente && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(11,18,32,.5)" }} onClick={() => !salvando && setModalCliente(null)}>
          <form onSubmit={salvarCliente} onClick={(e) => e.stopPropagation()} className="sx-card" style={{ width: "100%", maxWidth: 440, padding: 24, display: "grid", gap: 16 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>{modalCliente.id ? "Editar cliente" : "Novo cliente"}</h3>
              <button type="button" onClick={() => setModalCliente(null)} className="sx-btn sm" aria-label="Fechar"><X aria-hidden="true" /></button>
            </div>
            <label className="sx-field">Nome
              <input className="sx-input" autoFocus value={modalCliente.nome} onChange={(e) => setModalCliente((m) => m && ({ ...m, nome: e.target.value }))} placeholder="Ex.: Honda" />
            </label>
            <label className="sx-field">Contato
              <input className="sx-input" value={modalCliente.contato} onChange={(e) => setModalCliente((m) => m && ({ ...m, contato: e.target.value }))} placeholder="Pessoa, e-mail ou telefone (opcional)" />
            </label>
            <button type="submit" disabled={salvando} className="sx-btn primary">
              {salvando ? "Salvando…" : modalCliente.id ? "Salvar" : "Cadastrar"}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
