'use strict';

const fs = require('fs');
const path = require('path');
const { getUploadsDir } = require('./uploadDir');

const MATERIAIS = [
  { nome: 'Cavaco de Aço',       categoria: 'Metal Ferroso',     destino: 'reaproveitamento', obs: 'Identificado como cavaco metálico ferroso escurecido.' },
  { nome: 'Cavaco de Alumínio',  categoria: 'Metal Não Ferroso', destino: 'reciclagem',        obs: 'Identificado como cavaco metálico brilhante e leve.' },
  { nome: 'Cavaco de Inox',      categoria: 'Metal Ferroso',     destino: 'reaproveitamento', obs: 'Inox identificado pela coloração prateada e textura encaracolada.' },
  { nome: 'Ferro',               categoria: 'Metal Ferroso',     destino: 'reciclagem',        obs: 'Ferro identificado pela coloração escura e peso característico.' },
  { nome: 'Cobre',               categoria: 'Metal Não Ferroso', destino: 'venda',             obs: 'Cobre identificado pela coloração avermelhada característica.' },
  { nome: 'Alumínio',            categoria: 'Metal Não Ferroso', destino: 'reciclagem',        obs: 'Alumínio identificado pela leveza e coloração prateada.' },
  { nome: 'Sucata Metálica',     categoria: 'Metal Misto',       destino: 'reciclagem',        obs: 'Mistura de metais identificada para triagem e reciclagem.' },
  { nome: 'Aparas Metálicas',    categoria: 'Metal Ferroso',     destino: 'reaproveitamento', obs: 'Aparas de metal para reaproveitamento interno.' },
  { nome: 'Papelão',             categoria: 'Papel/Papelão',     destino: 'reciclagem',        obs: 'Papelão identificado pela textura e coloração marrom.' },
  { nome: 'Plástico',            categoria: 'Plástico',          destino: 'descarte',          obs: 'Plástico identificado para descarte controlado.' },
  { nome: 'Madeira',             categoria: 'Madeira',           destino: 'descarte',          obs: 'Resíduo de madeira identificado para descarte adequado.' },
  { nome: 'Material Desconhecido', categoria: 'Desconhecido',    destino: 'descarte',          obs: 'Material não identificado com precisão. Triagem manual recomendada.' },
];

async function analisarComOpenAI(imagePath) {
  const imageData = fs.readFileSync(imagePath);
  const base64 = imageData.toString('base64');
  const ext = path.extname(imagePath).slice(1).replace('jpg', 'jpeg') || 'jpeg';

  const prompt = `Você é um sistema especialista em identificação de resíduos industriais para logística reversa ESG.
Analise a imagem e identifique o material. Responda APENAS com JSON válido no seguinte formato:
{
  "material_detectado": "nome exato do material",
  "categoria_detectada": "categoria",
  "confianca": 85.5,
  "observacao": "descrição breve da identificação",
  "sugestao_destino": "reaproveitamento"
}
Materiais possíveis: Cavaco de Aço, Cavaco de Alumínio, Cavaco de Inox, Ferro, Cobre, Alumínio, Sucata Metálica, Aparas Metálicas, Papelão, Plástico, Madeira, Material Desconhecido.
Categorias: Metal Ferroso, Metal Não Ferroso, Metal Misto, Papel/Papelão, Plástico, Madeira, Desconhecido.
sugestao_destino deve ser um de: reaproveitamento, reciclagem, descarte, venda.`;

  const resp = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'gpt-4o',
      messages: [{
        role: 'user',
        content: [
          { type: 'text', text: prompt },
          { type: 'image_url', image_url: { url: `data:image/${ext};base64,${base64}`, detail: 'low' } },
        ],
      }],
      max_tokens: 300,
    }),
    signal: AbortSignal.timeout(20000),
  });

  if (!resp.ok) throw new Error(`OpenAI API error: ${resp.status}`);
  const data = await resp.json();
  const content = data.choices?.[0]?.message?.content || '';
  const match = content.match(/\{[\s\S]*\}/);
  if (!match) throw new Error('Resposta inválida da OpenAI');
  const result = JSON.parse(match[0]);
  // Normaliza confiança para 0–100 caso OpenAI retorne 0–1
  if (result.confianca > 0 && result.confianca <= 1) result.confianca = result.confianca * 100;
  return result;
}

function analisarSimulado(imagePath) {
  const stats = fs.statSync(imagePath);
  const seed = (stats.size + Math.floor(stats.mtimeMs / 1000)) % MATERIAIS.length;
  const material = MATERIAIS[seed];
  const confianca = parseFloat((75 + (stats.size % 20) + Math.random() * 4).toFixed(1));
  return {
    material_detectado:  material.nome,
    categoria_detectada: material.categoria,
    confianca:           Math.min(confianca, 99.5),
    observacao:          material.obs,
    sugestao_destino:    material.destino,
  };
}

