'use strict';

// Números do painel SmartIA (Dashboard, Análise do Processo e Relatórios),
// calculados a partir das validações reais.
//
// GET /api/painel/resumo?de=AAAA-MM-DD&ate=AAAA-MM-DD&cliente_id=&resultado=aprovado|reprovado
//   &formato=csv|xlsx baixa a planilha das validações em vez do JSON

const express = require('express');

const FUSO = 'America/Sao_Paulo';
const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

// Partes da data no horário de Brasília
function partes(d) {
  const p = new Intl.DateTimeFormat('en-CA', {
    timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
  }).formatToParts(d);
  const v = (t) => p.find((x) => x.type === t).value;
  return { dia: `${v('year')}-${v('month')}-${v('day')}`, mes: `${v('year')}-${v('month')}`, hora: Number(v('hour')) };
}

// Motivo principal de uma reprovação (uma categoria por caixa)
function categoria(motivo) {
  const m = String(motivo || '');
  if (/Peso medido/i.test(m)) return 'peso';
  if (/Imagem: peça não cadastrada/i.test(m)) return 'nao_reconhecido';
  if (/Imagem:/i.test(m)) return 'camera';
  if (/QR Code/i.test(m)) return 'qr';
  return 'outros';
}

const ROTULO_MOTIVO = {
  peso: 'Peso fora da tolerância',
  camera: 'Item da câmera ≠ etiqueta',
  nao_reconhecido: 'Item não reconhecido',
  qr: 'QR ilegível',
  outros: 'Outro motivo',
};

const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
const num = (v) => (v === null || v === undefined || v === '' || isNaN(Number(v)) ? null : Number(v));

const COLUNAS = [
  ['Caixa', 'id', 8], ['Data', 'data', 18], ['Produto', 'produto', 28], ['SKU', 'sku', 14], ['QR code', 'qr', 22],
  ['Peso (kg)', 'peso', 10], ['Item da câmera (IA)', 'ia_item', 26], ['Confiança IA (%)', 'ia_confianca', 14],
  ['Resultado', 'resultado', 12], ['Motivo', 'motivo_completo', 48], ['Lote', 'lote', 16], ['Cliente', 'cliente', 18],
];

function dataBR(d) {
  const x = new Date(d);
  return isNaN(x.getTime()) ? '' : x.toLocaleString('pt-BR', { timeZone: FUSO });
}

