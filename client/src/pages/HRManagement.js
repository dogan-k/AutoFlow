import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "../services/supabase";
import "./HRManagement.css";

const blankDepartment = { company_id: "", department_name: "", department_code: "", description: "", manager_personnel_id: "", status: "active" };
const blankSection = { department_id: "", section_name: "", section_code: "", description: "", status: "active" };
const blankPosition = { department_id: "", section_id: "", position_title: "", position_code: "", description: "", reports_to_position_id: "", status: "active" };
const positionSuggestions = [
  "Genel Müdür", "Genel Müdür Yardımcısı", "Direktör", "Müdür", "Müdür Yardımcısı",
  "Departman Sorumlusu", "Bölüm Sorumlusu", "Şef", "Takım Lideri", "Uzman",
  "Uzman Yardımcısı", "Personel", "Memur", "Asistan", "Sekreter", "Muhasebeci",
  "Finans Uzmanı", "İnsan Kaynakları Uzmanı", "Satış Müdürü", "Satış Uzmanı",
  "Satış Temsilcisi", "Pazarlama Uzmanı", "Müşteri Temsilcisi", "Operasyon Sorumlusu",
  "Depo Sorumlusu", "Depo Personeli", "Lojistik Uzmanı", "Şoför", "Teknisyen",
  "Tekniker", "Mühendis", "Kalite Uzmanı", "Üretim Sorumlusu", "Operatör",
  "Bilgi İşlem Uzmanı", "Yazılım Uzmanı", "Güvenlik Görevlisi", "Temizlik Personeli"
];
const clean = (v) => String(v ?? "").trim();
const isActive = (v) => ["aktif", "active"].includes(clean(v).toLocaleLowerCase("tr"));

