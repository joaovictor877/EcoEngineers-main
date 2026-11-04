import { useEffect, useState } from "react";
import {
  Plus, Edit, Trash2, RefreshCw, Tags, QrCode, X, Printer, Package, Search, Radio,
} from "lucide-react";
import { PostosPanel } from "../components/postos-panel";
import { imprimirEtiquetas, type EtiquetaImpressao } from "../lib/labels";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import api from "../lib/api";

interface Produto {
  id: number;
  sku: string;
  nome: string;
  categoria: string | null;
  peso_esperado_kg: number;
  tolerancia_kg: number;
  valor_unitario: number | string | null;
  ativo: number | boolean;
}

interface Cliente {
  id: number;
  nome: string;
}

interface Etiqueta {
  id: number;
  codigo_qr: string;
  pedido_referencia: string | null;
  produto_nome: string | null;
  produto_sku: string | null;
  produto_peso_esperado_kg: number | null;
  produto_tolerancia_kg: number | null;
  criado_em: string;
  cliente_nome: string | null;
  lote_codigo: string | null;
  volume: number | null;
  volumes_total: number | null;
}

interface Material {
  id: number;
  name: string;
  category: string;
  unit: string;
  valor_unitario_kg: number;
  custo_reaproveitamento_kg: number;
  created_at: string;
}

const MATERIAL_CATEGORIES = [
  "Metal Ferroso", "Metal Não Ferroso", "Metal Misto", "Papel/Papelão",
  "Plástico", "Madeira", "Borracha", "Vidro", "Eletrônico", "Outros",
];
const MATERIAL_UNITS = ["kg", "g", "ton", "unidade", "L", "m²", "m³"];
const MATERIAL_CATEGORY_COLORS: Record<string, string> = {
  "Metal Ferroso":     "bg-orange-100 text-orange-700",
  "Metal Não Ferroso": "bg-blue-100 text-blue-700",
  "Metal Misto":       "bg-purple-100 text-purple-700",
  "Papel/Papelão":     "bg-yellow-100 text-yellow-700",
  "Plástico":          "bg-red-100 text-red-700",
  "Madeira":           "bg-amber-100 text-amber-700",
  "Borracha":          "bg-stone-100 text-stone-700",
  "Vidro":             "bg-cyan-100 text-cyan-700",
  "Eletrônico":        "bg-indigo-100 text-indigo-700",
  "Outros":            "bg-gray-100 text-gray-600",
  "Metal":             "bg-slate-100 text-slate-700",
};