async function exportar(res, formato, registros) {
  const linhas = registros.map((r) => ({
    ...r,
    data: dataBR(r.criado_em),
    resultado: r.resultado === 'aprovado' ? 'Aprovada' : 'Reprovada',
  }));
  const nome = `smartia-validacoes-${new Date().toISOString().slice(0, 10)}`;

  if (formato === 'csv') {
    const esc = (v) => {
      if (v === null || v === undefined) return '';
      const t = typeof v === 'number' ? String(v).replace('.', ',') : String(v);
      return /[";\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
    };
    const csv = [COLUNAS.map((c) => c[0]).join(';'), ...linhas.map((l) => COLUNAS.map((c) => esc(l[c[1]])).join(';'))].join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${nome}.csv"`);
    return res.send('\uFEFF' + csv);
  }

  const ExcelJS = require('exceljs');
  const wb = new ExcelJS.Workbook();
  wb.creator = 'SmartIA';
  const ws = wb.addWorksheet('Validações');
  ws.columns = COLUNAS.map(([header, key, width]) => ({ header, key, width }));
  ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2F6BFF' } };
  linhas.forEach((l) => ws.addRow(l));
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${nome}.xlsx"`);
  await wb.xlsx.write(res);
  return res.end();
}

module.exports = function (dbQuery, authMiddleware) {
  const router = express.Router();

  router.get('/resumo', authMiddleware, async (req, res) => {
    try {
      const filtros = [];
      const params = [];
      const dataOk = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
      if (dataOk(req.query.de)) { params.push(`${req.query.de} 00:00:00`); filtros.push(`v.criado_em >= $${params.length}`); }
      if (dataOk(req.query.ate)) { params.push(`${req.query.ate} 23:59:59`); filtros.push(`v.criado_em <= $${params.length}`); }
      if (req.query.cliente_id && /^\d+$/.test(String(req.query.cliente_id))) {
        params.push(Number(req.query.cliente_id)); filtros.push(`l.cliente_id = $${params.length}`);
      }
      if (['aprovado', 'reprovado'].includes(req.query.resultado)) {
        params.push(req.query.resultado); filtros.push(`v.resultado = $${params.length}`);
      }
      const where = filtros.length ? `WHERE ${filtros.join(' AND ')}` : '';

      const r = await dbQuery(
        `SELECT v.id, v.resultado, v.motivo_divergencia, v.peso_medido, v.qrcode_lido, v.imagem_url,
                v.imagem_confere, v.imagem_confianca, v.criado_em,
                p.nome AS produto_nome, p.sku AS produto_sku,
                a.material_detectado AS ia_item, a.confianca AS ia_confianca_bruta,
                l.codigo AS lote_codigo, c.nome AS cliente_nome
         FROM validacoes v
         LEFT JOIN produtos p ON v.produto_esperado_id = p.id
         LEFT JOIN analises_ia a ON v.analise_ia_id = a.id
         LEFT JOIN etiquetas e ON v.etiqueta_id = e.id
         LEFT JOIN lotes l ON e.lote_id = l.id
         LEFT JOIN clientes c ON l.cliente_id = c.id
         ${where}
         ORDER BY v.criado_em DESC
         LIMIT 5000`,
        params
      );
      const linhas = r.rows || [];

      // Tempo de cada caixa na esteira (migration 012). Se a coluna ainda não
      // existir, o painel segue sem o tempo.
      const duracao = new Map();
      try {
        const ids = linhas.map((v) => v.id);
        if (ids.length) {
          const d = await dbQuery(
            `SELECT id, duracao_ms FROM validacoes WHERE duracao_ms IS NOT NULL AND id IN (${ids.map((_, i) => "$" + (i + 1)).join(",")})`,
            ids
          );
          (d.rows || []).forEach((x) => duracao.set(Number(x.id), Number(x.duracao_ms)));
        }
      } catch (_) { /* coluna ausente */ }
      const tempo = { hoje: [0, 0], periodo: [0, 0] };

      const agora = partes(new Date());
      const hoje = { total: 0, aprovadas: 0, reprovadas: 0, por_hora: {} };
      const periodo = { total: 0, aprovadas: 0, reprovadas: 0 };
      const motivos = { peso: 0, camera: 0, nao_reconhecido: 0, qr: 0, outros: 0 };
      const porMes = {};
      const porProduto = {};
      let somaConf = 0, nConf = 0;

      const registros = linhas.map((v) => {
        const d = new Date(v.criado_em);
        const pd = partes(d);
        const aprovado = v.resultado === 'aprovado';
        const conf = num(v.imagem_confianca) ?? num(v.ia_confianca_bruta);
        const cat = aprovado ? null : categoria(v.motivo_divergencia);

        const ms = duracao.get(Number(v.id));
        if (ms) { tempo.periodo[0] += ms; tempo.periodo[1]++; }
        periodo.total++;
        aprovado ? periodo.aprovadas++ : periodo.reprovadas++;
        if (cat) motivos[cat]++;
        if (conf !== null) { somaConf += conf; nConf++; }

        if (pd.dia === agora.dia) {
          if (ms) { tempo.hoje[0] += ms; tempo.hoje[1]++; }
          hoje.total++;
          aprovado ? hoje.aprovadas++ : hoje.reprovadas++;
          hoje.por_hora[pd.hora] = (hoje.por_hora[pd.hora] || 0) + 1;
        }

        const m = (porMes[pd.mes] = porMes[pd.mes] || { aprovadas: 0, reprovadas: 0, soma: 0, n: 0 });
        aprovado ? m.aprovadas++ : m.reprovadas++;
        if (conf !== null) { m.soma += conf; m.n++; }

        const nomeProd = v.produto_nome || 'Produto não identificado';
        porProduto[nomeProd] = (porProduto[nomeProd] || 0) + 1;

        // Item que a câmera reconheceu: o item detectado pela IA ou, se a
        // imagem conferiu, o próprio produto da etiqueta.
        const iaItem = v.ia_item || (Number(v.imagem_confere) === 1 ? v.produto_nome : null);
        return {
          id: v.id,
          produto: v.produto_nome,
          sku: v.produto_sku,
          qr: v.qrcode_lido,
          peso: num(v.peso_medido),
          ia_item: iaItem,
          ia_confianca: conf,
          resultado: v.resultado,
          motivo: aprovado ? null : ROTULO_MOTIVO[cat],
          motivo_completo: v.motivo_divergencia,
          lote: v.lote_codigo,
          cliente: v.cliente_nome,
          imagem_url: v.imagem_url,
          criado_em: v.criado_em,
        };
      });

      // Validações por hora de hoje (da primeira à última hora com movimento)
      const horas = Object.keys(hoje.por_hora).map(Number);
      const porHora = [];
      if (horas.length) {
        for (let h = Math.min(...horas); h <= Math.max(...horas); h++) {
          porHora.push({ rotulo: `${String(h).padStart(2, '0')}h`, valor: hoje.por_hora[h] || 0 });
        }
      }

      // Últimos 5 meses (inclui meses sem validação)
      const [ano, mes] = agora.mes.split('-').map(Number);
      const mensal = [];
      for (let i = 4; i >= 0; i--) {
        const dt = new Date(Date.UTC(ano, mes - 1 - i, 1));
        const chave = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
        const m = porMes[chave] || { aprovadas: 0, reprovadas: 0, n: 0, soma: 0 };
        mensal.push({
          rotulo: MESES[dt.getUTCMonth()],
          aprovadas: m.aprovadas,
          reprovadas: m.reprovadas,
          confianca: m.n ? Math.round((m.soma / m.n) * 10) / 10 : null,
        });
      }

      // Escapes: ocorrências registradas pelo cliente
      let escapes = 0;
      try {
        const o = await dbQuery('SELECT COALESCE(SUM(quantidade), 0) AS n FROM ocorrencias_cliente');
        escapes = Number(o.rows[0] ? o.rows[0].n : 0) || 0;
      } catch (_) { /* tabela ausente */ }

      const reprovadas = registros.filter((x) => x.resultado === 'reprovado');

      // ?formato=csv|xlsx → planilha com todas as validações do filtro
      if (req.query.formato === 'csv' || req.query.formato === 'xlsx') {
        return exportar(res, req.query.formato, registros);
      }
      res.json({
        hoje: {
          total: hoje.total, aprovadas: hoje.aprovadas, reprovadas: hoje.reprovadas,
          taxa_aprovacao: pct(hoje.aprovadas, hoje.total),
          tempo_medio_s: tempo.hoje[1] ? Math.round(tempo.hoje[0] / tempo.hoje[1] / 100) / 10 : null,
          por_hora: porHora,
        },
        periodo: {
          total: periodo.total, aprovadas: periodo.aprovadas, reprovadas: periodo.reprovadas,
          taxa_aprovacao: pct(periodo.aprovadas, periodo.total),
          confianca_media: nConf ? Math.round((somaConf / nConf) * 10) / 10 : null,
          tempo_medio_s: tempo.periodo[1] ? Math.round(tempo.periodo[0] / tempo.periodo[1] / 100) / 10 : null,
          escapes,
        },
        mensal,
        motivos: Object.entries(motivos)
          .filter(([k, n]) => n > 0 || k !== 'outros')
          .map(([k, n]) => ({ chave: k, rotulo: ROTULO_MOTIVO[k], valor: n })),
        detectores: [
          { rotulo: 'Peso', valor: motivos.peso },
          { rotulo: 'Câmera (IA)', valor: motivos.camera + motivos.nao_reconhecido },
          { rotulo: 'QR code', valor: motivos.qr },
        ],
        por_produto: Object.entries(porProduto)
          .map(([rotulo, valor]) => ({ rotulo, valor }))
          .sort((a, b) => b.valor - a.valor)
          .slice(0, 8),
        registros: registros.slice(0, 50),
        alertas: reprovadas.slice(0, 3).map((x) => ({
          titulo: `Caixa #${x.id} retida`,
          detalhe: x.motivo,
          criado_em: x.criado_em,
        })),
      });
    } catch (err) {
      console.error('[Painel] Erro em GET /api/painel/resumo:', err.message);
      res.status(500).json({ error: 'Falha ao montar o painel' });
    }
  });

  return router;
};
