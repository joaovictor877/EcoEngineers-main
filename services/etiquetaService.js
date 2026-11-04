'use strict';

const QRCode = require('qrcode');

/**
 * Conteúdo gravado no QR da etiqueta. O código vem primeiro — é ele que o
 * sistema usa para achar a caixa (ver extrairCodigo em validationEngine) —
 * e o resto deixa a etiqueta legível por qualquer leitor de celular:
 *   "ECO-QR-SKU-1002-L9X | SKU-1002 | Destino: Honda | Pedido: PED-0002 | Lote L261103-7K2Q | Caixa 1/5"
 */
function limparCampo(v) {
  return String(v || '').replace(/[|\r\n]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
}

function conteudoQr({ codigo_qr, sku, cliente, local_entrega, pedido, lote, volume, volumes_total }) {
  const partes = [codigo_qr];
  if (sku) partes.push(limparCampo(sku));
  if (cliente) partes.push(`Destino: ${limparCampo(cliente)}`);
  if (local_entrega) partes.push(`Entrega: ${limparCampo(local_entrega)}`);
  if (pedido) partes.push(`Pedido: ${limparCampo(pedido)}`);
  if (lote) partes.push(`Lote ${limparCampo(lote)}`);
  if (volume && volumes_total) partes.push(`Caixa ${volume}/${volumes_total}`);
  return partes.join(' | ');
}

function imagemQr(dados) {
  return QRCode.toDataURL(conteudoQr(dados), { margin: 1, width: 360, errorCorrectionLevel: 'M' });
}

// Sufixo aleatório: várias etiquetas geradas no mesmo milissegundo (lote) não colidem.
function novoCodigoQr(sku) {
  return `ECO-QR-${sku}-${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
}

/**
 * Busca tudo que a etiqueta impressa mostra (produto, cliente, lote) para
 * uma lista de ids de etiqueta e devolve já com a imagem do QR.
 */
async function etiquetasParaImpressao(dbQuery, ids) {
  if (!ids.length) return [];
  const r = await dbQuery(
    `SELECT e.id, e.codigo_qr, e.pedido_referencia, e.volume, e.criado_em,
            p.nome AS produto_nome, p.sku AS produto_sku,
            p.peso_esperado_kg, p.tolerancia_kg,
            l.codigo AS lote_codigo, l.quantidade_caixas AS volumes_total, l.safra,
            l.local_entrega, l.pedido_referencia AS lote_pedido,
            c.nome AS cliente_nome
     FROM etiquetas e
     LEFT JOIN produtos p ON e.produto_id = p.id
     LEFT JOIN lotes l ON e.lote_id = l.id
     LEFT JOIN clientes c ON l.cliente_id = c.id
     WHERE e.id IN ($1)
     ORDER BY e.volume, e.id`,
    [ids]
  );
  return Promise.all(r.rows.map(async (row) => {
    const pedido = row.lote_pedido || row.pedido_referencia;
    return {
      ...row,
      pedido_referencia: pedido,
      qr_image: await imagemQr({
        codigo_qr: row.codigo_qr,
        sku: row.produto_sku,
        cliente: row.cliente_nome,
        local_entrega: row.local_entrega,
        pedido,
        lote: row.lote_codigo,
        volume: row.volume,
        volumes_total: row.volumes_total,
      }),
    };
  }));
}

module.exports = { conteudoQr, imagemQr, novoCodigoQr, limparCampo, etiquetasParaImpressao };
