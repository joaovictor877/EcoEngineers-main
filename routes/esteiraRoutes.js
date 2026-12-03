'use strict';

const express = require('express');
const router  = express.Router();
const fs      = require('fs');
const path    = require('path');
const { criarEsteira } = require('../services/esteiraService');
const { executarValidacao } = require('../services/validationEngine');
const { capturarFrameCamera } = require('../services/aiService');
const { emitirAlerta } = require('../services/processAlerts');
const { getUploadsDir } = require('../services/uploadDir');

// Câmera em modo "ponte local" (push): espera uma foto tirada DEPOIS que a
// caixa parou, por até este tempo (a ponte manda uma foto a cada ~2 s).
const ESPERA_FOTO_MS = Number(process.env.ESTEIRA_ESPERA_FOTO_MS || 8000);

const SELECT_CAIXA = `
  SELECT v.id, v.severidade, v.resultado, v.motivo_divergencia, v.peso_medido, v.qrcode_lido,
         v.imagem_url, v.criado_em, p.nome AS produto_nome, p.sku AS produto_sku,
         p.peso_esperado_kg, p.tolerancia_kg, c.nome AS cliente_nome, l.codigo AS lote_codigo,
         e.volume, l.quantidade_caixas AS volumes_total
  FROM validacoes v
  LEFT JOIN produtos p ON v.produto_esperado_id = p.id
  LEFT JOIN etiquetas e ON v.etiqueta_id = e.id
  LEFT JOIN lotes l ON e.lote_id = l.id
  LEFT JOIN clientes c ON l.cliente_id = c.id`;

