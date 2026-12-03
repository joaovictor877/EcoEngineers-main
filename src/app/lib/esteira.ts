import { useCallback, useEffect, useRef, useState } from "react";
import api from "./api";
import { socket } from "./socket";

// Formato de GET /api/esteira (routes/esteiraRoutes.js → statusCompleto)
export type EstadoEsteira = "desligada" | "andando" | "conferindo" | "parada_alerta" | "pausada";
export type EtapaEsteira = null | "pesando" | "fotografando" | "analisando";
export type LedEsteira = "apagado" | "verde" | "laranja" | "vermelho";
export type Severidade = "verde" | "laranja" | "vermelho";

export interface CaixaEsteira {
  id: number;
  severidade: Severidade | null;
  resultado: "aprovado" | "reprovado";
  motivo_divergencia: string | null;
  peso_medido: string | number | null;
  peso_esperado_kg: string | number | null;
  tolerancia_kg: string | number | null;
  produto_nome: string | null;
  produto_sku: string | null;
  qrcode_lido: string | null;
  imagem_url: string | null;
  cliente_nome: string | null;
  lote_codigo: string | null;
  volume: number | null;
  volumes_total: number | null;
  criado_em: string;
}

export interface EsteiraState {
  ligada: boolean;
  estado: EstadoEsteira;
  etapa: EtapaEsteira;
  led: LedEsteira;
  motor_cmd: "andar" | "parar";
  alerta_severidade: null | "laranja" | "vermelho";
  alerta_texto: string | null;
  turno_id: number | null;
  dispositivos: {
    motor: { online: boolean; rodando: boolean; sensor: boolean; visto_em: number | null };
    balanca: { online: boolean; peso: number | null; estavel: boolean; visto_em: number | null };
  };
  posto: { id: number; nome: string; camera_id: number | null; camera_nome: string | null } | null;
  turno: { id: number; iniciado_em: string; caixas: number; verdes: number; laranjas: number; vermelhos: number; duracao_media_ms?: number | null } | null;
  ultima: CaixaEsteira | null;
  ultimas: CaixaEsteira[];
  simulacao?: { ativa: boolean; divergir: boolean; ignorarImagem: boolean };
}

export const ESTADO_TEXTO: Record<EstadoEsteira, string> = {
  desligada: "Desligada",
  andando: "Andando",
  conferindo: "Conferindo caixa",
  parada_alerta: "Parada — alerta",
  pausada: "Pausada",
};

export const sevCaixa = (c: CaixaEsteira): Severidade =>
  c.severidade ?? (c.resultado === "aprovado" ? "verde" : "vermelho");

/** Estado da esteira, atualizado por socket e a cada 3 s. Não busca quando `ativo` é falso. */
export function useEsteira(ativo: boolean) {
  const [state, setState] = useState<EsteiraState | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  const carregar = useCallback(async () => {
    try {
      const r = await api.get<EsteiraState>("/api/esteira");
      setState(r.data);
      setErro(null);
    } catch (e: any) {
      setErro(e?.response?.data?.error || "Não foi possível carregar o estado da esteira.");
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    if (!ativo) return;
    carregar();
    const agendar = () => {
      if (debounce.current) clearTimeout(debounce.current);
      debounce.current = setTimeout(carregar, 300);
    };
    const t = setInterval(carregar, 3000);
    socket.connect();
    socket.on("esteira_estado", agendar);
    socket.on("validacao_concluida", agendar);
    return () => {
      clearInterval(t);
      if (debounce.current) clearTimeout(debounce.current);
      socket.off("esteira_estado", agendar);
      socket.off("validacao_concluida", agendar);
    };
  }, [ativo, carregar]);

  return { state, setState, erro, carregando, carregar };
}
