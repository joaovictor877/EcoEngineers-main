import { createContext, useContext, useState, type ReactNode } from "react";
import { setModoDemo } from "./api";

// Chave do modo demonstração. Fica só na memória da aba (sem localStorage):
// recarregar a página volta para os dados reais. ?demo=1 na URL liga direto.
// Ligada, o api.ts responde com dados de exemplo e recusa gravações, então
// nada fictício entra no banco.
const Ctx = createContext<{ demo: boolean; setDemo: (v: boolean) => void }>({ demo: false, setDemo: () => {} });

export function DemoProvider({ children }: { children: ReactNode }) {
  const [demo, setDemo] = useState(() => new URLSearchParams(window.location.search).get("demo") === "1");
  // Atualiza na renderização, antes de as páginas filhas buscarem dados
  setModoDemo(demo);
  return <Ctx.Provider value={{ demo, setDemo }}>{children}</Ctx.Provider>;
}

export const useDemo = () => useContext(Ctx);