module.exports = function (dbQuery, dbClient, io, authMiddleware) {

  // Posto da esteira: ESTEIRA_POSTO_ID ou o primeiro posto cadastrado.
  let postoCache = { valor: null, em: 0 };
  async function resolverPostoId() {
    if (process.env.ESTEIRA_POSTO_ID) return parseInt(process.env.ESTEIRA_POSTO_ID, 10);
    if (Date.now() - postoCache.em < 60000) return postoCache.valor;
    try {
      const r = await dbQuery('SELECT id FROM postos_validacao ORDER BY id LIMIT 1');
      postoCache = { valor: r.rows[0] ? r.rows[0].id : null, em: Date.now() };
    } catch (_) { /* tabela ausente: sem posto */ }
    return postoCache.valor;
  }

  async function cameraDoPosto() {
    const postoId = await resolverPostoId();
    if (!postoId) return null;
    const r = await dbQuery(
      `SELECT pv.id AS posto_id, pv.nome AS posto_nome, c.id AS camera_id, c.nome AS camera_nome,
              c.url_stream, c.modo_conexao
       FROM postos_validacao pv LEFT JOIN cameras c ON c.id = COALESCE(pv.camera_id, (SELECT MIN(id) FROM cameras))
       WHERE pv.id = $1`,
      [postoId]
    );
    return r.rows[0] || null;
  }

  // Foto da caixa parada na balança, tirada depois de `desdeMs`.
  async function capturarFoto(desdeMs) {
    const cam = await cameraDoPosto();
    if (!cam || !cam.camera_id) return null;
    if (cam.modo_conexao === 'push') {
      const uploadsDir = getUploadsDir();
      const live = path.join(uploadsDir, `camera_live_${cam.camera_id}.jpg`);
      const limite = Date.now() + ESPERA_FOTO_MS;
      while (Date.now() < limite) {
        if (fs.existsSync(live) && fs.statSync(live).mtimeMs > desdeMs) {
          const filename = `val_${Date.now()}_${Math.round(Math.random() * 1e6)}.jpg`;
          const filepath = path.join(uploadsDir, filename);
          fs.copyFileSync(live, filepath);
          return { fieldname: 'imagem', originalname: filename, filename, path: filepath, mimetype: 'image/jpeg', size: fs.statSync(filepath).size };
        }
        await new Promise((r) => setTimeout(r, 250));
      }
      return null;
    }
    try {
      return await capturarFrameCamera(cam.url_stream);
    } catch (e) {
      console.warn('[Esteira] Câmera não respondeu:', e.message);
      return null;
    }
  }

  const esteira = criarEsteira({
    dbQuery,
    io,
    executarValidacao: (input) => executarValidacao({ dbQuery, dbClient, io }, input),
    capturarFoto,
    emitirAlerta: (alerta) => emitirAlerta(io, alerta),
    resolverPostoId,
    config: {
      pausaVerdeMs: Number(process.env.ESTEIRA_PAUSA_VERDE_MS || 1500),
      esperaPesoMs: Number(process.env.ESTEIRA_ESPERA_PESO_MS || 8000),
    },
  });

  // Estado completo para a tela "Esteira" (site e app).
  async function statusCompleto() {
    const s = await esteira.status();
    const [cam, turno, ultima, ultimas] = await Promise.all([
      cameraDoPosto().catch(() => null),
      s.turno_id
        ? dbQuery(
          `SELECT t.id, t.iniciado_em, COUNT(v.id) AS caixas,
                  COALESCE(SUM(v.severidade = 'verde'), 0) AS verdes,
                  COALESCE(SUM(v.severidade = 'laranja'), 0) AS laranjas,
                  COALESCE(SUM(v.severidade = 'vermelho'), 0) AS vermelhos,
                  AVG(v.duracao_ms) AS duracao_media_ms
           FROM esteira_turnos t LEFT JOIN validacoes v ON v.turno_id = t.id
           WHERE t.id = $1 GROUP BY t.id, t.iniciado_em`,
          [s.turno_id]
        ).then((r) => r.rows[0] || null)
        : Promise.resolve(null),
      s.ultima_validacao_id
        ? dbQuery(`${SELECT_CAIXA} WHERE v.id = $1`, [s.ultima_validacao_id]).then((r) => r.rows[0] || null)
        : Promise.resolve(null),
      s.turno_id
        ? dbQuery(`${SELECT_CAIXA} WHERE v.turno_id = $1 ORDER BY v.id DESC LIMIT 15`, [s.turno_id]).then((r) => r.rows)
        : Promise.resolve([]),
    ]);
    return {
      ...s,
      posto: cam ? { id: cam.posto_id, nome: cam.posto_nome, camera_id: cam.camera_id || null, camera_nome: cam.camera_nome || null } : null,
      turno: turno ? {
        id: turno.id, iniciado_em: turno.iniciado_em, caixas: Number(turno.caixas) || 0,
        verdes: Number(turno.verdes) || 0, laranjas: Number(turno.laranjas) || 0, vermelhos: Number(turno.vermelhos) || 0,
        duracao_media_ms: turno.duracao_media_ms == null ? null : Math.round(Number(turno.duracao_media_ms)),
      } : null,
      ultima,
      ultimas,
    };
  }

  // ── Dispositivos (ESP32) — autenticados pela chave do hardware ──

  const hardwareApiKey = process.env.HARDWARE_API_KEY;
  function hwKey(req, res, next) {
    if (!hardwareApiKey || req.headers['x-api-key'] !== hardwareApiKey) {
      return res.status(401).json({ error: 'x-api-key inválida ou ausente' });
    }
    next();
  }
  const flag = (v) => v === '1' || v === 'true';

  // GET /api/esteira/dispositivo/motor?rodando=0|1&sensor=0|1&caixa=0|1&seq=<última ordem aplicada>
  router.get('/dispositivo/motor', hwKey, async (req, res) => {
    try {
      res.json(await esteira.consultaMotor({
        rodando: flag(req.query.rodando), sensor: flag(req.query.sensor), caixa: flag(req.query.caixa),
        seq: req.query.seq !== undefined && req.query.seq !== '' ? Number(req.query.seq) : null,
      }));
    } catch (err) {
      console.error('[Esteira] Erro na consulta do motor:', err.message);
      // Em dúvida, o motor fica parado.
      res.status(500).json({ cmd: 'parar', seq: -1, error: 'Falha no servidor' });
    }
  });

  // GET /api/esteira/dispositivo/balanca?peso=1.234&estavel=0|1
  router.get('/dispositivo/balanca', hwKey, async (req, res) => {
    try {
      res.json(await esteira.consultaBalanca({ peso: req.query.peso, estavel: flag(req.query.estavel) }));
    } catch (err) {
      console.error('[Esteira] Erro na consulta da balança:', err.message);
      res.status(500).json({ led: 'vermelho', error: 'Falha no servidor' });
    }
  });

  // ── Operador (site e app) ──────────────────────────────────

  router.get('/', authMiddleware, async (req, res) => {
    try {
      res.json(await statusCompleto());
    } catch (err) {
      console.error('[Esteira] Erro ao montar o status:', err.message);
      res.status(500).json({ error: 'Falha ao consultar a esteira' });
    }
  });

  const acoes = {
    ligar: (req) => esteira.ligar(req.user.id),
    desligar: (req) => esteira.desligar(req.user.id),
    pausar: () => esteira.pausar(),
    retomar: () => esteira.retomar(),
    'zerar-balanca': () => esteira.zerarBalanca(),
  };
  // POST /api/esteira/simulacao { ativa?, divergir?, ignorarImagem? }
  router.post("/simulacao", authMiddleware, async (req, res) => {
    try {
      const b = req.body || {};
      const pegar = (v) => (typeof v === "boolean" ? v : undefined);
      esteira.setSimulacao({ ativa: pegar(b.ativa), divergir: pegar(b.divergir), ignorarImagem: pegar(b.ignorarImagem) });
      res.json(await statusCompleto());
    } catch (err) {
      console.error("[Esteira] Erro na simulação:", err.message);
      res.status(500).json({ error: "Falha ao mudar a simulação" });
    }
  });

  Object.entries(acoes).forEach(([nome, fn]) => {
    router.post(`/${nome}`, authMiddleware, async (req, res) => {
      try {
        await fn(req);
        res.json(await statusCompleto());
      } catch (err) {
        if (err.status) return res.status(err.status).json({ error: err.message });
        console.error(`[Esteira] Erro em ${nome}:`, err.message);
        res.status(500).json({ error: 'Falha ao comandar a esteira' });
      }
    });
  });

  // GET /api/esteira/turnos — histórico dos turnos com a contagem por cor
  router.get('/turnos', authMiddleware, async (req, res) => {
    try {
      const r = await dbQuery(
        `SELECT t.id, t.iniciado_em, t.encerrado_em, COUNT(v.id) AS caixas,
                COALESCE(SUM(v.severidade = 'verde'), 0) AS verdes,
                COALESCE(SUM(v.severidade = 'laranja'), 0) AS laranjas,
                COALESCE(SUM(v.severidade = 'vermelho'), 0) AS vermelhos,
                AVG(v.duracao_ms) AS duracao_media_ms
         FROM esteira_turnos t LEFT JOIN validacoes v ON v.turno_id = t.id
         GROUP BY t.id, t.iniciado_em, t.encerrado_em
         ORDER BY t.id DESC LIMIT 30`
      );
      res.json(r.rows.map((t) => ({
        ...t, caixas: Number(t.caixas) || 0, verdes: Number(t.verdes) || 0,
        laranjas: Number(t.laranjas) || 0, vermelhos: Number(t.vermelhos) || 0,
        duracao_media_ms: t.duracao_media_ms == null ? null : Math.round(Number(t.duracao_media_ms)),
      })));
    } catch (err) {
      res.status(500).json({ error: 'Falha ao buscar os turnos' });
    }
  });

  return router;
};
