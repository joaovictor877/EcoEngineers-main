import { toast } from "sonner";

/** Dados de uma etiqueta pronta para imprimir (como a API devolve). */
export interface EtiquetaImpressao {
  codigo_qr: string;
  qr_image: string;
  produto_nome: string | null;
  produto_sku: string | null;
  peso_esperado_kg: number | string | null;
  tolerancia_kg: number | string | null;
  pedido_referencia: string | null;
  cliente_nome?: string | null;
  local_entrega?: string | null;
  lote_codigo?: string | null;
  safra?: string | null;
  volume?: number | null;
  volumes_total?: number | null;
  criado_em?: string;
}

const esc = (v: unknown) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

/**
 * Abre uma janela de impressão com as etiquetas em grade. O destino
 * (cliente) aparece em destaque para a expedição não trocar caixas de cliente.
 */
export function imprimirEtiquetas(items: EtiquetaImpressao[]) {
  const win = window.open("", "_blank");
  if (!win) { toast.error("Popup bloqueado. Permita popups e tente novamente."); return; }

  const cards = items.map((it) => {
    const peso = it.peso_esperado_kg !== null && it.peso_esperado_kg !== undefined
      ? `${Number(it.peso_esperado_kg).toFixed(3)} kg ± ${Number(it.tolerancia_kg ?? 0).toFixed(3)} kg`
      : "—";
    const caixa = it.volume && it.volumes_total ? `Caixa ${it.volume} de ${it.volumes_total}` : "";
    return `
      <div class="label">
        <div class="label-header">EcoEngineers — Etiqueta de Expedição</div>
        ${it.cliente_nome ? `
        <div class="destino">
          <div class="destino-rotulo">Destino</div>
          <div class="destino-nome">${esc(it.cliente_nome)}</div>
          ${it.local_entrega ? `<div class="destino-local">${esc(it.local_entrega)}</div>` : ""}
        </div>` : ""}
        <div class="label-produto">${esc(it.produto_nome || "Produto não identificado")}</div>
        <div class="label-sku">${esc(it.produto_sku || "—")}</div>
        <div class="label-row">Peso esperado: <strong>${peso}</strong></div>
        <div class="label-row">Pedido: <strong>${esc(it.pedido_referencia || "—")}</strong></div>
        ${it.lote_codigo ? `<div class="label-row">Lote: <strong>${esc(it.lote_codigo)}</strong>${it.safra ? ` · Safra: <strong>${esc(it.safra)}</strong>` : ""}</div>` : ""}
        <img class="label-qr" src="${it.qr_image}" alt="QR Code" />
        ${caixa ? `<div class="label-caixa">${caixa}</div>` : ""}
        <div class="label-codigo">${esc(it.codigo_qr)}</div>
        ${it.criado_em ? `<div class="label-data">Emitida em ${new Date(it.criado_em).toLocaleString("pt-BR")}</div>` : ""}
      </div>`;
  }).join("");

  win.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8">
<title>Etiquetas EcoEngineers</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: Arial, sans-serif; color: #333; margin: 16px; }
  .grid { display: flex; flex-wrap: wrap; gap: 12px; }
  .label { width: 320px; border: 1px dashed #999; border-radius: 8px; padding: 14px; text-align: center; page-break-inside: avoid; }
  .label-header { font-size: 10px; color: #2E7D32; font-weight: bold; text-transform: uppercase; letter-spacing: .05em; margin-bottom: 8px; }
  .destino { background: #111; color: #fff; border-radius: 6px; padding: 6px 8px; margin-bottom: 8px; }
  .destino-rotulo { font-size: 9px; letter-spacing: .15em; text-transform: uppercase; opacity: .75; }
  .destino-nome { font-size: 22px; font-weight: bold; letter-spacing: .02em; text-transform: uppercase; }
  .destino-local { font-size: 11px; opacity: .85; }
  .label-produto { font-size: 16px; font-weight: bold; color: #222; }
  .label-sku { font-size: 12px; color: #666; margin-bottom: 8px; }
  .label-row { font-size: 12px; color: #444; margin-bottom: 4px; }
  .label-qr { width: 150px; height: 150px; margin: 8px auto 4px; display: block; }
  .label-caixa { font-size: 14px; font-weight: bold; color: #222; margin-bottom: 2px; }
  .label-codigo { font-family: monospace; font-size: 10px; color: #666; word-break: break-all; }
  .label-data { font-size: 10px; color: #999; margin-top: 6px; }
  @media print {
    body { margin: 0; }
    .label { border-style: solid; }
    .destino { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  }
</style></head><body>
<div class="grid">${cards}</div>
<script>window.onload=()=>{ window.print(); };</script>
</body></html>`);
  win.document.close();
}