export default function HRManagement() {
  const [companies, setCompanies] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [sections, setSections] = useState([]);
  const [positions, setPositions] = useState([]);
  const [personnel, setPersonnel] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState("departments");
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [departmentForm, setDepartmentForm] = useState(blankDepartment);
  const [sectionForm, setSectionForm] = useState(blankSection);
  const [positionForm, setPositionForm] = useState(blankPosition);

  const loadData = async () => {
    setLoading(true);
    const results = await Promise.all([
      supabase.from("companies").select("id, company_name").order("company_name"),
      supabase.from("hr_departments").select("*").order("department_name"),
      supabase.from("hr_sections").select("*").order("section_name"),
      supabase.from("hr_positions").select("*").order("position_title"),
      supabase.from("personnel").select("id, full_name, status, company_id, department_id, section_id, hr_position_id")
    ]);
    const labels = ["Şirketler", "Departmanlar", "Bölümler", "Pozisyonlar", "Personel"];
    results.forEach((r, i) => { if (r.error) console.error(labels[i] + " yüklenemedi:", r.error.message); });
    setCompanies(results[0].data || []);
    setDepartments(results[1].data || []);
    setSections(results[2].data || []);
    setPositions(results[3].data || []);
    setPersonnel(results[4].data || []);
    setLoading(false);
  };

  useEffect(() => { loadData(); }, []);

  const companyMap = useMemo(() => Object.fromEntries(companies.map(x => [x.id, x.company_name])), [companies]);
  const departmentMap = useMemo(() => Object.fromEntries(departments.map(x => [x.id, x.department_name])), [departments]);
  const sectionMap = useMemo(() => Object.fromEntries(sections.map(x => [x.id, x.section_name])), [sections]);
  const personnelMap = useMemo(() => Object.fromEntries(personnel.map(x => [x.id, x.full_name || "İsimsiz personel"])), [personnel]);
  const activePersonnel = personnel.filter(x => isActive(x.status));
  const filteredDepartments = departments.filter(x => [x.department_name, x.department_code, companyMap[x.company_id]].some(v => clean(v).toLocaleLowerCase("tr").includes(search.toLocaleLowerCase("tr"))));
  const filteredSections = sections.filter(x => [x.section_name, x.section_code, departmentMap[x.department_id]].some(v => clean(v).toLocaleLowerCase("tr").includes(search.toLocaleLowerCase("tr"))));
  const filteredPositions = positions.filter(x => [x.position_title, x.position_code, departmentMap[x.department_id], sectionMap[x.section_id]].some(v => clean(v).toLocaleLowerCase("tr").includes(search.toLocaleLowerCase("tr"))));

  const openNew = () => {
    setEditingId(null);
    if (tab === "departments") setDepartmentForm({ ...blankDepartment, company_id: companies[0]?.id ? String(companies[0].id) : "" });
    if (tab === "sections") setSectionForm({ ...blankSection, department_id: departments[0]?.id ? String(departments[0].id) : "" });
    if (tab === "positions") setPositionForm({ ...blankPosition, department_id: departments[0]?.id ? String(departments[0].id) : "" });
    setShowForm(true);
  };

  const openEditDepartment = (item) => {
    setEditingId(item.id);
    setDepartmentForm({ company_id: String(item.company_id), department_name: item.department_name || "", department_code: item.department_code || "", description: item.description || "", manager_personnel_id: item.manager_personnel_id ? String(item.manager_personnel_id) : "", status: item.status || "active" });
    setShowForm(true);
  };
  const openEditSection = (item) => {
    setEditingId(item.id);
    setSectionForm({ department_id: String(item.department_id), section_name: item.section_name || "", section_code: item.section_code || "", description: item.description || "", status: item.status || "active" });
    setShowForm(true);
  };
  const openEditPosition = (item) => {
    setEditingId(item.id);
    setPositionForm({ department_id: String(item.department_id), section_id: item.section_id ? String(item.section_id) : "", position_title: item.position_title || "", position_code: item.position_code || "", description: item.description || "", reports_to_position_id: item.reports_to_position_id ? String(item.reports_to_position_id) : "", status: item.status || "active" });
    setShowForm(true);
  };

  const saveDepartment = async (event) => {
    event.preventDefault();
    if (!departmentForm.company_id || !clean(departmentForm.department_name)) return alert("Şirket ve departman adı zorunludur.");
    setSaving(true);
    const payload = { company_id: Number(departmentForm.company_id), department_name: clean(departmentForm.department_name), department_code: clean(departmentForm.department_code) || null, description: clean(departmentForm.description) || null, manager_personnel_id: departmentForm.manager_personnel_id ? Number(departmentForm.manager_personnel_id) : null, status: departmentForm.status };
    const result = editingId ? await supabase.from("hr_departments").update(payload).eq("id", editingId) : await supabase.from("hr_departments").insert(payload);
    setSaving(false);
    if (result.error) return alert("Departman kaydedilemedi: " + result.error.message);
    setShowForm(false); await loadData();
  };

  const saveSection = async (event) => {
    event.preventDefault();
    if (!sectionForm.department_id || !clean(sectionForm.section_name)) return alert("Departman ve bölüm adı zorunludur.");
    setSaving(true);
    const payload = { department_id: Number(sectionForm.department_id), section_name: clean(sectionForm.section_name), section_code: clean(sectionForm.section_code) || null, description: clean(sectionForm.description) || null, status: sectionForm.status };
    const result = editingId ? await supabase.from("hr_sections").update(payload).eq("id", editingId) : await supabase.from("hr_sections").insert(payload);
    setSaving(false);
    if (result.error) return alert("Bölüm kaydedilemedi: " + result.error.message);
    setShowForm(false); await loadData();
  };

  const savePosition = async (event) => {
    event.preventDefault();
    if (!positionForm.department_id || !clean(positionForm.position_title)) return alert("Departman ve pozisyon adı zorunludur.");
    if (positionForm.section_id && !sections.some(s => String(s.id) === String(positionForm.section_id) && String(s.department_id) === String(positionForm.department_id))) return alert("Seçilen bölüm bu departmana bağlı değil.");
    setSaving(true);
    const payload = { department_id: Number(positionForm.department_id), section_id: positionForm.section_id ? Number(positionForm.section_id) : null, position_title: clean(positionForm.position_title), position_code: clean(positionForm.position_code) || null, description: clean(positionForm.description) || null, reports_to_position_id: positionForm.reports_to_position_id ? Number(positionForm.reports_to_position_id) : null, status: positionForm.status };
    if (payload.reports_to_position_id === editingId) { setSaving(false); return alert("Bir pozisyon kendisine bağlı olamaz."); }
    const result = editingId ? await supabase.from("hr_positions").update(payload).eq("id", editingId) : await supabase.from("hr_positions").insert(payload);
    setSaving(false);
    if (result.error) return alert("Pozisyon kaydedilemedi: " + result.error.message);
    setShowForm(false); await loadData();
  };

  const removeItem = async (item) => {
    const config = {
      departments: { table: "hr_departments", label: item.department_name, kind: "departman" },
      sections: { table: "hr_sections", label: item.section_name, kind: "bölüm" },
      positions: { table: "hr_positions", label: item.position_title, kind: "pozisyon" }
    }[tab];
    if (!config) return;
    if (!window.confirm('"' + config.label + '" ' + config.kind + ' kaydını silmek istediğinize emin misiniz?')) return;
    const result = await supabase.from(config.table).delete().eq("id", item.id);
    if (result.error) return alert("Silme işlemi başarısız: " + result.error.message + " Bağlı kayıtları kontrol edin; kayıtlarınız korunmuştur.");
    await loadData();
  };

  const switchTab = (next) => { setTab(next); setSearch(""); setShowForm(false); setEditingId(null); };
  const tabLabel = tab === "departments" ? "Departman" : tab === "sections" ? "Bölüm" : "Pozisyon";

  return (
    <div className="hr-page">
      <div className="hr-header">
        <div><span className="hr-eyebrow">İNSAN KAYNAKLARI</span><h1>İK Yönetimi</h1><p>Şirket, departman, bölüm, pozisyon ve organizasyon yapısını yönetin.</p></div>
        {tab !== "organization" && <button className="hr-primary" onClick={openNew}>＋ Yeni {tabLabel}</button>}
      </div>

      <div className="hr-stats">
        <div className="hr-stat"><span>Toplam Personel</span><strong>{personnel.length}</strong></div>
        <div className="hr-stat"><span>Departman</span><strong>{departments.length}</strong></div>
        <div className="hr-stat"><span>Bölüm</span><strong>{sections.length}</strong></div>
        <div className="hr-stat"><span>Pozisyon</span><strong>{positions.length}</strong></div>
      </div>

      <div className="hr-panel">
        <div className="hr-toolbar">
          <div className="hr-tabs">
            <button className={tab === "departments" ? "active" : ""} onClick={() => switchTab("departments")}>Departmanlar</button>
            <button className={tab === "sections" ? "active" : ""} onClick={() => switchTab("sections")}>Bölümler</button>
            <button className={tab === "positions" ? "active" : ""} onClick={() => switchTab("positions")}>Pozisyonlar</button>
            <button className={tab === "organization" ? "active" : ""} onClick={() => switchTab("organization")}>Organizasyon Şeması</button>
          </div>
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Kayıtlarda ara..." />
        </div>

        {loading ? <div className="hr-empty">Kayıtlar yükleniyor...</div> : tab === "departments" ? (
          <div className="hr-table-wrap"><table className="hr-table"><thead><tr><th>Departman</th><th>Kod</th><th>Şirket</th><th>Yönetici</th><th>Bölüm</th><th>Pozisyon</th><th>Durum</th><th>İşlemler</th></tr></thead><tbody>
            {filteredDepartments.map(item => <tr key={item.id}><td><strong>{item.department_name}</strong></td><td>{item.department_code || "—"}</td><td>{companyMap[item.company_id] || "—"}</td><td>{personnelMap[item.manager_personnel_id] || "Atanmadı"}</td><td>{sections.filter(s => String(s.department_id) === String(item.id)).length}</td><td>{positions.filter(p => String(p.department_id) === String(item.id)).length}</td><td><span className={isActive(item.status) ? "hr-status active" : "hr-status"}>{isActive(item.status) ? "Aktif" : "Pasif"}</span></td><td><button className="hr-action" onClick={() => openEditDepartment(item)}>Düzenle</button><button className="hr-action danger" onClick={() => removeItem(item)}>Sil</button></td></tr>)}
            {!filteredDepartments.length && <tr><td colSpan="8" className="hr-empty">Henüz departman kaydı bulunmuyor.</td></tr>}
          </tbody></table></div>
        ) : tab === "sections" ? (
          <div className="hr-table-wrap"><table className="hr-table"><thead><tr><th>Bölüm</th><th>Kod</th><th>Departman</th><th>Şirket</th><th>Pozisyon</th><th>Durum</th><th>İşlemler</th></tr></thead><tbody>
            {filteredSections.map(item => <tr key={item.id}><td><strong>{item.section_name}</strong></td><td>{item.section_code || "—"}</td><td>{departmentMap[item.department_id] || "—"}</td><td>{companyMap[departments.find(d => String(d.id) === String(item.department_id))?.company_id] || "—"}</td><td>{positions.filter(p => String(p.section_id) === String(item.id)).length}</td><td><span className={isActive(item.status) ? "hr-status active" : "hr-status"}>{isActive(item.status) ? "Aktif" : "Pasif"}</span></td><td><button className="hr-action" onClick={() => openEditSection(item)}>Düzenle</button><button className="hr-action danger" onClick={() => removeItem(item)}>Sil</button></td></tr>)}
            {!filteredSections.length && <tr><td colSpan="7" className="hr-empty">Henüz bölüm kaydı bulunmuyor.</td></tr>}
          </tbody></table></div>
        ) : tab === "positions" ? (
          <div className="hr-table-wrap"><table className="hr-table"><thead><tr><th>Pozisyon</th><th>Kod</th><th>Departman</th><th>Bölüm</th><th>Bağlı Pozisyon</th><th>Durum</th><th>İşlemler</th></tr></thead><tbody>
            {filteredPositions.map(item => <tr key={item.id}><td><strong>{item.position_title}</strong></td><td>{item.position_code || "—"}</td><td>{departmentMap[item.department_id] || "—"}</td><td>{sectionMap[item.section_id] || "—"}</td><td>{positions.find(p => p.id === item.reports_to_position_id)?.position_title || "—"}</td><td><span className={isActive(item.status) ? "hr-status active" : "hr-status"}>{isActive(item.status) ? "Aktif" : "Pasif"}</span></td><td><button className="hr-action" onClick={() => openEditPosition(item)}>Düzenle</button><button className="hr-action danger" onClick={() => removeItem(item)}>Sil</button></td></tr>)}
            {!filteredPositions.length && <tr><td colSpan="7" className="hr-empty">Henüz pozisyon kaydı bulunmuyor.</td></tr>}
          </tbody></table></div>
        ) : (
          <div className="hr-org">
            <p className="hr-org-note">Organizasyon yapısı departman, bölüm ve pozisyon bazında gösterilir. Üst pozisyon bağlantıları hiyerarşiyi belirler.</p>
            {departments.map(dept => {
              const deptSections = sections.filter(s => String(s.department_id) === String(dept.id));
              const deptPositions = positions.filter(p => String(p.department_id) === String(dept.id));
              const renderPositionTree = (items) => {
                const roots = items.filter(p => !p.reports_to_position_id || !items.some(parent => parent.id === p.reports_to_position_id));
                const seen = new Set();
                const renderNode = (item, depth = 0, trail = []) => {
                  if (trail.includes(item.id) || seen.has(item.id)) return null;
                  seen.add(item.id);
                  const children = items.filter(p => p.reports_to_position_id === item.id);
                  const assigned = personnel.filter(person => String(person.hr_position_id) === String(item.id));
                  return <div className="hr-org-node" style={{ marginLeft: Math.min(depth, 5) * 22 }} key={item.id}>
                    <div className="hr-org-card"><strong>{item.position_title}</strong><span>{item.position_code || "Pozisyon"}</span>{assigned.length > 0 && <small>{assigned.map(p => p.full_name).join(", ")}</small>}</div>
                    {children.map(child => renderNode(child, depth + 1, [...trail, item.id]))}
                  </div>;
                };
                const tree = roots.map(root => renderNode(root));
                const remaining = items.filter(p => !seen.has(p.id)).map(item => renderNode(item));
                return <>{tree}{remaining}</>;
              };
              return <section className="hr-org-department" key={dept.id}>
                <div className="hr-org-dept-head"><div><span>{companyMap[dept.company_id] || "Şirket"}</span><h3>{dept.department_name}</h3></div><div className="hr-org-manager">Yönetici: <strong>{personnelMap[dept.manager_personnel_id] || "Atanmadı"}</strong></div></div>
                {deptSections.map(section => <div className="hr-org-section" key={section.id}><h4>{section.section_name}</h4>{renderPositionTree(deptPositions.filter(p => String(p.section_id) === String(section.id)))}</div>)}
                {renderPositionTree(deptPositions.filter(p => !p.section_id))}
                {!deptSections.length && !deptPositions.length && <p className="hr-org-empty">Bu departmana henüz bölüm veya pozisyon eklenmemiş.</p>}
              </section>;
            })}
            {!departments.length && <div className="hr-empty">Organizasyon şeması için önce departman oluşturun.</div>}
          </div>
        )}
      </div>

      {showForm && <div className="hr-modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setShowForm(false); }}><div className="hr-modal">
        <div className="hr-modal-head"><h2>{editingId ? "Kaydı Düzenle" : "Yeni " + tabLabel}</h2><button type="button" onClick={() => setShowForm(false)}>×</button></div>
        {tab === "departments" ? <form onSubmit={saveDepartment}>
          <label>Şirket<select required value={departmentForm.company_id} onChange={e => setDepartmentForm({ ...departmentForm, company_id: e.target.value })}><option value="">Şirket seçin</option>{companies.map(c => <option key={c.id} value={c.id}>{c.company_name}</option>)}</select></label>
          <label>Departman adı<input required value={departmentForm.department_name} onChange={e => setDepartmentForm({ ...departmentForm, department_name: e.target.value })} /></label>
          <label>Departman kodu<input value={departmentForm.department_code} onChange={e => setDepartmentForm({ ...departmentForm, department_code: e.target.value })} /></label>
          <label>Departman yöneticisi<select value={departmentForm.manager_personnel_id} onChange={e => setDepartmentForm({ ...departmentForm, manager_personnel_id: e.target.value })}><option value="">Yönetici atanmadı</option>{activePersonnel.filter(p => !departmentForm.company_id || String(p.company_id) === String(departmentForm.company_id)).map(p => <option key={p.id} value={p.id}>{p.full_name || "İsimsiz personel"}</option>)}</select></label>
          <label>Açıklama<textarea value={departmentForm.description} onChange={e => setDepartmentForm({ ...departmentForm, description: e.target.value })} /></label>
          <label>Durum<select value={departmentForm.status} onChange={e => setDepartmentForm({ ...departmentForm, status: e.target.value })}><option value="active">Aktif</option><option value="inactive">Pasif</option></select></label>
          <div className="hr-form-actions"><button type="button" onClick={() => setShowForm(false)}>Vazgeç</button><button className="hr-primary" disabled={saving}>{saving ? "Kaydediliyor..." : "Kaydet"}</button></div>
        </form> : tab === "sections" ? <form onSubmit={saveSection}>
          <label>Departman<select required value={sectionForm.department_id} onChange={e => setSectionForm({ ...sectionForm, department_id: e.target.value })}><option value="">Departman seçin</option>{departments.map(d => <option key={d.id} value={d.id}>{companyMap[d.company_id] ? companyMap[d.company_id] + " · " : ""}{d.department_name}</option>)}</select></label>
          <label>Bölüm adı<input required value={sectionForm.section_name} onChange={e => setSectionForm({ ...sectionForm, section_name: e.target.value })} placeholder="Örn. İç Satış" /></label>
          <label>Bölüm kodu<input value={sectionForm.section_code} onChange={e => setSectionForm({ ...sectionForm, section_code: e.target.value })} /></label>
          <label>Açıklama<textarea value={sectionForm.description} onChange={e => setSectionForm({ ...sectionForm, description: e.target.value })} /></label>
          <label>Durum<select value={sectionForm.status} onChange={e => setSectionForm({ ...sectionForm, status: e.target.value })}><option value="active">Aktif</option><option value="inactive">Pasif</option></select></label>
          <div className="hr-form-actions"><button type="button" onClick={() => setShowForm(false)}>Vazgeç</button><button className="hr-primary" disabled={saving}>{saving ? "Kaydediliyor..." : "Kaydet"}</button></div>
        </form> : <form onSubmit={savePosition}>
          <label>Departman<select required value={positionForm.department_id} onChange={e => setPositionForm({ ...positionForm, department_id: e.target.value, section_id: "", reports_to_position_id: "" })}><option value="">Departman seçin</option>{departments.map(d => <option key={d.id} value={d.id}>{d.department_name}</option>)}</select></label>
          <label>Bölüm<select value={positionForm.section_id} onChange={e => setPositionForm({ ...positionForm, section_id: e.target.value })} disabled={!positionForm.department_id}><option value="">Bölüm seçmeden devam et</option>{sections.filter(s => String(s.department_id) === String(positionForm.department_id) && isActive(s.status)).map(s => <option key={s.id} value={s.id}>{s.section_name}</option>)}</select></label>
          <label>Pozisyon adı<input required list="hr-position-suggestions" value={positionForm.position_title} onChange={e => setPositionForm({ ...positionForm, position_title: e.target.value })} placeholder="Listeden seçin veya yeni pozisyon yazın" /><datalist id="hr-position-suggestions">{positionSuggestions.map(title => <option key={title} value={title} />)}</datalist></label>
          <label>Pozisyon kodu<input value={positionForm.position_code} onChange={e => setPositionForm({ ...positionForm, position_code: e.target.value })} /></label>
          <label>Bağlı olduğu pozisyon<select value={positionForm.reports_to_position_id} onChange={e => setPositionForm({ ...positionForm, reports_to_position_id: e.target.value })}><option value="">Üst pozisyon yok</option>{positions.filter(p => p.id !== editingId && String(p.department_id) === String(positionForm.department_id)).map(p => <option key={p.id} value={p.id}>{p.position_title}</option>)}</select></label>
          <label>Açıklama<textarea value={positionForm.description} onChange={e => setPositionForm({ ...positionForm, description: e.target.value })} /></label>
          <label>Durum<select value={positionForm.status} onChange={e => setPositionForm({ ...positionForm, status: e.target.value })}><option value="active">Aktif</option><option value="inactive">Pasif</option></select></label>
          <div className="hr-form-actions"><button type="button" onClick={() => setShowForm(false)}>Vazgeç</button><button className="hr-primary" disabled={saving}>{saving ? "Kaydediliyor..." : "Kaydet"}</button></div>
        </form>}
      </div></div>}
    </div>
  );
}
