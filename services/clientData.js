'use strict';

const { metricasLote, eventosLote } = require('./clientMetrics');

/**
 * Carrega lotes com tudo que os indicadores precisam (etiquetas,
 * validações, ocorrências) em 4 consultas, e devolve cada lote com
 * `metricas` e `eventos` já calculados.
 *
 * filtro: { clienteId } ou { loteIds: [...] } ou {} (todos)
 */
async function carregarLotes(dbQuery, filtro = {}) {
  let where = '';
  const params = [];
  if (filtro.clienteId) {
    where = 'WHERE l.cliente_id = $1';
    params.push(filtro.clienteId);
  } else if (filtro.loteIds) {
    if (!filtro.loteIds.length) return [];
    where = 'WHERE l.id IN ($1)';
    params.push(filtro.loteIds);
  }

  const lotesR = await dbQuery(
    `SELECT l.*, c.nome AS cliente_nome,
            p.nome AS produto_nome, p.sku AS produto_sku, p.valor_unitario
     FROM lotes l
     JOIN clientes c ON l.cliente_id = c.id
     LEFT JOIN produtos p ON l.produto_id = p.id
     ${where}
     ORDER BY l.criado_em DESC, l.id DESC`,
    params
  );
  const lotes = lotesR.rows;
  if (!lotes.length) return [];

  const ids = lotes.map((l) => l.id);
  const etiquetasR = await dbQuery(
    'SELECT id, lote_id, volume, codigo_qr FROM etiquetas WHERE lote_id IN ($1)',
    [ids]
  );
  const etiquetaIds = etiquetasR.rows.map((e) => e.id);
  const [validacoesR, ocorrenciasR] = await Promise.all([
    etiquetaIds.length
      ? dbQuery(
        `SELECT id, etiqueta_id, resultado, motivo_divergencia, resolvido, resolvido_em,
                tipo_resolucao, criado_em
         FROM validacoes WHERE etiqueta_id IN ($1) ORDER BY id`,
        [etiquetaIds]
      )
      : Promise.resolve({ rows: [] }),
    dbQuery('SELECT * FROM ocorrencias_cliente WHERE lote_id IN ($1) ORDER BY criado_em', [ids]),
  ]);

  const etiquetasPorLote = agrupar(etiquetasR.rows, 'lote_id');
  const loteDaEtiqueta = new Map(etiquetasR.rows.map((e) => [e.id, e.lote_id]));
  const validacoesPorLote = new Map();
  validacoesR.rows.forEach((v) => {
    const loteId = loteDaEtiqueta.get(v.etiqueta_id);
    if (!validacoesPorLote.has(loteId)) validacoesPorLote.set(loteId, []);
    validacoesPorLote.get(loteId).push(v);
  });
  const ocorrenciasPorLote = agrupar(ocorrenciasR.rows, 'lote_id');

  return lotes.map((lote) => {
    const dados = {
      lote,
      etiquetas: etiquetasPorLote.get(lote.id) || [],
      validacoes: validacoesPorLote.get(lote.id) || [],
      ocorrencias: ocorrenciasPorLote.get(lote.id) || [],
    };
    return {
      ...lote,
      satisfacao_nota: lote.satisfacao_nota === null ? null : Number(lote.satisfacao_nota),
      metricas: metricasLote({ ...dados, valorUnitario: lote.valor_unitario }),
      eventos: eventosLote(dados),
      ocorrencias: dados.ocorrencias,
    };
  });
}

function agrupar(linhas, campo) {
  const mapa = new Map();
  linhas.forEach((l) => {
    if (!mapa.has(l[campo])) mapa.set(l[campo], []);
    mapa.get(l[campo]).push(l);
  });
  return mapa;
}

module.exports = { carregarLotes };
