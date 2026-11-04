'use strict';

/**
 * Indicadores por lote e por cliente — funções puras (sem banco), para
 * poderem ser testadas e reaproveitadas pelas rotas e pelos alertas.
 *
 * Estado de cada caixa (a partir das validações dela, em ordem):
 *   pendente   -> ainda não passou no posto
 *   aprovada   -> aprovada sem nunca ter sido reprovada
 *   corrigida  -> foi reprovada, corrigida e aprovada depois (retrabalho)
 *   retida     -> última validação reprovada, ainda sem tratamento
 *   descartada -> reprovada e descartada (perda)
 *
 * Indicadores:
 *   sucesso de primeira  = aprovadas na 1ª validação / caixas validadas
 *   incidente interno    = caixas com alguma reprovação / caixas validadas
 *                          (erro pego no posto, ANTES de sair da fábrica)
 *   escape               = caixas com ocorrência no cliente / caixas expedidas
 *                          (erro que CHEGOU ao cliente)
 *   aproveitamento       = caixas boas entregues sem ocorrência / caixas do lote
 *   perda                = descartadas + caixas com ocorrência no cliente
 */

function taxa(parte, total) {
  if (!total) return 0;
  return parseFloat(((parte / total) * 100).toFixed(1));
}

function estadoDaCaixa(validacoesDaCaixa) {
  if (validacoesDaCaixa.length === 0) return 'pendente';
  const ultima = validacoesDaCaixa[validacoesDaCaixa.length - 1];
  const teveReprovacao = validacoesDaCaixa.some((v) => v.resultado === 'reprovado');
  if (ultima.resultado === 'aprovado') return teveReprovacao ? 'corrigida' : 'aprovada';
  if (validacoesDaCaixa.some((v) => v.resultado === 'reprovado' && v.tipo_resolucao === 'descartada')) return 'descartada';
  return 'retida';
}

/**
 * @param {object} p
 * @param {object} p.lote          linha de lotes (status, quantidade_caixas...)
 * @param {Array}  p.etiquetas     [{ id, volume, codigo_qr }]
 * @param {Array}  p.validacoes    [{ id, etiqueta_id, resultado, tipo_resolucao, ... }]
 * @param {Array}  p.ocorrencias   [{ quantidade }]
 * @param {number|null} p.valorUnitario valor (R$) de cada caixa, se cadastrado
 */
function metricasLote({ lote, etiquetas, validacoes, ocorrencias, valorUnitario }) {
  const porEtiqueta = new Map(etiquetas.map((e) => [e.id, []]));
  [...validacoes]
    .sort((a, b) => a.id - b.id)
    .forEach((v) => { if (porEtiqueta.has(v.etiqueta_id)) porEtiqueta.get(v.etiqueta_id).push(v); });

  const caixas = etiquetas
    .map((e) => {
      const vs = porEtiqueta.get(e.id);
      return {
        etiqueta_id: e.id,
        volume: e.volume,
        codigo_qr: e.codigo_qr,
        estado: estadoDaCaixa(vs),
        validacoes: vs.length,
        reprovacoes: vs.filter((v) => v.resultado === 'reprovado').length,
      };
    })
    .sort((a, b) => (a.volume || 0) - (b.volume || 0));

  const conta = (estado) => caixas.filter((c) => c.estado === estado).length;
  const total = caixas.length || Number(lote.quantidade_caixas) || 0;
  const pendentes = conta('pendente');
  const aprovadas = conta('aprovada');
  const corrigidas = conta('corrigida');
  const retidas = conta('retida');
  const descartadas = conta('descartada');
  const validadas = total - pendentes;
  const aprovadasPrimeira = caixas.filter((c) => c.validacoes > 0 && c.reprovacoes === 0 && c.estado === 'aprovada').length;
  const comIncidente = caixas.filter((c) => c.reprovacoes > 0).length;
  const reprovacoes = caixas.reduce((s, c) => s + c.reprovacoes, 0);

  const boas = aprovadas + corrigidas;
  const ocorrenciasCaixas = Math.min(
    boas,
    (ocorrencias || []).reduce((s, o) => s + (Number(o.quantidade) || 0), 0)
  );
  const expedido = lote.status === 'expedido' || lote.status === 'entregue';
  const aproveitadas = boas - ocorrenciasCaixas;
  const perdidas = descartadas + ocorrenciasCaixas;

  const vu = valorUnitario !== null && valorUnitario !== undefined && valorUnitario !== '' ? Number(valorUnitario) : null;
  const emReais = (qtd) => (vu === null ? null : parseFloat((qtd * vu).toFixed(2)));

  return {
    caixas: total,
    validadas,
    pendentes,
    aprovadas,
    aprovadas_primeira: aprovadasPrimeira,
    corrigidas,
    retidas,
    descartadas,
    reprovacoes,
    caixas_com_incidente: comIncidente,
    ocorrencias_cliente: ocorrenciasCaixas,
    aproveitadas,
    perdidas,
    taxa_sucesso_primeira: taxa(aprovadasPrimeira, validadas),
    taxa_incidente_interno: taxa(comIncidente, validadas),
    taxa_escape: expedido ? taxa(ocorrenciasCaixas, boas) : 0,
    taxa_aproveitamento: taxa(aproveitadas, total),
    taxa_perda: taxa(perdidas, total),
    valor_total: emReais(total),
    valor_aproveitado: emReais(aproveitadas),
    valor_perdido: emReais(perdidas),
    pronto_para_expedir: lote.status === 'em_preparo' && total > 0 && pendentes === 0 && retidas === 0 && boas > 0,
    detalhe_caixas: caixas,
  };
}