export function ProductManagement() {
  const [tab, setTab] = useState<"produtos" | "materiais" | "etiquetas" | "postos">("produtos");

  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [etiquetas, setEtiquetas] = useState<Etiqueta[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [loading, setLoading] = useState(true);

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Produto | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ sku: "", nome: "", categoria: "", peso_esperado_kg: "", tolerancia_kg: "0.05", valor_unitario: "" });

  const [clientes, setClientes] = useState<Cliente[]>([]);
  const LOTE_VAZIO = { cliente_id: "", produto_id: "", quantidade_caixas: "1", safra: "", data_producao: "", pedido_referencia: "", local_entrega: "" };
  const [loteForm, setLoteForm] = useState(LOTE_VAZIO);
  const [gerandoEtiqueta, setGerandoEtiqueta] = useState(false);
  const [reimprimindoId, setReimprimindoId] = useState<number | null>(null);

  const [materialSearch, setMaterialSearch] = useState("");
  const [showMaterialModal, setShowMaterialModal] = useState(false);
  const [editingMaterial, setEditingMaterial] = useState<Material | null>(null);
  const [savingMaterial, setSavingMaterial] = useState(false);
  const [materialForm, setMaterialForm] = useState({
    name: "", category: "Metal Ferroso", unit: "kg", valor_unitario_kg: "", custo_reaproveitamento_kg: "",
  });

  useEffect(() => { loadAll(); }, []);

  async function loadAll() {
    setLoading(true);
    try {
      const [p, e, m] = await Promise.all([
        api.get<Produto[]>("/api/produtos"),
        api.get<Etiqueta[]>("/api/etiquetas"),
        api.get<Material[]>("/api/materials"),
      ]);
      setProdutos(p.data);
      setEtiquetas(e.data);
      setMaterials(m.data);
      api.get<Cliente[]>("/api/clientes").then((c) => setClientes(c.data)).catch(() => setClientes([]));
    } catch {
      toast.error("Falha ao carregar produtos, materiais e etiquetas");
    } finally {
      setLoading(false);
    }
  }

  const getApiErrorMessage = (error: unknown, fallback: string) =>
    (error as { response?: { data?: { error?: string } } })?.response?.data?.error || fallback;

  // ── Produtos ────────────────────────────────────────────────
  const openAdd = () => {
    setEditing(null);
    setForm({ sku: "", nome: "", categoria: "", peso_esperado_kg: "", tolerancia_kg: "0.05", valor_unitario: "" });
    setShowModal(true);
  };

  const openEdit = (p: Produto) => {
    setEditing(p);
    setForm({
      sku: p.sku, nome: p.nome, categoria: p.categoria || "",
      peso_esperado_kg: String(p.peso_esperado_kg), tolerancia_kg: String(p.tolerancia_kg),
      valor_unitario: p.valor_unitario !== null && p.valor_unitario !== undefined ? String(p.valor_unitario) : "",
    });
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.sku.trim() || !form.nome.trim() || !form.peso_esperado_kg) {
      toast.error("SKU, nome e peso esperado são obrigatórios");
      return;
    }
    setSaving(true);
    const payload = {
      sku: form.sku.trim(),
      nome: form.nome.trim(),
      categoria: form.categoria.trim() || null,
      peso_esperado_kg: Number(form.peso_esperado_kg.replace(",", ".")),
      tolerancia_kg: Number(form.tolerancia_kg.replace(",", ".")),
      valor_unitario: form.valor_unitario.trim() ? Number(form.valor_unitario.replace(",", ".")) : null,
    };
    try {
      if (editing) {
        const { data } = await api.put<Produto>(`/api/produtos/${editing.id}`, payload);
        setProdutos((prev) => prev.map((p) => (p.id === editing.id ? data : p)));
        toast.success("Produto atualizado!");
      } else {
        const { data } = await api.post<Produto>("/api/produtos", payload);
        setProdutos((prev) => [...prev, data]);
        toast.success("Produto cadastrado!");
      }
      setShowModal(false);
    } catch (error) {
      toast.error(getApiErrorMessage(error, "Falha ao salvar produto"));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number, nome: string) => {
    if (!window.confirm(`Remover o produto "${nome}"? Etiquetas avulsas vinculadas também serão removidas.`)) return;
    try {
      await api.delete(`/api/produtos/${id}`);
      setProdutos((prev) => prev.filter((p) => p.id !== id));
      toast.success("Produto removido!");
    } catch (error) {
      toast.error(getApiErrorMessage(error, "Falha ao remover produto"));
    }
  };

  // ── Materiais ───────────────────────────────────────────────
  const materialsFiltered = materials.filter(
    (m) =>
      m.name.toLowerCase().includes(materialSearch.toLowerCase()) ||
      (m.category || "").toLowerCase().includes(materialSearch.toLowerCase())
  );
  const materialCategoryColor = (cat: string) => MATERIAL_CATEGORY_COLORS[cat] ?? "bg-gray-100 text-gray-600";

  const openAddMaterial = () => {
    setEditingMaterial(null);
    setMaterialForm({ name: "", category: "Metal Ferroso", unit: "kg", valor_unitario_kg: "", custo_reaproveitamento_kg: "" });
    setShowMaterialModal(true);
  };

  const openEditMaterial = (m: Material) => {
    setEditingMaterial(m);
    setMaterialForm({
      name: m.name, category: m.category || "Metal Ferroso", unit: m.unit || "kg",
      valor_unitario_kg: String(m.valor_unitario_kg ?? ""), custo_reaproveitamento_kg: String(m.custo_reaproveitamento_kg ?? ""),
    });
    setShowMaterialModal(true);
  };

  const handleSaveMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!materialForm.name.trim()) { toast.error("Nome é obrigatório"); return; }
    setSavingMaterial(true);
    const payload = {
      ...materialForm,
      valor_unitario_kg: Number(materialForm.valor_unitario_kg.replace(",", ".")) || 0,
      custo_reaproveitamento_kg: Number(materialForm.custo_reaproveitamento_kg.replace(",", ".")) || 0,
    };
    try {
      if (editingMaterial) {
        const { data } = await api.put<Material>(`/api/materials/${editingMaterial.id}`, payload);
        setMaterials((prev) => prev.map((m) => (m.id === editingMaterial.id ? data : m)));
        toast.success("Material atualizado com sucesso!");
      } else {
        const { data } = await api.post<Material>("/api/materials", payload);
        setMaterials((prev) => [...prev, data]);
        toast.success("Material adicionado com sucesso!");
      }
      setShowMaterialModal(false);
    } catch (error) {
      toast.error(getApiErrorMessage(error, "Falha ao salvar material"));
    } finally {
      setSavingMaterial(false);
    }
  };

  const handleDeleteMaterial = async (id: number, name: string) => {
    if (!window.confirm(`Remover o material "${name}"? Esta ação não pode ser desfeita.`)) return;
    try {
      await api.delete(`/api/materials/${id}`);
      setMaterials((prev) => prev.filter((m) => m.id !== id));
      toast.success("Material removido com sucesso!");
    } catch (error) {
      toast.error(getApiErrorMessage(error, "Falha ao remover material"));
    }
  };

  // ── Etiquetas (por lote de cliente) ────────────────────────
  // Cada envio para um cliente é um lote: N caixas de um produto, de uma
  // safra. O lote gera uma etiqueta por caixa, já com o destino em destaque.
  const gerarLote = async () => {
    if (!loteForm.cliente_id) { toast.error("Escolha o cliente de destino"); return; }
    if (!loteForm.produto_id) { toast.error("Escolha o produto"); return; }
    const quantidade = parseInt(loteForm.quantidade_caixas, 10);
    if (!(quantidade >= 1 && quantidade <= 500)) { toast.error("Quantidade de caixas: de 1 a 500"); return; }
    setGerandoEtiqueta(true);
    try {
      const { data } = await api.post<{ lote: { codigo: string }; etiquetas: EtiquetaImpressao[] }>("/api/lotes", {
        ...loteForm,
        cliente_id: Number(loteForm.cliente_id),
        produto_id: Number(loteForm.produto_id),
        quantidade_caixas: quantidade,
      });
      toast.success(`Lote ${data.lote.codigo} criado com ${quantidade} etiqueta(s)!`);
      setLoteForm((f) => ({ ...LOTE_VAZIO, cliente_id: f.cliente_id }));
      loadAll();
      imprimirEtiquetas(data.etiquetas);
    } catch (error) {
      toast.error(getApiErrorMessage(error, "Falha ao gerar o lote"));
    } finally {
      setGerandoEtiqueta(false);
    }
  };

  const reimprimirEtiqueta = async (etiqueta: Etiqueta) => {
    setReimprimindoId(etiqueta.id);
    try {
      const { data } = await api.get<EtiquetaImpressao>(`/api/etiquetas/${etiqueta.id}/qrcode`);
      imprimirEtiquetas([data]);
    } catch {
      toast.error("Falha ao carregar etiqueta para impressão");
    } finally {
      setReimprimindoId(null);
    }
  };

  const removerEtiqueta = async (id: number) => {
    if (!window.confirm("Remover esta etiqueta?")) return;
    try {
      await api.delete(`/api/etiquetas/${id}`);
      setEtiquetas((prev) => prev.filter((e) => e.id !== id));
      toast.success("Etiqueta removida!");
    } catch {
      toast.error("Falha ao remover etiqueta");
    }
  };

  return (
    <div className="p-4 lg:p-8">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl lg:text-3xl font-bold text-[#424242] mb-1">Cadastros</h1>
          <p className="text-[#717182]">Produtos, materiais, etiquetas e postos usados na validação</p>
        </div>
        <button onClick={loadAll} className="p-2 rounded-lg hover:bg-gray-100 transition-colors text-[#717182]" title="Atualizar">
          <RefreshCw className={`w-5 h-5 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 mb-6 bg-white rounded-xl border border-gray-100 p-1.5 w-fit">
        <button onClick={() => setTab("produtos")} className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-2 ${tab === "produtos" ? "bg-[#2E7D32] text-white" : "text-[#717182] hover:bg-gray-50"}`}>
          <Tags className="w-4 h-4" /> Produtos
        </button>
        <button onClick={() => setTab("materiais")} className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-2 ${tab === "materiais" ? "bg-[#2E7D32] text-white" : "text-[#717182] hover:bg-gray-50"}`}>
          <Package className="w-4 h-4" /> Materiais
        </button>
        <button onClick={() => setTab("etiquetas")} className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-2 ${tab === "etiquetas" ? "bg-[#2E7D32] text-white" : "text-[#717182] hover:bg-gray-50"}`}>
          <QrCode className="w-4 h-4" /> Etiquetas
        </button>
        <button onClick={() => setTab("postos")} className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-2 ${tab === "postos" ? "bg-[#2E7D32] text-white" : "text-[#717182] hover:bg-gray-50"}`}>
          <Radio className="w-4 h-4" /> Postos e Linhas
        </button>
      </div>

      {tab === "postos" && <PostosPanel />}

      {tab === "produtos" && (
        <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-100">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-semibold text-[#424242]">Produtos Esperados</h3>
            <button onClick={openAdd} className="bg-[#2E7D32] hover:bg-[#1B5E20] text-white px-4 py-2 rounded-lg transition-colors font-medium flex items-center gap-2 text-sm">
              <Plus className="w-4 h-4" /> Novo Produto
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#F5F5F5]">
                <tr>
                  <th className="px-4 py-3 text-left font-semibold text-[#424242]">SKU</th>
                  <th className="px-4 py-3 text-left font-semibold text-[#424242]">Nome</th>
                  <th className="px-4 py-3 text-left font-semibold text-[#424242]">Categoria</th>
                  <th className="px-4 py-3 text-left font-semibold text-[#424242]">Peso Esperado</th>
                  <th className="px-4 py-3 text-left font-semibold text-[#424242]">Tolerância</th>
                  <th className="px-4 py-3 text-left font-semibold text-[#424242]">Valor/caixa</th>
                  <th className="px-4 py-3 text-left font-semibold text-[#424242]">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {produtos.length === 0 ? (
                  <tr><td colSpan={7} className="text-center py-10 text-[#717182]">Nenhum produto cadastrado ainda.</td></tr>
                ) : produtos.map((p) => (
                  <tr key={p.id} className="hover:bg-[#F5F5F5]/50">
                    <td className="px-4 py-3 font-mono text-xs text-[#717182]">{p.sku}</td>
                    <td className="px-4 py-3 font-semibold text-[#424242]">{p.nome}</td>
                    <td className="px-4 py-3 text-[#424242]">{p.categoria || "—"}</td>
                    <td className="px-4 py-3 text-[#424242]">{Number(p.peso_esperado_kg).toFixed(3)} kg</td>
                    <td className="px-4 py-3 text-[#424242]">± {Number(p.tolerancia_kg).toFixed(3)} kg</td>
                    <td className="px-4 py-3 text-[#424242]">
                      {p.valor_unitario !== null && p.valor_unitario !== undefined && p.valor_unitario !== ""
                        ? Number(p.valor_unitario).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
                        : <span className="text-[#717182]">—</span>}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex gap-1">
                        <button onClick={() => openEdit(p)} className="p-2 hover:bg-blue-50 rounded-lg transition-colors group" title="Editar">
                          <Edit className="w-4 h-4 text-[#717182] group-hover:text-blue-600" />
                        </button>
                        <button onClick={() => handleDelete(p.id, p.nome)} className="p-2 hover:bg-red-50 rounded-lg transition-colors group" title="Remover">
                          <Trash2 className="w-4 h-4 text-[#717182] group-hover:text-red-600" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "materiais" && (
        <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-100">
          <div className="flex flex-col md:flex-row gap-4 justify-between mb-4">
            <div className="relative flex-1 max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#717182]" />
              <input
                type="text" value={materialSearch} onChange={(e) => setMaterialSearch(e.target.value)}
                placeholder="Buscar por nome ou categoria..."
                className="w-full pl-9 pr-4 py-2.5 rounded-lg bg-[#F5F5F5] border border-transparent focus:border-[#2E7D32] focus:outline-none text-sm"
              />
            </div>
            <button onClick={openAddMaterial} className="bg-[#2E7D32] hover:bg-[#1B5E20] text-white px-4 py-2 rounded-lg transition-colors font-medium flex items-center justify-center gap-2 text-sm whitespace-nowrap">
              <Plus className="w-4 h-4" /> Adicionar Material
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#F5F5F5]">
                <tr>
                  <th className="px-4 py-3 text-left font-semibold text-[#424242]">Nome</th>
                  <th className="px-4 py-3 text-left font-semibold text-[#424242]">Categoria</th>
                  <th className="px-4 py-3 text-left font-semibold text-[#424242]">Unidade</th>
                  <th className="px-4 py-3 text-left font-semibold text-[#424242]">Valor de Mercado</th>
                  <th className="px-4 py-3 text-left font-semibold text-[#424242]">Custo Reaproveitamento</th>
                  <th className="px-4 py-3 text-left font-semibold text-[#424242]">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {materialsFiltered.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-10 text-[#717182]">
                      {materialSearch ? "Nenhum material encontrado para a busca." : "Nenhum material cadastrado ainda."}
                    </td>
                  </tr>
                ) : materialsFiltered.map((m) => (
                  <tr key={m.id} className="hover:bg-[#F5F5F5]/50">
                    <td className="px-4 py-3 font-semibold text-[#424242]">{m.name}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-medium ${materialCategoryColor(m.category)}`}>
                        {m.category || "—"}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-[#2E7D32]/10 text-[#2E7D32]">{m.unit || "kg"}</span>
                    </td>
                    <td className="px-4 py-3 text-[#424242]">R$ {Number(m.valor_unitario_kg || 0).toFixed(2)}/kg</td>
                    <td className="px-4 py-3 text-[#424242]">R$ {Number(m.custo_reaproveitamento_kg || 0).toFixed(2)}/kg</td>
                    <td className="px-4 py-3">
                      <div className="flex gap-1">
                        <button onClick={() => openEditMaterial(m)} className="p-2 hover:bg-blue-50 rounded-lg transition-colors group" title="Editar">
                          <Edit className="w-4 h-4 text-[#717182] group-hover:text-blue-600" />
                        </button>
                        <button onClick={() => handleDeleteMaterial(m.id, m.name)} className="p-2 hover:bg-red-50 rounded-lg transition-colors group" title="Remover">
                          <Trash2 className="w-4 h-4 text-[#717182] group-hover:text-red-600" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "etiquetas" && (
        <>
          {/* Gerar lote de etiquetas para um cliente */}
          <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-100 mb-6">
            <h3 className="text-lg font-semibold text-[#424242] mb-1 flex items-center gap-2">
              <QrCode className="w-5 h-5 text-[#2E7D32]" /> Gerar Lote de Etiquetas
            </h3>
            <p className="text-xs text-[#717182] mb-4">
              Um lote = um envio para um cliente: N caixas de um produto, da mesma safra. Sai uma etiqueta por caixa,
              com o destino em destaque. O andamento do lote aparece em <Link to="/clientes" className="text-[#2E7D32] underline">Clientes</Link>.
            </p>
            {clientes.length === 0 && (
              <p className="text-sm text-amber-700 bg-amber-50 rounded-lg px-3 py-2 mb-4">
                Nenhum cliente cadastrado ainda. Cadastre em <Link to="/clientes" className="underline font-medium">Clientes</Link> (ex: Honda).
              </p>
            )}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#717182] mb-1">Cliente (destino) *</label>
                <select value={loteForm.cliente_id} onChange={(e) => setLoteForm((f) => ({ ...f, cliente_id: e.target.value }))} className="w-full px-4 py-3 rounded-lg bg-[#F5F5F5] border border-transparent focus:border-[#2E7D32] focus:outline-none text-sm">
                  <option value="">Selecione o cliente</option>
                  {clientes.map((c) => <option key={c.id} value={String(c.id)}>{c.nome}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#717182] mb-1">Produto *</label>
                <select value={loteForm.produto_id} onChange={(e) => setLoteForm((f) => ({ ...f, produto_id: e.target.value }))} className="w-full px-4 py-3 rounded-lg bg-[#F5F5F5] border border-transparent focus:border-[#2E7D32] focus:outline-none text-sm">
                  <option value="">Selecione o produto</option>
                  {produtos.map((p) => <option key={p.id} value={String(p.id)}>{p.sku} — {p.nome}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#717182] mb-1">Quantidade de caixas *</label>
                <input type="number" min={1} max={500} value={loteForm.quantidade_caixas} onChange={(e) => setLoteForm((f) => ({ ...f, quantidade_caixas: e.target.value }))} className="w-full px-4 py-3 rounded-lg bg-[#F5F5F5] border border-transparent focus:border-[#2E7D32] focus:outline-none text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#717182] mb-1">Safra / lote de produção</label>
                <input type="text" value={loteForm.safra} onChange={(e) => setLoteForm((f) => ({ ...f, safra: e.target.value }))} placeholder="Ex: OP-2026-118" className="w-full px-4 py-3 rounded-lg bg-[#F5F5F5] border border-transparent focus:border-[#2E7D32] focus:outline-none text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#717182] mb-1">Data de produção</label>
                <input type="date" value={loteForm.data_producao} onChange={(e) => setLoteForm((f) => ({ ...f, data_producao: e.target.value }))} className="w-full px-4 py-3 rounded-lg bg-[#F5F5F5] border border-transparent focus:border-[#2E7D32] focus:outline-none text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#717182] mb-1">Pedido</label>
                <input type="text" value={loteForm.pedido_referencia} onChange={(e) => setLoteForm((f) => ({ ...f, pedido_referencia: e.target.value }))} placeholder="Ex: PED-0002" className="w-full px-4 py-3 rounded-lg bg-[#F5F5F5] border border-transparent focus:border-[#2E7D32] focus:outline-none text-sm" />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-[#717182] mb-1">Local de entrega no cliente</label>
                <input type="text" value={loteForm.local_entrega} onChange={(e) => setLoteForm((f) => ({ ...f, local_entrega: e.target.value }))} placeholder="Ex: Planta Sumaré — Doca 3" className="w-full px-4 py-3 rounded-lg bg-[#F5F5F5] border border-transparent focus:border-[#2E7D32] focus:outline-none text-sm" />
              </div>
              <div className="flex items-end">
                <button onClick={gerarLote} disabled={gerandoEtiqueta} className="w-full bg-[#2E7D32] hover:bg-[#1B5E20] text-white px-6 py-3 rounded-lg font-medium flex items-center justify-center gap-2 disabled:opacity-60 whitespace-nowrap">
                  {gerandoEtiqueta ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Printer className="w-4 h-4" />}
                  Gerar Lote e Imprimir
                </button>
              </div>
            </div>
          </div>

          {/* Lista de etiquetas */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-100">
              <h3 className="text-lg font-semibold text-[#424242]">Etiquetas Emitidas</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[#F5F5F5]">
                  <tr>
                    <th className="px-4 py-3 text-left font-semibold text-[#424242]">Código QR</th>
                    <th className="px-4 py-3 text-left font-semibold text-[#424242]">Produto</th>
                    <th className="px-4 py-3 text-left font-semibold text-[#424242]">Destino / Lote</th>
                    <th className="px-4 py-3 text-left font-semibold text-[#424242]">Pedido</th>
                    <th className="px-4 py-3 text-left font-semibold text-[#424242]">Emitida em</th>
                    <th className="px-4 py-3 text-left font-semibold text-[#424242]">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {etiquetas.length === 0 ? (
                    <tr><td colSpan={6} className="text-center py-10 text-[#717182]">Nenhuma etiqueta emitida ainda.</td></tr>
                  ) : etiquetas.map((e) => (
                    <tr key={e.id} className="hover:bg-[#F5F5F5]/50">
                      <td className="px-4 py-3 font-mono text-xs text-[#424242]">{e.codigo_qr}</td>
                      <td className="px-4 py-3 text-[#424242]">{e.produto_nome || "—"}</td>
                      <td className="px-4 py-3 text-[#424242]">
                        {e.cliente_nome ? (
                          <>
                            <p className="font-semibold">{e.cliente_nome}</p>
                            <p className="text-xs text-[#717182]">{e.lote_codigo} · caixa {e.volume}/{e.volumes_total}</p>
                          </>
                        ) : <span className="text-[#717182]">avulsa</span>}
                      </td>
                      <td className="px-4 py-3 text-[#424242]">{e.pedido_referencia || "—"}</td>
                      <td className="px-4 py-3 text-[#717182]">{new Date(e.criado_em).toLocaleDateString("pt-BR")}</td>
                      <td className="px-4 py-3">
                        <div className="flex gap-1">
                          <button onClick={() => reimprimirEtiqueta(e)} disabled={reimprimindoId === e.id} className="p-2 hover:bg-blue-50 rounded-lg transition-colors group disabled:opacity-60" title="Imprimir etiqueta">
                            {reimprimindoId === e.id ? <RefreshCw className="w-4 h-4 text-[#717182] animate-spin" /> : <Printer className="w-4 h-4 text-[#717182] group-hover:text-blue-600" />}
                          </button>
                          <button onClick={() => removerEtiqueta(e.id)} className="p-2 hover:bg-red-50 rounded-lg transition-colors group" title="Remover">
                            <Trash2 className="w-4 h-4 text-[#717182] group-hover:text-red-600" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Modal: novo/editar produto */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => !saving && setShowModal(false)} />
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md mx-4 p-8">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-bold text-[#424242]">{editing ? "Editar Produto" : "Novo Produto"}</h2>
              <button onClick={() => !saving && setShowModal(false)} className="p-2 rounded-lg hover:bg-gray-100 transition-colors">
                <X className="w-5 h-5 text-[#717182]" />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-[#424242] mb-1.5">SKU <span className="text-red-500">*</span></label>
                <input type="text" value={form.sku} onChange={(e) => setForm((f) => ({ ...f, sku: e.target.value }))} placeholder="Ex: SKU-1004" className="w-full px-4 py-3 rounded-lg border border-gray-200 focus:border-[#2E7D32] focus:outline-none focus:ring-2 focus:ring-[#2E7D32]/20 transition-all text-sm" autoFocus />
              </div>
              <div>
                <label className="block text-sm font-medium text-[#424242] mb-1.5">Nome <span className="text-red-500">*</span></label>
                <input type="text" value={form.nome} onChange={(e) => setForm((f) => ({ ...f, nome: e.target.value }))} placeholder="Ex: Kit de Engrenagens A" className="w-full px-4 py-3 rounded-lg border border-gray-200 focus:border-[#2E7D32] focus:outline-none focus:ring-2 focus:ring-[#2E7D32]/20 transition-all text-sm" />
              </div>
              <div>
                <label className="block text-sm font-medium text-[#424242] mb-1.5">Categoria</label>
                <input type="text" value={form.categoria} onChange={(e) => setForm((f) => ({ ...f, categoria: e.target.value }))} placeholder="Ex: Componentes Mecânicos" className="w-full px-4 py-3 rounded-lg border border-gray-200 focus:border-[#2E7D32] focus:outline-none focus:ring-2 focus:ring-[#2E7D32]/20 transition-all text-sm" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-[#424242] mb-1.5">Peso Esperado (kg) <span className="text-red-500">*</span></label>
                  <input type="text" inputMode="decimal" value={form.peso_esperado_kg} onChange={(e) => setForm((f) => ({ ...f, peso_esperado_kg: e.target.value }))} placeholder="2,500" className="w-full px-4 py-3 rounded-lg border border-gray-200 focus:border-[#2E7D32] focus:outline-none focus:ring-2 focus:ring-[#2E7D32]/20 transition-all text-sm" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#424242] mb-1.5">Tolerância (kg)</label>
                  <input type="text" inputMode="decimal" value={form.tolerancia_kg} onChange={(e) => setForm((f) => ({ ...f, tolerancia_kg: e.target.value }))} placeholder="0,050" className="w-full px-4 py-3 rounded-lg border border-gray-200 focus:border-[#2E7D32] focus:outline-none focus:ring-2 focus:ring-[#2E7D32]/20 transition-all text-sm" />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-[#424242] mb-1.5">Valor de cada caixa (R$)</label>
                <input type="text" inputMode="decimal" value={form.valor_unitario} onChange={(e) => setForm((f) => ({ ...f, valor_unitario: e.target.value }))} placeholder="Ex: 85,00 (opcional)" className="w-full px-4 py-3 rounded-lg border border-gray-200 focus:border-[#2E7D32] focus:outline-none focus:ring-2 focus:ring-[#2E7D32]/20 transition-all text-sm" />
                <p className="text-xs text-[#717182] mt-1">Usado para mostrar em reais quanto foi aproveitado ou perdido por cliente.</p>
              </div>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => !saving && setShowModal(false)} disabled={saving} className="flex-1 px-4 py-3 rounded-lg border border-gray-200 text-[#424242] font-medium hover:bg-gray-50 transition-colors disabled:opacity-50">
                  Cancelar
                </button>
                <button type="submit" disabled={saving} className="flex-1 px-4 py-3 rounded-lg bg-[#2E7D32] text-white font-medium hover:bg-[#1B5E20] transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
                  {saving ? <><RefreshCw className="w-4 h-4 animate-spin" /> Salvando...</> : (editing ? "Salvar Alterações" : "Cadastrar Produto")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: novo/editar material */}
      {showMaterialModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => !savingMaterial && setShowMaterialModal(false)} />
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md mx-4 p-8">
            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="text-xl font-bold text-[#424242]">{editingMaterial ? "Editar Material" : "Novo Material"}</h2>
                <p className="text-sm text-[#717182] mt-0.5">{editingMaterial ? "Atualize os dados do material" : "Preencha os dados para cadastrar"}</p>
              </div>
              <button onClick={() => !savingMaterial && setShowMaterialModal(false)} className="p-2 rounded-lg hover:bg-gray-100 transition-colors">
                <X className="w-5 h-5 text-[#717182]" />
              </button>
            </div>
            <form onSubmit={handleSaveMaterial} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-[#424242] mb-1.5">Nome do Material <span className="text-red-500">*</span></label>
                <input type="text" value={materialForm.name} onChange={(e) => setMaterialForm((f) => ({ ...f, name: e.target.value }))} placeholder="Ex: Cavaco de Aço" className="w-full px-4 py-3 rounded-lg border border-gray-200 focus:border-[#2E7D32] focus:outline-none focus:ring-2 focus:ring-[#2E7D32]/20 transition-all text-sm" autoFocus />
              </div>
              <div>
                <label className="block text-sm font-medium text-[#424242] mb-1.5">Categoria <span className="text-red-500">*</span></label>
                <select value={materialForm.category} onChange={(e) => setMaterialForm((f) => ({ ...f, category: e.target.value }))} className="w-full px-4 py-3 rounded-lg border border-gray-200 focus:border-[#2E7D32] focus:outline-none focus:ring-2 focus:ring-[#2E7D32]/20 transition-all text-sm bg-white">
                  {MATERIAL_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-[#424242] mb-1.5">Unidade de Medida</label>
                <select value={materialForm.unit} onChange={(e) => setMaterialForm((f) => ({ ...f, unit: e.target.value }))} className="w-full px-4 py-3 rounded-lg border border-gray-200 focus:border-[#2E7D32] focus:outline-none focus:ring-2 focus:ring-[#2E7D32]/20 transition-all text-sm bg-white">
                  {MATERIAL_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-[#424242] mb-1.5">Valor de Mercado (R$/kg)</label>
                  <input type="text" inputMode="decimal" value={materialForm.valor_unitario_kg} onChange={(e) => setMaterialForm((f) => ({ ...f, valor_unitario_kg: e.target.value }))} placeholder="0,00" className="w-full px-4 py-3 rounded-lg border border-gray-200 focus:border-[#2E7D32] focus:outline-none focus:ring-2 focus:ring-[#2E7D32]/20 transition-all text-sm" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#424242] mb-1.5">Custo de Reaproveitamento (R$/kg)</label>
                  <input type="text" inputMode="decimal" value={materialForm.custo_reaproveitamento_kg} onChange={(e) => setMaterialForm((f) => ({ ...f, custo_reaproveitamento_kg: e.target.value }))} placeholder="0,00" className="w-full px-4 py-3 rounded-lg border border-gray-200 focus:border-[#2E7D32] focus:outline-none focus:ring-2 focus:ring-[#2E7D32]/20 transition-all text-sm" />
                </div>
              </div>
              <p className="text-xs text-[#717182] -mt-2">Usados para calcular prejuízo no descarte e economia líquida no reaproveitamento.</p>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => !savingMaterial && setShowMaterialModal(false)} disabled={savingMaterial} className="flex-1 px-4 py-3 rounded-lg border border-gray-200 text-[#424242] font-medium hover:bg-gray-50 transition-colors disabled:opacity-50">
                  Cancelar
                </button>
                <button type="submit" disabled={savingMaterial} className="flex-1 px-4 py-3 rounded-lg bg-[#2E7D32] text-white font-medium hover:bg-[#1B5E20] transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
                  {savingMaterial ? <><RefreshCw className="w-4 h-4 animate-spin" /> Salvando...</> : (editingMaterial ? "Salvar Alterações" : "Adicionar Material")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
