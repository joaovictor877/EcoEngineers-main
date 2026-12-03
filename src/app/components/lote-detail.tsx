import { useCallback, useEffect, useState } from "react";
import {
  X, RefreshCw, Truck, PackageCheck, Printer, Trash2, Star, AlertTriangle,
  CheckCircle2, Info, MessageSquareWarning,
} from "lucide-react";
import { toast } from "sonner";
import api from "../lib/api";
import { socket } from "../lib/socket";
import { imprimirEtiquetas, type EtiquetaImpressao } from "../lib/labels";
import {
  type LoteDetalhe, STATUS_LOTE, ESTADO_CAIXA, TIPOS_OCORRENCIA,
  brl, pct, dataCurta, tempoRelativo,
} from "../lib/clientes";

const erroApi = (e: unknown, padrao: string) =>
  (e as { response?: { data?: { error?: string } } })?.response?.data?.error || padrao;

const NIVEL_ICONE = {
  sucesso: { Icon: CheckCircle2, cls: "text-green-600 bg-green-50" },
  alerta:  { Icon: AlertTriangle, cls: "text-red-600 bg-red-50" },
  info:    { Icon: Info, cls: "text-blue-600 bg-blue-50" },
};

function Estrelas({ nota, onChange, tamanho = "w-6 h-6" }: { nota: number; onChange?: (n: number) => void; tamanho?: string }) {
  return (
    <div className="flex gap-1" role={onChange ? "radiogroup" : undefined} aria-label="Nota de satisfação">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          disabled={!onChange}
          onClick={() => onChange?.(n)}
          aria-label={`${n} de 5`}
          className={onChange ? "cursor-pointer" : "cursor-default"}
        >
          <Star className={`${tamanho} ${n <= nota ? "fill-amber-400 text-amber-400" : "text-gray-300"}`} />
        </button>
      ))}
    </div>
  );
}

export { Estrelas };

/**
 * Detalhe de um lote: indicadores, caixa por caixa, linha do tempo do
 * processo, expedição/entrega, ocorrências do cliente e satisfação.
 */
