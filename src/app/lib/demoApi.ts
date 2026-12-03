// ─────────────────────────────────────────────────────────────
// Respostas de EXEMPLO da API no modo demonstração.
// Com a chave "Demonstração" ligada, o api.ts não chama o servidor:
//   • leituras (GET) recebem estes dados fictícios;
//   • gravações (POST/PUT/DELETE) são recusadas com um aviso,
//     então nada de exemplo vai para o banco.
// ─────────────────────────────────────────────────────────────
import { DEMO } from "./demoData";

export const AVISO_DEMO =
  "Modo demonstração: nada é gravado no banco. Desligue a chave \"Demonstração\" no topo da página para cadastrar de verdade.";

const criado = "2026-11-03T08:00:00";

const produtos = [
  { id: 1, sku: "PRD-B", nome: "Conjunto de Parafusos B", categoria: "Fixadores", peso_esperado_kg: 2.5, tolerancia_kg: 0.1, valor_unitario: 750, ativo: 1 },
  { id: 2, sku: "PRD-M8", nome: "Porca M8", categoria: "Fixadores", peso_esperado_kg: 1.0, tolerancia_kg: 0.05, valor_unitario: 420, ativo: 1 },
  { id: 3, sku: "PRD-A10", nome: "Arruela 10 mm", categoria: "Fixadores", peso_esperado_kg: 0.65, tolerancia_kg: 0.03, valor_unitario: 310, ativo: 1 },
];

const etiquetas = DEMO.clientes.honda.lotes.map((l, i) => {
  const p = produtos.find((x) => x.nome === l.produto)!;
  return {
    id: i + 1, codigo_qr: `${p.sku}-${l.codigo.slice(-4)}-001`, pedido_referencia: `PED-${2026110 + i}`,
    produto_nome: p.nome, produto_sku: p.sku, produto_peso_esperado_kg: p.peso_esperado_kg, produto_tolerancia_kg: p.tolerancia_kg,
    criado_em: `${l.data}T08:00:00`, cliente_nome: "Honda", lote_codigo: l.codigo, volume: 1, volumes_total: l.caixas,
  };
});

const materials = [
  { id: 1, name: "Aço", category: "Metal ferroso", unit: "kg", valor_unitario_kg: 6.5, custo_reaproveitamento_kg: 1.2, created_at: criado },
  { id: 2, name: "Ferro", category: "Metal ferroso", unit: "kg", valor_unitario_kg: 4.8, custo_reaproveitamento_kg: 0.9, created_at: criado },
  { id: 3, name: "Alumínio", category: "Metal não ferroso", unit: "kg", valor_unitario_kg: 9.4, custo_reaproveitamento_kg: 1.8, created_at: criado },
  { id: 4, name: "Cobre", category: "Metal não ferroso", unit: "kg", valor_unitario_kg: 38, custo_reaproveitamento_kg: 4.5, created_at: criado },
];

const cameras = [
  { id: 1, nome: "Câmera IP Principal", url_stream: "rtsp://camera-exemplo/stream", protocolo: "rtsp", modo_conexao: "push", status: "ativa", criado_em: criado },
];

const postos = [
  { id: 1, nome: "Posto de Embalagem 01", localizacao: "Galpão de expedição", linha: "linha-01", codigo: "posto-01", camera_id: 1 },
];

const usuarios = [
  { id: 1, nome: "Patrik Augusto Rodrigues Ribeiro", email: "patrik@exemplo.com", perfil: "admin", cargo: "Supervisão de Expedição", setor: "Expedição", ativo: true, ultimo_acesso: "2026-11-30T09:12:00", criado_em: criado, validacoes: 0 },
  { id: 2, nome: "Ana Souza", email: "ana@exemplo.com", perfil: "operador", cargo: "Operadora de Embalagem", setor: "Expedição", ativo: true, ultimo_acesso: "2026-11-30T07:01:00", criado_em: criado, validacoes: 196 },
  { id: 3, nome: "Carlos Lima", email: "carlos@exemplo.com", perfil: "gestor", cargo: "Gestor da Qualidade", setor: "Qualidade", ativo: true, ultimo_acesso: "2026-11-29T17:40:00", criado_em: criado, validacoes: 0 },
];

