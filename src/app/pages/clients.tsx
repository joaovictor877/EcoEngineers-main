import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Plus, RefreshCw, Building2, Package, TrendingUp, ShieldAlert, AlertTriangle,
  Star, Wallet, CheckCircle2, Info, Edit, X, Target,
} from "lucide-react";
import {
  ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, Tooltip, Legend, CartesianGrid,
} from "recharts";
import { toast } from "sonner";
import api from "../lib/api";
import { socket } from "../lib/socket";
import { LoteDetail, Estrelas } from "../components/lote-detail";
import {
  type ClienteComResumo, type PainelCliente, type Evento,
  STATUS_LOTE, brl, pct, dataCurta, tempoRelativo,
} from "../lib/clientes";

const erroApi = (e: unknown, padrao: string) =>
  (e as { response?: { data?: { error?: string } } })?.response?.data?.error || padrao;

const NIVEL = {
  sucesso: { Icon: CheckCircle2, cls: "text-green-600 bg-green-50" },
  alerta:  { Icon: AlertTriangle, cls: "text-red-600 bg-red-50" },
  info:    { Icon: Info, cls: "text-blue-600 bg-blue-50" },
};

/**
 * Visão por cliente: quanto foi aproveitado ou perdido em cada lote enviado
 * (de cada produto e safra), como foi o processo e a satisfação do cliente.
 */
