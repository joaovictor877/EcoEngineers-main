import { useCallback, useEffect, useRef, useState } from "react";
import {
  Power, PowerOff, Pause, Play, Scale, Cog, Camera, AlertTriangle, XOctagon,
  RefreshCw, Package, Clock, Loader2, Wifi, WifiOff,
} from "lucide-react";
import { toast } from "sonner";
import api, { API_URL } from "../lib/api";
import { socket } from "../lib/socket";

type Estado = "desligada" | "andando" | "conferindo" | "parada_alerta" | "pausada";
type Etapa = null | "pesando" | "fotografando" | "analisando";
type Led = "apagado" | "verde" | "laranja" | "vermelho";
type Severidade = "verde" | "laranja" | "vermelho";

interface Caixa {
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

interface EsteiraState {
  ligada: boolean;
  estado: Estado;
  etapa: Etapa;
  led: Led;
  motor_cmd: "andar" | "parar";
  alerta_severidade: null | "laranja" | "vermelho";
  alerta_texto: string | null;
  turno_id: number | null;
  dispositivos: {
    motor: { online: boolean; rodando: boolean; sensor: boolean; visto_em: number | null };
    balanca: { online: boolean; peso: number | null; estavel: boolean; visto_em: number | null };
  };
  posto: { id: number; nome: string; camera_id: number | null; camera_nome: string | null } | null;
  turno: { id: number; iniciado_em: string; caixas: number; verdes: number; laranjas: number; vermelhos: number } | null;
  ultima: Caixa | null;
  ultimas: Caixa[];
}

type Acao = "ligar" | "desligar" | "pausar" | "retomar" | "zerar-balanca";

const kg = (v: number | string | null | undefined) =>
  v === null || v === undefined || v === "" || isNaN(Number(v)) ? "—" : Number(v).toFixed(3);

const hora = (s: string | null | undefined) => {
  if (!s) return "—";
  const d = new Date(s);
  return isNaN(d.getTime()) ? "—" : d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
};

const ETAPA_TEXTO: Record<Exclude<Etapa, null>, string> = {
  pesando: "Pesando…",
  fotografando: "Fotografando…",
  analisando: "Analisando com IA…",
};

/** Severidade efetiva da caixa (cai no resultado quando severidade vier nula). */
const sevCaixa = (c: Caixa): Severidade =>
  c.severidade ?? (c.resultado === "aprovado" ? "verde" : "vermelho");

const SEV_STYLE: Record<Severidade, { card: string; dot: string; texto: string; label: string }> = {
  verde:    { card: "border-green-300 bg-green-50",   dot: "bg-green-500",  texto: "text-green-800",  label: "Aprovada" },
  laranja:  { card: "border-orange-300 bg-orange-50", dot: "bg-orange-500", texto: "text-orange-800", label: "Divergência" },
  vermelho: { card: "border-red-300 bg-red-50",       dot: "bg-red-500",    texto: "text-red-800",    label: "Erro grave" },
};

function destinoCaixa(c: Caixa) {
  const partes: string[] = [];
  if (c.cliente_nome) partes.push(c.cliente_nome);
  if (c.lote_codigo) partes.push(`lote ${c.lote_codigo}`);
  if (c.volume != null) partes.push(`caixa ${c.volume}${c.volumes_total != null ? `/${c.volumes_total}` : ""}`);
  return partes.join(" · ");
}

function statusInfo(s: EsteiraState): { label: string; sub: string | null; cls: string } {
  switch (s.estado) {
    case "desligada":
      return { label: "Desligada", sub: null, cls: "bg-gray-100 text-gray-700 border-gray-200" };
    case "andando":
      return { label: "Andando", sub: "Aguardando a próxima caixa", cls: "bg-green-100 text-green-800 border-green-200" };
    case "conferindo":
      return {
        label: "Conferindo caixa",
        sub: s.etapa ? ETAPA_TEXTO[s.etapa] : "Conferindo…",
        cls: "bg-blue-100 text-blue-800 border-blue-200",
      };
    case "parada_alerta":
      return s.alerta_severidade === "vermelho"
        ? { label: "Parada — alerta", sub: "Erro grave", cls: "bg-red-100 text-red-800 border-red-200" }
        : { label: "Parada — alerta", sub: "Divergência", cls: "bg-orange-100 text-orange-800 border-orange-200" };
    case "pausada":
      return { label: "Pausada", sub: "Aperte Retomar para continuar", cls: "bg-amber-100 text-amber-800 border-amber-200" };
    default:
      return { label: String(s.estado), sub: null, cls: "bg-gray-100 text-gray-700 border-gray-200" };
  }
}

function LedLamp({ cor, aceso }: { cor: Exclude<Led, "apagado">; aceso: boolean }) {
  const on: Record<typeof cor, string> = {
    verde: "bg-green-500 shadow-[0_0_18px_4px_rgba(34,197,94,0.7)]",
    laranja: "bg-orange-500 shadow-[0_0_18px_4px_rgba(249,115,22,0.7)]",
    vermelho: "bg-red-600 shadow-[0_0_18px_4px_rgba(220,38,38,0.7)]",
  };
  const off: Record<typeof cor, string> = {
    verde: "bg-green-900/20",
    laranja: "bg-orange-900/20",
    vermelho: "bg-red-900/20",
  };
  const nome = cor.charAt(0).toUpperCase() + cor.slice(1);
  return (
    <div className="flex flex-col items-center gap-1.5">
      <div
        role="img"
        aria-label={`LED ${cor} ${aceso ? "aceso" : "apagado"}`}
        className={`w-12 h-12 lg:w-14 lg:h-14 rounded-full border-2 border-white ring-1 ring-gray-200 transition-all ${aceso ? on[cor] : off[cor]}`}
      />
      <span className={`text-xs ${aceso ? "font-semibold text-[#424242]" : "text-[#717182]"}`}>{nome}</span>
    </div>
  );
}

function OnlineBadge({ online }: { online: boolean }) {
  return online ? (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-green-100 text-green-700 text-xs font-medium">
      <Wifi className="w-3 h-3" aria-hidden="true" /> online
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-100 text-red-700 text-xs font-medium">
      <WifiOff className="w-3 h-3" aria-hidden="true" /> offline
    </span>
  );
}

function BotaoAcao({
  onClick, disabled, children, variante, destaque = false, ariaLabel,
}: {
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
  variante: "verde" | "vermelho" | "ambar" | "azul" | "secundario";
  destaque?: boolean;
  ariaLabel?: string;
}) {
  const cores: Record<typeof variante, string> = {
    verde: "bg-[#2E7D32] hover:bg-[#1B5E20] text-white",
    vermelho: "bg-red-600 hover:bg-red-700 text-white",
    ambar: "bg-amber-500 hover:bg-amber-600 text-white",
    azul: "bg-blue-600 hover:bg-blue-700 text-white",
    secundario: "bg-white hover:bg-gray-50 text-[#424242] border border-gray-300",
  };
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      className={`flex items-center justify-center gap-2 rounded-xl font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed min-h-[56px] px-5 ${
        destaque ? "text-lg min-h-[72px] sm:col-span-2 shadow-md" : "text-base"
      } ${cores[variante]}`}
    >
      {children}
    </button>
  );
}

