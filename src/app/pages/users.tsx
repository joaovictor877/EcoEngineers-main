import { useEffect, useMemo, useState } from "react";
import {
  UserPlus, Search, Pencil, KeyRound, Trash2, X, Check, Eye, EyeOff, RefreshCw,
  ShieldCheck, LineChart, HardHat, Copy, Wand2,
} from "lucide-react";
import { toast } from "sonner";
import api from "../lib/api";
import { ALL_NAV } from "../components/layout";
import { canAccess, useCurrentUser } from "../lib/useCurrentUser";
import type { UserRole } from "../lib/useCurrentUser";

interface Usuario {
  id: number;
  nome: string;
  email: string;
  perfil: UserRole;
  cargo: string;
  setor: string;
  ativo: boolean;
  ultimo_acesso: string | null;
  criado_em: string | null;
  validacoes: number;
}

// Identidade de cada perfil: cor, ícone e o que ele faz no dia a dia.
const PERFIS: Record<UserRole, { nome: string; resumo: string; cor: string; claro: string; Icon: React.ElementType }> = {
  admin: {
    nome: "Administrador",
    resumo: "Vê e configura tudo, inclusive usuários, cadastros e câmeras.",
    cor: "#9F2D3F", claro: "#F8E9EC", Icon: ShieldCheck,
  },
  gestor: {
    nome: "Gestor Ambiental",
    resumo: "Acompanha clientes, relatórios e a análise do processo.",
    cor: "#00695C", claro: "#E2F2EF", Icon: LineChart,
  },
  operador: {
    nome: "Operador ESG",
    resumo: "Opera a esteira, o posto de validação e registra materiais.",
    cor: "#1E5AA8", claro: "#E6EEF8", Icon: HardHat,
  },
};
const ORDEM: UserRole[] = ["admin", "gestor", "operador"];

const iniciais = (nome: string) =>
  nome.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("") || "?";

function quando(data: string | null) {
  if (!data) return "Nunca entrou";
  const ms = Date.now() - new Date(data).getTime();
  const min = Math.round(ms / 60000);
  if (min < 2) return "Agora há pouco";
  if (min < 60) return `Há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `Há ${h} h`;
  const d = Math.round(h / 24);
  if (d === 1) return "Ontem";
  if (d < 30) return `Há ${d} dias`;
  return new Date(data).toLocaleDateString("pt-BR");
}

function gerarSenha() {
  const letras = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ";
  const numeros = "23456789";
  const pick = (s: string) => s[Math.floor(Math.random() * s.length)];
  let senha = "";
  for (let i = 0; i < 6; i++) senha += pick(letras);
  return `${senha}${pick(numeros)}${pick(numeros)}!`;
}

const erroApi = (e: any, padrao: string) =>
  (typeof e?.response?.data?.error === "string" && e.response.data.error) || padrao;

type Formulario = { nome: string; email: string; perfil: UserRole; cargo: string; setor: string; senha: string };
const VAZIO: Formulario = { nome: "", email: "", perfil: "operador", cargo: "", setor: "", senha: "" };

function Avatar({ u, tamanho = 40 }: { u: Pick<Usuario, "nome" | "perfil" | "ativo">; tamanho?: number }) {
  const p = PERFIS[u.perfil];
  return (
    <span
      className="inline-flex items-center justify-center rounded-full font-semibold flex-shrink-0"
      style={{
        width: tamanho, height: tamanho, fontSize: tamanho * 0.36,
        background: u.ativo ? p.claro : "#EEEEEE",
        color: u.ativo ? p.cor : "#9E9E9E",
        boxShadow: `inset 0 0 0 2px ${u.ativo ? p.cor : "#BDBDBD"}`,
      }}
      aria-hidden
    >
      {iniciais(u.nome)}
    </span>
  );
}

function PerfilTag({ perfil }: { perfil: UserRole }) {
  const p = PERFIS[perfil];
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium" style={{ background: p.claro, color: p.cor }}>
      <p.Icon className="w-3.5 h-3.5" /> {p.nome}
    </span>
  );
}

function Interruptor({ ligado, onChange, desabilitado, rotulo }: { ligado: boolean; onChange: () => void; desabilitado?: boolean; rotulo: string }) {
  return (
    <button
      type="button" role="switch" aria-checked={ligado} aria-label={rotulo} title={desabilitado ? "Você não pode desativar o seu próprio acesso" : rotulo}
      onClick={onChange} disabled={desabilitado}
      className={`relative w-10 h-6 rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2E7D32] focus-visible:ring-offset-2 disabled:opacity-40 disabled:cursor-not-allowed ${ligado ? "bg-[#2E7D32]" : "bg-gray-300"}`}
    >
      <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${ligado ? "translate-x-4" : ""}`} />
    </button>
  );
}

