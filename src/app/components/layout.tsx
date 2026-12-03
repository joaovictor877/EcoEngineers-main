import { Outlet, NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  LayoutDashboard, FileInput, Route, FileText, Settings, ScanLine, Tags, Camera,
  BarChart3, Handshake, Factory, UsersRound, Box, Bell, FlaskConical, Wallet,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useCurrentUser, canAccess, ROLE_LABEL } from "../lib/useCurrentUser";
import { ProfileModal } from "./page-header";
import api from "../lib/api";
import { socket } from "../lib/socket";
import { bipe, getAlertPrefs, notificarSistema } from "../lib/alerts";
import { DemoProvider, useDemo } from "../lib/demo";
import { DEMO } from "../lib/demoData";
import { hojePorExtenso, iniciais } from "../lib/fmt";
import { Banner, Chip, Switch } from "./smartia/ui";

interface ValidacaoEvento {
  id: number;
  resultado: "aprovado" | "reprovado";
  resolvido?: number | boolean;
  motivo_divergencia: string | null;
  produto_nome: string | null;
  qrcode_lido: string | null;
  posto_nome?: string | null;
  cliente_nome?: string | null;
  lote_codigo?: string | null;
  volume?: number | null;
  volumes_total?: number | null;
}

// Menu principal (na ordem pedida) e as páginas de administração.
export const MAIN_NAV = [
  { path: "/",          label: "Dashboard",              icon: LayoutDashboard },
  { path: "/esteira",   label: "Esteira",                icon: Factory },
  { path: "/tracking",  label: "Validação de Expedição", icon: Route },
  { path: "/clientes",  label: "Clientes",               icon: Handshake },
  { path: "/materials", label: "Análise do Processo",    icon: BarChart3 },
  { path: "/financeiro", label: "Ganhos e Perdas",       icon: Wallet },
  { path: "/reports",   label: "Relatórios",             icon: FileText },
];
export const ADMIN_NAV = [
  { path: "/validation-station", label: "Posto de Validação", icon: ScanLine },
  { path: "/cameras",            label: "Câmeras",            icon: Camera },
  { path: "/register-waste",     label: "Registrar Material", icon: FileInput },
  { path: "/products",           label: "Cadastros",          icon: Tags },
  { path: "/usuarios",           label: "Usuários",           icon: UsersRound },
  { path: "/settings",           label: "Configurações",      icon: Settings },
];
export const ALL_NAV = [...MAIN_NAV, ...ADMIN_NAV];

// Título, subtítulo e título da aba de cada página
const PAGINAS: Record<string, [string, string]> = {
  "/": ["Dashboard", "Visão geral da conferência de expedição em tempo real"],
  "/esteira": ["Esteira", "Controle da esteira de conferência: liga, pausa e mostra cada caixa conferida"],
  "/tracking": ["Validação de Expedição", "Empacotamento → validação → envio: acompanhe e corrija antes de expedir"],
  "/clientes": ["Clientes", "Como foi cada lote enviado, o processo e a satisfação do cliente"],
  "/materials": ["Análise do Processo", "Qualidade da conferência, desempenho da IA, motivos de reprovação e desperdício"],
  "/financeiro": ["Ganhos e Perdas", "Quanto o processo economiza e quanto ainda se perde, mês a mês"],
  "/reports": ["Relatórios", "Análise de dados e exportação de relatórios"],
  "/validation-station": ["Posto de Validação", "Imagem + peso + QR code cruzados antes do despacho; caixa divergente fica retida"],
  "/cameras": ["Câmeras", "Cadastre as câmeras (RTSP como a Intelbras Mibo, ou IP HTTP) e veja a imagem ao vivo"],
  "/register-waste": ["Registrar Material", "Classificação manual pela equipe; a foto fica só como evidência"],
  "/products": ["Cadastros", "Produtos, materiais, etiquetas e postos usados na validação"],
  "/usuarios": ["Usuários", "Quem entra no sistema e o que cada pessoa consegue ver"],
  "/settings": ["Configurações", "Preferências de alertas e do sistema"],
};

export function Layout() {
  return (
    <DemoProvider>
      <Shell />
    </DemoProvider>
  );
}