export function Clients() {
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

  // Primeira carga: seleciona o cliente da URL ou o primeiro da lista
  useEffect(() => {
    carregarClientes().then((lista) => {
      setCarregando(false);
      if (!clienteId && lista[0]) setParams({ cliente: String(lista[0].id) }, { replace: true });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (clienteId) carregarPainel(clienteId);
    else setPainel(null);
  }, [clienteId, carregarPainel]);

  // Atualização em tempo real (validação no posto, expedição, ocorrência...)
  const timer = useRef<number | null>(null);
  useEffect(() => {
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
      socket.disconnect();
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [clienteId, carregarClientes, carregarPainel]);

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

  const r = painel?.resumo;
  const dadosGrafico = (painel?.lotes || [])
    .slice()
    .reverse()
    .map((l) => ({
      lote: l.codigo,
      rotulo: `${l.codigo}${l.safra ? ` · ${l.safra}` : ""}`,
      Aproveitadas: l.metricas.aproveitadas,
      Descartadas: l.metricas.descartadas,
      "Problema no cliente": l.metricas.ocorrencias_cliente,
      "Em andamento": l.metricas.pendentes + l.metricas.retidas,
      Satisfação: l.satisfacao_nota,
    }));

  return (
    <div className="p-4 lg:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl lg:text-3xl font-bold text-[#424242] mb-1">Clientes</h1>
          <p className="text-[#717182]">Quanto foi aproveitado ou perdido em cada lote, como foi o processo e a satisfação do cliente</p>
        </div>
        <button
          onClick={() => setModalCliente({ nome: "", contato: "" })}
          className="bg-[#2E7D32] hover:bg-[#1B5E20] text-white px-4 py-2.5 rounded-lg font-medium flex items-center gap-2 text-sm"
        >
          <Plus className="w-4 h-4" /> Novo cliente
        </button>
      </div>

      {/* Seletor de clientes */}
      {carregando ? (
        <div className="text-center py-16 text-[#717182]"><RefreshCw className="w-5 h-5 animate-spin inline" /></div>
      ) : clientes.length === 0 ? (
        <div className="bg-white rounded-xl border border-gray-100 p-10 text-center">
          <Building2 className="w-10 h-10 mx-auto mb-3 text-[#2E7D32]/40" />
          <p className="font-semibold text-[#424242]">Nenhum cliente cadastrado</p>
          <p className="text-sm text-[#717182] mb-4">Cadastre os clientes que recebem as caixas (ex: Honda). Depois gere os lotes em Cadastros → Etiquetas.</p>
          <button onClick={() => setModalCliente({ nome: "", contato: "" })} className="bg-[#2E7D32] text-white px-4 py-2 rounded-lg text-sm font-medium">Cadastrar cliente</button>
        </div>
      ) : (
        <div className="flex gap-3 overflow-x-auto pb-2 mb-6">
          {clientes.map((c) => {
            const ativo = c.id === clienteId;
            const temProblema = c.resumo.retidas > 0 || c.resumo.ocorrencias_cliente > 0;
            return (
              <button
                key={c.id}
                onClick={() => setParams({ cliente: String(c.id) })}
                className={`min-w-[220px] text-left rounded-xl border p-4 transition-colors ${ativo ? "bg-[#2E7D32] text-white border-[#2E7D32]" : "bg-white border-gray-100 hover:border-[#2E7D32]/40"}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-lg truncate">{c.nome}</span>
                  {temProblema && <AlertTriangle className={`w-4 h-4 flex-shrink-0 ${ativo ? "text-amber-200" : "text-red-500"}`} aria-label="Há caixas retidas ou problemas no cliente" />}
                </div>
                <p className={`text-xs ${ativo ? "text-white/80" : "text-[#717182]"}`}>
                  {c.resumo.lotes} lote(s) · {c.resumo.caixas} caixa(s)
                </p>
                <div className={`flex items-center justify-between mt-2 text-sm ${ativo ? "text-white" : "text-[#424242]"}`}>
                  <span>Aproveitamento <strong>{pct(c.resumo.taxa_aproveitamento)}</strong></span>
                  <span className="flex items-center gap-0.5">
                    <Star className={`w-3.5 h-3.5 ${ativo ? "fill-amber-300 text-amber-300" : "fill-amber-400 text-amber-400"}`} />
                    {c.resumo.satisfacao_media ?? "—"}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {painel && r && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xl font-bold text-[#424242]">{painel.cliente.nome}</h2>
              {painel.cliente.contato && <p className="text-sm text-[#717182]">{painel.cliente.contato}</p>}
            </div>
            <button
              onClick={() => setModalCliente({ id: painel.cliente.id, nome: painel.cliente.nome, contato: painel.cliente.contato || "" })}
              className="text-sm text-[#717182] hover:text-[#424242] flex items-center gap-1"
            >
              <Edit className="w-4 h-4" /> Editar cliente
            </button>
          </div>

          {/* Indicadores do cliente */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Kpi icon={Package} titulo="Lotes enviados" valor={String(r.lotes)}
              detalhe={`${r.lotes_entregues} entregue(s) · ${r.lotes_expedidos} em trânsito · ${r.lotes_em_preparo} em preparo`} />
            <Kpi icon={TrendingUp} titulo="Aproveitamento" valor={pct(r.taxa_aproveitamento)}
              detalhe={`${r.aproveitadas} de ${r.caixas} caixas chegaram sem problema`} bom />
            <Kpi icon={Wallet} titulo="Perdido" valor={r.valor_perdido !== null ? brl(r.valor_perdido) : `${r.perdidas} caixa(s)`}
              detalhe={`${r.descartadas} descartada(s) + ${r.ocorrencias_cliente} com problema no cliente`} ruim={r.perdidas > 0} />
            <Kpi icon={Star} titulo="Satisfação média" valor={r.satisfacao_media !== null ? `${r.satisfacao_media} / 5` : "—"}
              detalhe={`${r.lotes_avaliados} lote(s) avaliado(s)`} ruim={r.satisfacao_media !== null && r.satisfacao_media < 3} />
            <Kpi icon={Target} titulo="Sucesso de primeira" valor={pct(r.taxa_sucesso_primeira)}
              detalhe={`${r.aprovadas_primeira} de ${r.validadas} caixas aprovadas na 1ª validação`} />
            <Kpi icon={ShieldAlert} titulo="Incidentes pegos no posto" valor={pct(r.taxa_incidente_interno)}
              detalhe={`${r.caixas_com_incidente} caixa(s) reprovada(s) antes de sair`} />
            <Kpi icon={AlertTriangle} titulo="Escape para o cliente" valor={pct(r.taxa_escape)}
              detalhe={`${r.ocorrencias_cliente} caixa(s) com problema encontrado pelo cliente`} ruim={r.ocorrencias_cliente > 0} />
            <Kpi icon={Wallet} titulo="Aproveitado" valor={r.valor_aproveitado !== null ? brl(r.valor_aproveitado) : `${r.aproveitadas} caixa(s)`}
              detalhe={r.valor_total !== null ? `de ${brl(r.valor_total)} enviados` : "cadastre o valor por caixa no produto para ver em R$"} bom />
          </div>

          {/* Gráfico por lote */}
          {painel.lotes.length > 0 && (
            <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
              <h3 className="font-semibold text-[#424242] mb-1">Aproveitado x perdido por lote</h3>
              <p className="text-xs text-[#717182] mb-4">Caixas de cada lote enviado (do mais antigo ao mais recente) e a nota de satisfação dada pelo cliente.</p>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={dadosGrafico} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#eee" vertical={false} />
                    <XAxis dataKey="lote" tick={{ fontSize: 11, fill: "#717182" }} />
                    <YAxis yAxisId="caixas" allowDecimals={false} tick={{ fontSize: 11, fill: "#717182" }} />
                    <YAxis yAxisId="nota" orientation="right" domain={[0, 5]} ticks={[1, 2, 3, 4, 5]} tick={{ fontSize: 11, fill: "#717182" }} />
                    <Tooltip
                      labelFormatter={(_, p) => (p?.[0]?.payload?.rotulo as string) || ""}
                      formatter={(v: number, nome: string) => (nome === "Satisfação" ? [`${v} / 5`, nome] : [`${v} caixa(s)`, nome])}
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar yAxisId="caixas" dataKey="Aproveitadas" stackId="c" fill="#2E7D32" />
                    <Bar yAxisId="caixas" dataKey="Problema no cliente" stackId="c" fill="#EF6C00" />
                    <Bar yAxisId="caixas" dataKey="Descartadas" stackId="c" fill="#C62828" />
                    <Bar yAxisId="caixas" dataKey="Em andamento" stackId="c" fill="#BDBDBD" radius={[4, 4, 0, 0]} />
                    <Line yAxisId="nota" type="monotone" dataKey="Satisfação" stroke="#F9A825" strokeWidth={2} dot={{ r: 4 }} connectNulls />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
            {/* Lotes */}
            <div className="xl:col-span-2 bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
              <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
                <h3 className="font-semibold text-[#424242]">Lotes enviados ({painel.lotes.length})</h3>
              </div>
              {painel.lotes.length === 0 ? (
                <p className="text-center py-10 text-sm text-[#717182]">Nenhum lote para este cliente ainda. Gere em Cadastros → Etiquetas.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-[#F5F5F5]">
                      <tr>
                        <th className="px-4 py-3 text-left font-semibold text-[#424242]">Lote / safra</th>
                        <th className="px-4 py-3 text-left font-semibold text-[#424242]">Produto</th>
                        <th className="px-4 py-3 text-left font-semibold text-[#424242]">Status</th>
                        <th className="px-4 py-3 text-right font-semibold text-[#424242]">Aproveit.</th>
                        <th className="px-4 py-3 text-right font-semibold text-[#424242]">Incid. posto</th>
                        <th className="px-4 py-3 text-right font-semibold text-[#424242]">Perda</th>
                        <th className="px-4 py-3 text-left font-semibold text-[#424242]">Satisfação</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {painel.lotes.map((l) => {
                        const m = l.metricas;
                        const st = STATUS_LOTE[l.status];
                        return (
                          <tr key={l.id} onClick={() => setLoteAberto(l.id)} className="hover:bg-[#F5F5F5]/70 cursor-pointer">
                            <td className="px-4 py-3">
                              <p className="font-mono text-xs font-semibold text-[#424242]">{l.codigo}</p>
                              <p className="text-xs text-[#717182]">{l.safra || "—"} · {dataCurta(l.data_producao || l.criado_em)}</p>
                            </td>
                            <td className="px-4 py-3 text-[#424242]">
                              {l.produto_nome}
                              <p className="text-xs text-[#717182]">{m.caixas} caixa(s)</p>
                            </td>
                            <td className="px-4 py-3">
                              <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${st.cls}`}>{st.label}</span>
                              {m.retidas > 0 && <p className="text-xs text-red-600 mt-1">{m.retidas} retida(s)</p>}
                              {m.pronto_para_expedir && <p className="text-xs text-green-700 mt-1">pronto p/ expedir</p>}
                            </td>
                            <td className="px-4 py-3 text-right font-semibold text-[#424242]">{pct(m.taxa_aproveitamento)}</td>
                            <td className={`px-4 py-3 text-right ${m.taxa_incidente_interno > 0 ? "text-amber-700" : "text-[#424242]"}`}>{pct(m.taxa_incidente_interno)}</td>
                            <td className={`px-4 py-3 text-right ${m.perdidas > 0 ? "text-red-600 font-semibold" : "text-[#424242]"}`}>
                              {m.valor_perdido !== null ? brl(m.valor_perdido) : `${m.perdidas} cx`}
                            </td>
                            <td className="px-4 py-3">
                              {l.satisfacao_nota ? <Estrelas nota={l.satisfacao_nota} tamanho="w-3.5 h-3.5" /> : (
                                <span className="text-xs text-[#717182]">{l.status === "em_preparo" ? "—" : "não avaliado"}</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Atualizações do processo */}
            <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
              <div className="px-6 py-4 border-b border-gray-100">
                <h3 className="font-semibold text-[#424242]">Atualizações do processo</h3>
              </div>
              <ul className="divide-y divide-gray-50 max-h-[480px] overflow-y-auto">
                {painel.atualizacoes.length === 0 && <li className="p-6 text-sm text-[#717182] text-center">Sem atualizações ainda.</li>}
                {painel.atualizacoes.map((ev: Evento, i) => {
                  const { Icon, cls } = NIVEL[ev.nivel];
                  return (
                    <li key={i}>
                      <button onClick={() => setLoteAberto(ev.lote_id)} className="w-full text-left px-4 py-3 flex gap-3 hover:bg-[#F5F5F5]/70">
                        <span className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 ${cls}`}><Icon className="w-3.5 h-3.5" /></span>
                        <span className="min-w-0">
                          <span className="block text-sm text-[#424242]">{ev.texto}</span>
                          <span className="block text-xs text-[#717182]">{ev.lote_codigo} · {tempoRelativo(ev.quando)}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        </div>
      )}

      {loteAberto && (
        <LoteDetail
          loteId={loteAberto}
          onClose={() => setLoteAberto(null)}
          onChanged={() => { carregarClientes(); if (clienteId) carregarPainel(clienteId); }}
        />
      )}

      {modalCliente && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => !salvando && setModalCliente(null)}>
          <form onSubmit={salvarCliente} onClick={(e) => e.stopPropagation()} className="bg-white rounded-xl shadow-xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-[#424242]">{modalCliente.id ? "Editar cliente" : "Novo cliente"}</h3>
              <button type="button" onClick={() => setModalCliente(null)} className="p-1 rounded hover:bg-gray-100" aria-label="Fechar"><X className="w-5 h-5" /></button>
            </div>
            <div>
              <label className="block text-sm font-medium text-[#424242] mb-1.5">Nome</label>
              <input autoFocus value={modalCliente.nome} onChange={(e) => setModalCliente((m) => m && ({ ...m, nome: e.target.value }))} placeholder="Ex: Honda" className="w-full px-4 py-3 rounded-lg border border-gray-200 focus:border-[#2E7D32] focus:outline-none text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-[#424242] mb-1.5">Contato</label>
              <input value={modalCliente.contato} onChange={(e) => setModalCliente((m) => m && ({ ...m, contato: e.target.value }))} placeholder="Pessoa, e-mail ou telefone (opcional)" className="w-full px-4 py-3 rounded-lg border border-gray-200 focus:border-[#2E7D32] focus:outline-none text-sm" />
            </div>
            <button disabled={salvando} className="w-full bg-[#2E7D32] hover:bg-[#1B5E20] text-white py-3 rounded-lg font-medium disabled:opacity-50">
              {salvando ? "Salvando..." : modalCliente.id ? "Salvar" : "Cadastrar"}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

function Kpi({ icon: Icon, titulo, valor, detalhe, bom, ruim }: {
  icon: React.ElementType; titulo: string; valor: string; detalhe: string; bom?: boolean; ruim?: boolean;
}) {
  const cor = ruim ? "bg-red-50 text-red-600" : bom ? "bg-[#2E7D32]/10 text-[#2E7D32]" : "bg-gray-100 text-[#424242]";
  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-5">
      <div className="flex items-center gap-3 mb-2">
        <span className={`w-9 h-9 rounded-lg flex items-center justify-center ${cor}`}><Icon className="w-4 h-4" /></span>
        <span className="text-sm text-[#717182]">{titulo}</span>
      </div>
      <p className={`text-2xl font-bold ${ruim ? "text-red-600" : "text-[#424242]"}`}>{valor}</p>
      <p className="text-xs text-[#717182] mt-1">{detalhe}</p>
    </div>
  );
}
