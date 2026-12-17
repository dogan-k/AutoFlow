import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "../services/supabase";
import "./LeaveManagement.css";

const emptyForm = {
  personnel_id: "",
  leave_type_id: "",
  start_date: "",
  end_date: "",
  requested_days: "",
  reason: "",
};

const statusLabels = {
  pending: "Beklemede",
  approved: "Onaylandı",
  rejected: "Reddedildi",
  cancelled: "İptal Edildi",
};

function LeaveManagement() {
  const [requests, setRequests] = useState([]);
  const [personnel, setPersonnel] = useState([]);
  const [leaveTypes, setLeaveTypes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [statusFilter, setStatusFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [decisionNotes, setDecisionNotes] = useState({});
  const [showTypeForm, setShowTypeForm] = useState(false);
  const [newTypeName, setNewTypeName] = useState("");
  const [newTypePaid, setNewTypePaid] = useState(true);

  const loadData = async () => {
    setLoading(true);
    const [requestResult, personnelResult, typeResult] = await Promise.all([
      supabase.from("hr_leave_requests").select("*").order("created_at", { ascending: false }),
      supabase.from("personnel").select("id, full_name, employee_number, company_id, status").order("full_name"),
      supabase.from("hr_leave_types").select("*").order("leave_type_name"),
    ]);
    const errors = [requestResult.error, personnelResult.error, typeResult.error].filter(Boolean);
    if (errors.length) alert("İzin verileri yüklenirken hata oluştu: " + errors.map(e => e.message).join(" | "));
    setRequests(requestResult.data || []);
    setPersonnel(personnelResult.data || []);
    setLeaveTypes(typeResult.data || []);
    setLoading(false);
  };

  useEffect(() => { loadData(); }, []);

  const personnelMap = useMemo(
    () => Object.fromEntries(personnel.map(p => [String(p.id), p])),
    [personnel]
  );
  const typeMap = useMemo(
    () => Object.fromEntries(leaveTypes.map(t => [String(t.id), t.leave_type_name])),
    [leaveTypes]
  );

  const filteredRequests = useMemo(() => requests.filter(item => {
    const person = personnelMap[String(item.personnel_id)];
    const term = search.trim().toLocaleLowerCase("tr");
    const matchesSearch = !term || [
      person?.full_name, person?.employee_number, item.reason, typeMap[String(item.leave_type_id)]
    ].some(value => String(value || "").toLocaleLowerCase("tr").includes(term));
    return matchesSearch &&
      (statusFilter === "all" || item.status === statusFilter) &&
      (typeFilter === "all" || String(item.leave_type_id) === typeFilter);
  }), [requests, personnelMap, typeMap, search, statusFilter, typeFilter]);

  const counts = useMemo(() => ({
    total: requests.length,
    pending: requests.filter(r => r.status === "pending").length,
    approved: requests.filter(r => r.status === "approved").length,
    rejected: requests.filter(r => r.status === "rejected").length,
  }), [requests]);

  const openNewForm = () => {
    setEditingId(null);
    setForm({ ...emptyForm });
    setShowForm(true);
  };

  const openEditForm = item => {
    if (item.status !== "pending") return alert("Yalnızca bekleyen izin talepleri düzenlenebilir.");
    setEditingId(item.id);
    setForm({
      personnel_id: String(item.personnel_id),
      leave_type_id: String(item.leave_type_id),
      start_date: item.start_date || "",
      end_date: item.end_date || "",
      requested_days: item.requested_days ?? "",
      reason: item.reason || "",
    });
    setShowForm(true);
  };

  const handleSubmit = async event => {
    event.preventDefault();
    if (!form.personnel_id || !form.leave_type_id || !form.start_date || !form.end_date) {
      return alert("Personel, izin türü ve tarih alanları zorunludur.");
    }
    if (form.end_date < form.start_date) return alert("Bitiş tarihi başlangıç tarihinden önce olamaz.");
    const payload = {
      personnel_id: Number(form.personnel_id),
      leave_type_id: Number(form.leave_type_id),
      start_date: form.start_date,
      end_date: form.end_date,
      requested_days: form.requested_days === "" ? null : Number(form.requested_days),
      reason: form.reason.trim() || null,
    };
    if (payload.requested_days !== null && (!Number.isFinite(payload.requested_days) || payload.requested_days <= 0)) {
      return alert("İzin günü sıfırdan büyük bir sayı olmalıdır.");
    }
    setSaving(true);
    const result = editingId
      ? await supabase.from("hr_leave_requests").update(payload).eq("id", editingId).eq("status", "pending")
      : await supabase.from("hr_leave_requests").insert([payload]);
    setSaving(false);
    if (result.error) return alert("İzin kaydı kaydedilemedi: " + result.error.message);
    setShowForm(false);
    setEditingId(null);
    setForm({ ...emptyForm });
    await loadData();
  };

  const updateStatus = async (item, status) => {
    if (item.status !== "pending") return alert("Yalnızca bekleyen taleplerin durumu değiştirilebilir.");
    const confirmation = status === "approved" ? "Bu izin talebini onaylamak istiyor musunuz?" :
      status === "rejected" ? "Bu izin talebini reddetmek istiyor musunuz?" :
      "Bu izin talebini iptal etmek istiyor musunuz?";
    if (!window.confirm(confirmation)) return;
    const { data: authData } = await supabase.auth.getUser();
    const note = (decisionNotes[item.id] || "").trim();
    const { error } = await supabase.from("hr_leave_requests").update({
      status,
      decision_note: note || null,
      reviewed_by: authData?.user?.id || null,
      reviewed_at: new Date().toISOString(),
    }).eq("id", item.id).eq("status", "pending");
    if (error) return alert("İşlem gerçekleştirilemedi: " + error.message);
    await loadData();
  };

  const addLeaveType = async event => {
    event.preventDefault();
    const name = newTypeName.trim();
    if (!name) return;
    const { error } = await supabase.from("hr_leave_types").insert([{
      leave_type_name: name,
      is_paid: newTypePaid,
      status: "active",
    }]);
    if (error) return alert("İzin türü eklenemedi: " + error.message);
    setNewTypeName("");
    setShowTypeForm(false);
    await loadData();
  };

  return (
    <div className="leave-page">
      <div className="leave-header">
        <div>
          <span className="leave-eyebrow">İNSAN KAYNAKLARI</span>
          <h1>İzin Yönetimi</h1>
          <p>Personel izin taleplerini, kararları ve izin geçmişini yönetin.</p>
        </div>
        <div className="leave-header-actions">
          <button className="leave-secondary" type="button" onClick={() => setShowTypeForm(v => !v)}>İzin Türleri</button>
          <button className="leave-primary" type="button" onClick={openNewForm}>+ Yeni İzin Kaydı</button>
        </div>
      </div>

      <div className="leave-stats">
        <div className="leave-stat"><span>Toplam Kayıt</span><strong>{counts.total}</strong></div>
        <div className="leave-stat"><span>Onay Bekleyen</span><strong>{counts.pending}</strong></div>
        <div className="leave-stat"><span>Onaylanan</span><strong>{counts.approved}</strong></div>
        <div className="leave-stat"><span>Reddedilen</span><strong>{counts.rejected}</strong></div>
      </div>

      {showTypeForm && <section className="leave-panel leave-type-panel">
        <div><h2>İzin Türü Ekle</h2><p>Yeni izin türleri izin kayıtlarında seçilebilir.</p></div>
        <form onSubmit={addLeaveType}>
          <input value={newTypeName} onChange={e => setNewTypeName(e.target.value)} placeholder="Örn. Taşınma İzni" required />
          <label className="leave-check"><input type="checkbox" checked={newTypePaid} onChange={e => setNewTypePaid(e.target.checked)} /> Ücretli izin</label>
          <button className="leave-primary" type="submit">Türü Kaydet</button>
        </form>
        <div className="leave-type-list">{leaveTypes.map(type => <span key={type.id}>{type.leave_type_name} · {type.is_paid ? "Ücretli" : "Ücretsiz"}</span>)}</div>
      </section>}

      <section className="leave-panel">
        <div className="leave-toolbar">
          <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Personel veya açıklama ara..." />
          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
            <option value="all">Tüm Durumlar</option>
            <option value="pending">Beklemede</option>
            <option value="approved">Onaylandı</option>
            <option value="rejected">Reddedildi</option>
            <option value="cancelled">İptal Edildi</option>
          </select>
          <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)}>
            <option value="all">Tüm İzin Türleri</option>
            {leaveTypes.map(type => <option key={type.id} value={String(type.id)}>{type.leave_type_name}</option>)}
          </select>
        </div>
        <div className="leave-table-wrap">
          {loading ? <p className="leave-empty">İzin kayıtları yükleniyor...</p> : (
            <table className="leave-table">
              <thead><tr><th>Personel</th><th>İzin Türü</th><th>Başlangıç</th><th>Bitiş</th><th>Gün</th><th>Durum</th><th>Açıklama / Karar</th><th>İşlemler</th></tr></thead>
              <tbody>
                {filteredRequests.length === 0 ? <tr><td colSpan="8" className="leave-empty">Filtrelere uygun izin kaydı bulunamadı.</td></tr> :
                  filteredRequests.map(item => {
                    const person = personnelMap[String(item.personnel_id)];
                    return <tr key={item.id}>
                      <td><strong>{person?.full_name || "Personel kaydı bulunamadı"}</strong><small>{person?.employee_number || ""}</small></td>
                      <td>{typeMap[String(item.leave_type_id)] || "—"}</td>
                      <td>{item.start_date}</td><td>{item.end_date}</td>
                      <td>{item.requested_days ?? "—"}</td>
                      <td><span className={"leave-status " + item.status}>{statusLabels[item.status] || item.status}</span></td>
                      <td className="leave-notes">{item.reason || "—"}{item.decision_note && <small>Karar: {item.decision_note}</small>}</td>
                      <td><div className="leave-actions">
                        {item.status === "pending" ? <>
                          <button type="button" onClick={() => openEditForm(item)}>Düzenle</button>
                          <input aria-label="Karar notu" placeholder="Karar notu" value={decisionNotes[item.id] || ""} onChange={e => setDecisionNotes(current => ({ ...current, [item.id]: e.target.value }))} />
                          <button type="button" onClick={() => updateStatus(item, "approved")}>Onayla</button>
                          <button type="button" className="leave-danger" onClick={() => updateStatus(item, "rejected")}>Reddet</button>
                          <button type="button" className="leave-muted" onClick={() => updateStatus(item, "cancelled")}>İptal</button>
                        </> : <span className="leave-locked">İşlem tamamlandı</span>}
                      </div></td>
                    </tr>;
                  })}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {showForm && <div className="leave-modal-backdrop"><div className="leave-modal">
        <div className="leave-modal-head"><h2>{editingId ? "İzin Kaydını Düzenle" : "Yeni İzin Kaydı"}</h2><button type="button" onClick={() => setShowForm(false)}>×</button></div>
        <form onSubmit={handleSubmit}>
          <label>Personel *
            <select value={form.personnel_id} onChange={e => setForm(current => ({ ...current, personnel_id: e.target.value }))} required>
              <option value="">Personel seçiniz</option>
              {personnel.map(person => <option key={person.id} value={person.id}>{person.full_name}{person.employee_number ? " · " + person.employee_number : ""}</option>)}
            </select>
          </label>
          <label>İzin Türü *
            <select value={form.leave_type_id} onChange={e => setForm(current => ({ ...current, leave_type_id: e.target.value }))} required>
              <option value="">İzin türü seçiniz</option>
              {leaveTypes.filter(type => type.status === "active").map(type => <option key={type.id} value={type.id}>{type.leave_type_name}</option>)}
            </select>
          </label>
          <div className="leave-date-grid">
            <label>Başlangıç Tarihi *<input type="date" value={form.start_date} onChange={e => setForm(current => ({ ...current, start_date: e.target.value }))} required /></label>
            <label>Bitiş Tarihi *<input type="date" min={form.start_date || undefined} value={form.end_date} onChange={e => setForm(current => ({ ...current, end_date: e.target.value }))} required /></label>
          </div>
          <label>İzin Günü
            <input type="number" min="0.5" step="0.5" value={form.requested_days} onChange={e => setForm(current => ({ ...current, requested_days: e.target.value }))} placeholder="Boş bırakılabilir; henüz otomatik hesaplanmaz" />
          </label>
          <label>Açıklama<textarea rows="3" value={form.reason} onChange={e => setForm(current => ({ ...current, reason: e.target.value }))} /></label>
          <div className="leave-form-actions">
            <button type="button" className="leave-secondary" onClick={() => setShowForm(false)}>Vazgeç</button>
            <button type="submit" className="leave-primary" disabled={saving}>{saving ? "Kaydediliyor..." : "Kaydet"}</button>
          </div>
        </form>
      </div></div>}
    </div>
  );
}

export default LeaveManagement;
