import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "../services/supabase";
import { useAuth } from "../context/AuthContext";
import "./LeaveManagement.css";

const WORK_HOURS_PER_DAY = 8;
const emptyForm = {
  personnel_id: "", leave_type_id: "", leave_unit: "day",
  start_date: "", end_date: "", start_time: "09:00", end_time: "17:00",
  reason: "",
};
const statusLabels = { pending: "Beklemede", approved: "Onaylandı", rejected: "Reddedildi", cancelled: "İptal Edildi" };

function dateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return y + "-" + m + "-" + d;
}
function calculateWorkingDays(start, end, holidays) {
  if (!start || !end || end < start) return 0;
  const holidayMap = Object.fromEntries(holidays.map(h => [h.holiday_date, Number(h.day_fraction)]));
  const cursor = new Date(start + "T12:00:00");
  const last = new Date(end + "T12:00:00");
  let total = 0;
  while (cursor <= last) {
    const day = cursor.getDay();
    if (day !== 0 && day !== 6) total += Math.max(0, 1 - (holidayMap[dateKey(cursor)] || 0));
    cursor.setDate(cursor.getDate() + 1);
  }
  return Number(total.toFixed(2));
}
function formatDate(value) {
  if (!value) return "—";
  const [y, m, d] = value.split("-");
  return [d, m, y].join(".");
}
function LeaveManagement() {
  const { user, profile } = useAuth();
  const [requests, setRequests] = useState([]);
  const [personnel, setPersonnel] = useState([]);
  const [leaveTypes, setLeaveTypes] = useState([]);
  const [holidays, setHolidays] = useState([]);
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
  const [showHolidayForm, setShowHolidayForm] = useState(false);
  const [holidayForm, setHolidayForm] = useState({ holiday_date: "", holiday_name: "", day_fraction: "1" });

  const loadData = async () => {
    setLoading(true);
    const [requestResult, personnelResult, typeResult, holidayResult] = await Promise.all([
      supabase.from("hr_leave_requests").select("*").order("created_at", { ascending: false }),
      supabase.from("personnel").select("id, full_name, employee_number, company_id, status").order("full_name"),
      supabase.from("hr_leave_types").select("*").order("leave_type_name"),
      supabase.from("hr_public_holidays").select("*").order("holiday_date"),
    ]);
    const errors = [requestResult.error, personnelResult.error, typeResult.error, holidayResult.error].filter(Boolean);
    if (errors.length) alert("İzin verileri yüklenirken hata oluştu: " + errors.map(e => e.message).join(" | "));
    setRequests(requestResult.data || []);
    setPersonnel(personnelResult.data || []);
    setLeaveTypes(typeResult.data || []);
    setHolidays(holidayResult.data || []);
    setLoading(false);
  };
  useEffect(() => { loadData(); }, []);

  const personnelMap = useMemo(() => Object.fromEntries(personnel.map(p => [String(p.id), p])), [personnel]);
  const typeMap = useMemo(() => Object.fromEntries(leaveTypes.map(t => [String(t.id), t.leave_type_name])), [leaveTypes]);
  const calculatedDays = useMemo(() => calculateWorkingDays(form.start_date, form.end_date, holidays), [form.start_date, form.end_date, holidays]);
  const durationHours = useMemo(() => {
    if (!form.start_time || !form.end_time) return 0;
    const [sh, sm] = form.start_time.split(":").map(Number);
    const [eh, em] = form.end_time.split(":").map(Number);
    return Number((((eh * 60 + em) - (sh * 60 + sm)) / 60).toFixed(2));
  }, [form.start_time, form.end_time]);

  const filteredRequests = useMemo(() => requests.filter(item => {
    const person = personnelMap[String(item.personnel_id)];
    const term = search.trim().toLocaleLowerCase("tr");
    const matchesSearch = !term || [person?.full_name, person?.employee_number, item.reason, typeMap[String(item.leave_type_id)]]
      .some(value => String(value || "").toLocaleLowerCase("tr").includes(term));
    return matchesSearch && (statusFilter === "all" || item.status === statusFilter) &&
      (typeFilter === "all" || String(item.leave_type_id) === typeFilter);
  }), [requests, personnelMap, typeMap, search, statusFilter, typeFilter]);
  const counts = useMemo(() => ({
    total: requests.length, pending: requests.filter(r => r.status === "pending").length,
    approved: requests.filter(r => r.status === "approved").length, rejected: requests.filter(r => r.status === "rejected").length,
  }), [requests]);

  const openNewForm = () => { setEditingId(null); setForm({ ...emptyForm }); setShowForm(true); };
  const openEditForm = item => {
    if (item.status !== "pending") return alert("Yalnızca bekleyen izin talepleri düzenlenebilir.");
    setEditingId(item.id);
    setForm({
      personnel_id: String(item.personnel_id), leave_type_id: String(item.leave_type_id),
      leave_unit: item.leave_unit || "day", start_date: item.start_date || "", end_date: item.end_date || "",
      start_time: item.start_time || "09:00", end_time: item.end_time || "17:00", reason: item.reason || "",
    });
    setShowForm(true);
  };

  const handleSubmit = async event => {
    event.preventDefault();
    if (!form.personnel_id || !form.leave_type_id || !form.start_date) return alert("Personel, izin türü ve başlangıç tarihi zorunludur.");
    let payload;
    if (form.leave_unit === "hour") {
      if (durationHours <= 0) return alert("Saatlik izinde bitiş saati başlangıç saatinden sonra olmalıdır.");
      payload = {
        personnel_id: Number(form.personnel_id), leave_type_id: Number(form.leave_type_id),
        leave_unit: "hour", start_date: form.start_date, end_date: form.start_date,
        start_time: form.start_time, end_time: form.end_time, requested_hours: durationHours,
        requested_days: Number((durationHours / WORK_HOURS_PER_DAY).toFixed(2)), reason: form.reason.trim() || null,
      };
    } else {
      if (!form.end_date) return alert("Bitiş tarihi zorunludur.");
      if (form.end_date < form.start_date) return alert("Bitiş tarihi başlangıç tarihinden önce olamaz.");
      if (calculatedDays <= 0) return alert("Seçilen tarih aralığında hafta içi çalışma günü bulunmuyor. Resmî tatil ve hafta sonlarını kontrol edin.");
      payload = {
        personnel_id: Number(form.personnel_id), leave_type_id: Number(form.leave_type_id),
        leave_unit: "day", start_date: form.start_date, end_date: form.end_date,
        start_time: null, end_time: null, requested_hours: null, requested_days: calculatedDays,
        reason: form.reason.trim() || null,
      };
    }
    setSaving(true);
    const result = editingId
      ? await supabase.from("hr_leave_requests").update(payload).eq("id", editingId).eq("status", "pending")
      : await supabase.from("hr_leave_requests").insert([payload]);
    setSaving(false);
    if (result.error) return alert("İzin kaydı kaydedilemedi: " + result.error.message);
    setShowForm(false); setEditingId(null); setForm({ ...emptyForm }); await loadData();
  };

  const updateStatus = async (item, status) => {
    if (item.status !== "pending") return alert("Yalnızca bekleyen taleplerin durumu değiştirilebilir.");
    const confirmation = status === "approved" ? "Bu izin talebini onaylamak istiyor musunuz?" :
      status === "rejected" ? "Bu izin talebini reddetmek istiyor musunuz?" : "Bu izin talebini iptal etmek istiyor musunuz?";
    if (!window.confirm(confirmation)) return;
    const note = (decisionNotes[item.id] || "").trim();
    const reviewerName = profile?.full_name || profile?.username || user?.email || "Yönetici";
    const { error } = await supabase.from("hr_leave_requests").update({
      status, decision_note: note || null, reviewed_by: user?.id || null,
      reviewed_by_name: reviewerName, reviewed_at: new Date().toISOString(),
    }).eq("id", item.id).eq("status", "pending");
    if (error) return alert("İşlem gerçekleştirilemedi: " + error.message);
    await loadData();
  };

  const addLeaveType = async event => {
    event.preventDefault();
    const name = newTypeName.trim();
    if (!name) return;
    const { error } = await supabase.from("hr_leave_types").insert([{ leave_type_name: name, is_paid: newTypePaid, status: "active" }]);
    if (error) return alert("İzin türü eklenemedi: " + error.message);
    setNewTypeName(""); setShowTypeForm(false); await loadData();
  };
  const addHoliday = async event => {
    event.preventDefault();
    if (!holidayForm.holiday_date || !holidayForm.holiday_name.trim()) return;
    const { error } = await supabase.from("hr_public_holidays").insert([{
      holiday_date: holidayForm.holiday_date, holiday_name: holidayForm.holiday_name.trim(),
      day_fraction: Number(holidayForm.day_fraction),
    }]);
    if (error) return alert("Resmî tatil eklenemedi: " + error.message);
    setHolidayForm({ holiday_date: "", holiday_name: "", day_fraction: "1" }); setShowHolidayForm(false); await loadData();
  };
  const deleteHoliday = async holiday => {
    if (!window.confirm(holiday.holiday_name + " kaydını silmek istiyor musunuz?")) return;
    const { error } = await supabase.from("hr_public_holidays").delete().eq("id", holiday.id);
    if (error) return alert("Tatil silinemedi: " + error.message);
    await loadData();
  };
  const displayAmount = item => item.leave_unit === "hour"
    ? (item.requested_hours ?? "—") + " saat (" + (item.requested_days ?? 0) + " gün)"
    : (item.requested_days ?? calculateWorkingDays(item.start_date, item.end_date, holidays)) + " gün";

  return (
    <div className="leave-page">
      <div className="leave-header">
        <div><span className="leave-eyebrow">İNSAN KAYNAKLARI</span><h1>İzin Yönetimi</h1><p>Personel izin taleplerini, kararları ve izin geçmişini yönetin.</p></div>
        <div className="leave-header-actions">
          <button className="leave-secondary" type="button" onClick={() => setShowHolidayForm(v => !v)}>Resmî Tatiller</button>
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

      {showHolidayForm && <section className="leave-panel leave-type-panel">
        <div><h2>Resmî Tatil Takvimi</h2><p>Tam gün tatiller çalışma gününden 1 gün, yarım gün tatiller 0,5 gün düşer. Her yılın tatillerini buradan ekleyin.</p></div>
        <form onSubmit={addHoliday}>
          <input type="date" value={holidayForm.holiday_date} onChange={e => setHolidayForm(v => ({ ...v, holiday_date: e.target.value }))} required />
          <input value={holidayForm.holiday_name} onChange={e => setHolidayForm(v => ({ ...v, holiday_name: e.target.value }))} placeholder="Tatil adı" required />
          <select value={holidayForm.day_fraction} onChange={e => setHolidayForm(v => ({ ...v, day_fraction: e.target.value }))}><option value="1">Tam gün</option><option value="0.5">Yarım gün</option></select>
          <button className="leave-primary" type="submit">Tatil Ekle</button>
        </form>
        <div className="leave-holiday-list">{holidays.map(h => <span key={h.id}>{formatDate(h.holiday_date)} · {h.holiday_name} ({Number(h.day_fraction) === 0.5 ? "Yarım gün" : "Tam gün"}) <button type="button" onClick={() => deleteHoliday(h)}>Sil</button></span>)}</div>
      </section>}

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
          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}><option value="all">Tüm Durumlar</option><option value="pending">Beklemede</option><option value="approved">Onaylandı</option><option value="rejected">Reddedildi</option><option value="cancelled">İptal Edildi</option></select>
          <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)}><option value="all">Tüm İzin Türleri</option>{leaveTypes.map(type => <option key={type.id} value={String(type.id)}>{type.leave_type_name}</option>)}</select>
        </div>
        <div className="leave-table-wrap">
          {loading ? <p className="leave-empty">İzin kayıtları yükleniyor...</p> : <table className="leave-table">
            <thead><tr><th>Personel</th><th>İzin Türü</th><th>Başlangıç</th><th>Bitiş</th><th>Süre</th><th>Durum</th><th>Açıklama / Karar</th><th>İşlemler</th></tr></thead>
            <tbody>{filteredRequests.length === 0 ? <tr><td colSpan="8" className="leave-empty">Filtrelere uygun izin kaydı bulunamadı.</td></tr> :
              filteredRequests.map(item => {
                const person = personnelMap[String(item.personnel_id)];
                return <tr key={item.id}>
                  <td><strong>{person?.full_name || "Personel kaydı bulunamadı"}</strong><small>{person?.employee_number || ""}</small></td>
                  <td>{typeMap[String(item.leave_type_id)] || "—"}<small>{item.leave_unit === "hour" ? "Saatlik izin" : "Günlük izin"}</small></td>
                  <td>{formatDate(item.start_date)}{item.start_time && <small>{item.start_time.slice(0, 5)}</small>}</td>
                  <td>{formatDate(item.end_date)}{item.end_time && <small>{item.end_time.slice(0, 5)}</small>}</td>
                  <td>{displayAmount(item)}</td>
                  <td><span className={"leave-status " + item.status}>{statusLabels[item.status] || item.status}</span></td>
                  <td className="leave-notes">{item.reason || "—"}{item.decision_note && <small>Karar: {item.decision_note}</small>}
                    {item.reviewed_at && <small className="leave-reviewer">İşlemi yapan: {item.reviewed_by_name || "Önceki kayıt"}<br />{new Date(item.reviewed_at).toLocaleString("tr-TR")}</small>}</td>
                  <td><div className="leave-actions">{item.status === "pending" ? <>
                    <button type="button" onClick={() => openEditForm(item)}>Düzenle</button>
                    <input aria-label="Karar notu" placeholder="Karar notu" value={decisionNotes[item.id] || ""} onChange={e => setDecisionNotes(current => ({ ...current, [item.id]: e.target.value }))} />
                    <button type="button" onClick={() => updateStatus(item, "approved")}>Onayla</button>
                    <button type="button" className="leave-danger" onClick={() => updateStatus(item, "rejected")}>Reddet</button>
                    <button type="button" className="leave-muted" onClick={() => updateStatus(item, "cancelled")}>İptal</button>
                  </> : <span className="leave-locked">İşlem tamamlandı</span>}</div></td>
                </tr>;
              })}</tbody>
          </table>}
        </div>
      </section>

      {showForm && <div className="leave-modal-backdrop"><div className="leave-modal">
        <div className="leave-modal-head"><h2>{editingId ? "İzin Kaydını Düzenle" : "Yeni İzin Kaydı"}</h2><button type="button" onClick={() => setShowForm(false)}>×</button></div>
        <form onSubmit={handleSubmit}>
          <label>Personel *
            <select value={form.personnel_id} onChange={e => setForm(v => ({ ...v, personnel_id: e.target.value }))} required><option value="">Personel seçiniz</option>{personnel.map(p => <option key={p.id} value={p.id}>{p.full_name}{p.employee_number ? " · " + p.employee_number : ""}</option>)}</select>
          </label>
          <label>İzin Türü *
            <select value={form.leave_type_id} onChange={e => setForm(v => ({ ...v, leave_type_id: e.target.value }))} required><option value="">İzin türü seçiniz</option>{leaveTypes.filter(t => t.status === "active").map(t => <option key={t.id} value={t.id}>{t.leave_type_name}</option>)}</select>
          </label>
          <label>İzin Birimi
            <select value={form.leave_unit} onChange={e => setForm(v => ({ ...v, leave_unit: e.target.value }))}><option value="day">Günlük izin</option><option value="hour">Saatlik izin</option></select>
          </label>
          <div className="leave-date-grid">
            <label>{form.leave_unit === "hour" ? "İzin Tarihi *" : "Başlangıç Tarihi *"}<input type="date" value={form.start_date} onChange={e => setForm(v => ({ ...v, start_date: e.target.value, end_date: form.leave_unit === "hour" ? e.target.value : v.end_date }))} required /></label>
            {form.leave_unit === "day" && <label>Bitiş Tarihi *<input type="date" min={form.start_date || undefined} value={form.end_date} onChange={e => setForm(v => ({ ...v, end_date: e.target.value }))} required /></label>}
          </div>
          {form.leave_unit === "hour" ? <>
            <div className="leave-date-grid">
              <label>Başlangıç Saati *<input type="time" value={form.start_time} onChange={e => setForm(v => ({ ...v, start_time: e.target.value }))} required /></label>
              <label>Bitiş Saati *<input type="time" value={form.end_time} onChange={e => setForm(v => ({ ...v, end_time: e.target.value }))} required /></label>
            </div>
            <div className="leave-calculated">Hesaplanan süre: <strong>{durationHours > 0 ? durationHours + " saat" : "—"}</strong> · {durationHours > 0 ? (durationHours / WORK_HOURS_PER_DAY).toFixed(2) + " gün karşılığı" : "Saatleri kontrol edin"}</div>
          </> : <div className="leave-calculated">Hesaplanan izin: <strong>{form.start_date && form.end_date ? calculatedDays + " iş günü" : "Tarihleri seçin"}</strong><small>Hafta sonları ve tanımlı resmî tatiller otomatik düşülür.</small></div>}
          <label>Açıklama<textarea rows="3" value={form.reason} onChange={e => setForm(v => ({ ...v, reason: e.target.value }))} /></label>
          <p className="leave-form-hint">Saatlik izinlerde 1 iş günü = {WORK_HOURS_PER_DAY} saat kabul edilir.</p>
          <div className="leave-form-actions"><button type="button" className="leave-secondary" onClick={() => setShowForm(false)}>Vazgeç</button><button type="submit" className="leave-primary" disabled={saving}>{saving ? "Kaydediliyor..." : "Kaydet"}</button></div>
        </form>
      </div></div>}
    </div>
  );
}
export default LeaveManagement;