const validacoes = DEMO.registros.map((r) => {
  const p = produtos.find((x) => x.nome === r.produto);
  const reprovada = r.resultado === "reprovado";
  return {
    id: r.id, resultado: r.resultado, motivo_divergencia: r.motivo, peso_medido: r.peso, qrcode_lido: r.qr,
    imagem_url: null, produto_nome: r.produto, produto_sku: p?.sku ?? null, criado_em: r.data,
    resolvido: reprovada && r.id !== 309 ? 1 : 0, resolvido_em: reprovada && r.id !== 309 ? r.data : null,
    tipo_resolucao: reprovada && r.id !== 309 ? "corrigida" : null,
    status_entrega: reprovada && r.id === 309 ? "retido" : "expedido", entregue_em: null,
    posto_nome: "Posto de Embalagem 01", origem: "mqtt", origem_peso: "balanca",
    ia_item: r.ia_item, ia_confianca: r.ia_confianca, cliente_nome: r.cliente, lote_codigo: r.lote, volume: null, volumes_total: null,
  };
});

const residuos = [
  { id: 3, material_name: "Aço", material_category: "Metal ferroso", peso: 42.5, setor_origem: "Corte", destino: "reaproveitamento", status: "reaproveitamento", analise_ia_id: null, prejuizo_descarte: 0, valor_economizado: 225.25, criado_em: "2026-11-29T15:10:00" },
  { id: 2, material_name: "Alumínio", material_category: "Metal não ferroso", peso: 18.0, setor_origem: "Usinagem", destino: "reaproveitamento", status: "reaproveitamento", analise_ia_id: null, prejuizo_descarte: 0, valor_economizado: 136.8, criado_em: "2026-11-28T10:30:00" },
  { id: 1, material_name: "Ferro", material_category: "Metal ferroso", peso: 12.0, setor_origem: "Estampagem", destino: "descarte", status: "descarte", analise_ia_id: null, prejuizo_descarte: 57.6, valor_economizado: 0, criado_em: "2026-11-27T16:45:00" },
];

const turnos = [
  { id: 14, iniciado_em: "2026-11-30T07:02:00", encerrado_em: null, caixas: 48, verdes: 44, laranjas: 2, vermelhos: 2, duracao_media_ms: 14200 },
  { id: 13, iniciado_em: "2026-11-29T07:00:00", encerrado_em: "2026-11-29T15:58:00", caixas: 96, verdes: 90, laranjas: 4, vermelhos: 2, duracao_media_ms: 14800 },
  { id: 12, iniciado_em: "2026-11-28T07:05:00", encerrado_em: "2026-11-28T16:02:00", caixas: 88, verdes: 81, laranjas: 3, vermelhos: 4, duracao_media_ms: 15300 },
];

const v = DEMO.validacao;
const ROTAS: Record<string, unknown> = {
  "/api/produtos": produtos,
  "/api/etiquetas": etiquetas,
  "/api/materials": materials,
  "/api/cameras": cameras,
  "/api/validacoes/postos": postos,
  "/api/usuarios": usuarios,
  "/api/validacoes": validacoes,
  "/api/validacoes/calibracoes": [
    { id: 1, peso_referencia: 2.0, peso_lido: 2.004, erro_percentual: 0.2, aprovada: 1, criado_em: "2026-11-30T07:00:00" },
  ],
  "/api/validacoes/stats": {
    total: v.total, aprovadas: v.aprovadas, reprovadas: v.reprovadas, reprovadas_abertas: 1, taxa_aprovacao: v.taxa_aprovacao,
    retidas_antes_despacho: v.reprovadas, tempo_medio_resolucao_min: 6.5, validacoes_via_mqtt: v.total,
  },
  "/api/clientes": [{ id: 1, nome: "Honda", contato: "compras@exemplo.com" }],
  "/api/residuos": residuos,
  "/api/esteira/turnos": turnos,
};

/** Dados de exemplo para um GET, ou undefined se a rota não tem exemplo. */
export function respostaDemo(caminho: string): unknown {
  const dado = ROTAS[caminho.replace(/\/+$/, "")];
  return dado === undefined ? undefined : JSON.parse(JSON.stringify(dado));
}
