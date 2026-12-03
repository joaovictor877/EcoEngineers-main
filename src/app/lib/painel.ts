import { useEffect, useState } from "react";
import api, { API_URL } from "./api";

// Formato de GET /api/painel/resumo (routes/painelRoutes.js)
export interface RegistroPainel {
  id: number;
  produto: string | null;
  sku: string | null;
  qr: string | null;
  peso: number | null;
  ia_item: string | null;
  ia_confianca: number | null;
  resultado: "aprovado" | "reprovado";
  motivo: string | null;
  motivo_completo: string | null;
  lote: string | null;
  cliente: string | null;
  imagem_url: string | null;
  criado_em: string;
}

export interface Painel {
  hoje: {
    total: number; aprovadas: number; reprovadas: number;
    taxa_aprovacao: number | null; tempo_medio_s: number | null;
    por_hora: { rotulo: string; valor: number }[];
  };
  periodo: {
    total: number; aprovadas: number; reprovadas: number;
    taxa_aprovacao: number | null; confianca_media: number | null; escapes: number | null;
  };
  mensal: { rotulo: string; aprovadas: number; reprovadas: number; confianca: number | null }[];
  motivos: { chave: string; rotulo: string; valor: number }[];
  detectores: { rotulo: string; valor: number }[];
  por_produto: { rotulo: string; valor: number }[];
  registros: RegistroPainel[];
  alertas: { titulo: string; detalhe: string | null; criado_em: string }[];
}

export interface FiltroPainel { de?: string; ate?: string; cliente_id?: string; resultado?: string }

/** Busca o resumo do painel. Não busca nada quando `ativo` é falso (modo demonstração). */
export function usePainel(ativo: boolean, filtro: FiltroPainel = {}) {
  const [dados, setDados] = useState<Painel | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);
  const chave = JSON.stringify(filtro);

  useEffect(() => {
    if (!ativo) return;
    let vivo = true;
    setCarregando(true);
    const params = Object.fromEntries(Object.entries(filtro).filter(([, v]) => v));
    api.get<Painel>("/api/painel/resumo", { params })
      .then((r) => { if (vivo) { setDados(r.data); setErro(null); } })
      .catch((e) => { if (vivo) setErro(e?.response?.data?.error || "Não foi possível carregar os números."); })
      .finally(() => { if (vivo) setCarregando(false); });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ativo, chave]);

  return { dados, erro, carregando };
}

export const fotoUrl = (u: string | null | undefined) => (u ? `${API_URL}${u}` : null);
