import { useEffect, useState } from "react";
import api from "./api";

// Ganhos e perdas com o material que sobra da produção (Registrar Material).
//   economia  = valor de mercado reaproveitado − custo de reaproveitar (já líquida)
//   custo     = quanto custou reaproveitar (já descontado da economia)
//   prejuízo  = valor do que foi para o descarte
//   resultado = economia − prejuízo
// Fonte real: GET /api/analise/processo (tabela registros_residuos).

export interface MesFin {
  mes: string; rotulo: string;
  economia: number; custo: number; prejuizo: number; peso: number; peso_reaproveitado: number;
}

export interface Financeiro {
  valor_em_risco: number;
  economia: number; custo: number; prejuizo: number; resultado: number;
  perda_sem_processo: number;
  peso_total: number; peso_reaproveitado: number;
  taxa_desperdicio: number | null;
  taxa_economia: number | null;
  taxa_prejuizo_evitado: number | null;
  taxa_sem_processo: number | null;
  taxa_reaproveitamento_kg: number | null;
  meses: MesFin[];
  /** Próximos 3 meses: média mensal dos meses com dados (estimativa simples). */
  projecao: { rotulo: string; economia: number; prejuizo: number }[];
}

const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const taxa = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);

function rotuloMes(mes: string, somar = 0) {
  const [y, m] = mes.split("-").map(Number);
  const d = new Date(y, m - 1 + somar, 1);
  return { mes: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`, rotulo: MESES[d.getMonth()] };
}

/** Monta todos os números a partir dos meses e dos totais. */
export function montarFinanceiro(meses: Omit<MesFin, "rotulo">[], totais?: Partial<Record<"valor_em_risco" | "economia" | "custo" | "prejuizo" | "peso_total" | "peso_reaproveitado", number>>): Financeiro {
  const soma = (k: keyof Omit<MesFin, "mes" | "rotulo">) => meses.reduce((s, m) => s + m[k], 0);
  const economia = totais?.economia ?? soma("economia");
  const custo = totais?.custo ?? soma("custo");
  const prejuizo = totais?.prejuizo ?? soma("prejuizo");
  const peso_total = totais?.peso_total ?? soma("peso");
  const peso_reaproveitado = totais?.peso_reaproveitado ?? soma("peso_reaproveitado");
  const valor_em_risco = totais?.valor_em_risco ?? 0;
  const perda_sem_processo = prejuizo + economia + custo;
  const n = meses.length;
  const ultimo = meses[n - 1]?.mes;
  return {
    valor_em_risco, economia, custo, prejuizo, resultado: economia - prejuizo, perda_sem_processo,
    peso_total, peso_reaproveitado,
    taxa_desperdicio: taxa(prejuizo, valor_em_risco),
    taxa_economia: taxa(economia, valor_em_risco),
    taxa_prejuizo_evitado: taxa(economia, economia + prejuizo),
    taxa_sem_processo: taxa(perda_sem_processo, valor_em_risco),
    taxa_reaproveitamento_kg: taxa(peso_reaproveitado, peso_total),
    meses: meses.map((m) => ({ ...m, rotulo: rotuloMes(m.mes).rotulo })),
    projecao: ultimo
      ? [1, 2, 3].map((k) => ({
        rotulo: rotuloMes(ultimo, k).rotulo,
        economia: Math.round(soma("economia") / n),
        prejuizo: Math.round(soma("prejuizo") / n),
      }))
      : [],
  };
}

interface RespostaProcesso {
  valor_total_em_risco: number; prejuizo_real: number; economia_gerada: number; custo_reaproveitamento: number;
  peso_total_kg?: number; peso_reaproveitado_kg?: number;
  projecao: { historico_mensal: { mes: string; economia: number; prejuizo: number; custo?: number; peso?: number; peso_reaproveitado?: number }[] };
}

export function useFinanceiro(ativo: boolean) {
  const [dados, setDados] = useState<Financeiro | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    if (!ativo) return;
    let vivo = true;
    api.get<RespostaProcesso>("/api/analise/processo")
      .then(({ data: d }) => {
        if (!vivo) return;
        const meses = (d.projecao?.historico_mensal ?? []).map((m) => ({
          mes: m.mes, economia: m.economia, prejuizo: m.prejuizo, custo: m.custo ?? 0, peso: m.peso ?? 0, peso_reaproveitado: m.peso_reaproveitado ?? 0,
        }));
        setDados(montarFinanceiro(meses, {
          valor_em_risco: d.valor_total_em_risco, economia: d.economia_gerada, custo: d.custo_reaproveitamento,
          prejuizo: d.prejuizo_real, peso_total: d.peso_total_kg, peso_reaproveitado: d.peso_reaproveitado_kg,
        }));
        setErro(null);
      })
      .catch(() => vivo && setErro("Não foi possível carregar os ganhos e perdas."));
    return () => { vivo = false; };
  }, [ativo]);
  return { dados, erro };
}

/** R$ 1.234 (sem centavos) ou R$ 1.234,56 */
export const brl = (v: number | null | undefined, centavos = false) =>
  v === null || v === undefined || isNaN(Number(v))
    ? "—"
    : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: centavos ? 2 : 0, maximumFractionDigits: centavos ? 2 : 0 });
