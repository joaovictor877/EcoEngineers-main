import { useState } from "react";
import { NotificationSettings } from "../components/notification-settings";
import { User, Building, Bell, Shield, Database, Wifi, FlaskConical } from "lucide-react";
import { toast } from "sonner";
import { useDemo } from "../lib/demo";
import { Switch } from "../components/smartia/ui";

// A página é recriada ao ligar/desligar a demonstração; guarda a aba aberta
let ultimaAba = "profile";

export function Settings() {
  const [activeTab, setAba] = useState(ultimaAba);
  const setActiveTab = (a: string) => { ultimaAba = a; setAba(a); };
  const { demo, setDemo } = useDemo();
  const alternarDemo = (v: boolean) => {
    setDemo(v);
    if (v) toast.info("Demonstração ligada", { id: "demo", description: "As páginas mostram dados de exemplo. Nada é gravado no banco." });
    else toast.success("Demonstração desligada: dados reais do banco", { id: "demo" });
  };

  const tabs = [
    { id: "profile", label: "Perfil", icon: User },
    { id: "company", label: "Empresa", icon: Building },
    { id: "notifications", label: "Notificações", icon: Bell },
    { id: "security", label: "Segurança", icon: Shield },
    { id: "hardware", label: "Hardware", icon: Wifi },
    { id: "data", label: "Dados", icon: Database },
    { id: "demo", label: "Demonstração", icon: FlaskConical },
  ];

  const handleSave = () => {
    toast.success("Configurações salvas com sucesso!");
  };

  return (
    <div>
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Sidebar Tabs */}
        <div className="lg:col-span-1">
          <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
            <nav className="flex flex-col">
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-3 px-6 py-4 text-left transition-colors border-l-4 ${
                    activeTab === tab.id
                      ? "bg-[#F2F5FA] border-[#2F6BFF] text-[#2F6BFF]"
                      : "border-transparent text-[#64748B] hover:bg-[#F2F5FA]"
                  }`}
                >
                  <tab.icon className="w-5 h-5" />
                  <span className="font-medium">{tab.label}</span>
                </button>
              ))}
            </nav>
          </div>
        </div>

        {/* Content */}
        <div className="lg:col-span-3">
          <div className="bg-white rounded-xl shadow-sm p-8 border border-gray-100">
            {activeTab === "demo" && (
              <div>
                <h2 className="text-xl font-semibold text-[#0F172A] mb-2">Modo demonstração</h2>
                <p className="text-sm text-[#64748B] mb-6">
                  Ligado, todas as páginas mostram dados de exemplo para apresentar o sistema. Desligado, voltam os dados reais do banco.
                </p>
                <div className="flex items-center justify-between gap-4 p-4 rounded-lg bg-[#F2F5FA]">
                  <div>
                    <p className="font-medium text-[#0F172A]">{demo ? "Mostrando dados de exemplo" : "Mostrando dados reais"}</p>
                    <p className="text-xs text-[#64748B] mt-1">
                      Com a demonstração ligada nada é gravado no banco: cadastros e alterações são recusados.
                      Ao recarregar a página ou sair do sistema, ela desliga sozinha.
                    </p>
                  </div>
                  <Switch checked={demo} onChange={alternarDemo} label="Demonstração" />
                </div>
              </div>
            )}

            {activeTab === "profile" && (
              <div>
                <h2 className="text-xl font-semibold text-[#0F172A] mb-6">
                  Configurações de Perfil
                </h2>
                <div className="space-y-5">
                  <div>
                    <label className="block text-sm text-[#0F172A] mb-2">
                      Nome Completo
                    </label>
                    <input
                      type="text"
                      defaultValue="João Silva"
                      className="w-full px-4 py-3 rounded-lg bg-[#F2F5FA] border border-transparent focus:border-[#2F6BFF] focus:outline-none focus:ring-2 focus:ring-[#2F6BFF]/20 transition-all"
                    />
                  </div>
                  <div>
                    <label className="block text-sm text-[#0F172A] mb-2">
                      Email
                    </label>
                    <input
                      type="email"
                      defaultValue="joao.silva@smartia.com"
                      className="w-full px-4 py-3 rounded-lg bg-[#F2F5FA] border border-transparent focus:border-[#2F6BFF] focus:outline-none focus:ring-2 focus:ring-[#2F6BFF]/20 transition-all"
                    />
                  </div>
                  <div>
                    <label className="block text-sm text-[#0F172A] mb-2">
                      Cargo
                    </label>
                    <input
                      type="text"
                      defaultValue="Operador de Logística"
                      className="w-full px-4 py-3 rounded-lg bg-[#F2F5FA] border border-transparent focus:border-[#2F6BFF] focus:outline-none focus:ring-2 focus:ring-[#2F6BFF]/20 transition-all"
                    />
                  </div>
                  <button
                    onClick={handleSave}
                    className="bg-[#2F6BFF] hover:bg-[#1E4FD8] text-white px-6 py-3 rounded-lg transition-colors font-medium"
                  >
                    Salvar Alterações
                  </button>
                </div>
              </div>
            )}

            {activeTab === "company" && (
              <div>
                <h2 className="text-xl font-semibold text-[#0F172A] mb-6">
                  Informações da Empresa
                </h2>
                <div className="space-y-5">
                  <div>
                    <label className="block text-sm text-[#0F172A] mb-2">
                      Nome da Empresa
                    </label>
                    <input
                      type="text"
                      defaultValue="SmartIA Indústria"
                      className="w-full px-4 py-3 rounded-lg bg-[#F2F5FA] border border-transparent focus:border-[#2F6BFF] focus:outline-none focus:ring-2 focus:ring-[#2F6BFF]/20 transition-all"
                    />
                  </div>
                  <div>
                    <label className="block text-sm text-[#0F172A] mb-2">
                      CNPJ
                    </label>
                    <input
                      type="text"
                      defaultValue="12.345.678/0001-90"
                      className="w-full px-4 py-3 rounded-lg bg-[#F2F5FA] border border-transparent focus:border-[#2F6BFF] focus:outline-none focus:ring-2 focus:ring-[#2F6BFF]/20 transition-all"
                    />
                  </div>
                  <div>
                    <label className="block text-sm text-[#0F172A] mb-2">
                      Endereço
                    </label>
                    <input
                      type="text"
                      defaultValue="Av. Industrial, 1000 - São Paulo, SP"
                      className="w-full px-4 py-3 rounded-lg bg-[#F2F5FA] border border-transparent focus:border-[#2F6BFF] focus:outline-none focus:ring-2 focus:ring-[#2F6BFF]/20 transition-all"
                    />
                  </div>
                  <button
                    onClick={handleSave}
                    className="bg-[#2F6BFF] hover:bg-[#1E4FD8] text-white px-6 py-3 rounded-lg transition-colors font-medium"
                  >
                    Salvar Alterações
                  </button>
                </div>
              </div>
            )}

            {activeTab === "notifications" && <NotificationSettings />}

            {activeTab === "security" && (
              <div>
                <h2 className="text-xl font-semibold text-[#0F172A] mb-6">
                  Segurança
                </h2>
                <div className="space-y-5">
                  <div>
                    <label className="block text-sm text-[#0F172A] mb-2">
                      Senha Atual
                    </label>
                    <input
                      type="password"
                      className="w-full px-4 py-3 rounded-lg bg-[#F2F5FA] border border-transparent focus:border-[#2F6BFF] focus:outline-none focus:ring-2 focus:ring-[#2F6BFF]/20 transition-all"
                    />
                  </div>
                  <div>
                    <label className="block text-sm text-[#0F172A] mb-2">
                      Nova Senha
                    </label>
                    <input
                      type="password"
                      className="w-full px-4 py-3 rounded-lg bg-[#F2F5FA] border border-transparent focus:border-[#2F6BFF] focus:outline-none focus:ring-2 focus:ring-[#2F6BFF]/20 transition-all"
                    />
                  </div>
                  <div>
                    <label className="block text-sm text-[#0F172A] mb-2">
                      Confirmar Nova Senha
                    </label>
                    <input
                      type="password"
                      className="w-full px-4 py-3 rounded-lg bg-[#F2F5FA] border border-transparent focus:border-[#2F6BFF] focus:outline-none focus:ring-2 focus:ring-[#2F6BFF]/20 transition-all"
                    />
                  </div>
                  <button
                    onClick={handleSave}
                    className="bg-[#2F6BFF] hover:bg-[#1E4FD8] text-white px-6 py-3 rounded-lg transition-colors font-medium"
                  >
                    Alterar Senha
                  </button>
                </div>
              </div>
            )}

            {activeTab === "hardware" && (
              <div>
                <h2 className="text-xl font-semibold text-[#0F172A] mb-6">
                  Configurações de Hardware
                </h2>
                <div className="space-y-6">
                  <div className="p-4 border border-gray-200 rounded-lg">
                    <div className="flex justify-between items-center mb-3">
                      <h3 className="font-semibold text-[#0F172A]">ESP32</h3>
                      <span className="px-3 py-1 bg-green-100 text-green-700 text-xs rounded-full">
                        Conectado
                      </span>
                    </div>
                    <div className="text-sm text-[#64748B] space-y-1">
                      <div>IP: 192.168.1.100</div>
                      <div>Última atualização: 15/03/2026 14:32</div>
                    </div>
                  </div>

                  <div className="p-4 border border-gray-200 rounded-lg">
                    <div className="flex justify-between items-center mb-3">
                      <h3 className="font-semibold text-[#0F172A]">Arduino</h3>
                      <span className="px-3 py-1 bg-green-100 text-green-700 text-xs rounded-full">
                        Conectado
                      </span>
                    </div>
                    <div className="text-sm text-[#64748B] space-y-1">
                      <div>Porta: COM3</div>
                      <div>Última atualização: 15/03/2026 14:30</div>
                    </div>
                  </div>

                  <div className="p-4 border border-gray-200 rounded-lg">
                    <div className="flex justify-between items-center mb-3">
                      <h3 className="font-semibold text-[#0F172A]">
                        Leitor de Código de Barras
                      </h3>
                      <span className="px-3 py-1 bg-green-100 text-green-700 text-xs rounded-full">
                        Pronto
                      </span>
                    </div>
                    <div className="text-sm text-[#64748B] space-y-1">
                      <div>Modelo: Honeywell 1900</div>
                      <div>Última leitura: 15/03/2026 14:25</div>
                    </div>
                  </div>

                  <button
                    onClick={handleSave}
                    className="bg-[#2F6BFF] hover:bg-[#1E4FD8] text-white px-6 py-3 rounded-lg transition-colors font-medium"
                  >
                    Testar Conexões
                  </button>
                </div>
              </div>
            )}

            {activeTab === "data" && (
              <div>
                <h2 className="text-xl font-semibold text-[#0F172A] mb-6">
                  Gerenciamento de Dados
                </h2>
                <div className="space-y-4">
                  <div className="p-4 border border-gray-200 rounded-lg">
                    <h3 className="font-semibold text-[#0F172A] mb-2">
                      Backup de Dados
                    </h3>
                    <p className="text-sm text-[#64748B] mb-3">
                      Último backup: 14/03/2026 às 23:00
                    </p>
                    <button className="bg-[#5B8CFF] hover:bg-[#2F6BFF] text-white px-4 py-2 rounded-lg transition-colors text-sm">
                      Criar Backup Agora
                    </button>
                  </div>

                  <div className="p-4 border border-gray-200 rounded-lg">
                    <h3 className="font-semibold text-[#0F172A] mb-2">
                      Exportar Todos os Dados
                    </h3>
                    <p className="text-sm text-[#64748B] mb-3">
                      Exporte todos os dados do sistema em formato JSON
                    </p>
                    <button className="bg-[#F2F5FA] hover:bg-[#E0E0E0] text-[#0F172A] px-4 py-2 rounded-lg transition-colors text-sm">
                      Exportar JSON
                    </button>
                  </div>

                  <div className="p-4 border border-red-200 bg-red-50 rounded-lg">
                    <h3 className="font-semibold text-red-700 mb-2">
                      Limpar Dados
                    </h3>
                    <p className="text-sm text-red-600 mb-3">
                      Atenção: Esta ação é irreversível
                    </p>
                    <button className="bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded-lg transition-colors text-sm">
                      Limpar Dados Antigos
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