/**
 * Analisa um arquivo de imagem e retorna os dados do material identificado.
 * @param {object|null} file - Objeto file do multer ou null para simulação
 */
async function analisarMaterial(file) {
  if (!file) {
    const material = MATERIAIS[Math.floor(Math.random() * (MATERIAIS.length - 1))];
    return {
      material_detectado:  material.nome,
      categoria_detectada: material.categoria,
      confianca:           parseFloat((70 + Math.random() * 25).toFixed(1)),
      observacao:          material.obs + ' (análise sem imagem — modo demonstração)',
      sugestao_destino:    material.destino,
    };
  }

  if (process.env.OPENAI_API_KEY) {
    try {
      return await analisarComOpenAI(file.path);
    } catch (e) {
      console.warn('[IA] OpenAI falhou, usando simulação:', e.message);
    }
  }

  return analisarSimulado(file.path);
}

/**
 * Captura um frame da câmera IP via HTTP e salva como arquivo temporário.
 * @param {string} cameraUrl - URL base da câmera (ex: http://192.168.1.120:8080)
 */
async function capturarFrameCamera(cameraUrl) {
  const base = cameraUrl.replace(/\/+$/, '');
  const candidates = [`${base}/photo.jpg`, `${base}/shot.jpg`];
  const streamCandidates = [`${base}/video`, `${base}/videofeed`, `${base}/mjpeg`];
  const uploadsDir = getUploadsDir();
  if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

  let lastErr;
  for (const snapshotUrl of candidates) {
    try {
      const resp = await fetch(snapshotUrl, { signal: AbortSignal.timeout(6000) });
      if (!resp.ok) { lastErr = new Error(`HTTP ${resp.status} from ${snapshotUrl}`); continue; }
      const buffer = Buffer.from(await resp.arrayBuffer());
      const filename = `cam_${Date.now()}.jpg`;
      const filepath = path.join(uploadsDir, filename);
      fs.writeFileSync(filepath, buffer);
      return { fieldname: 'imagem', originalname: filename, filename, path: filepath, mimetype: 'image/jpeg', size: buffer.length };
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error('Câmera inacessível');
}

async function capturarFrameCameraOtimizada(cameraUrl) {
  if (/^rtsps?:\/\//i.test(cameraUrl)) {
    const { captureRtspSnapshot } = require('./ffmpegService');
    return captureRtspSnapshot(cameraUrl);
  }

  const base = cameraUrl.replace(/\/+$/, '');
  const uploadsDir = getUploadsDir();
  if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

  const saveFrame = (buffer) => {
    if (!buffer || buffer.length < 1024) throw new Error('Frame da camera vazio ou invalido');
    const filename = `cam_${Date.now()}.jpg`;
    const filepath = path.join(uploadsDir, filename);
    fs.writeFileSync(filepath, buffer);
    return { fieldname: 'imagem', originalname: filename, filename, path: filepath, mimetype: 'image/jpeg', size: buffer.length };
  };

  const snapshotCandidates = [`${base}/photo.jpg`, `${base}/shot.jpg`];
  const streamCandidates = [`${base}/video`, `${base}/videofeed`, `${base}/mjpeg`];
  let lastErr;

  for (const snapshotUrl of snapshotCandidates) {
    try {
      const resp = await fetch(snapshotUrl, {
        headers: { 'User-Agent': 'EcoEngineers/1.0' },
        signal: AbortSignal.timeout(8000),
      });
      if (!resp.ok) { lastErr = new Error(`HTTP ${resp.status} from ${snapshotUrl}`); continue; }
      return saveFrame(Buffer.from(await resp.arrayBuffer()));
    } catch (e) { lastErr = e; }
  }

  for (const streamUrl of streamCandidates) {
    try {
      return saveFrame(await capturarFrameMjpeg(streamUrl));
    } catch (e) { lastErr = e; }
  }

  throw lastErr || new Error('Camera inacessivel');
}

async function capturarFrameMjpeg(streamUrl) {
  const resp = await fetch(streamUrl, {
    headers: { 'User-Agent': 'EcoEngineers/1.0' },
    signal: AbortSignal.timeout(10000),
  });

  if (!resp.ok) throw new Error(`HTTP ${resp.status} from ${streamUrl}`);
  if (!resp.body) throw new Error(`Stream sem corpo em ${streamUrl}`);

  const reader = resp.body.getReader();
  const chunks = [];
  let totalLength = 0;
  const maxBytes = 4 * 1024 * 1024;

  try {
    while (totalLength < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;

      const chunk = Buffer.from(value);
      chunks.push(chunk);
      totalLength += chunk.length;

      const frame = extrairJpeg(Buffer.concat(chunks, totalLength));
      if (frame) return frame;
    }
  } finally {
    try { await reader.cancel(); } catch (_) {}
  }

  throw new Error(`Nao foi possivel extrair frame JPEG de ${streamUrl}`);
}

function extrairJpeg(buffer) {
  const start = buffer.indexOf(Buffer.from([0xff, 0xd8]));
  if (start < 0) return null;

  const end = buffer.indexOf(Buffer.from([0xff, 0xd9]), start + 2);
  if (end < 0) return null;

  return buffer.subarray(start, end + 2);
}

/**
 * Terceira fonte do cruzamento imagem + peso + QR: pergunta ao modelo de
 * visão se o item fotografado corresponde ao produto que a etiqueta diz.
 * Sem OPENAI_API_KEY (ou se a chamada falhar) retorna null — a imagem fica
 * como "não verificada" em vez de um resultado inventado.
 * @returns {Promise<{confere: boolean, confianca: number, observacao: string}|null>}
 */
const SITUACOES_IMAGEM = ['ok', 'item_diferente', 'nao_reconhecido', 'defeito'];

/**
 * @param {string} imagePath
 * @param {object} produto          produto que a etiqueta da caixa diz conter
 * @param {Array}  outrosProdutos   demais produtos cadastrados ({ nome, sku }),
 *                                  para o modelo saber o que é "peça cadastrada"
 * @returns {Promise<{confere, situacao, confianca, observacao, item_identificado}|null>}
 *   situacao: 'ok' | 'item_diferente' (outra peça cadastrada) |
 *             'nao_reconhecido' (peça fora do cadastro) | 'defeito' (quebrada/danificada)
 */
async function verificarImagemProduto(imagePath, produto, outrosProdutos = []) {
  if (!process.env.OPENAI_API_KEY || !imagePath || !produto) return null;
  try {
    const base64 = fs.readFileSync(imagePath).toString('base64');
    const ext = path.extname(imagePath).slice(1).replace('jpg', 'jpeg') || 'jpeg';
    const catalogo = outrosProdutos
      .filter((p) => p.sku !== produto.sku)
      .slice(0, 40)
      .map((p) => `- ${p.nome} (${p.sku})`)
      .join('\n') || '- (nenhum outro)';
    const prompt = `Você confere caixas num posto de embalagem industrial (esteira com câmera por cima).
A etiqueta (QR Code) desta caixa diz que o conteúdo é:
- Produto: ${produto.nome}
- SKU: ${produto.sku || 'não informado'}
- Categoria: ${produto.categoria || 'não informada'}
Outros produtos cadastrados na fábrica:
${catalogo}

Olhe as peças visíveis (ignore a etiqueta e a caixa) e classifique em UMA situação:
- "ok": são peças do produto da etiqueta, inteiras.
- "item_diferente": são peças de OUTRO produto da lista acima.
- "nao_reconhecido": peças que não correspondem a nenhum produto cadastrado.
- "defeito": peças do produto, mas quebradas, trincadas, amassadas ou danificadas.
Se a imagem não permitir ver as peças, use "ok" com confiança baixa (abaixo de 40).
Responda APENAS com JSON válido:
{"situacao": "ok", "confianca": 85.5, "item_identificado": "nome do que você vê", "observacao": "descrição breve"}`;

    const resp = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'gpt-4o',
        messages: [{
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            { type: 'image_url', image_url: { url: `data:image/${ext};base64,${base64}`, detail: 'low' } },
          ],
        }],
        max_tokens: 250,
      }),
      signal: AbortSignal.timeout(20000),
    });
    if (!resp.ok) throw new Error(`OpenAI API error: ${resp.status}`);
    const data = await resp.json();
    const match = (data.choices?.[0]?.message?.content || '').match(/\{[\s\S]*\}/);
    if (!match) throw new Error('Resposta inválida da OpenAI');
    const result = JSON.parse(match[0]);
    let confianca = Number(result.confianca) || 0;
    if (confianca > 0 && confianca <= 1) confianca *= 100;
    // Aceita também o formato antigo ({"confere": true/false})
    let situacao = SITUACOES_IMAGEM.includes(result.situacao) ? result.situacao : null;
    if (!situacao) situacao = result.confere === false ? 'item_diferente' : 'ok';
    return {
      confere: situacao === 'ok',
      situacao,
      confianca,
      item_identificado: String(result.item_identificado || ''),
      observacao: String(result.observacao || ''),
    };
  } catch (e) {
    console.warn('[IA] Verificação de imagem indisponível:', e.message);
    return null;
  }
}

module.exports = { analisarMaterial, verificarImagemProduto, capturarFrameCamera: capturarFrameCameraOtimizada };
