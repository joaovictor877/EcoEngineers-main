// ─────────────────────────────────────────────────────────────
// Dados de EXEMPLO do modo demonstração (todos fictícios, exceto a
// confiança média da IA de 80,2%, que veio do site original).
// Troque aqui; as páginas leem só deste objeto quando a chave
// "Demonstração" está ligada. Manter as somas fechando:
//   312 = 287 + 25 | 25 = 11 + 8 + 4 + 2 | 48 = 44 + 4 | Honda 55 = 51 + 4 + 0
// ─────────────────────────────────────────────────────────────

export interface RegistroDemo {
  id: number; produto: string; qr: string; peso: number; ia_item: string; ia_confianca: number;
  resultado: "aprovado" | "reprovado"; motivo: string | null; lote: string; cliente: string; data: string;
}

const registros: RegistroDemo[] = [
  { id: 312, produto: "Conjunto de Parafusos B", qr: "PRD-B-0412", peso: 2.48, ia_item: "Conjunto de Parafusos B", ia_confianca: 87, resultado: "aprovado", motivo: null, lote: "L261128-Y6GY", cliente: "Honda", data: "2026-11-30T09:41:00" },
  { id: 311, produto: "Porca M8", qr: "PRD-M8-0220", peso: 1.02, ia_item: "Porca M8", ia_confianca: 91, resultado: "aprovado", motivo: null, lote: "L261120-K3PM", cliente: "Honda", data: "2026-11-30T09:38:00" },
  { id: 310, produto: "Arruela 10 mm", qr: "PRD-A10-0087", peso: 0.64, ia_item: "Arruela 10 mm", ia_confianca: 78, resultado: "aprovado", motivo: null, lote: "L261114-A9TD", cliente: "Honda", data: "2026-11-30T09:35:00" },
  { id: 309, produto: "Conjunto de Parafusos B", qr: "PRD-B-0412", peso: 2.12, ia_item: "Conjunto de Parafusos B", ia_confianca: 84, resultado: "reprovado", motivo: "Peso fora da tolerância", lote: "L261128-Y6GY", cliente: "Honda", data: "2026-11-30T09:31:00" },
  { id: 308, produto: "Porca M8", qr: "PRD-M8-0220", peso: 1.03, ia_item: "Arruela 10 mm", ia_confianca: 69, resultado: "reprovado", motivo: "Item da câmera ≠ etiqueta", lote: "L261120-K3PM", cliente: "Honda", data: "2026-11-30T09:27:00" },
  { id: 307, produto: "Arruela 10 mm", qr: "PRD-A10-0087", peso: 0.65, ia_item: "Arruela 10 mm", ia_confianca: 82, resultado: "aprovado", motivo: null, lote: "L261114-A9TD", cliente: "Honda", data: "2026-11-30T09:24:00" },
  { id: 306, produto: "Conjunto de Parafusos B", qr: "PRD-B-0412", peso: 2.51, ia_item: "Conjunto de Parafusos B", ia_confianca: 88, resultado: "aprovado", motivo: null, lote: "L261128-Y6GY", cliente: "Honda", data: "2026-11-30T09:20:00" },
  { id: 305, produto: "Porca M8", qr: "PRD-M8-0220", peso: 1.01, ia_item: "Porca M8", ia_confianca: 90, resultado: "aprovado", motivo: null, lote: "L261120-K3PM", cliente: "Honda", data: "2026-11-30T09:17:00" },
];

const mensal = [
  { rotulo: "Jul", aprovadas: 38, reprovadas: 5, confianca: 75.1 },
  { rotulo: "Ago", aprovadas: 52, reprovadas: 6, confianca: 77.8 },
  { rotulo: "Set", aprovadas: 60, reprovadas: 5, confianca: 79.4 },
  { rotulo: "Out", aprovadas: 66, reprovadas: 5, confianca: 81.0 },
  { rotulo: "Nov", aprovadas: 71, reprovadas: 4, confianca: 80.2 },
];

const motivos = [
  { chave: "peso", rotulo: "Peso divergente", valor: 11 },
  { chave: "camera", rotulo: "Item da câmera ≠ etiqueta", valor: 8 },
  { chave: "nao_reconhecido", rotulo: "Item não reconhecido", valor: 4 },
  { chave: "qr", rotulo: "QR ilegível", valor: 2 },
];