/** Soma os lotes de um cliente e recalcula as taxas sobre os totais. */
function metricasCliente(lotesComMetricas) {
  const soma = (campo) => lotesComMetricas.reduce((s, l) => s + (Number(l.metricas[campo]) || 0), 0);
  const somaValor = (campo) => {
    const comValor = lotesComMetricas.filter((l) => l.metricas[campo] !== null);
    return comValor.length ? parseFloat(comValor.reduce((s, l) => s + l.metricas[campo], 0).toFixed(2)) : null;
  };
  const avaliados = lotesComMetricas.filter((l) => l.satisfacao_nota !== null && l.satisfacao_nota !== undefined);
  const caixas = soma('caixas');
  const validadas = soma('validadas');
  const boasExpedidas = lotesComMetricas
    .filter((l) => l.status === 'expedido' || l.status === 'entregue')
    .reduce((s, l) => s + l.metricas.aprovadas + l.metricas.corrigidas, 0);

  return {
    lotes: lotesComMetricas.length,
    lotes_em_preparo: lotesComMetricas.filter((l) => l.status === 'em_preparo').length,
    lotes_expedidos: lotesComMetricas.filter((l) => l.status === 'expedido').length,
    lotes_entregues: lotesComMetricas.filter((l) => l.status === 'entregue').length,
    caixas,
    validadas,
    aprovadas_primeira: soma('aprovadas_primeira'),
    corrigidas: soma('corrigidas'),
    retidas: soma('retidas'),
    descartadas: soma('descartadas'),
    caixas_com_incidente: soma('caixas_com_incidente'),
    ocorrencias_cliente: soma('ocorrencias_cliente'),
    aproveitadas: soma('aproveitadas'),
    perdidas: soma('perdidas'),
    taxa_sucesso_primeira: taxa(soma('aprovadas_primeira'), validadas),
    taxa_incidente_interno: taxa(soma('caixas_com_incidente'), validadas),
    taxa_escape: taxa(soma('ocorrencias_cliente'), boasExpedidas),
    taxa_aproveitamento: taxa(soma('aproveitadas'), caixas),
    taxa_perda: taxa(soma('perdidas'), caixas),
    valor_total: somaValor('valor_total'),
    valor_aproveitado: somaValor('valor_aproveitado'),
    valor_perdido: somaValor('valor_perdido'),
    satisfacao_media: avaliados.length
      ? parseFloat((avaliados.reduce((s, l) => s + Number(l.satisfacao_nota), 0) / avaliados.length).toFixed(1))
      : null,
    lotes_avaliados: avaliados.length,
  };
}

const ROTULO_OCORRENCIA = {
  etiqueta_errada: 'etiqueta errada',
  item_errado: 'item errado na caixa',
  peso_divergente: 'peso divergente',
  avaria: 'avaria',
  atraso: 'atraso',
  outro: 'outro problema',
};

/**
 * Linha do tempo do lote ("como foi o processo"), do mais antigo ao mais novo.
 * Cada evento: { quando, tipo, nivel: 'info'|'sucesso'|'alerta', texto, lote_codigo }
 */
function eventosLote({ lote, etiquetas, validacoes, ocorrencias }) {
  const volume = new Map(etiquetas.map((e) => [e.id, e.volume]));
  const caixa = (etiquetaId) => `Caixa ${volume.get(etiquetaId) || '?'}/${lote.quantidade_caixas}`;
  const ev = [];
  const add = (quando, tipo, nivel, texto) => { if (quando) ev.push({ quando, tipo, nivel, texto, lote_id: lote.id, lote_codigo: lote.codigo }); };

  add(lote.criado_em, 'lote_criado', 'info', `Lote ${lote.codigo} criado com ${lote.quantidade_caixas} caixa(s)${lote.safra ? ` da safra ${lote.safra}` : ''}`);
  validacoes.forEach((v) => {
    if (v.resultado === 'aprovado') {
      add(v.criado_em, 'validacao_aprovada', 'sucesso', `${caixa(v.etiqueta_id)} aprovada no posto`);
    } else {
      add(v.criado_em, 'validacao_reprovada', 'alerta', `${caixa(v.etiqueta_id)} reprovada e retida: ${v.motivo_divergencia || 'divergência'}`);
      if (v.resolvido && v.resolvido_em) {
        add(v.resolvido_em, 'reprovacao_tratada', v.tipo_resolucao === 'descartada' ? 'alerta' : 'info',
          `${caixa(v.etiqueta_id)} ${v.tipo_resolucao === 'descartada' ? 'descartada (perda)' : 'corrigida'}`);
      }
    }
  });
  add(lote.expedido_em, 'lote_expedido', 'info', `Lote ${lote.codigo} expedido`);
  add(lote.entregue_em, 'lote_entregue', 'sucesso', `Lote ${lote.codigo} entregue`);
  (ocorrencias || []).forEach((o) => add(o.criado_em, 'ocorrencia_cliente', 'alerta',
    `Cliente registrou ${o.quantidade} caixa(s) com ${ROTULO_OCORRENCIA[o.tipo] || o.tipo}${o.descricao ? `: ${o.descricao}` : ''}`));
  if (lote.avaliado_em && lote.satisfacao_nota) {
    add(lote.avaliado_em, 'avaliacao', Number(lote.satisfacao_nota) <= 2 ? 'alerta' : 'sucesso',
      `Cliente avaliou o lote com nota ${lote.satisfacao_nota}/5${lote.satisfacao_comentario ? `: "${lote.satisfacao_comentario}"` : ''}`);
  }
  return ev.sort((a, b) => new Date(a.quando) - new Date(b.quando));
}

module.exports = { metricasLote, metricasCliente, eventosLote, estadoDaCaixa, ROTULO_OCORRENCIA };