export function Users() {
  const eu = useCurrentUser();
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [busca, setBusca] = useState("");
  const [filtroPerfil, setFiltroPerfil] = useState<UserRole | "todos">("todos");
  const [mostrarInativos, setMostrarInativos] = useState(true);

  const [editando, setEditando] = useState<Usuario | null>(null);
  const [modalAberto, setModalAberto] = useState(false);
  const [form, setForm] = useState<Formulario>(VAZIO);
  const [verSenha, setVerSenha] = useState(false);
  const [salvando, setSalvando] = useState(false);

  const [senhaDe, setSenhaDe] = useState<Usuario | null>(null);
  const [novaSenha, setNovaSenha] = useState("");
  const [removerQuem, setRemoverQuem] = useState<Usuario | null>(null);

  const carregar = async () => {
    setCarregando(true);
    try {
      const { data } = await api.get<Usuario[]>("/api/usuarios");
      setUsuarios(data);
    } catch (e) {
      toast.error(erroApi(e, "Não foi possível carregar os usuários."));
    } finally {
      setCarregando(false);
    }
  };
  useEffect(() => { carregar(); }, []);

  const telas = useMemo(() => ALL_NAV.map((n) => ({ ...n, acesso: ORDEM.map((r) => canAccess(r, n.path)) })), []);

  const contagem = useMemo(() => {
    const c: Record<UserRole, number> = { admin: 0, gestor: 0, operador: 0 };
    usuarios.forEach((u) => { if (u.ativo) c[u.perfil]++; });
    return c;
  }, [usuarios]);

  const lista = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return usuarios.filter((u) =>
      (filtroPerfil === "todos" || u.perfil === filtroPerfil) &&
      (mostrarInativos || u.ativo) &&
      (!q || [u.nome, u.email, u.cargo, u.setor].some((t) => t.toLowerCase().includes(q)))
    );
  }, [usuarios, busca, filtroPerfil, mostrarInativos]);

  const inativos = usuarios.filter((u) => !u.ativo).length;

  const abrirNovo = (perfil: UserRole = "operador") => {
    setEditando(null);
    setForm({ ...VAZIO, perfil, senha: gerarSenha() });
    setVerSenha(true);
    setModalAberto(true);
  };
  const abrirEdicao = (u: Usuario) => {
    setEditando(u);
    setForm({ nome: u.nome, email: u.email, perfil: u.perfil, cargo: u.cargo, setor: u.setor, senha: "" });
    setModalAberto(true);
  };

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvando(true);
    try {
      if (editando) {
        const { data } = await api.put<Usuario>(`/api/usuarios/${editando.id}`, {
          nome: form.nome, email: form.email, perfil: form.perfil, cargo: form.cargo, setor: form.setor,
        });
        setUsuarios((l) => l.map((u) => (u.id === data.id ? { ...data, validacoes: u.validacoes } : u)));
        toast.success(`${data.nome} atualizado.`);
      } else {
        const { data } = await api.post<Usuario>("/api/usuarios", form);
        setUsuarios((l) => [data, ...l]);
        navigator.clipboard?.writeText(`E-mail: ${form.email}\nSenha: ${form.senha}`).catch(() => {});
        toast.success(`${data.nome} criado. E-mail e senha copiados para enviar a ele.`);
      }
      setModalAberto(false);
    } catch (err) {
      toast.error(erroApi(err, "Não foi possível salvar o usuário."));
    } finally {
      setSalvando(false);
    }
  };

  const alternarAtivo = async (u: Usuario) => {
    const ativo = !u.ativo;
    setUsuarios((l) => l.map((x) => (x.id === u.id ? { ...x, ativo } : x)));
    try {
      await api.put(`/api/usuarios/${u.id}`, { ativo });
      toast.success(ativo ? `${u.nome} pode entrar de novo.` : `${u.nome} não consegue mais entrar.`);
    } catch (err) {
      setUsuarios((l) => l.map((x) => (x.id === u.id ? { ...x, ativo: u.ativo } : x)));
      toast.error(erroApi(err, "Não foi possível mudar o acesso."));
    }
  };

  const redefinirSenha = async () => {
    if (!senhaDe) return;
    setSalvando(true);
    try {
      await api.put(`/api/usuarios/${senhaDe.id}/senha`, { senha: novaSenha });
      navigator.clipboard?.writeText(novaSenha).catch(() => {});
      toast.success(`Senha de ${senhaDe.nome} redefinida e copiada.`);
      setSenhaDe(null);
    } catch (err) {
      toast.error(erroApi(err, "Não foi possível redefinir a senha."));
    } finally {
      setSalvando(false);
    }
  };

  const remover = async () => {
    if (!removerQuem) return;
    setSalvando(true);
    try {
      await api.delete(`/api/usuarios/${removerQuem.id}`);
      setUsuarios((l) => l.filter((u) => u.id !== removerQuem.id));
      toast.success(`${removerQuem.nome} removido.`);
      setRemoverQuem(null);
    } catch (err) {
      toast.error(erroApi(err, "Não foi possível remover."));
    } finally {
      setSalvando(false);
    }
  };

  const campo = "w-full px-3.5 py-2.5 rounded-lg bg-[#F5F5F5] border border-transparent focus:border-[#2E7D32] focus:bg-white focus:outline-none text-sm text-[#424242] transition-colors";

  return (
    <div className="p-4 lg:p-8 max-w-[1400px]">
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl lg:text-3xl font-bold text-[#424242] mb-1">Usuários</h1>
          <p className="text-[#717182]">Quem entra no sistema e o que cada pessoa consegue ver.</p>
        </div>
        <div className="flex gap-2">
          <button onClick={carregar} className="p-2.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-[#717182]" title="Atualizar lista" aria-label="Atualizar lista">
            <RefreshCw className={`w-4 h-4 ${carregando ? "animate-spin" : ""}`} />
          </button>
          <button onClick={() => abrirNovo()} className="bg-[#2E7D32] hover:bg-[#1B5E20] text-white px-5 py-2.5 rounded-lg text-sm font-semibold flex items-center gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2E7D32] focus-visible:ring-offset-2">
            <UserPlus className="w-4 h-4" /> Novo usuário
          </button>
        </div>
      </div>

      {/* Mapa de acesso: os 3 perfis lado a lado com as telas que cada um vê */}
      <section className="bg-white rounded-2xl border border-gray-100 shadow-sm mb-8 overflow-hidden" aria-labelledby="mapa-acesso">
        <div className="px-5 lg:px-6 pt-5 pb-4 flex flex-col md:flex-row md:items-baseline justify-between gap-1">
          <h2 id="mapa-acesso" className="text-lg font-semibold text-[#424242]">Mapa de acesso</h2>
          <p className="text-sm text-[#717182]">Cada perfil abre só as telas marcadas.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm border-collapse">
            <thead>
              <tr>
                <th className="w-[34%]" />
                {ORDEM.map((r) => {
                  const p = PERFIS[r];
                  return (
                    <th key={r} className="px-3 pb-4 align-bottom text-left font-normal">
                      <button
                        onClick={() => setFiltroPerfil(filtroPerfil === r ? "todos" : r)}
                        className={`w-full text-left rounded-xl p-3.5 border-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2`}
                        style={{ borderColor: filtroPerfil === r ? p.cor : "transparent", background: p.claro }}
                        aria-pressed={filtroPerfil === r}
                        title={`Mostrar só ${p.nome}`}
                      >
                        <span className="flex items-center justify-between">
                          <span className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-white" style={{ background: p.cor }}>
                            <p.Icon className="w-5 h-5" />
                          </span>
                          <span className="text-3xl font-bold tabular-nums" style={{ color: p.cor }}>{contagem[r]}</span>
                        </span>
                        <span className="block mt-2.5 font-semibold" style={{ color: p.cor }}>{p.nome}</span>
                        <span className="block text-xs text-[#5F6368] mt-0.5 leading-snug">{p.resumo}</span>
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {telas.map((t) => (
                <tr key={t.path} className="border-t border-gray-100">
                  <td className="px-5 lg:px-6 py-2.5 text-[#424242]">
                    <span className="inline-flex items-center gap-2.5"><t.icon className="w-4 h-4 text-[#9E9E9E]" /> {t.label}</span>
                  </td>
                  {t.acesso.map((ok, i) => (
                    <td key={ORDEM[i]} className="px-3 py-2.5">
                      {ok ? (
                        <span className="inline-flex items-center justify-center w-6 h-6 rounded-full" style={{ background: PERFIS[ORDEM[i]].cor }} aria-label="tem acesso">
                          <Check className="w-3.5 h-3.5 text-white" strokeWidth={3} />
                        </span>
                      ) : (
                        <span className="inline-block w-6 h-6 rounded-full border-2 border-dashed border-gray-200" aria-label="sem acesso" />
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Lista de pessoas */}
      <section className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden" aria-labelledby="pessoas">
        <div className="px-5 lg:px-6 py-4 flex flex-col lg:flex-row lg:items-center gap-3 border-b border-gray-100">
          <h2 id="pessoas" className="text-lg font-semibold text-[#424242] lg:mr-auto">
            Pessoas <span className="text-[#9E9E9E] font-normal">({lista.length} de {usuarios.length})</span>
          </h2>
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#9E9E9E]" />
            <input
              value={busca} onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar nome, e-mail ou setor"
              className="w-full lg:w-72 pl-9 pr-3 py-2 rounded-lg bg-[#F5F5F5] border border-transparent focus:border-[#2E7D32] focus:bg-white focus:outline-none text-sm"
              aria-label="Buscar usuário"
            />
          </div>
          <div className="flex gap-1 bg-[#F5F5F5] rounded-lg p-1 overflow-x-auto" role="group" aria-label="Filtrar por perfil">
            {(["todos", ...ORDEM] as const).map((r) => (
              <button
                key={r} onClick={() => setFiltroPerfil(r)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${filtroPerfil === r ? "bg-white text-[#424242] shadow-sm" : "text-[#717182] hover:text-[#424242]"}`}
              >
                {r === "todos" ? "Todos" : PERFIS[r].nome}
              </button>
            ))}
          </div>
          {inativos > 0 && (
            <label className="flex items-center gap-2 text-xs text-[#717182] cursor-pointer whitespace-nowrap">
              <input type="checkbox" checked={mostrarInativos} onChange={(e) => setMostrarInativos(e.target.checked)} className="accent-[#2E7D32]" />
              Mostrar desativados ({inativos})
            </label>
          )}
        </div>

        {carregando && usuarios.length === 0 ? (
          <div className="divide-y divide-gray-100">
            {[0, 1, 2].map((i) => (
              <div key={i} className="px-6 py-4 flex items-center gap-4 animate-pulse">
                <span className="w-10 h-10 rounded-full bg-gray-100" />
                <span className="h-3 w-48 rounded bg-gray-100" />
              </div>
            ))}
          </div>
        ) : lista.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-[#424242] font-medium">
              {usuarios.length === 0 ? "Ninguém cadastrado ainda." : "Nenhuma pessoa encontrada com esse filtro."}
            </p>
            <p className="text-sm text-[#717182] mt-1">
              {usuarios.length === 0 ? "Cadastre a equipe para cada um entrar com o próprio e-mail." : "Limpe a busca ou escolha outro perfil."}
            </p>
            {usuarios.length === 0 && (
              <button onClick={() => abrirNovo()} className="mt-4 bg-[#2E7D32] hover:bg-[#1B5E20] text-white px-4 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2">
                <UserPlus className="w-4 h-4" /> Novo usuário
              </button>
            )}
          </div>
        ) : (
          <ul className="divide-y divide-gray-100">
            {lista.map((u) => {
              const souEu = u.id === eu?.id;
              return (
                <li key={u.id} className={`px-5 lg:px-6 py-4 grid grid-cols-[auto_1fr_auto] lg:grid-cols-[auto_minmax(0,2.2fr)_minmax(0,1.4fr)_minmax(0,1.3fr)_minmax(0,1fr)_auto_auto] items-center gap-x-4 gap-y-2 ${u.ativo ? "" : "bg-gray-50/70"}`}>
                  <Avatar u={u} />
                  <div className="min-w-0">
                    <p className={`font-semibold truncate ${u.ativo ? "text-[#424242]" : "text-[#9E9E9E]"}`}>
                      {u.nome} {souEu && <span className="ml-1 text-xs font-medium text-[#2E7D32] bg-[#E8F5E9] px-1.5 py-0.5 rounded">você</span>}
                    </p>
                    <p className="text-sm text-[#717182] truncate">{u.email}</p>
                  </div>
                  <div className="lg:hidden col-start-3 row-start-1">
                    <Interruptor ligado={u.ativo} onChange={() => alternarAtivo(u)} desabilitado={souEu} rotulo={u.ativo ? `Desativar ${u.nome}` : `Reativar ${u.nome}`} />
                  </div>
                  <div className="col-span-3 lg:col-span-1 flex flex-wrap items-center gap-2">
                    <PerfilTag perfil={u.perfil} />
                    {!u.ativo && <span className="text-xs font-medium text-[#9E9E9E] border border-gray-200 px-2 py-0.5 rounded-full">desativado</span>}
                  </div>
                  <div className="hidden lg:block min-w-0 text-sm">
                    <p className="text-[#424242] truncate">{u.cargo || <span className="text-[#BDBDBD]">sem cargo</span>}</p>
                    <p className="text-[#717182] truncate text-xs">{u.setor || "sem setor"}</p>
                  </div>
                  <div className="hidden lg:block text-sm">
                    <p className="text-[#424242]">{quando(u.ultimo_acesso)}</p>
                    <p className="text-xs text-[#717182]">{u.validacoes} {u.validacoes === 1 ? "validação" : "validações"}</p>
                  </div>
                  <div className="hidden lg:block">
                    <Interruptor ligado={u.ativo} onChange={() => alternarAtivo(u)} desabilitado={souEu} rotulo={u.ativo ? `Desativar ${u.nome}` : `Reativar ${u.nome}`} />
                  </div>
                  <div className="col-span-3 lg:col-span-1 flex items-center gap-1 justify-end">
                    <button onClick={() => abrirEdicao(u)} className="p-2 rounded-lg hover:bg-gray-100 text-[#717182] hover:text-[#424242]" title="Editar" aria-label={`Editar ${u.nome}`}>
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button onClick={() => { setSenhaDe(u); setNovaSenha(gerarSenha()); }} className="p-2 rounded-lg hover:bg-gray-100 text-[#717182] hover:text-[#424242]" title="Redefinir senha" aria-label={`Redefinir senha de ${u.nome}`}>
                      <KeyRound className="w-4 h-4" />
                    </button>
                    <button onClick={() => setRemoverQuem(u)} disabled={souEu} className="p-2 rounded-lg hover:bg-red-50 text-[#717182] hover:text-red-600 disabled:opacity-30 disabled:hover:bg-transparent disabled:cursor-not-allowed" title={souEu ? "Você não pode remover o seu próprio usuário" : "Remover"} aria-label={`Remover ${u.nome}`}>
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Criar / editar */}
      {modalAberto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="titulo-form">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => !salvando && setModalAberto(false)} />
          <form onSubmit={salvar} className="relative bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center gap-3 px-6 pt-6 pb-4">
              <Avatar u={{ nome: form.nome || "?", perfil: form.perfil, ativo: true }} tamanho={44} />
              <div className="mr-auto min-w-0">
                <h2 id="titulo-form" className="text-lg font-bold text-[#424242] truncate">{editando ? `Editar ${editando.nome}` : "Novo usuário"}</h2>
                <p className="text-sm text-[#717182]">{editando ? "Mude os dados ou o perfil de acesso." : "A pessoa entra com este e-mail e a senha abaixo."}</p>
              </div>
              <button type="button" onClick={() => setModalAberto(false)} className="p-2 rounded-lg hover:bg-gray-100" aria-label="Fechar">
                <X className="w-5 h-5 text-[#717182]" />
              </button>
            </div>

            <div className="px-6 pb-6 space-y-5">
              <div className="grid sm:grid-cols-2 gap-4">
                <label className="block sm:col-span-2">
                  <span className="block text-sm font-medium text-[#424242] mb-1.5">Nome completo</span>
                  <input className={campo} value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} required autoFocus placeholder="Maria Souza" />
                </label>
                <label className="block sm:col-span-2">
                  <span className="block text-sm font-medium text-[#424242] mb-1.5">E-mail de acesso</span>
                  <input className={campo} type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required placeholder="maria@ecoengineers.com" />
                </label>
                <label className="block">
                  <span className="block text-sm font-medium text-[#424242] mb-1.5">Cargo</span>
                  <input className={campo} value={form.cargo} onChange={(e) => setForm({ ...form, cargo: e.target.value })} placeholder="Operadora de esteira" />
                </label>
                <label className="block">
                  <span className="block text-sm font-medium text-[#424242] mb-1.5">Setor</span>
                  <input className={campo} value={form.setor} onChange={(e) => setForm({ ...form, setor: e.target.value })} placeholder="Expedição" />
                </label>
              </div>

              <fieldset>
                <legend className="block text-sm font-medium text-[#424242] mb-2">Perfil de acesso</legend>
                <div className="grid sm:grid-cols-3 gap-2">
                  {ORDEM.map((r) => {
                    const p = PERFIS[r];
                    const sel = form.perfil === r;
                    const qtd = ALL_NAV.filter((n) => canAccess(r, n.path)).length;
                    const bloqueado = !!editando && editando.id === eu?.id && r !== "admin";
                    return (
                      <label
                        key={r}
                        className={`relative rounded-xl p-3 border-2 cursor-pointer transition-colors ${bloqueado ? "opacity-40 cursor-not-allowed" : ""}`}
                        style={{ borderColor: sel ? p.cor : "#EEEEEE", background: sel ? p.claro : "white" }}
                      >
                        <input type="radio" name="perfil" value={r} checked={sel} disabled={bloqueado} onChange={() => setForm({ ...form, perfil: r })} className="sr-only" />
                        <p.Icon className="w-5 h-5 mb-1.5" style={{ color: p.cor }} />
                        <span className="block text-sm font-semibold" style={{ color: sel ? p.cor : "#424242" }}>{p.nome}</span>
                        <span className="block text-xs text-[#717182]">{qtd} de {ALL_NAV.length} telas</span>
                        {sel && <Check className="w-4 h-4 absolute top-3 right-3" style={{ color: p.cor }} strokeWidth={3} />}
                      </label>
                    );
                  })}
                </div>
                <p className="text-xs text-[#717182] mt-2">{PERFIS[form.perfil].resumo}</p>
              </fieldset>

              {!editando && (
                <label className="block">
                  <span className="block text-sm font-medium text-[#424242] mb-1.5">Senha inicial</span>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <input
                        className={`${campo} pr-10 font-mono`} type={verSenha ? "text" : "password"} value={form.senha}
                        onChange={(e) => setForm({ ...form, senha: e.target.value })} required minLength={6}
                      />
                      <button type="button" onClick={() => setVerSenha((v) => !v)} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9E9E9E] hover:text-[#424242]" aria-label={verSenha ? "Esconder senha" : "Mostrar senha"}>
                        {verSenha ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    <button type="button" onClick={() => { setForm({ ...form, senha: gerarSenha() }); setVerSenha(true); }} className="px-3 rounded-lg border border-gray-200 hover:bg-gray-50 text-sm text-[#424242] inline-flex items-center gap-1.5" title="Gerar outra senha">
                      <Wand2 className="w-4 h-4" /> Gerar
                    </button>
                  </div>
                  <span className="block text-xs text-[#717182] mt-1.5">Ao criar, o e-mail e a senha são copiados para você mandar à pessoa.</span>
                </label>
              )}
            </div>

            <div className="flex gap-3 px-6 py-4 border-t border-gray-100 bg-gray-50/60 rounded-b-2xl">
              <button type="button" onClick={() => setModalAberto(false)} disabled={salvando} className="flex-1 py-2.5 rounded-lg border border-gray-200 bg-white text-sm font-medium text-[#424242] hover:bg-gray-50">
                Cancelar
              </button>
              <button type="submit" disabled={salvando} className="flex-1 py-2.5 rounded-lg bg-[#2E7D32] hover:bg-[#1B5E20] text-white text-sm font-semibold disabled:opacity-60 inline-flex items-center justify-center gap-2">
                {salvando && <RefreshCw className="w-4 h-4 animate-spin" />}
                {editando ? "Salvar alterações" : "Criar usuário"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Redefinir senha */}
      {senhaDe && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="titulo-senha">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => !salvando && setSenhaDe(null)} />
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
            <div className="flex items-center gap-3 mb-4">
              <Avatar u={senhaDe} />
              <div>
                <h2 id="titulo-senha" className="text-lg font-bold text-[#424242]">Nova senha para {senhaDe.nome.split(" ")[0]}</h2>
                <p className="text-sm text-[#717182]">A senha antiga para de funcionar na hora.</p>
              </div>
            </div>
            <div className="flex gap-2">
              <input className={`${campo} font-mono`} value={novaSenha} onChange={(e) => setNovaSenha(e.target.value)} minLength={6} aria-label="Nova senha" />
              <button type="button" onClick={() => setNovaSenha(gerarSenha())} className="px-3 rounded-lg border border-gray-200 hover:bg-gray-50" title="Gerar outra senha" aria-label="Gerar outra senha">
                <Wand2 className="w-4 h-4 text-[#424242]" />
              </button>
              <button type="button" onClick={() => { navigator.clipboard?.writeText(novaSenha); toast.success("Senha copiada."); }} className="px-3 rounded-lg border border-gray-200 hover:bg-gray-50" title="Copiar" aria-label="Copiar senha">
                <Copy className="w-4 h-4 text-[#424242]" />
              </button>
            </div>
            <div className="flex gap-3 mt-6">
              <button onClick={() => setSenhaDe(null)} disabled={salvando} className="flex-1 py-2.5 rounded-lg border border-gray-200 text-sm font-medium text-[#424242] hover:bg-gray-50">Cancelar</button>
              <button onClick={redefinirSenha} disabled={salvando || novaSenha.length < 6} className="flex-1 py-2.5 rounded-lg bg-[#2E7D32] hover:bg-[#1B5E20] text-white text-sm font-semibold disabled:opacity-60">
                Redefinir senha
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Remover */}
      {removerQuem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="alertdialog" aria-modal="true" aria-labelledby="titulo-remover">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => !salvando && setRemoverQuem(null)} />
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
            <h2 id="titulo-remover" className="text-lg font-bold text-[#424242]">Remover {removerQuem.nome}?</h2>
            <p className="text-sm text-[#717182] mt-2">
              O usuário some da lista e não consegue mais entrar. Se a ideia é só bloquear por um tempo, use o botão de ativo e o histórico fica guardado.
            </p>
            <div className="flex gap-3 mt-6">
              <button onClick={() => setRemoverQuem(null)} disabled={salvando} className="flex-1 py-2.5 rounded-lg border border-gray-200 text-sm font-medium text-[#424242] hover:bg-gray-50">Cancelar</button>
              {removerQuem.ativo && (
                <button onClick={() => { alternarAtivo(removerQuem); setRemoverQuem(null); }} disabled={salvando} className="flex-1 py-2.5 rounded-lg border border-gray-200 text-sm font-medium text-[#424242] hover:bg-gray-50">Só desativar</button>
              )}
              <button onClick={remover} disabled={salvando} className="flex-1 py-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-semibold disabled:opacity-60">Remover</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
