import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "../services/supabase";
import "./HRManagement.css";

const blankDepartment = { company_id: "", department_name: "", department_code: "", description: "", manager_personnel_id: "", status: "active" };
const blankPosition = { department_id: "", position_title: "", position_code: "", description: "", reports_to_position_id: "", status: "active" };
const clean = (v) => String(v ?? "").trim();

export default function HRManagement() {
  const [companies, setCompanies] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [positions, setPositions] = useState([]);
  const [personnel, setPersonnel] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState("departments");
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [departmentForm, setDepartmentForm] = useState(blankDepartment);
  const [positionForm, setPositionForm] = useState(blankPosition);

  const loadData = async () => {
    setLoading(true);
    const results = await Promise.all([
      supabase.from("companies").select("id, company_name").order("company_name"),
      supabase.from("hr_departments").select("*").order("department_name"),
      supabase.from("hr_positions").select("*").order("position_title"),
      supabase.from("personnel").select("id, full_name, status")
    ]);
    const labels = ["Şirketler", "Departmanlar", "Pozisyonlar", "Personel"];
    results.forEach((r, i) => { if (r.error) console.error(labels[i] + " yüklenemedi:", r.error.message); });
    setCompanies(results[0].data || []);
    setDepartments(results[1].data || []);
    setPositions(results[2].data || []);
    setPersonnel(results[3].data || []);
    setLoading(false);
  };

  useEffect(() => { loadData(); }, []);

  const companyMap = useMemo(() => Object.fromEntries(companies.map(x => [x.id, x.company_name])), [companies]);
  const departmentMap = useMemo(() => Object.fromEntries(departments.map(x => [x.id, x.department_name])), [departments]);
  const filteredDepartments = departments.filter(x => [x.department_name, x.department_code, companyMap[x.company_id]].some(v => clean(v).toLocaleLowerCase("tr").includes(search.toLocaleLowerCase("tr"))));
  const filteredPositions = positions.filter(x => [x.position_title, x.position_code, departmentMap[x.department_id]].some(v => clean(v).toLocaleLowerCase("tr").includes(search.toLocaleLowerCase("tr"))));
  const personnelMap = useMemo(() => Object.fromEntries(personnel.map(x => [x.id, x.full_name || "İsimsiz personel"])), [personnel]);
  const activePersonnel = personnel.filter(x => ["aktif", "active"].includes(clean(x.status).toLocaleLowerCase("tr")));

  const openNew = () => {
    setEditingId(null);
    setDepartmentForm({ ...blankDepartment, company_id: companies[0]?.id ? String(companies[0].id) : "" });
    setPositionForm({ ...blankPosition, department_id: departments[0]?.id ? String(departments[0].id) : "" });
    setShowForm(true);
  };

  const openEditDepartment = (item) => {
    setEditingId(item.id);
    setDepartmentForm({ company_id: String(item.company_id), department_name: item.department_name || "", department_code: item.department_code || "", description: item.description || "", manager_personnel_id: item.manager_personnel_id ? String(item.manager_personnel_id) : "", status: item.status || "active" });
    setShowForm(true);
  };

  const openEditPosition = (item) => {
    setEditingId(item.id);
    setPositionForm({ department_id: String(item.department_id), position_title: item.position_title || "", position_code: item.position_code || "", description: item.description || "", reports_to_position_id: item.reports_to_position_id ? String(item.reports_to_position_id) : "", status: item.status || "active" });
    setShowForm(true);
  };

  const saveDepartment = async (event) => {
    event.preventDefault();
    if (!departmentForm.company_id || !clean(departmentForm.department_name)) return alert("Şirket ve departman adı zorunludur.");
    setSaving(true);
    const payload = { company_id: Number(departmentForm.company_id), department_name: clean(departmentForm.department_name), department_code: clean(departmentForm.department_code) || null, description: clean(departmentForm.description) || null, manager_personnel_id: departmentForm.manager_personnel_id ? Number(departmentForm.manager_personnel_id) : null, status: departmentForm.status };
    const result = editingId
      ? await supabase.from("hr_departments").update(payload).eq("id", editingId)
      : await supabase.from("hr_departments").insert(payload);
    setSaving(false);
    if (result.error) return alert("Departman kaydedilemedi: " + result.error.message);
    setShowForm(false); await loadData();
  };

  const savePosition = async (event) => {
    event.preventDefault();
    if (!positionForm.department_id || !clean(positionForm.position_title)) return alert("Departman ve pozisyon adı zorunludur.");
    setSaving(true);
    const payload = { department_id: Number(positionForm.department_id), position_title: clean(positionForm.position_title), position_code: clean(positionForm.position_code) || null, description: clean(positionForm.description) || null, reports_to_position_id: positionForm.reports_to_position_id ? Number(positionForm.reports_to_position_id) : null, status: positionForm.status };
    if (payload.reports_to_position_id === editingId) { setSaving(false); return alert("Bir pozisyon kendisine bağlı olamaz."); }
    const result = editingId
      ? await supabase.from("hr_positions").update(payload).eq("id", editingId)
      : await supabase.from("hr_positions").insert(payload);
    setSaving(false);
    if (result.error) return alert("Pozisyon kaydedilemedi: " + result.error.message);
    setShowForm(false); await loadData();
  };

  const removeItem = async (item) => {
    const isDepartment = tab === "departments";
    const label = isDepartment ? item.department_name : item.position_title;
    if (!window.confirm('"' + label + '" kaydını silmek istediğinize emin misiniz?')) return;
    const result = await supabase.from(isDepartment ? "hr_departments" : "hr_positions").delete().eq("id", item.id);
    if (result.error) return alert("Silme işlemi başarısız: " + result.error.message + (isDepartment ? " Bu departmana bağlı pozisyonlar olabilir." : ""));
    await loadData();
  };

  return (
    <div className="hr-page">
      <div className="hr-header">
        <div><span className="hr-eyebrow">İNSAN KAYNAKLARI</span><h1>İK Yönetimi</h1><p>Departmanları, pozisyonları ve organizasyon yapısını yönetin.</p></div>
        {tab !== "organization" && <button className="hr-primary" onClick={openNew}>＋ Yeni {tab === "departments" ? "Departman" : "Pozisyon"}</button>}
      </div>

      <div className="hr-stats">
        <div className="hr-stat"><span>Toplam Personel</span><strong>{personnel.length}</strong></div>
        <div className="hr-stat"><span>Departman</span><strong>{departments.length}</strong></div>
        <div className="hr-stat"><span>Pozisyon</span><strong>{positions.length}</strong></div>
        <div className="hr-stat"><span>Aktif Personel</span><strong>{personnel.filter(x => clean(x.status).toLocaleLowerCase("tr") === "aktif" || clean(x.status).toLocaleLowerCase("tr") === "active").length}</strong></div>
      </div>

      <div className="hr-panel">
        <div className="hr-toolbar">
          <div className="hr-tabs">
            <button className={tab === "departments" ? "active" : ""} onClick={() => { setTab("departments"); setSearch(""); setShowForm(false); }}>Departmanlar</button>
            <button className={tab === "positions" ? "active" : ""} onClick={() => { setTab("positions"); setSearch(""); setShowForm(false); }}>Pozisyonlar</button>
            <button className={tab === "organization" ? "active" : ""} onClick={() => { setTab("organization"); setSearch(""); setShowForm(false); }}>Organizasyon Şeması</button>
          </div>
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Kayıtlarda ara..." />
        </div>

        {loading ? <div className="hr-empty">Kayıtlar yükleniyor...</div> : tab === "departments" ? (
          <div className="hr-table-wrap"><table className="hr-table"><thead><tr><th>Departman</th><th>Kod</th><th>Şirket</th><th>Yönetici</th><th>Pozisyon</th><th>Durum</th><th>İşlemler</th></tr></thead><tbody>
            {filteredDepartments.map(item => <tr key={item.id}><td><strong>{item.department_name}</strong></td><td>{item.department_code || "—"}</td><td>{companyMap[item.company_id] || "—"}</td><td>{personnelMap[item.manager_personnel_id] || "Atanmadı"}</td><td>{positions.filter(p => p.department_id === item.id).length}</td><td><span className={item.status === "active" ? "hr-status active" : "hr-status"}>{item.status === "active" ? "Aktif" : "Pasif"}</span></td><td><button className="hr-action" onClick={() => openEditDepartment(item)}>Düzenle</button><button className="hr-action danger" onClick={() => removeItem(item)}>Sil</button></td></tr>)}
            {!filteredDepartments.length && <tr><td colSpan="7" className="hr-empty">Henüz departman kaydı bulunmuyor.</td></tr>}
          </tbody></table></div>
        ) : tab === "positions" ? (
          <div className="hr-table-wrap"><table className="hr-table"><thead><tr><th>Pozisyon</th><th>Kod</th><th>Departman</th><th>Bağlı Pozisyon</th><th>Durum</th><th>İşlemler</th></tr></thead><tbody>
            {filteredPositions.map(item => <tr key={item.id}><td><strong>{item.position_title}</strong></td><td>{item.position_code || "—"}</td><td>{departmentMap[item.department_id] || "—"}</td><td>{positions.find(p => p.id === item.reports_to_position_id)?.position_title || "—"}</td><td><span className={item.status === "active" ? "hr-status active" : "hr-status"}>{item.status === "active" ? "Aktif" : "Pasif"}</span></td><td><button className="hr-action" onClick={() => openEditPosition(item)}>Düzenle</button><button className="hr-action danger" onClick={() => removeItem(item)}>Sil</button></td></tr>)}
            {!filteredPositions.length && <tr><td colSpan="6" className="hr-empty">Henüz pozisyon kaydı bulunmuyor.</td></tr>}
          </tbody></table></div>
        ) : (
          <div className="hr-org">
            <p className="hr-org-note">Bu şema pozisyonlar arasındaki raporlama ilişkisini gösterir. Personel atamaları mevcut departman yöneticisi alanından yapılır.</p>
            {departments.map(dept => {
              const deptPositions = positions.filter(p => p.department_id === dept.id);
              const roots = deptPositions.filter(p => !p.reports_to_position_id || !positions.some(parent => parent.id === p.reports_to_position_id));
              const renderNode = (item, depth = 0, trail = []) => {
                if (trail.includes(item.id)) return null;
                const children = deptPositions.filter(p => p.reports_to_position_id === item.id);
                return <div className="hr-org-node" style={{ marginLeft: Math.min(depth, 5) * 22 }} key={item.id}>
                  <div className="hr-org-card"><strong>{item.position_title}</strong><span>{item.position_code || "Pozisyon"}</span>{item.status !== "active" && <small>Pasif</small>}</div>
                  {children.map(child => renderNode(child, depth + 1, [...trail, item.id]))}
                </div>;
              };
              const reachable = new Set();
              const mark = (item, trail = []) => { if (!item || trail.includes(item.id) || reachable.has(item.id)) return; reachable.add(item.id); deptPositions.filter(p => p.reports_to_position_id === item.id).forEach(child => mark(child, [...trail, item.id])); };
              roots.forEach(root => mark(root));
              const orphaned = deptPositions.filter(p => !reachable.has(p.id));
              return <section className="hr-org-department" key={dept.id}>
                <div className="hr-org-dept-head"><div><span>{companyMap[dept.company_id] || "Şirket"}</span><h3>{dept.department_name}</h3></div><div className="hr-org-manager">Yönetici: <strong>{personnelMap[dept.manager_personnel_id] || "Atanmadı"}</strong></div></div>
                {roots.map(root => renderNode(root))}
                {orphaned.map(item => renderNode(item))}
                {!deptPositions.length && <p className="hr-org-empty">Bu departmana henüz pozisyon eklenmemiş.</p>}
              </section>;
            })}
            {!departments.length && <div className="hr-empty">Organizasyon şeması için önce departman oluşturun.</div>}
          </div>
        )}
      </div>

      {showForm && <div className="hr-modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setShowForm(false); }}><div className="hr-modal">
        <div className="hr-modal-head"><h2>{editingId ? "Kaydı Düzenle" : "Yeni Kayıt"}</h2><button onClick={() => setShowForm(false)}>×</button></div>
        {tab === "departments" ? <form onSubmit={saveDepartment}>
          <label>Şirket<select required value={departmentForm.company_id} onChange={e => setDepartmentForm({ ...departmentForm, company_id: e.target.value })}><option value="">Şirket seçin</option>{companies.map(c => <option key={c.id} value={c.id}>{c.company_name}</option>)}</select></label>
          <label>Departman adı<input required value={departmentForm.department_name} onChange={e => setDepartmentForm({ ...departmentForm, department_name: e.target.value })} /></label>
          <label>Departman kodu<input value={departmentForm.department_code} onChange={e => setDepartmentForm({ ...departmentForm, department_code: e.target.value })} /></label>
          <label>Departman yöneticisi<select value={departmentForm.manager_personnel_id} onChange={e => setDepartmentForm({ ...departmentForm, manager_personnel_id: e.target.value })}><option value="">Yönetici atanmadı</option>{activePersonnel.map(p => <option key={p.id} value={p.id}>{p.full_name || "İsimsiz personel"}</option>)}</select></label>
          <label>Açıklama<textarea value={departmentForm.description} onChange={e => setDepartmentForm({ ...departmentForm, description: e.target.value })} /></label>
          <label>Durum<select value={departmentForm.status} onChange={e => setDepartmentForm({ ...departmentForm, status: e.target.value })}><option value="active">Aktif</option><option value="inactive">Pasif</option></select></label>
          <div className="hr-form-actions"><button type="button" onClick={() => setShowForm(false)}>Vazgeç</button><button className="hr-primary" disabled={saving}>{saving ? "Kaydediliyor..." : "Kaydet"}</button></div>
        </form> : <form onSubmit={savePosition}>
          <label>Departman<select required value={positionForm.department_id} onChange={e => setPositionForm({ ...positionForm, department_id: e.target.value })}><option value="">Departman seçin</option>{departments.map(d => <option key={d.id} value={d.id}>{d.department_name}</option>)}</select></label>
          <label>Pozisyon adı<input required value={positionForm.position_title} onChange={e => setPositionForm({ ...positionForm, position_title: e.target.value })} /></label>
          <label>Pozisyon kodu<input value={positionForm.position_code} onChange={e => setPositionForm({ ...positionForm, position_code: e.target.value })} /></label>
          <label>Bağlı olduğu pozisyon<select value={positionForm.reports_to_position_id} onChange={e => setPositionForm({ ...positionForm, reports_to_position_id: e.target.value })}><option value="">Üst pozisyon yok</option>{positions.filter(p => p.id !== editingId).map(p => <option key={p.id} value={p.id}>{p.position_title}</option>)}</select></label>
          <label>Açıklama<textarea value={positionForm.description} onChange={e => setPositionForm({ ...positionForm, description: e.target.value })} /></label>
          <label>Durum<select value={positionForm.status} onChange={e => setPositionForm({ ...positionForm, status: e.target.value })}><option value="active">Aktif</option><option value="inactive">Pasif</option></select></label>
          <div className="hr-form-actions"><button type="button" onClick={() => setShowForm(false)}>Vazgeç</button><button className="hr-primary" disabled={saving}>{saving ? "Kaydediliyor..." : "Kaydet"}</button></div>
        </form>}
      </div></div>}
    </div>
  );
}