function CaixaThumb({ url, alt, className }: { url: string; alt: string; className: string }) {
  const [erro, setErro] = useState(false);
  if (erro) return null;
  return (
    <a href={`${API_URL}${url}`} target="_blank" rel="noreferrer" className="shrink-0">
      <img src={`${API_URL}${url}`} alt={alt} className={className} onError={() => setErro(true)} />
    </a>
  );
}

export function Esteira() {
  const [state, setState] = useState<EsteiraState | null>(null);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState<Acao | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const carregar = useCallback(async () => {
    try {
      const r = await api.get<EsteiraState>("/api/esteira");
      setState(r.data);
      setErro(null);
    } catch (e: any) {
      setErro(e?.response?.data?.error || "Não foi possível carregar o estado da esteira.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    carregar();
    const agendar = () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => { carregar(); }, 300);
    };
    const intervalo = setInterval(carregar, 3000);
    socket.connect();
    socket.on("esteira_estado", agendar);
    socket.on("validacao_concluida", agendar);
    return () => {
      clearInterval(intervalo);
      if (debounceRef.current) clearTimeout(debounceRef.current);
      socket.off("esteira_estado", agendar);
      socket.off("validacao_concluida", agendar);
      socket.disconnect();
    };
  }, [carregar]);

  const executar = async (acao: Acao) => {
    if (acao === "desligar" && !window.confirm("Desligar a esteira e encerrar o turno?")) return;
    setEnviando(acao);
    try {
      const r = await api.post<EsteiraState>(`/api/esteira/${acao}`);
      if (r.data && typeof r.data === "object" && "estado" in r.data) setState(r.data);
      else carregar();
      const msg: Record<Acao, string> = {
        ligar: "Esteira ligada",
        desligar: "Esteira desligada e turno encerrado",
        pausar: "Esteira pausada",
        retomar: "Esteira retomada",
        "zerar-balanca": "Balança zerada",
      };
      toast.success(msg[acao]);
    } catch (e: any) {
      toast.error(e?.response?.data?.error || "Não foi possível executar o comando.");
    } finally {
      setEnviando(null);
    }
  };

  if (loading && !state) {
    return (
      <div className="p-4 lg:p-8">
        <h1 className="text-2xl lg:text-3xl font-bold text-[#424242] mb-1">Esteira</h1>
        <div className="flex items-center gap-2 text-[#717182] mt-8" role="status">
          <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" /> Carregando estado da esteira…
        </div>
      </div>
    );
  }

  if (!state) {
    return (
      <div className="p-4 lg:p-8">
        <h1 className="text-2xl lg:text-3xl font-bold text-[#424242] mb-1">Esteira</h1>
        <div className="mt-6 bg-white rounded-xl shadow-sm border border-red-200 p-6" role="alert">
          <p className="text-red-700 font-medium mb-4">{erro || "Erro ao carregar a esteira."}</p>
          <button
            type="button"
            onClick={() => { setLoading(true); carregar(); }}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#2E7D32] hover:bg-[#1B5E20] text-white font-semibold"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" /> Tentar novamente
          </button>
        </div>
      </div>
    );
  }

  const s = state;
  const info = statusInfo(s);
  const ocupado = enviando !== null;
  const podeRetomar = s.estado === "parada_alerta" || s.estado === "pausada";
  const mostrarAlerta = s.estado === "parada_alerta" || !!s.alerta_texto;
  const alertaVermelho = s.alerta_severidade === "vermelho";
  const { motor, balanca } = s.dispositivos;
  const ultima = s.ultima;

  return (
    <div className="p-4 lg:p-8 space-y-4 lg:space-y-6">
      <div>
        <h1 className="text-2xl lg:text-3xl font-bold text-[#424242] mb-1">Esteira</h1>
        <p className="text-[#717182]">Controle da esteira de conferência: liga, para e mostra cada caixa conferida</p>
        {erro && (
          <p className="mt-2 text-sm text-red-600" role="alert">
            Sem conexão com o servidor — exibindo o último estado conhecido. ({erro})
          </p>
        )}
      </div>

      {/* Alerta */}
      {mostrarAlerta && (
        <div
          role="alert"
          className={`rounded-xl p-4 lg:p-5 border-2 flex gap-3 ${
            alertaVermelho ? "bg-red-600 border-red-700 text-white" : "bg-orange-500 border-orange-600 text-white"
          }`}
        >
          {alertaVermelho
            ? <XOctagon className="w-8 h-8 shrink-0" aria-hidden="true" />
            : <AlertTriangle className="w-8 h-8 shrink-0" aria-hidden="true" />}
          <div className="min-w-0">
            <p className="text-xl font-bold">{alertaVermelho ? "Erro grave" : "Divergência"}</p>
            {s.alerta_texto && <p className="text-lg mt-1 break-words">{s.alerta_texto}</p>}
            <p className="mt-2 font-medium opacity-95">Retire a caixa da esteira, confira e aperte Retomar.</p>
          </div>
        </div>
      )}

      {/* Status + LEDs + Controles */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 lg:gap-6">
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 lg:p-6 lg:col-span-2 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4 sm:justify-between">
            <div className={`rounded-xl border px-5 py-4 flex-1 ${info.cls}`} aria-live="polite">
              <p className="text-xs uppercase tracking-wide opacity-75">Estado</p>
              <p className="text-3xl font-bold leading-tight flex items-center gap-2">
                {s.estado === "conferindo" && <Loader2 className="w-6 h-6 animate-spin" aria-hidden="true" />}
                {info.label}
              </p>
              {info.sub && <p className="text-base font-medium mt-0.5">{info.sub}</p>}
            </div>
            <div className="shrink-0">
              <p className="text-xs text-[#717182] text-center mb-2">LEDs da máquina</p>
              <div className="flex gap-4 justify-center">
                <LedLamp cor="verde" aceso={s.led === "verde"} />
                <LedLamp cor="laranja" aceso={s.led === "laranja"} />
                <LedLamp cor="vermelho" aceso={s.led === "vermelho"} />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {podeRetomar && (
              <BotaoAcao variante="verde" destaque disabled={ocupado} onClick={() => executar("retomar")}>
                {enviando === "retomar" ? <Loader2 className="w-6 h-6 animate-spin" aria-hidden="true" /> : <Play className="w-6 h-6" aria-hidden="true" />}
                Retomar
              </BotaoAcao>
            )}
            {!s.ligada && (
              <BotaoAcao variante="verde" destaque disabled={ocupado} onClick={() => executar("ligar")}>
                {enviando === "ligar" ? <Loader2 className="w-6 h-6 animate-spin" aria-hidden="true" /> : <Power className="w-6 h-6" aria-hidden="true" />}
                Ligar
              </BotaoAcao>
            )}
            {s.estado === "andando" && (
              <BotaoAcao variante="ambar" disabled={ocupado} onClick={() => executar("pausar")}>
                {enviando === "pausar" ? <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" /> : <Pause className="w-5 h-5" aria-hidden="true" />}
                Pausar
              </BotaoAcao>
            )}
            {s.ligada && (
              <BotaoAcao variante="vermelho" disabled={ocupado} onClick={() => executar("desligar")}>
                {enviando === "desligar" ? <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" /> : <PowerOff className="w-5 h-5" aria-hidden="true" />}
                Desligar
              </BotaoAcao>
            )}
            <BotaoAcao
              variante="secundario"
              disabled={ocupado || s.estado === "conferindo"}
              onClick={() => executar("zerar-balanca")}
            >
              {enviando === "zerar-balanca" ? <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" /> : <Scale className="w-5 h-5" aria-hidden="true" />}
              Zerar balança
            </BotaoAcao>
          </div>
        </div>

        {/* Turno */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 lg:p-6">
          <h2 className="text-lg font-semibold text-[#424242] mb-3">Turno de hoje</h2>
          {s.turno ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg bg-gray-50 p-3">
                  <p className="text-xs text-[#717182]">Caixas</p>
                  <p className="text-2xl font-bold text-[#424242]">{s.turno.caixas}</p>
                </div>
                <div className="rounded-lg bg-green-50 p-3">
                  <p className="text-xs text-green-700">Verdes</p>
                  <p className="text-2xl font-bold text-green-800">{s.turno.verdes}</p>
                </div>
                <div className="rounded-lg bg-orange-50 p-3">
                  <p className="text-xs text-orange-700">Laranjas</p>
                  <p className="text-2xl font-bold text-orange-800">{s.turno.laranjas}</p>
                </div>
                <div className="rounded-lg bg-red-50 p-3">
                  <p className="text-xs text-red-700">Vermelhos</p>
                  <p className="text-2xl font-bold text-red-800">{s.turno.vermelhos}</p>
                </div>
              </div>
              <p className="mt-3 text-sm text-[#717182] flex items-center gap-1.5">
                <Clock className="w-4 h-4" aria-hidden="true" /> Início: {hora(s.turno.iniciado_em)}
              </p>
            </>
          ) : (
            <p className="text-[#717182]">Nenhum turno aberto. Ligue a esteira para começar.</p>
          )}
        </div>
      </div>

      {/* Dispositivos */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 lg:gap-4">
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4">
          <div className="flex items-center justify-between mb-2">
            <span className="flex items-center gap-2 font-semibold text-[#424242]">
              <Cog className={`w-5 h-5 ${motor.rodando ? "animate-spin text-[#2E7D32]" : "text-[#717182]"}`} aria-hidden="true" /> Motor
            </span>
            <OnlineBadge online={motor.online} />
          </div>
          <p className="text-sm text-[#424242]">{motor.rodando ? "girando" : "parado"}</p>
          {motor.sensor && (
            <p className="mt-1 inline-flex items-center gap-1 text-sm font-medium text-blue-700">
              <Package className="w-4 h-4" aria-hidden="true" /> caixa no sensor
            </p>
          )}
        </div>
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4">
          <div className="flex items-center justify-between mb-2">
            <span className="flex items-center gap-2 font-semibold text-[#424242]">
              <Scale className="w-5 h-5 text-[#717182]" aria-hidden="true" /> Balança
            </span>
            <OnlineBadge online={balanca.online} />
          </div>
          <p className="text-2xl font-bold text-[#424242] tabular-nums">
            {kg(balanca.peso)} <span className="text-base font-medium text-[#717182]">kg</span>
          </p>
          <p className={`text-sm ${balanca.estavel ? "text-green-700" : "text-amber-700"}`}>
            {balanca.estavel ? "estável" : "oscilando"}
          </p>
        </div>
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4">
          <div className="flex items-center gap-2 font-semibold text-[#424242] mb-2">
            <Camera className="w-5 h-5 text-[#717182]" aria-hidden="true" /> Câmera
          </div>
          {s.posto?.camera_nome ? (
            <p className="text-sm text-[#424242]">
              {s.posto.camera_nome}
              {s.posto.nome && <span className="text-[#717182]"> · {s.posto.nome}</span>}
            </p>
          ) : (
            <p className="text-sm text-amber-700">
              nenhuma câmera vinculada ao posto — vincule em Cadastros → Postos e Linhas
            </p>
          )}
        </div>
      </div>

      {/* Última caixa + lista */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-6">
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 lg:p-6">
          <h2 className="text-lg font-semibold text-[#424242] mb-3">Última caixa</h2>
          {ultima ? (() => {
            const sev = sevCaixa(ultima);
            const st = SEV_STYLE[sev];
            const destino = destinoCaixa(ultima);
            return (
              <div className={`rounded-xl border-2 p-4 ${st.card}`}>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className={`inline-flex items-center gap-2 font-bold ${st.texto}`}>
                    <span className={`w-3 h-3 rounded-full ${st.dot}`} aria-hidden="true" />
                    {st.label}
                  </span>
                  <span className="text-sm text-[#717182]">{hora(ultima.criado_em)}</span>
                </div>
                <div className="flex gap-4">
                  {ultima.imagem_url && (
                    <CaixaThumb
                      key={ultima.imagem_url}
                      url={ultima.imagem_url}
                      alt={`Foto da caixa ${ultima.produto_nome ?? ultima.id}`}
                      className="w-24 h-24 sm:w-32 sm:h-32 object-cover rounded-lg border border-white shadow-sm"
                    />
                  )}
                  <div className="min-w-0 space-y-1 text-sm text-[#424242]">
                    <p className="text-base font-semibold break-words">
                      {ultima.produto_nome || "Produto não identificado"}
                      {ultima.produto_sku && <span className="font-normal text-[#717182]"> ({ultima.produto_sku})</span>}
                    </p>
                    {destino && <p className="break-words">{destino}</p>}
                    <p>
                      Peso: <strong className="tabular-nums">{kg(ultima.peso_medido)} kg</strong>
                      {ultima.peso_esperado_kg != null && (
                        <span className="text-[#717182]">
                          {" "}· esperado {kg(ultima.peso_esperado_kg)}
                          {ultima.tolerancia_kg != null && ` ± ${kg(ultima.tolerancia_kg)}`} kg
                        </span>
                      )}
                    </p>
                    {ultima.qrcode_lido && <p className="break-all">QR lido: <span className="font-mono">{ultima.qrcode_lido}</span></p>}
                    {ultima.motivo_divergencia && (
                      <p className={`font-medium break-words ${st.texto}`}>{ultima.motivo_divergencia}</p>
                    )}
                  </div>
                </div>
              </div>
            );
          })() : (
            <p className="text-[#717182]">Nenhuma caixa conferida ainda.</p>
          )}
        </div>

        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 lg:p-6">
          <h2 className="text-lg font-semibold text-[#424242] mb-3">Últimas caixas do turno</h2>
          {(s.ultimas ?? []).length === 0 ? (
            <p className="text-[#717182]">Nenhuma caixa neste turno.</p>
          ) : (
            <ul className="divide-y divide-gray-100">
              {(s.ultimas ?? []).map((c) => {
                const st = SEV_STYLE[sevCaixa(c)];
                const destino = destinoCaixa(c);
                return (
                  <li key={c.id} className="flex items-center gap-3 py-2.5">
                    <span
                      className={`w-3 h-3 rounded-full shrink-0 ${st.dot}`}
                      role="img"
                      aria-label={st.label}
                      title={st.label}
                    />
                    {c.imagem_url && (
                      <CaixaThumb
                        key={c.imagem_url}
                        url={c.imagem_url}
                        alt={`Foto da caixa ${c.produto_nome ?? c.id}`}
                        className="w-10 h-10 object-cover rounded-md border border-gray-200"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-[#424242] truncate">{c.produto_nome || "Produto não identificado"}</p>
                      {(destino || c.motivo_divergencia) && (
                        <p className="text-xs text-[#717182] truncate">
                          {destino}
                          {destino && c.motivo_divergencia && " — "}
                          {c.motivo_divergencia && <span className={st.texto}>{c.motivo_divergencia}</span>}
                        </p>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm tabular-nums text-[#424242]">{kg(c.peso_medido)} kg</p>
                      <p className="text-xs text-[#717182]">{hora(c.criado_em)}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
