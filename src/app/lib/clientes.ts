// Tipos e formatações da visão por cliente (espelham services/clientMetrics.js).

export type StatusLote = "em_preparo" | "expedido" | "entregue";
export type EstadoCaixa = "pendente" | "aprovada" | "corrigida" | "retida" | "descartada";

export interface MetricasLote {
  caixas: number;
  validadas: number;
  pendentes: number;
  aprovadas: number;
  aprovadas_primeira: number;
  corrigidas: number;
  retidas: number;
  descartadas: number;
  reprovacoes: number;
  caixas_com_incidente: number;
  ocorrencias_cliente: number;
  aproveitadas: number;
  perdidas: number;
  taxa_sucesso_primeira: number;
  taxa_incidente_interno: number;
  taxa_escape: number;
  taxa_aproveitamento: number;
  taxa_perda: number;
  valor_total: number | null;
  valor_aproveitado: number | null;
  valor_perdido: number | null;
  pronto_para_expedir: boolean;
  detalhe_caixas?: { etiqueta_id: number; volume: number; codigo_qr: string; estado: EstadoCaixa; validacoes: number; reprovacoes: number }[];
}

export interface ResumoCliente extends Omit<MetricasLote, "pronto_para_expedir" | "pendentes" | "aprovadas" | "reprovacoes" | "detalhe_caixas"> {
  lotes: number;
  lotes_em_preparo: number;
  lotes_expedidos: number;
  lotes_entregues: number;
  satisfacao_media: number | null;
  lotes_avaliados: number;
}

export interface Lote {
  id: number;
  codigo: string;
  cliente_id: number;
  cliente_nome: string;
  produto_id: number;
  produto_nome: string | null;
  produto_sku: string | null;
  safra: string | null;
  data_producao: string | null;
  quantidade_caixas: number;
  pedido_referencia: string | null;
  local_entrega: string | null;
  status: StatusLote;
  expedido_em: string | null;
  entregue_em: string | null;
  satisfacao_nota: number | null;
  satisfacao_comentario: string | null;
  avaliado_em: string | null;
  criado_em: string;
  metricas: MetricasLote;
}

export interface Evento {
  quando: string;
  tipo: string;
  nivel: "info" | "sucesso" | "alerta";
  texto: string;
  lote_id: number;
  lote_codigo: string;
}

export interface Ocorrencia {
  id: number;
  tipo: string;
  quantidade: number;
  descricao: string | null;
  criado_em: string;
}

export interface LoteDetalhe extends Lote {
  eventos: Evento[];
  ocorrencias: Ocorrencia[];
}

export interface ClienteComResumo {
  id: number;
  nome: string;
  contato: string | null;
  resumo: ResumoCliente;
  ultimo_lote_em: string | null;
}

export interface PainelCliente {
  cliente: { id: number; nome: string; contato: string | null };
  resumo: ResumoCliente;
  lotes: Lote[];
  atualizacoes: Evento[];
}

export const STATUS_LOTE: Record<StatusLote, { label: string; cls: string }> = {
  em_preparo: { label: "Em preparo", cls: "bg-amber-100 text-amber-700" },
  expedido:   { label: "Expedido",   cls: "bg-blue-100 text-blue-700" },
  entregue:   { label: "Entregue",   cls: "bg-green-100 text-green-700" },
};

export const ESTADO_CAIXA: Record<EstadoCaixa, { label: string; cls: string }> = {
  aprovada:   { label: "Aprovada",   cls: "bg-[#2F6BFF] text-white" },
  corrigida:  { label: "Corrigida",  cls: "bg-amber-400 text-white" },
  retida:     { label: "Retida",     cls: "bg-red-500 text-white" },
  descartada: { label: "Descartada", cls: "bg-gray-700 text-white" },
  pendente:   { label: "Pendente",   cls: "bg-gray-100 text-gray-500 border border-gray-300" },
};

export const TIPOS_OCORRENCIA: { value: string; label: string }[] = [
  { value: "etiqueta_errada", label: "Etiqueta errada" },
  { value: "item_errado", label: "Item errado na caixa" },
  { value: "peso_divergente", label: "Peso divergente" },
  { value: "avaria", label: "Avaria" },
  { value: "atraso", label: "Atraso" },
  { value: "outro", label: "Outro" },
];

export const brl = (v: number | null | undefined) =>
  v === null || v === undefined ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export const pct = (v: number | null | undefined) =>
  v === null || v === undefined ? "—" : `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

export const dataCurta = (v: string | null | undefined) =>
  v ? new Date(v).toLocaleDateString("pt-BR") : "—";

export function tempoRelativo(v: string) {
  const diff = (Date.now() - new Date(v).getTime()) / 1000;
  if (diff < 60) return "agora";
  if (diff < 3600) return `há ${Math.floor(diff / 60)} min`;
  if (diff < 86400) return `há ${Math.floor(diff / 3600)} h`;
  if (diff < 7 * 86400) return `há ${Math.floor(diff / 86400)} dia(s)`;
  return new Date(v).toLocaleDateString("pt-BR");
}
