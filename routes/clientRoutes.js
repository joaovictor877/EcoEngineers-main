'use strict';

const express = require('express');
const router  = express.Router();
const { carregarLotes } = require('../services/clientData');
const { metricasCliente, ROTULO_OCORRENCIA } = require('../services/clientMetrics');
const { emitirAlerta, rotuloLote } = require('../services/processAlerts');
const { novoCodigoQr, limparCampo, etiquetasParaImpressao } = require('../services/etiquetaService');

const TIPOS_OCORRENCIA = Object.keys(ROTULO_OCORRENCIA);
const MAX_CAIXAS_POR_LOTE = 500;

function idValido(v) {
  const id = parseInt(v, 10);
  return Number.isInteger(id) && id > 0 ? id : null;
}

// Lote sem a lista de caixas nem a linha do tempo (para listagens)
function resumoDoLote(l) {
  const { detalhe_caixas, ...metricas } = l.metricas;
  const { eventos, ocorrencias, ...lote } = l;
  return { ...lote, metricas };
}

function novoCodigoLote() {
  const d = new Date();
  const data = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  return `L${data}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

module.exports = function (dbQuery, dbClient, io, authMiddleware) {

  const avisarAtualizacao = (lote) => io.emit('lote_atualizado', { lote_id: lote.id, cliente_id: lote.cliente_id });

  async function carregarLote(id) {
    const [lote] = await carregarLotes(dbQuery, { loteIds: [id] });
    return lote || null;
  }

  // ── Clientes ────────────────────────────────────────────────

  // GET /api/clientes — clientes com o resumo de indicadores de cada um
  router.get('/clientes', authMiddleware, async (req, res) => {
    try {
      const [clientesR, lotes] = await Promise.all([
        dbQuery('SELECT * FROM clientes ORDER BY nome'),
        carregarLotes(dbQuery),
      ]);
      const porCliente = new Map();
      lotes.forEach((l) => {
        if (!porCliente.has(l.cliente_id)) porCliente.set(l.cliente_id, []);
        porCliente.get(l.cliente_id).push(l);
      });
      return res.json(clientesR.rows.map((c) => ({
        ...c,
        resumo: metricasCliente(porCliente.get(c.id) || []),
        ultimo_lote_em: (porCliente.get(c.id) || [])[0]?.criado_em || null,
      })));
    } catch (err) {
      console.error('[Clientes] Erro ao listar:', err.message);
      return res.status(500).json({ error: 'Falha ao buscar clientes' });
    }
  });

  router.post('/clientes', authMiddleware, async (req, res) => {
    const nome = limparCampo(req.body.nome).slice(0, 120);
    if (!nome) return res.status(400).json({ error: 'Nome do cliente é obrigatório' });
    try {
      const dup = await dbQuery('SELECT id FROM clientes WHERE nome = $1', [nome]);
      if (dup.rows[0]) return res.status(409).json({ error: `Já existe o cliente "${nome}"` });
      const ins = await dbQuery('INSERT INTO clientes (nome, contato) VALUES ($1, $2)', [nome, limparCampo(req.body.contato).slice(0, 160) || null]);
      const r = await dbQuery('SELECT * FROM clientes WHERE id = $1', [ins.raw.insertId]);
      return res.json(r.rows[0]);
    } catch (err) {
      console.error('[Clientes] Erro ao criar:', err.message);
      return res.status(500).json({ error: 'Falha ao criar cliente' });
    }
  });

  router.put('/clientes/:id', authMiddleware, async (req, res) => {
    const id = idValido(req.params.id);
    const nome = limparCampo(req.body.nome).slice(0, 120);
    if (!id) return res.status(400).json({ error: 'ID inválido' });
    if (!nome) return res.status(400).json({ error: 'Nome do cliente é obrigatório' });
    try {
      const dup = await dbQuery('SELECT id FROM clientes WHERE nome = $1 AND id <> $2', [nome, id]);
      if (dup.rows[0]) return res.status(409).json({ error: `Já existe o cliente "${nome}"` });
      await dbQuery('UPDATE clientes SET nome = $1, contato = $2 WHERE id = $3', [nome, limparCampo(req.body.contato).slice(0, 160) || null, id]);
      const r = await dbQuery('SELECT * FROM clientes WHERE id = $1', [id]);
      if (!r.rows[0]) return res.status(404).json({ error: 'Cliente não encontrado' });
      return res.json(r.rows[0]);
    } catch (err) {
      return res.status(500).json({ error: 'Falha ao atualizar cliente' });
    }
  });

  router.delete('/clientes/:id', authMiddleware, async (req, res) => {
    const id = idValido(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID inválido' });
    try {
      const temLote = await dbQuery('SELECT id FROM lotes WHERE cliente_id = $1 LIMIT 1', [id]);
      if (temLote.rows[0]) return res.status(409).json({ error: 'Este cliente já tem lotes enviados e não pode ser removido.' });
      await dbQuery('DELETE FROM clientes WHERE id = $1', [id]);
      return res.json({ ok: true });
    } catch (err) {
      return res.status(500).json({ error: 'Falha ao remover cliente' });
    }
  });

  // GET /api/clientes/:id/painel — tudo da tela do cliente: indicadores,
  // lotes (com indicadores de cada um) e as últimas atualizações do processo.
  router.get('/clientes/:id/painel', authMiddleware, async (req, res) => {
    const id = idValido(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID inválido' });
    try {
      const c = await dbQuery('SELECT * FROM clientes WHERE id = $1', [id]);
      if (!c.rows[0]) return res.status(404).json({ error: 'Cliente não encontrado' });
      const lotes = await carregarLotes(dbQuery, { clienteId: id });
      const atualizacoes = lotes
        .flatMap((l) => l.eventos)
        .sort((a, b) => new Date(b.quando) - new Date(a.quando))
        .slice(0, 50);
      return res.json({
        cliente: c.rows[0],
        resumo: metricasCliente(lotes),
        lotes: lotes.map(resumoDoLote),
        atualizacoes,
      });
    } catch (err) {
      console.error('[Clientes] Erro no painel:', err.message);
      return res.status(500).json({ error: 'Falha ao montar o painel do cliente' });
    }
  });

  // ── Lotes ───────────────────────────────────────────────────

  // POST /api/lotes — cria o lote e já gera uma etiqueta por caixa.
  // Body: { cliente_id, produto_id, quantidade_caixas, safra, data_producao,
  //         pedido_referencia, local_entrega }
  // Resposta: { lote, etiquetas } — etiquetas já com a imagem do QR para imprimir.
  router.post('/lotes', authMiddleware, async (req, res) => {
    const clienteId = idValido(req.body.cliente_id);
    const produtoId = idValido(req.body.produto_id);
    const quantidade = parseInt(req.body.quantidade_caixas, 10);
    if (!clienteId || !produtoId) return res.status(400).json({ error: 'Escolha o cliente e o produto' });
    if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > MAX_CAIXAS_POR_LOTE) {
      return res.status(400).json({ error: `Quantidade de caixas deve ser de 1 a ${MAX_CAIXAS_POR_LOTE}` });
    }
    const dataProducao = /^\d{4}-\d{2}-\d{2}$/.test(String(req.body.data_producao || '')) ? req.body.data_producao : null;
    try {
      const [cliente, produto] = await Promise.all([
        dbQuery('SELECT id, nome FROM clientes WHERE id = $1', [clienteId]),
        dbQuery('SELECT id, sku FROM produtos WHERE id = $1', [produtoId]),
      ]);
      if (!cliente.rows[0]) return res.status(400).json({ error: 'Cliente não encontrado' });
      if (!produto.rows[0]) return res.status(400).json({ error: 'Produto não encontrado' });

      const pedido = limparCampo(req.body.pedido_referencia).slice(0, 120) || null;
      const ins = await dbQuery(
        `INSERT INTO lotes (codigo, cliente_id, produto_id, safra, data_producao, quantidade_caixas,
                            pedido_referencia, local_entrega, criado_por)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [novoCodigoLote(), clienteId, produtoId, limparCampo(req.body.safra).slice(0, 60) || null, dataProducao,
          quantidade, pedido, limparCampo(req.body.local_entrega).slice(0, 160) || null, req.user.id]
      );
      const loteId = ins.raw.insertId;

      const etiquetaIds = [];
      for (let volume = 1; volume <= quantidade; volume++) {
        const e = await dbQuery(
          'INSERT INTO etiquetas (produto_id, codigo_qr, pedido_referencia, lote_id, volume) VALUES ($1,$2,$3,$4,$5)',
          [produtoId, novoCodigoQr(produto.rows[0].sku), pedido, loteId, volume]
        );
        etiquetaIds.push(e.raw.insertId);
      }

      const lote = await carregarLote(loteId);
      emitirAlerta(io, {
        nivel: 'info',
        tipo: 'lote_criado',
        cliente_id: clienteId,
        lote_id: loteId,
        titulo: `Novo lote para ${cliente.rows[0].nome}`,
        mensagem: `${rotuloLote(lote)} com ${quantidade} caixa(s) entrou em preparo.`,
      });
      avisarAtualizacao(lote);
      return res.json({ lote: resumoDoLote(lote), etiquetas: await etiquetasParaImpressao(dbQuery, etiquetaIds) });
    } catch (err) {
      console.error('[Lotes] Erro ao criar:', err.message);
      return res.status(500).json({ error: 'Falha ao criar o lote' });
    }
  });

  // GET /api/lotes/:id — indicadores, caixa por caixa, linha do tempo e ocorrências
  router.get('/lotes/:id', authMiddleware, async (req, res) => {
    const id = idValido(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID inválido' });
    try {
      const lote = await carregarLote(id);
      if (!lote) return res.status(404).json({ error: 'Lote não encontrado' });
      return res.json(lote);
    } catch (err) {
      console.error('[Lotes] Erro ao buscar:', err.message);
      return res.status(500).json({ error: 'Falha ao buscar o lote' });
    }
  });

  // GET /api/lotes/:id/etiquetas — reimprime todas as etiquetas do lote
  router.get('/lotes/:id/etiquetas', authMiddleware, async (req, res) => {
    const id = idValido(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID inválido' });
    try {
      const r = await dbQuery('SELECT id FROM etiquetas WHERE lote_id = $1 ORDER BY volume', [id]);
      return res.json(await etiquetasParaImpressao(dbQuery, r.rows.map((e) => e.id)));
    } catch (err) {
      return res.status(500).json({ error: 'Falha ao gerar as etiquetas do lote' });
    }
  });

  // PUT /api/lotes/:id/expedir — só sai da fábrica com todas as caixas
  // aprovadas no posto (descartadas ficam de fora; retidas bloqueiam).
  router.put('/lotes/:id/expedir', authMiddleware, async (req, res) => {
    const id = idValido(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID inválido' });
    try {
      const lote = await carregarLote(id);
      if (!lote) return res.status(404).json({ error: 'Lote não encontrado' });
      if (lote.status !== 'em_preparo') return res.status(409).json({ error: 'Este lote já foi expedido' });
      const m = lote.metricas;
      if (m.pendentes > 0) return res.status(409).json({ error: `${m.pendentes} caixa(s) ainda não passaram no posto de validação` });
      if (m.retidas > 0) return res.status(409).json({ error: `${m.retidas} caixa(s) estão retidas: corrija e revalide, ou descarte` });
      if (m.aprovadas + m.corrigidas === 0) return res.status(409).json({ error: 'Nenhuma caixa aprovada para expedir' });

      await dbQuery("UPDATE lotes SET status = 'expedido', expedido_em = NOW() WHERE id = $1", [id]);
      const atualizado = await carregarLote(id);
      emitirAlerta(io, {
        nivel: 'info',
        tipo: 'lote_expedido',
        cliente_id: lote.cliente_id,
        lote_id: id,
        titulo: `${rotuloLote(lote)} expedido`,
        mensagem: `${m.aprovadas + m.corrigidas} caixa(s) a caminho de ${lote.cliente_nome}${m.descartadas ? ` (${m.descartadas} descartada(s))` : ''}.`,
      });
      avisarAtualizacao(atualizado);
      return res.json(atualizado);
    } catch (err) {
      console.error('[Lotes] Erro ao expedir:', err.message);
      return res.status(500).json({ error: 'Falha ao expedir o lote' });
    }
  });

  // PUT /api/lotes/:id/entregar — confirma a entrega no cliente
  router.put('/lotes/:id/entregar', authMiddleware, async (req, res) => {
    const id = idValido(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID inválido' });
    try {
      const lote = await carregarLote(id);
      if (!lote) return res.status(404).json({ error: 'Lote não encontrado' });
      if (lote.status !== 'expedido') return res.status(409).json({ error: 'Só lotes expedidos podem ser marcados como entregues' });

      await dbQuery("UPDATE lotes SET status = 'entregue', entregue_em = NOW() WHERE id = $1", [id]);
      // As validações aprovadas das caixas do lote também passam a "entregue" no rastreamento.
      await dbQuery(
        `UPDATE validacoes SET status_entrega = 'entregue', entregue_em = NOW(), entregue_por = $1
         WHERE resultado = 'aprovado' AND status_entrega = 'expedido'
           AND etiqueta_id IN (SELECT id FROM etiquetas WHERE lote_id = $2)`,
        [req.user.id, id]
      );
      const atualizado = await carregarLote(id);
      emitirAlerta(io, {
        nivel: 'info',
        tipo: 'lote_entregue',
        cliente_id: lote.cliente_id,
        lote_id: id,
        titulo: `${rotuloLote(lote)} entregue`,
        mensagem: `Registre a avaliação de ${lote.cliente_nome} para este lote.`,
      });
      avisarAtualizacao(atualizado);
      return res.json(atualizado);
    } catch (err) {
      console.error('[Lotes] Erro ao entregar:', err.message);
      return res.status(500).json({ error: 'Falha ao marcar o lote como entregue' });
    }
  });

  // POST /api/lotes/:id/ocorrencias — problema encontrado pelo cliente
  // Body: { tipo, quantidade, descricao }
  router.post('/lotes/:id/ocorrencias', authMiddleware, async (req, res) => {
    const id = idValido(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID inválido' });
    const tipo = TIPOS_OCORRENCIA.includes(req.body.tipo) ? req.body.tipo : null;
    const quantidade = parseInt(req.body.quantidade, 10) || 1;
    if (!tipo) return res.status(400).json({ error: 'Tipo de ocorrência inválido' });
    try {
      const lote = await carregarLote(id);
      if (!lote) return res.status(404).json({ error: 'Lote não encontrado' });
      if (lote.status === 'em_preparo') return res.status(409).json({ error: 'O lote ainda não foi expedido' });
      if (quantidade < 1 || quantidade > lote.metricas.caixas) {
        return res.status(400).json({ error: `Quantidade deve ser de 1 a ${lote.metricas.caixas}` });
      }
      const descricao = String(req.body.descricao || '').trim().slice(0, 1000) || null;
      await dbQuery(
        'INSERT INTO ocorrencias_cliente (lote_id, tipo, quantidade, descricao, registrado_por) VALUES ($1,$2,$3,$4,$5)',
        [id, tipo, quantidade, descricao, req.user.id]
      );
      const atualizado = await carregarLote(id);
      emitirAlerta(io, {
        nivel: 'alerta',
        tipo: 'ocorrencia_cliente',
        cliente_id: lote.cliente_id,
        lote_id: id,
        titulo: `${lote.cliente_nome} reportou problema no lote ${lote.codigo}`,
        mensagem: `${quantidade} caixa(s) com ${ROTULO_OCORRENCIA[tipo]}${descricao ? `: ${descricao}` : ''}. Taxa de escape do lote: ${atualizado.metricas.taxa_escape}%.`,
      });
      avisarAtualizacao(atualizado);
      return res.json(atualizado);
    } catch (err) {
      console.error('[Lotes] Erro ao registrar ocorrência:', err.message);
      return res.status(500).json({ error: 'Falha ao registrar a ocorrência' });
    }
  });

  router.delete('/ocorrencias/:id', authMiddleware, async (req, res) => {
    const id = idValido(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID inválido' });
    try {
      const r = await dbQuery('SELECT lote_id FROM ocorrencias_cliente WHERE id = $1', [id]);
      if (!r.rows[0]) return res.status(404).json({ error: 'Ocorrência não encontrada' });
      await dbQuery('DELETE FROM ocorrencias_cliente WHERE id = $1', [id]);
      const lote = await carregarLote(r.rows[0].lote_id);
      if (lote) avisarAtualizacao(lote);
      return res.json(lote);
    } catch (err) {
      return res.status(500).json({ error: 'Falha ao remover a ocorrência' });
    }
  });

  // PUT /api/lotes/:id/avaliacao — satisfação do cliente com o lote
  // Body: { nota: 1..5, comentario }
  router.put('/lotes/:id/avaliacao', authMiddleware, async (req, res) => {
    const id = idValido(req.params.id);
    const nota = parseInt(req.body.nota, 10);
    if (!id) return res.status(400).json({ error: 'ID inválido' });
    if (!(nota >= 1 && nota <= 5)) return res.status(400).json({ error: 'A nota deve ser de 1 a 5' });
    try {
      const lote = await carregarLote(id);
      if (!lote) return res.status(404).json({ error: 'Lote não encontrado' });
      if (lote.status === 'em_preparo') return res.status(409).json({ error: 'Avalie o lote depois que ele for expedido' });
      const comentario = String(req.body.comentario || '').trim().slice(0, 1000) || null;
      await dbQuery(
        'UPDATE lotes SET satisfacao_nota = $1, satisfacao_comentario = $2, avaliado_em = NOW() WHERE id = $3',
        [nota, comentario, id]
      );
      const atualizado = await carregarLote(id);
      emitirAlerta(io, {
        nivel: nota <= 2 ? 'alerta' : 'info',
        tipo: 'avaliacao',
        cliente_id: lote.cliente_id,
        lote_id: id,
        titulo: `${lote.cliente_nome} avaliou o lote ${lote.codigo} com ${nota}/5`,
        mensagem: comentario || (nota <= 2 ? 'Cliente insatisfeito: vale entrar em contato.' : 'Avaliação registrada.'),
      });
      avisarAtualizacao(atualizado);
      return res.json(atualizado);
    } catch (err) {
      console.error('[Lotes] Erro ao avaliar:', err.message);
      return res.status(500).json({ error: 'Falha ao registrar a avaliação' });
    }
  });

  // DELETE /api/lotes/:id — só lote em preparo e sem nenhuma caixa validada
  // (para desfazer um lote criado por engano).
  router.delete('/lotes/:id', authMiddleware, async (req, res) => {
    const id = idValido(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID inválido' });
    try {
      const lote = await carregarLote(id);
      if (!lote) return res.status(404).json({ error: 'Lote não encontrado' });
      if (lote.status !== 'em_preparo' || lote.metricas.validadas > 0) {
        return res.status(409).json({ error: 'Só dá para remover um lote em preparo e sem caixas validadas' });
      }
      await dbQuery('DELETE FROM etiquetas WHERE lote_id = $1', [id]);
      await dbQuery('DELETE FROM lotes WHERE id = $1', [id]);
      io.emit('lote_atualizado', { lote_id: id, cliente_id: lote.cliente_id, removido: true });
      return res.json({ ok: true });
    } catch (err) {
      return res.status(500).json({ error: 'Falha ao remover o lote' });
    }
  });

  return router;
};
