import { LogOut, X, Mail, Briefcase, Building2, ShieldCheck } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useCurrentUser, ROLE_LABEL } from "../lib/useCurrentUser";
import { iniciais } from "../lib/fmt";

// Perfil do usuário logado (abre pelo rodapé do menu) com o botão de sair.
export function ProfileModal({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const user = useCurrentUser();

  const sair = () => {
    localStorage.removeItem("token");
    navigate("/login");
  };

  const nome = user?.nome || user?.email || "Usuário";
  const cargo = user?.cargo || (user?.role ? ROLE_LABEL[user.role] : "");

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-label="Perfil">
      <div className="absolute inset-0 bg-[#0B1220]/50 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-white w-full sm:w-96 rounded-t-2xl sm:rounded-2xl shadow-2xl p-6 z-10">
        <button onClick={onClose} className="absolute top-4 right-4 p-1.5 rounded-full hover:bg-[#F2F5FA] text-[#64748B]" aria-label="Fechar">
          <X className="w-5 h-5" />
        </button>
        <div className="flex flex-col items-center mb-6">
          <span className="sx-avatar" style={{ width: 72, height: 72, fontSize: 24, marginBottom: 12 }}>{iniciais(nome)}</span>
          <h2 className="text-xl font-bold text-[#0F172A] text-center">{nome}</h2>
          {cargo && <span className="sx-badge info" style={{ marginTop: 8 }}>{cargo}</span>}
        </div>
        <div className="space-y-2">
          <Info icon={Mail} label="E-mail" value={user?.email || "—"} />
          <Info icon={Briefcase} label="Cargo" value={user?.cargo || "—"} />
          <Info icon={Building2} label="Setor" value={user?.setor || "—"} />
          <Info icon={ShieldCheck} label="Perfil" value={user?.role ? ROLE_LABEL[user.role] : "—"} />
        </div>
        <button onClick={sair} className="sx-btn danger" style={{ width: "100%", marginTop: 20 }}>
          <LogOut aria-hidden="true" /> Sair da conta
        </button>
      </div>
    </div>
  );
}

function Info({ icon: Icon, label, value }: { icon: React.ElementType; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3 p-3 rounded-xl bg-[#F2F5FA]">
      <span className="sx-ico blue"><Icon aria-hidden="true" /></span>
      <div className="min-w-0">
        <p className="text-[11px] text-[#64748B] font-medium">{label}</p>
        <p className="text-sm font-medium text-[#0F172A] truncate">{value}</p>
      </div>
    </div>
  );
}
