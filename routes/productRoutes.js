'use strict';

const express = require('express');
const router  = express.Router();
const { novoCodigoQr, etiquetasParaImpressao } = require('../services/etiquetaService');

// "12,50" ou "12.5" -> 12.5; vazio -> null (valor por caixa é opcional)
function lerValor(v) {
  if (v === undefined || v === null || String(v).trim() === '') return null;
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

module.exports = function (dbQuery, dbClient, io, authMiddleware) {

  // ── Produtos ────────────────────────────────────────────────

  router.get('/produtos', authMiddleware, async (req, res) => {
    try {
      const r = await dbQuery('SELECT * FROM produtos ORDER BY nome');
      return res.json(r.rows);
    } catch (err) {
      return res.status(500).json({ error: 'Falha ao buscar produtos' });
    }
  });

  router.post('/produtos', authMiddleware, async (req, res) => {
    try {
      const { sku, nome, categoria, peso_esperado_kg, tolerancia_kg } = req.body;
      if (!sku || !nome || !peso_esperado_kg) {
        return res.status(400).json({ error: 'sku, nome e peso_esperado_kg são obrigatórios' });
      }
      const tolerancia = tolerancia_kg !== undefined ? tolerancia_kg : 0.05;
      const valorUnitario = lerValor(req.body.valor_unitario);

      if (dbClient === 'mysql') {
        const ins = await dbQuery(
          'INSERT INTO produtos (sku, nome, categoria, peso_esperado_kg, tolerancia_kg, valor_unitario) VALUES ($1,$2,$3,$4,$5,$6)',
          [sku, nome, categoria || null, peso_esperado_kg, tolerancia, valorUnitario]
        );
        const row = await dbQuery('SELECT * FROM produtos WHERE id = $1', [ins.raw.insertId]);
        return res.json(row.rows[0]);
      }
      const r = await dbQuery(
        'INSERT INTO produtos (sku, nome, categoria, peso_esperado_kg, tolerancia_kg, valor_unitario) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
        [sku, nome, categoria || null, peso_esperado_kg, tolerancia, valorUnitario]
      );
      return res.json(r.rows[0]);
    } catch (err) {
      console.error('[Produtos] Erro ao criar:', err.message);
      return res.status(500).json({ error: 'Falha ao criar produto (verifique se o SKU já existe)' });
    }
  });

  router.put('/produtos/:id', authMiddleware, async (req, res) => {
    const id = parseInt(req.params.id, 10);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID inválido' });
    try {
      const { sku, nome, categoria, peso_esperado_kg, tolerancia_kg, ativo } = req.body;
      await dbQuery(
        'UPDATE produtos SET sku=$1, nome=$2, categoria=$3, peso_esperado_kg=$4, tolerancia_kg=$5, ativo=$6, valor_unitario=$7 WHERE id=$8',
        [sku, nome, categoria || null, peso_esperado_kg, tolerancia_kg, ativo === false ? 0 : 1, lerValor(req.body.valor_unitario), id]
      );
      const r = await dbQuery('SELECT * FROM produtos WHERE id=$1', [id]);
      if (!r.rows[0]) return res.status(404).json({ error: 'Produto não encontrado' });
      return res.json(r.rows[0]);
    } catch (err) {
      return res.status(500).json({ error: 'Falha ao atualizar produto' });
    }
  });

  router.delete('/produtos/:id', authMiddleware, async (req, res) => {
    const id = parseInt(req.params.id, 10);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID inválido' });
    try {
      const emLote = await dbQuery('SELECT id FROM lotes WHERE produto_id = $1 LIMIT 1', [id]);
      if (emLote.rows[0]) {
        return res.status(409).json({ error: 'Este produto já foi enviado em lotes para clientes. Desative-o em vez de remover.' });
      }
      await dbQuery('DELETE FROM produtos WHERE id=$1', [id]);
      return res.json({ ok: true });
    } catch (err) {
      return res.status(500).json({ error: 'Falha ao remover produto' });
    }
  });

  // ── Etiquetas (QR Code) ─────────────────────────────────────

  router.get('/etiquetas', authMiddleware, async (req, res) => {
    try {
      const r = await dbQuery(
        `SELECT e.*, p.nome AS produto_nome, p.sku AS produto_sku,
                p.peso_esperado_kg AS produto_peso_esperado_kg, p.tolerancia_kg AS produto_tolerancia_kg,
                l.codigo AS lote_codigo, l.quantidade_caixas AS volumes_total, c.nome AS cliente_nome
         FROM etiquetas e
         LEFT JOIN produtos p ON e.produto_id = p.id
         LEFT JOIN lotes l ON e.lote_id = l.id
         LEFT JOIN clientes c ON l.cliente_id = c.id
         ORDER BY e.criado_em DESC, e.id DESC
         LIMIT 500`
      );
      return res.json(r.rows);
    } catch (err) {
      return res.status(500).json({ error: 'Falha ao buscar etiquetas' });
    }
  });

  // POST /api/etiquetas — etiqueta avulsa, sem cliente/lote: { produto_id, pedido_referencia }
  // (para enviar a um cliente, gere um lote em POST /api/lotes)
  router.post('/etiquetas', authMiddleware, async (req, res) => {
    try {
      const { produto_id, pedido_referencia } = req.body;
      if (!produto_id) return res.status(400).json({ error: 'produto_id é obrigatório' });

      const prod = await dbQuery('SELECT sku FROM produtos WHERE id = $1', [produto_id]);
      if (!prod.rows[0]) return res.status(400).json({ error: 'Produto não encontrado' });

      const ins = await dbQuery(
        'INSERT INTO etiquetas (produto_id, codigo_qr, pedido_referencia) VALUES ($1,$2,$3)',
        [produto_id, novoCodigoQr(prod.rows[0].sku), pedido_referencia || null]
      );
      const [etiqueta] = await etiquetasParaImpressao(dbQuery, [ins.raw.insertId]);
      return res.json(etiqueta);
    } catch (err) {
      console.error('[Etiquetas] Erro ao criar:', err.message);
      return res.status(500).json({ error: 'Falha ao gerar etiqueta' });
    }
  });

  // GET /api/etiquetas/:id/qrcode — reimprime uma etiqueta existente
  router.get('/etiquetas/:id/qrcode', authMiddleware, async (req, res) => {
    const id = parseInt(req.params.id, 10);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID inválido' });
    try {
      const [etiqueta] = await etiquetasParaImpressao(dbQuery, [id]);
      if (!etiqueta) return res.status(404).json({ error: 'Etiqueta não encontrada' });
      return res.json(etiqueta);
    } catch (err) {
      return res.status(500).json({ error: 'Falha ao gerar imagem do QR' });
    }
  });

  router.delete('/etiquetas/:id', authMiddleware, async (req, res) => {
    const id = parseInt(req.params.id, 10);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'ID inválido' });
    try {
      await dbQuery('DELETE FROM etiquetas WHERE id=$1', [id]);
      return res.json({ ok: true });
    } catch (err) {
      return res.status(500).json({ error: 'Falha ao remover etiqueta' });
    }
  });

  return router;
};