function Shell() {
  const user = useCurrentUser();
  const { demo, setDemo } = useDemo();
  const location = useLocation();
  const navigate = useNavigate();
  const [perfil, setPerfil] = useState(false);

  const principal = MAIN_NAV.filter((i) => canAccess(user?.role, i.path));
  const admin = ADMIN_NAV.filter((i) => canAccess(user?.role, i.path));
  const [titulo, subtitulo] = PAGINAS[location.pathname] || ["SmartIA", ""];

  useEffect(() => {
    document.title = `${titulo} · SmartIA`;
  }, [titulo]);

  // Alerta imediato de caixa reprovada em QUALQUER tela, e contador de
  // caixas retidas (reprovações ainda não resolvidas).
  const [retidas, setRetidas] = useState(0);
  useEffect(() => {
    const atualizarContador = () =>
      api.get<{ reprovadas_abertas: number }>("/api/validacoes/stats")
        .then((r) => setRetidas(Number(r.data.reprovadas_abertas || 0)))
        .catch(() => {});
    atualizarContador();

    const onValidacao = (v: ValidacaoEvento) => {
      if (v.resultado !== "reprovado") return;
      setRetidas((n) => n + 1);
      const prefs = getAlertPrefs();
      if (!prefs.reprovacoes) return;
      const caixa = v.cliente_nome
        ? `${v.volume ?? "?"}/${v.volumes_total ?? "?"} do lote ${v.lote_codigo} (${v.cliente_nome})`
        : v.qrcode_lido || `#${v.id}`;
      const t = `Caixa ${caixa} reprovada e retida`;
      const detalhe = `${v.produto_nome ? v.produto_nome + " — " : ""}${v.motivo_divergencia || "verifique a caixa"}`;
      toast.error(t, { description: detalhe, duration: 10000 });
      if (prefs.som) bipe();
      if (document.hidden) notificarSistema(t, detalhe);
    };

    const onProcesso = (a: { nivel: "alerta" | "info"; titulo: string; mensagem: string; tipo: string }) => {
      const prefs = getAlertPrefs();
      if (!prefs.reprovacoes) return;
      if (a.nivel === "alerta") {
        toast.warning(a.titulo, { description: a.mensagem, duration: 12000 });
        if (prefs.som) bipe();
        if (document.hidden) notificarSistema(a.titulo, a.mensagem, "/clientes");
      } else {
        toast.info(a.titulo, { description: a.mensagem, duration: 6000 });
      }
    };

    socket.connect();
    socket.on("validacao_concluida", onValidacao);
    socket.on("validacao_resolvida", atualizarContador);
    socket.on("alerta_processo", onProcesso);
    return () => {
      socket.off("validacao_concluida", onValidacao);
      socket.off("validacao_resolvida", atualizarContador);
      socket.off("alerta_processo", onProcesso);
      socket.disconnect();
    };
  }, []);

  const alternarDemo = (v: boolean) => {
    setDemo(v);
    if (v) toast.info("Demonstração ligada: dados de exemplo", {
      id: "demo", duration: 7000,
      description: "Nada é gravado no banco. Recarregar a página volta para os dados reais.",
    });
    else toast.success("Demonstração desligada: dados reais do banco", { id: "demo", duration: 4000 });
  };

  const avisos = demo ? DEMO.notificacoes : retidas;
  const nome = demo ? DEMO.usuario.nome : user?.nome || user?.email || "Usuário";
  const cargo = demo ? DEMO.usuario.cargo : user?.cargo || (user?.role ? ROLE_LABEL[user.role] : "");

  const item = (i: typeof MAIN_NAV[number]) => (
    <NavLink key={i.path} to={i.path} end={i.path === "/"}>
      <i.icon aria-hidden="true" />
      <span>{i.label}</span>
      {i.path === "/tracking" && !demo && retidas > 0 && (
        <span className="sx-count" title={`${retidas} caixa(s) retida(s)`}>{retidas}</span>
      )}
    </NavLink>
  );

  return (
    <div className="sx-app">
      <aside className="sx-side">
        <div className="sx-brand">
          <span className="sx-logo"><Box aria-hidden="true" /></span>
          <div>
            <b>SmartIA</b>
            <small>Conferência de Expedição</small>
          </div>
        </div>

        <nav className="sx-nav" aria-label="Menu principal">
          <div className="sx-nav-label">Menu</div>
          {principal.map(item)}
          {admin.length > 0 && <div className="sx-nav-label">Administração</div>}
          {admin.map(item)}
        </nav>

        <div className="sx-foot">
          <button type="button" className="sx-user" onClick={() => setPerfil(true)} title="Ver perfil">
            <span className="sx-avatar">{demo ? DEMO.usuario.iniciais : iniciais(nome)}</span>
            <div>
              <b>{nome}</b>
              <small>{cargo}</small>
            </div>
          </button>
          <div className="sx-copy">© 2026 SmartIA</div>
        </div>
      </aside>

      <main className="sx-main">
        <header className="sx-top">
          <div>
            <h1>{titulo}</h1>
            {subtitulo && <p>{subtitulo}</p>}
          </div>
          <div className="sx-top-right">
            <span className="sx-date">{hojePorExtenso()}</span>
            <span title="Mostra o site com dados de EXEMPLO. Nada é gravado no banco e, ao recarregar ou sair, volta para os dados reais.">
              <Switch checked={demo} onChange={alternarDemo} label="Demonstração" />
            </span>
            {demo && <Chip icon={FlaskConical}>Visual com dados de exemplo</Chip>}
            <button type="button" className="sx-bell" onClick={() => navigate("/tracking")}
              aria-label={avisos ? `${avisos} aviso(s): abrir Validação de Expedição` : "Sem avisos"} title="Avisos">
              <Bell aria-hidden="true" size={19} />
              {avisos > 0 && <span>{avisos}</span>}
            </button>
          </div>
        </header>
        <div className="sx-page" key={`${location.pathname}-${demo}`}>
          {demo && (
            <Banner tone="warn">
              <b>Modo demonstração ligado.</b> Todos os números e cadastros desta tela são de exemplo, não vêm do banco.
              Nada do que você fizer aqui é gravado. Ao recarregar a página ou sair, o site volta para os dados reais.
            </Banner>
          )}
          <Outlet />
        </div>
      </main>

      {perfil && <ProfileModal onClose={() => setPerfil(false)} />}
    </div>
  );
}