export const DEMO = {
  usuario: { nome: "Patrik Augusto Rodrigues Ribeiro", iniciais: "PR", cargo: "Supervisão de Expedição" },
  notificacoes: 2,

  dashboard: {
    hoje: { total: 48, aprovadas: 44, reprovadas: 4, taxa_aprovacao: 91.7, tempo_medio_s: 14.2 },
    porHora: [
      { rotulo: "07h", valor: 3 }, { rotulo: "08h", valor: 6 }, { rotulo: "09h", valor: 7 }, { rotulo: "10h", valor: 8 },
      { rotulo: "11h", valor: 5 }, { rotulo: "12h", valor: 9 }, { rotulo: "13h", valor: 6 }, { rotulo: "14h", valor: 4 },
    ],
    alertas: [
      { titulo: "Caixa #309 retida", detalhe: "Peso fora da tolerância", hora: "09:31", tom: "err" as const },
      { titulo: "Caixa #308 retida", detalhe: "Item da câmera ≠ etiqueta", hora: "09:27", tom: "err" as const },
      { titulo: "Gateway LoRa", detalhe: "Sinal oscilando por 40 s, já normalizado", hora: "08:52", tom: "warn" as const },
    ],
  },

  esteira: {
    posto: "Posto de Embalagem 01",
    estado: "andando" as const,
    led: "verde" as const,
    turno: { nome: "Manhã", iniciado: "07:02", caixas: 48, aprovadas: 44, reprovadas: 4 },
    etapaAtual: 2,
    motor: { estado: "Parado", detalhe: "posição de pesagem" },
    balanca: { peso: 2.48, zerada: "07:00" },
    camera: { nome: "Câmera IP Principal", local: "Posto de Embalagem 01" },
    conexoes: ["Gateway LoRa", "Broker MQTT", "Servidor"],
    ultima: {
      id: 312, produto: "Conjunto de Parafusos B", resultado: "aprovado" as const,
      camera: "Conjunto de Parafusos B", confianca: 87, peso: 2.48, qr: "PRD-B-0412",
    },
  },

  validacao: { total: 312, aprovadas: 287, reprovadas: 25, taxa_aprovacao: 92.0 },
  registros,

  clientes: {
    lista: [{ id: 1, nome: "Honda", lotes: 3, caixas: 55 }],
    honda: {
      kpis: {
        lotes: 3, entregues: 2, em_preparo: 1,
        chegaram_ok_pct: 100, chegaram_ok: 54, entregues_caixas: 54,
        sucesso_primeira_pct: 92.7, aprovadas_primeira: 51, caixas: 55,
        incidentes_pct: 7.3, incidentes: 4,
        escape_pct: 0, escapes: 0,
        satisfacao: 4.6, avaliados: 2,
      },
      lotes: [
        { codigo: "L261128-Y6GY", data: "2026-11-28", produto: "Conjunto de Parafusos B", caixas: 1, status: "em_preparo", aprovadas: 1, incidentes: 0, escapes: 0, nota: null as number | null },
        { codigo: "L261120-K3PM", data: "2026-11-20", produto: "Porca M8", caixas: 24, status: "entregue", aprovadas: 22, incidentes: 2, escapes: 0, nota: 4.5 },
        { codigo: "L261114-A9TD", data: "2026-11-14", produto: "Arruela 10 mm", caixas: 30, status: "entregue", aprovadas: 28, incidentes: 2, escapes: 0, nota: 4.7 },
      ],
      qualidade: [
        { rotulo: "L261114-A9TD", aprovadas: 28, reprovadas: 2, cliente: 0 },
        { rotulo: "L261120-K3PM", aprovadas: 22, reprovadas: 2, cliente: 0 },
        { rotulo: "L261128-Y6GY", aprovadas: 1, reprovadas: 0, cliente: 0 },
      ],
      linhaDoTempo: [
        { titulo: "Lote L261128-Y6GY criado", detalhe: "1 caixa", data: "28/11/2026" },
        { titulo: "Lote L261120-K3PM entregue", detalhe: "Nota 4,5", data: "20/11/2026" },
        { titulo: "Lote L261114-A9TD entregue", detalhe: "Nota 4,7", data: "14/11/2026" },
      ],
    },
  },

  analise: {
    aprovacao_pct: 92.0, aprovadas: 287, total: 312,
    confianca_media: 80.2, divergencias: 25, escapes: 0,
    mensal, motivos,
    detectores: [
      { rotulo: "Peso", valor: 11 },
      { rotulo: "Câmera (IA)", valor: 12 },
      { rotulo: "QR code", valor: 2 },
    ],
  },

  // Ganhos e perdas com material (R$). Os totais são somados no código
  // (lib/financeiro.ts), então só os meses precisam fechar.
  financeiro: {
    valor_em_risco: 32000,
    meses: [
      { mes: "2026-07", economia: 1840, custo: 620, prejuizo: 960, peso: 860, peso_reaproveitado: 560 },
      { mes: "2026-08", economia: 2310, custo: 700, prejuizo: 840, peso: 920, peso_reaproveitado: 650 },
      { mes: "2026-09", economia: 2780, custo: 760, prejuizo: 690, peso: 970, peso_reaproveitado: 730 },
      { mes: "2026-10", economia: 3150, custo: 810, prejuizo: 560, peso: 1010, peso_reaproveitado: 810 },
      { mes: "2026-11", economia: 3420, custo: 850, prejuizo: 470, peso: 1060, peso_reaproveitado: 860 },
    ],
    // Valor das caixas expedidas (preço do produto × caixas): Honda
    expedicao: { valor_total: 20130, valor_aproveitado: 19380, valor_perdido: 0 },
  },

  relatorios: {
    de: "2026-07-01", ate: "2026-11-30",
    porProduto: [
      { rotulo: "Conjunto de Parafusos B", valor: 140 },
      { rotulo: "Porca M8", valor: 98 },
      { rotulo: "Arruela 10 mm", valor: 74 },
    ],
  },
};