export function LoteDetail({ loteId, onClose, onChanged }: { loteId: number; onClose: () => void; onChanged: () => void }) {
  const [lote, setLote] = useState<LoteDetalhe | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [acao, setAcao] = useState<string | null>(null);
  const [ocorrencia, setOcorrencia] = useState({ tipo: "etiqueta_errada", quantidade: "1", descricao: "" });
  const [avaliacao, setAvaliacao] = useState({ nota: 0, comentario: "" });

  const carregar = useCallback(async () => {
    try {
      const { data } = await api.get<LoteDetalhe>(`/api/lotes/${loteId}`);
      setLote(data);
      setAvaliacao({ nota: data.satisfacao_nota || 0, comentario: data.satisfacao_comentario || "" });
    } catch {
      toast.error("Falha ao carregar o lote");
    } finally {
      setCarregando(false);
    }
  }, [loteId]);

  useEffect(() => { carregar(); }, [carregar]);

  // Caixa validada no posto ou lote alterado em outra tela: atualiza na hora.
  useEffect(() => {
    const recarregar = (d: { lote_id?: number }) => { if (!d?.lote_id || d.lote_id === loteId) carregar(); };
    socket.connect();
    socket.on("lote_atualizado", recarregar);
    socket.on("validacao_concluida", carregar);
    socket.on("validacao_resolvida", carregar);
    return () => {
      socket.off("lote_atualizado", recarregar);
      socket.off("validacao_concluida", carregar);
      socket.off("validacao_resolvida", carregar);
      socket.disconnect();
    };
  }, [loteId, carregar]);

  const executar = async (nome: string, fn: () => Promise<unknown>, sucesso: string, recarregar = true) => {
    setAcao(nome);
    try {
      await fn();
      toast.success(sucesso);
      if (recarregar) await carregar();
      onChanged();
    } catch (e) {
      toast.error(erroApi(e, "Não foi possível concluir"));
    } finally {
      setAcao(null);
    }
  };

  if (carregando || !lote) {
    return (
      <Moldura onClose={onClose} titulo="Lote">
        <div className="p-10 text-center text-[#64748B]"><RefreshCw className="w-5 h-5 animate-spin inline" /></div>
      </Moldura>
    );
  }

  const m = lote.metricas;
  const status = STATUS_LOTE[lote.status];
  const caixas = m.detalhe_caixas || [];

  return (
    <Moldura onClose={onClose} titulo={`Lote ${lote.codigo}`}>
      <div className="p-6 space-y-6">
        {/* Cabeçalho */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm text-[#64748B]">{lote.cliente_nome} · {lote.produto_sku} {lote.produto_nome}</p>
            <p className="text-sm text-[#64748B]">
              {lote.safra ? <>Safra <strong className="text-[#0F172A]">{lote.safra}</strong> · </> : null}
              Produção {dataCurta(lote.data_producao)} · Pedido {lote.pedido_referencia || "—"}
              {lote.local_entrega ? <> · Entrega: {lote.local_entrega}</> : null}
            </p>
          </div>
          <span className={`px-3 py-1 rounded-full text-xs font-semibold ${status.cls}`}>{status.label}</span>
        </div>

        {/* Indicadores do lote */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Mini titulo="Aproveitamento" valor={pct(m.taxa_aproveitamento)} detalhe={`${m.aproveitadas} de ${m.caixas} caixas`} />
          <Mini titulo="Sucesso de primeira" valor={pct(m.taxa_sucesso_primeira)} detalhe={`${m.aprovadas_primeira} de ${m.validadas} validadas`} />
          <Mini titulo="Incidentes no posto" valor={pct(m.taxa_incidente_interno)} detalhe={`${m.caixas_com_incidente} caixa(s) reprovada(s)`} ruim={m.caixas_com_incidente > 0} />
          <Mini titulo="Perda" valor={m.valor_perdido !== null ? brl(m.valor_perdido) : `${m.perdidas} cx`} detalhe={`${m.descartadas} descartada(s) · ${m.ocorrencias_cliente} no cliente`} ruim={m.perdidas > 0} />
        </div>

        {/* Caixa por caixa */}
        <section>
          <h4 className="text-sm font-semibold text-[#0F172A] mb-2">Caixas ({m.caixas})</h4>
          <div className="flex flex-wrap gap-1.5">
            {caixas.map((c) => (
              <div
                key={c.etiqueta_id}
                title={`Caixa ${c.volume}: ${ESTADO_CAIXA[c.estado].label}${c.reprovacoes ? ` (${c.reprovacoes} reprovação/ões)` : ""}\n${c.codigo_qr}`}
                className={`w-9 h-9 rounded-md flex items-center justify-center text-xs font-bold ${ESTADO_CAIXA[c.estado].cls}`}
              >
                {c.volume}
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-3 mt-2">
            {Object.entries(ESTADO_CAIXA).map(([k, v]) => (
              <span key={k} className="flex items-center gap-1.5 text-xs text-[#64748B]">
                <span className={`w-3 h-3 rounded-sm ${v.cls}`} /> {v.label}
              </span>
            ))}
          </div>
        </section>

        {/* Ações */}
        <div className="flex flex-wrap gap-2">
          {lote.status === "em_preparo" && (
            <button
              disabled={!!acao || !m.pronto_para_expedir}
              title={m.pronto_para_expedir ? "" : "Todas as caixas precisam estar aprovadas (ou descartadas) no posto"}
              onClick={() => executar("expedir", () => api.put(`/api/lotes/${lote.id}/expedir`), "Lote expedido!")}
              className="bg-[#2F6BFF] hover:bg-[#1E4FD8] text-white px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-2 disabled:opacity-50"
            >
              <Truck className="w-4 h-4" /> {acao === "expedir" ? "..." : "Expedir lote"}
            </button>
          )}
          {lote.status === "expedido" && (
            <button
              disabled={!!acao}
              onClick={() => executar("entregar", () => api.put(`/api/lotes/${lote.id}/entregar`), "Entrega confirmada!")}
              className="bg-[#2F6BFF] hover:bg-[#1E4FD8] text-white px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-2 disabled:opacity-50"
            >
              <PackageCheck className="w-4 h-4" /> {acao === "entregar" ? "..." : "Confirmar entrega"}
            </button>
          )}
          <button
            disabled={!!acao}
            onClick={async () => {
              setAcao("imprimir");
              try {
                const { data } = await api.get<EtiquetaImpressao[]>(`/api/lotes/${lote.id}/etiquetas`);
                imprimirEtiquetas(data);
              } catch { toast.error("Falha ao gerar as etiquetas"); } finally { setAcao(null); }
            }}
            className="bg-white border border-gray-200 hover:bg-gray-50 text-[#0F172A] px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-2 disabled:opacity-50"
          >
            <Printer className="w-4 h-4" /> Reimprimir etiquetas
          </button>
          {lote.status === "em_preparo" && m.validadas === 0 && (
            <button
              disabled={!!acao}
              onClick={() => {
                if (!window.confirm(`Remover o lote ${lote.codigo} e suas ${m.caixas} etiquetas?`)) return;
                executar("remover", () => api.delete(`/api/lotes/${lote.id}`), "Lote removido", false).then(onClose);
              }}
              className="bg-white border border-red-200 hover:bg-red-50 text-red-600 px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-2 disabled:opacity-50"
            >
              <Trash2 className="w-4 h-4" /> Remover lote
            </button>
          )}
        </div>
        {lote.status === "em_preparo" && !m.pronto_para_expedir && (
          <p className="text-xs text-[#64748B] -mt-4">
            Para expedir: {m.pendentes > 0 && `${m.pendentes} caixa(s) ainda não passaram no posto. `}
            {m.retidas > 0 && `${m.retidas} caixa(s) retidas (corrija e revalide, ou descarte em Validação de Expedição).`}
          </p>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Ocorrências no cliente */}
          <section className="border border-gray-100 rounded-xl p-4">
            <h4 className="text-sm font-semibold text-[#0F172A] mb-1 flex items-center gap-2">
              <MessageSquareWarning className="w-4 h-4 text-red-500" /> Problemas encontrados pelo cliente
            </h4>
            <p className="text-xs text-[#64748B] mb-3">Erros que escaparam do posto e chegaram ao cliente (taxa de escape {pct(m.taxa_escape)}).</p>
            {lote.ocorrencias.length > 0 && (
              <ul className="space-y-2 mb-3">
                {lote.ocorrencias.map((o) => (
                  <li key={o.id} className="text-sm flex items-start justify-between gap-2 bg-red-50 rounded-lg px-3 py-2">
                    <span>
                      <strong>{o.quantidade} cx</strong> · {TIPOS_OCORRENCIA.find((t) => t.value === o.tipo)?.label || o.tipo}
                      {o.descricao && <span className="block text-xs text-[#64748B]">{o.descricao}</span>}
                      <span className="block text-xs text-[#64748B]">{dataCurta(o.criado_em)}</span>
                    </span>
                    <button
                      onClick={() => window.confirm("Remover esta ocorrência?") && executar("ocorrencia", () => api.delete(`/api/ocorrencias/${o.id}`), "Ocorrência removida")}
                      className="p-1 text-red-400 hover:text-red-600" title="Remover"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {lote.status === "em_preparo" ? (
              <p className="text-xs text-[#64748B]">Disponível depois que o lote for expedido.</p>
            ) : (
              <form
                className="space-y-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  executar("ocorrencia", () => api.post(`/api/lotes/${lote.id}/ocorrencias`, ocorrencia), "Ocorrência registrada")
                    .then(() => setOcorrencia({ tipo: "etiqueta_errada", quantidade: "1", descricao: "" }));
                }}
              >
                <div className="flex gap-2">
                  <select value={ocorrencia.tipo} onChange={(e) => setOcorrencia((o) => ({ ...o, tipo: e.target.value }))} className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-[#F2F5FA] text-sm" aria-label="Tipo de problema">
                    {TIPOS_OCORRENCIA.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                  </select>
                  <input type="number" min={1} max={m.caixas} value={ocorrencia.quantidade} onChange={(e) => setOcorrencia((o) => ({ ...o, quantidade: e.target.value }))} className="w-20 px-3 py-2 rounded-lg bg-[#F2F5FA] text-sm" aria-label="Caixas afetadas" />
                </div>
                <input value={ocorrencia.descricao} onChange={(e) => setOcorrencia((o) => ({ ...o, descricao: e.target.value }))} placeholder="O que o cliente relatou (opcional)" className="w-full px-3 py-2 rounded-lg bg-[#F2F5FA] text-sm" />
                <button disabled={!!acao} className="w-full bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded-lg text-sm font-medium disabled:opacity-50">
                  Registrar problema
                </button>
              </form>
            )}
          </section>

          {/* Satisfação */}
          <section className="border border-gray-100 rounded-xl p-4">
            <h4 className="text-sm font-semibold text-[#0F172A] mb-1 flex items-center gap-2">
              <Star className="w-4 h-4 text-amber-400" /> Satisfação do cliente
            </h4>
            <p className="text-xs text-[#64748B] mb-3">
              {lote.avaliado_em ? `Avaliado em ${dataCurta(lote.avaliado_em)}.` : "Registre o retorno do cliente sobre este lote."}
            </p>
            {lote.status === "em_preparo" ? (
              <p className="text-xs text-[#64748B]">Disponível depois que o lote for expedido.</p>
            ) : (
              <form
                className="space-y-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!avaliacao.nota) { toast.error("Escolha uma nota de 1 a 5"); return; }
                  executar("avaliacao", () => api.put(`/api/lotes/${lote.id}/avaliacao`, avaliacao), "Avaliação registrada");
                }}
              >
                <Estrelas nota={avaliacao.nota} onChange={(n) => setAvaliacao((a) => ({ ...a, nota: n }))} tamanho="w-7 h-7" />
                <textarea value={avaliacao.comentario} onChange={(e) => setAvaliacao((a) => ({ ...a, comentario: e.target.value }))} rows={2} placeholder="Comentário do cliente (opcional)" className="w-full px-3 py-2 rounded-lg bg-[#F2F5FA] text-sm" />
                <button disabled={!!acao} className="w-full bg-[#2F6BFF] hover:bg-[#1E4FD8] text-white px-4 py-2 rounded-lg text-sm font-medium disabled:opacity-50">
                  {lote.avaliado_em ? "Atualizar avaliação" : "Salvar avaliação"}
                </button>
              </form>
            )}
          </section>
        </div>

        {/* Linha do tempo */}
        <section>
          <h4 className="text-sm font-semibold text-[#0F172A] mb-3">Como foi o processo</h4>
          <ol className="relative border-l border-gray-200 ml-3 space-y-3">
            {[...lote.eventos].reverse().map((ev, i) => {
              const { Icon, cls } = NIVEL_ICONE[ev.nivel];
              return (
                <li key={i} className="ml-5">
                  <span className={`absolute -left-3 w-6 h-6 rounded-full flex items-center justify-center ${cls}`}>
                    <Icon className="w-3.5 h-3.5" />
                  </span>
                  <p className="text-sm text-[#0F172A]">{ev.texto}</p>
                  <p className="text-xs text-[#64748B]">{new Date(ev.quando).toLocaleString("pt-BR")} · {tempoRelativo(ev.quando)}</p>
                </li>
              );
            })}
          </ol>
        </section>
      </div>
    </Moldura>
  );
}

function Mini({ titulo, valor, detalhe, ruim }: { titulo: string; valor: string; detalhe: string; ruim?: boolean }) {
  return (
    <div className={`rounded-xl p-3 ${ruim ? "bg-red-50" : "bg-[#F2F5FA]"}`}>
      <p className="text-xs text-[#64748B]">{titulo}</p>
      <p className={`text-xl font-bold ${ruim ? "text-red-600" : "text-[#0F172A]"}`}>{valor}</p>
      <p className="text-xs text-[#64748B]">{detalhe}</p>
    </div>
  );
}

function Moldura({ titulo, onClose, children }: { titulo: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex justify-end" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
        className="bg-white w-full max-w-3xl h-full overflow-y-auto shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 bg-white border-b border-gray-100 px-6 py-4 flex items-center justify-between z-10">
          <h3 className="text-lg font-bold text-[#0F172A]">{titulo}</h3>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-gray-100" aria-label="Fechar"><X className="w-5 h-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}
