'use strict';

const { enviarPushTexto } = require('./notificationService');
const { carregarLotes } = require('./clientData');

/**
 * Alertas e atualizações do processo por cliente/lote.
 *   nivel 'alerta' -> algo deu errado (vai também por push para o celular)
 *   nivel 'info'   -> andamento normal (só na tela, em tempo real)
 * Evento Socket.IO: "alerta_processo".
 */

// Taxa de incidente interno (% de caixas reprovadas no posto) que dispara alerta no lote.
const LIMIAR_INCIDENTE = Number(process.env.ALERTA_TAXA_INCIDENTE || 10);
// Mínimo de caixas validadas antes de julgar a taxa (evita alarme com 1 caixa).
const MINIMO_VALIDADAS = Number(process.env.ALERTA_MINIMO_VALIDADAS || 3);

function emitirAlerta(io, alerta) {
  const payload = { ...alerta, ts: new Date().toISOString() };
  io.emit('alerta_processo', payload);
  if (alerta.nivel === 'alerta') {
    enviarPushTexto({
      title: alerta.titulo,
      body: alerta.mensagem,
      tag: `processo-${alerta.lote_id || alerta.cliente_id || Date.now()}`,
      url: '/clientes',
    }).catch((e) => console.warn('[Alertas] Push falhou:', e.message));
  }
  return payload;
}

function rotuloLote(lote) {
  return `Lote ${lote.codigo} (${lote.cliente_nome} · ${lote.produto_nome || 'produto'})`;
}

/**
 * Chamado depois de cada validação de uma caixa que pertence a um lote:
 * compara o lote antes e depois desta validação e avisa quando ele
 *  - passa do limite de incidentes internos, ou
 *  - fica pronto para expedição (todas as caixas aprovadas).
 */
async function verificarLoteAposValidacao(dbQuery, io, loteId, validacaoId) {
  const [lote] = await carregarLotes(dbQuery, { loteIds: [loteId] });
  if (!lote) return;

  const { metricasLote } = require('./clientMetrics');
  const etiquetas = lote.metricas.detalhe_caixas.map((c) => ({ id: c.etiqueta_id, volume: c.volume, codigo_qr: c.codigo_qr }));
  const validacoesR = await dbQuery(
    'SELECT id, etiqueta_id, resultado, tipo_resolucao FROM validacoes WHERE etiqueta_id IN ($1) AND id <> $2 ORDER BY id',
    [etiquetas.length ? etiquetas.map((e) => e.id) : [0], validacaoId]
  );
  const antes = metricasLote({
    lote, etiquetas, validacoes: validacoesR.rows, ocorrencias: lote.ocorrencias, valorUnitario: lote.valor_unitario,
  });
  const depois = lote.metricas;

  const acimaAntes = antes.validadas >= MINIMO_VALIDADAS && antes.taxa_incidente_interno >= LIMIAR_INCIDENTE;
  const acimaDepois = depois.validadas >= MINIMO_VALIDADAS && depois.taxa_incidente_interno >= LIMIAR_INCIDENTE;
  if (acimaDepois && !acimaAntes) {
    emitirAlerta(io, {
      nivel: 'alerta',
      tipo: 'incidente_lote',
      cliente_id: lote.cliente_id,
      lote_id: lote.id,
      titulo: `${rotuloLote(lote)} com ${depois.taxa_incidente_interno}% de incidentes`,
      mensagem: `${depois.caixas_com_incidente} de ${depois.validadas} caixas validadas foram reprovadas no posto (limite ${LIMIAR_INCIDENTE}%). Vale revisar a montagem dessa safra.`,
    });
  }

  if (depois.pronto_para_expedir && !antes.pronto_para_expedir) {
    emitirAlerta(io, {
      nivel: 'info',
      tipo: 'lote_pronto',
      cliente_id: lote.cliente_id,
      lote_id: lote.id,
      titulo: `${rotuloLote(lote)} pronto para expedição`,
      mensagem: `Todas as ${depois.aprovadas + depois.corrigidas} caixas boas foram aprovadas no posto.`,
    });
  }
}

module.exports = { emitirAlerta, verificarLoteAposValidacao, rotuloLote, LIMIAR_INCIDENTE };
