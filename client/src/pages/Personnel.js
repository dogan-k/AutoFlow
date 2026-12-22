import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "../services/supabase";
import "./Personnel.css";
import { useAuth } from "../context/AuthContext";
const safeTrim = (value) => String(value ?? "").trim();
const isActive = (value) => ["aktif", "active"].includes(safeTrim(value).toLocaleLowerCase("tr"));

function Personnel() {
const { profile } = useAuth();
const isAdmin = profile?.role === "admin";
const [personnel, setPersonnel] = useState([]);
const [companies, setCompanies] = useState([]);
const [departments, setDepartments] = useState([]);
const [sections, setSections] = useState([]);
const [positions, setPositions] = useState([]);
const [loading, setLoading] = useState(true);
const [search, setSearch] = useState("");
const [statusFilter, setStatusFilter] = useState("Tümü");
const [showForm, setShowForm] = useState(false);
const [editingId, setEditingId] = useState(null);

const emptyForm = {
full_name: "", phone: "", email: "", position: "", company_id: "",
department_id: "", section_id: "", hr_position_id: "", status: "Aktif",
identity_number: "", employee_number: "", address: "", hire_date: "", photo_path: "", user_id: "",
};
const [form, setForm] = useState(emptyForm);

const loadData = async () => {
setLoading(true);
const [personnelResult, companiesResult, departmentsResult, sectionsResult, positionsResult] = await Promise.all([
supabase.from("personnel").select("*").order("id", { ascending: false }),
supabase.from("companies").select("id, company_name").order("company_name"),
supabase.from("hr_departments").select("id, company_id, department_name, status").order("department_name"),
supabase.from("hr_sections").select("id, department_id, section_name, status").order("section_name"),
supabase.from("hr_positions").select("id, department_id, section_id, position_title, status").order("position_title"),
]);

if (personnelResult.error) alert("Personel kayıtları alınamadı: " + personnelResult.error.message);
else setPersonnel(personnelResult.data || []);
if (companiesResult.error) alert("Şirketler alınamadı: " + companiesResult.error.message);
else setCompanies(companiesResult.data || []);
if (departmentsResult.error) alert("Departmanlar alınamadı: " + departmentsResult.error.message);
else setDepartments(departmentsResult.data || []);
if (sectionsResult.error) alert("Bölümler alınamadı: " + sectionsResult.error.message);
else setSections(sectionsResult.data || []);
if (positionsResult.error) alert("Pozisyonlar alınamadı: " + positionsResult.error.message);
else setPositions(positionsResult.data || []);
setLoading(false);
};

useEffect(() => { loadData(); }, []);

const companyMap = useMemo(() => Object.fromEntries(companies.map(c => [c.id, c.company_name])), [companies]);
const departmentMap = useMemo(() => Object.fromEntries(departments.map(d => [d.id, d.department_name])), [departments]);
const sectionMap = useMemo(() => Object.fromEntries(sections.map(s => [s.id, s.section_name])), [sections]);
const positionMap = useMemo(() => Object.fromEntries(positions.map(p => [p.id, p.position_title])), [positions]);
const availableDepartments = departments.filter(d => String(d.company_id) === String(form.company_id) && isActive(d.status));
const availableSections = sections.filter(s => String(s.department_id) === String(form.department_id) && isActive(s.status));
const availablePositions = positions.filter(p => String(p.department_id) === String(form.department_id) && (!p.section_id || String(p.section_id) === String(form.section_id)) && isActive(p.status));

const filteredPersonnel = useMemo(() => personnel.filter(person => {
const term = search.toLocaleLowerCase("tr");
const matchesSearch = [
person.full_name, person.phone, person.email, person.position, person.employee_number,
companyMap[person.company_id], departmentMap[person.department_id],
sectionMap[person.section_id], positionMap[person.hr_position_id],
].some(value => String(value || "").toLocaleLowerCase("tr").includes(term));
return matchesSearch && (statusFilter === "Tümü" || person.status === statusFilter);
}), [personnel, search, statusFilter, companyMap, departmentMap, sectionMap, positionMap]);

const openNewForm = () => { setEditingId(null); setForm({ ...emptyForm }); setShowForm(true); };
const openEditForm = (person) => {
setEditingId(person.id);
setForm({
...emptyForm,
full_name: safeTrim(person.full_name), phone: safeTrim(person.phone), email: safeTrim(person.email),
position: safeTrim(person.position), company_id: person.company_id ? String(person.company_id) : "",
department_id: person.department_id ? String(person.department_id) : "",
section_id: person.section_id ? String(person.section_id) : "",
hr_position_id: person.hr_position_id ? String(person.hr_position_id) : "",
status: person.status || "Aktif", identity_number: safeTrim(person.identity_number),
employee_number: safeTrim(person.employee_number), address: safeTrim(person.address),
hire_date: person.hire_date || "", photo_path: safeTrim(person.photo_path), user_id: safeTrim(person.user_id),
});
setShowForm(true);
};

const handleChange = (event) => {
const { name, value } = event.target;
setForm(current => ({ ...current, [name]: value }));
};

const handleSubmit = async (event) => {
event.preventDefault();
const fullName = safeTrim(form.full_name);
if (!fullName) return alert("Ad soyad alanı zorunludur.");
const selectedPosition = positions.find(p => String(p.id) === String(form.hr_position_id));
const payload = {
full_name: fullName, phone: safeTrim(form.phone) || null, email: safeTrim(form.email) || null,
position: selectedPosition?.position_title || safeTrim(form.position) || null,
department_id: form.department_id ? Number(form.department_id) : null,
section_id: form.section_id ? Number(form.section_id) : null,
hr_position_id: form.hr_position_id ? Number(form.hr_position_id) : null,
company_id: form.company_id ? Number(form.company_id) : null,
status: form.status, identity_number: safeTrim(form.identity_number) || null,
employee_number: safeTrim(form.employee_number) || null, address: safeTrim(form.address) || null,
hire_date: safeTrim(form.hire_date) || null, photo_path: safeTrim(form.photo_path) || null,
...(isAdmin ? { user_id: safeTrim(form.user_id) || null } : {}),
};
const result = editingId
? await supabase.from("personnel").update(payload).eq("id", editingId)
: await supabase.from("personnel").insert([payload]);
if (result.error) return alert("Kayıt işlemi başarısız: " + result.error.message);
setShowForm(false); setForm(emptyForm); setEditingId(null); await loadData();
};

const handleDelete = async (id) => {
if (id == null) return alert("Silinecek personel bulunamadı.");
if (!window.confirm("Bu personeli silmek istediğinize emin misiniz?")) return;
const { error } = await supabase.from("personnel").delete().eq("id", id);
if (error) return alert("Silme işlemi başarısız: " + error.message);
await loadData();
};

const totalActive = personnel.filter(p => p.status === "Aktif").length;
const totalPassive = personnel.filter(p => p.status !== "Aktif").length;

return (
<div className="personnel-page">
<div className="personnel-header">
<div><h1>Personel Yönetimi</h1><p>Personel kayıtlarını ve çalışma durumlarını yönetin.</p></div>
<button className="personnel-primary-btn" onClick={openNewForm}>+ Yeni Personel</button>
</div>
<div className="personnel-stats">
<div className="personnel-stat-card"><span>Toplam Personel</span><strong>{personnel.length}</strong></div>
<div className="personnel-stat-card"><span>Aktif Personel</span><strong>{totalActive}</strong></div>
<div className="personnel-stat-card"><span>Pasif Personel</span><strong>{totalPassive}</strong></div>
<div className="personnel-stat-card"><span>Şirket Sayısı</span><strong>{companies.length}</strong></div>
</div>
<div className="personnel-toolbar">
<input type="search" placeholder="Personel, telefon, görev veya şirket ara..." value={search} onChange={event => setSearch(event.target.value)} />
<select value={statusFilter} onChange={event => setStatusFilter(event.target.value)}>
<option value="Tümü">Tüm Durumlar</option><option value="Aktif">Aktif</option><option value="Pasif">Pasif</option>
</select>
</div>
<div className="personnel-table-wrapper">
{loading ? <p className="personnel-message">Personeller yükleniyor...</p> : (
<table className="personnel-table">
<thead><tr><th>Personel</th><th>Personel No</th><th>Görev</th><th>Şirket</th><th>Departman</th><th>Bölüm</th><th>Pozisyon</th><th>Telefon</th><th>İşe Giriş</th><th>Durum</th><th>İşlemler</th></tr></thead>
<tbody>
{filteredPersonnel.length === 0 ? <tr><td colSpan="11" className="personnel-message">Kayıt bulunamadı.</td></tr> : filteredPersonnel.map(person => (
<tr key={person.id}>
<td><div className="personnel-name-cell">
{person.photo_path ? <img src={person.photo_path} alt="" /> : <div className="personnel-avatar">{(person.full_name || "?").charAt(0).toLocaleUpperCase("tr")}</div>}
<div><strong>{person.full_name}</strong><small>{person.email}</small></div>
</div></td>
<td>{person.employee_number || "-"}</td><td>{person.position || "-"}</td>
<td>{companyMap[person.company_id] || "-"}</td><td>{departmentMap[person.department_id] || "-"}</td>
<td>{sectionMap[person.section_id] || "-"}</td><td>{positionMap[person.hr_position_id] || person.position || "-"}</td>
<td>{person.phone || "-"}</td><td>{person.hire_date || "-"}</td>
<td><span className={"personnel-status " + (person.status === "Aktif" ? "active" : "passive")}>{person.status || "Belirtilmedi"}</span></td>
<td><div className="personnel-actions"><button type="button" onClick={() => openEditForm(person)}>Düzenle</button><button type="button" className="delete" onClick={() => handleDelete(person.id)}>Sil</button></div></td>
</tr>
))}
</tbody>
</table>
)}
</div>
{showForm && (
<div className="personnel-modal-backdrop"><div className="personnel-modal">
<div className="personnel-modal-header"><h2>{editingId ? "Personel Düzenle" : "Yeni Personel"}</h2><button type="button" onClick={() => setShowForm(false)}>×</button></div>
<form onSubmit={handleSubmit}><div className="personnel-form-grid">
<label>Personel Numarası<input name="employee_number" value={form.employee_number} onChange={handleChange} /></label>
<label>Telefon<input name="phone" value={form.phone} onChange={handleChange} /></label>
<label>E-posta<input type="email" name="email" value={form.email} onChange={handleChange} /></label>
{isAdmin && <label>Oturum Kullanıcı UUID (QR puantaj eşleştirmesi)<input name="user_id" value={form.user_id} onChange={handleChange} placeholder="Supabase Auth kullanıcı UUID" /></label>}
<label>Şirket<select name="company_id" value={form.company_id} onChange={event => setForm(current => ({ ...current, company_id: event.target.value, department_id: "", section_id: "", hr_position_id: "" }))}>
<option value="">Şirket seçiniz</option>{companies.map(company => <option key={company.id} value={company.id}>{company.company_name}</option>)}
</select></label>
<label>Ad Soyad *<input name="full_name" value={form.full_name} onChange={handleChange} required /></label>
<label>Departman<select name="department_id" value={form.department_id} onChange={event => setForm(current => ({ ...current, department_id: event.target.value, section_id: "", hr_position_id: "" }))} disabled={!form.company_id}>
<option value="">Departman seçiniz</option>{availableDepartments.map(d => <option key={d.id} value={d.id}>{d.department_name}</option>)}
</select></label>
<label>Bölüm<select name="section_id" value={form.section_id} onChange={event => setForm(current => ({ ...current, section_id: event.target.value, hr_position_id: "" }))} disabled={!form.department_id}>
<option value="">Bölüm seçiniz</option>{availableSections.map(s => <option key={s.id} value={s.id}>{s.section_name}</option>)}
</select></label>
<label>İK Pozisyonu<select name="hr_position_id" value={form.hr_position_id} onChange={event => {
const selected = positions.find(item => String(item.id) === event.target.value);
setForm(current => ({ ...current, hr_position_id: event.target.value, position: selected?.position_title || current.position }));
}} disabled={!form.department_id}>
<option value="">Pozisyon seçiniz</option>{availablePositions.map(p => <option key={p.id} value={p.id}>{p.position_title}</option>)}
</select></label>
<label>T.C. Kimlik Numarası<input name="identity_number" value={form.identity_number} onChange={handleChange} maxLength="11" inputMode="numeric" /></label>
<label>İşe Giriş Tarihi<input type="date" name="hire_date" value={form.hire_date} onChange={handleChange} /></label>
<label>Durum<select name="status" value={form.status} onChange={handleChange}><option value="Aktif">Aktif</option><option value="Pasif">Pasif</option></select></label>
<label className="personnel-full-width">Adres<textarea name="address" value={form.address} onChange={handleChange} rows="3" /></label>
<label className="personnel-full-width">Fotoğraf URL<input name="photo_path" value={form.photo_path} onChange={handleChange} placeholder="https://..." /></label>
</div>
<div className="personnel-form-actions"><button type="button" onClick={() => setShowForm(false)}>Vazgeç</button><button type="submit" className="personnel-primary-btn">{editingId ? "Değişiklikleri Kaydet" : "Personeli Kaydet"}</button></div>
</form>
</div></div>
)}
</div>
);
}
export default Personnel;
