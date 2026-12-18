import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../services/supabase";
import { useAuth } from "../context/AuthContext";
import "../styles/AttendanceManagement.css";

const today = () => {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth()+1).padStart(2,"0"), String(d.getDate()).padStart(2,"0")].join("-");
};
const blankShift = { name:"", start_time:"09:00", end_time:"18:00", break_minutes:"60", is_overnight:false };
const blankAssignment = { personnel_id:"", shift_id:"", start_date:today(), end_date:"", weekdays:["1","2","3","4","5"] };
const blankAttendance = { personnel_id:"", work_date:today(), shift_id:"", check_in:"09:00", check_out:"18:00", break_minutes:"60", status:"present", note:"" };
const blankOvertime = { personnel_id:"", work_date:today(), start_time:"18:00", end_time:"20:00", reason:"" };
const CODE39 = {
  "0":"nnnwwnwnn","1":"wnnwnnnnw","2":"nnwwnnnnw","3":"wnwwnnnnn","4":"nnnwwnnnw",
  "5":"wnnwwnnnn","6":"nnwwwnnnn","7":"nnnwnnwnw","8":"wnnwnnwnn","9":"nnwwnnwnn",
  "A":"wnnnnwnnw","B":"nnwnnwnnw","C":"wnwnnwnnn","D":"nnnnwwnnw","E":"wnnnwwnnn",
  "F":"nnwnwwnnn","G":"nnnnnwwnw","H":"wnnnnwwnn","I":"nnwnnwwnn","J":"nnnnwwwnn",
  "K":"wnnnnnnww","L":"nnwnnnnww","M":"wnwnnnnwn","N":"nnnnwnnww","O":"wnnnwnnwn",
  "P":"nnwnwnnwn","Q":"nnnnnnwww","R":"wnnnnnwwn","S":"nnwnnnwwn","T":"nnnnwnwwn",
  "U":"wwnnnnnnw","V":"nwwnnnnnw","W":"wwwnnnnnn","X":"nwnnwnnnw","Y":"wwnnwnnnn",
  "Z":"nwwnwnnnn","-":"nwnnnnwnw",".":"wwnnnnwnn"," ":"nwwnnnwnn","$":"nwnwnwnnn",
  "/":"nwnwnnnwn","+":"nwnnnwnwn","%":"nnnwnwnwn","*":"nwnnwnwnn"
};
function BarcodeGraphic({value}) {
  const encoded = "*" + String(value || "").toUpperCase() + "*";
  let x = 0;
  const bars = [];
  for (const char of encoded) {
    const pattern = CODE39[char];
    if (!pattern) continue;
    pattern.split("").forEach((size,index) => {
      const width = size === "w" ? 5 : 2;
      if (index % 2 === 0) bars.push(<rect key={char+"-"+x} x={x} y="0" width={width} height="42" />);
      x += width;
    });
    x += 2;
  }
  return <svg className="attendance-barcode-svg" viewBox={"0 0 "+x+" 42"} role="img" aria-label={"Barkod "+value}>{bars}</svg>;
}
const statusText = { present:"Geldi", absent:"Gelmedi", late:"Geç geldi", leave:"İzinli", holiday:"Tatil", pending:"Beklemede", approved:"Onaylandı", rejected:"Reddedildi" };

function AttendanceManagement() {
  const { user } = useAuth();
  const [tab, setTab] = useState("attendance");
  const [personnel, setPersonnel] = useState([]);
  const [shifts, setShifts] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [records, setRecords] = useState([]);
  const [overtimes, setOvertimes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [shiftForm, setShiftForm] = useState(blankShift);
  const [assignmentForm, setAssignmentForm] = useState(blankAssignment);
  const [attendanceForm, setAttendanceForm] = useState(blankAttendance);
  const [overtimeForm, setOvertimeForm] = useState(blankOvertime);
  const [error, setError] = useState("");
  const [barcodes, setBarcodes] = useState([]);
  const [barcodeInput, setBarcodeInput] = useState("");
  const [scanSource, setScanSource] = useState("usb");
  const [scanMessage, setScanMessage] = useState("");
  const [scanBusy, setScanBusy] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const scannerInput = useRef(null);
  const videoRef = useRef(null);
  const cameraStream = useRef(null);
  const cameraTimer = useRef(null);
  const lastScan = useRef({ value:"", at:0 });
  const scanLock = useRef(false);

  const loadData = useCallback(async () => {
    setLoading(true); setError("");
    const results = await Promise.all([
      supabase.from("personnel").select("id,full_name,employee_number,status").order("full_name"),
      supabase.from("hr_shifts").select("*").order("name"),
      supabase.from("hr_shift_assignments").select("*").order("start_date",{ascending:false}),
      supabase.from("hr_attendance_records").select("*").order("work_date",{ascending:false}).limit(500),
      supabase.from("hr_overtime_requests").select("*").order("work_date",{ascending:false}).limit(500),
      supabase.from("hr_personnel_barcodes").select("*").order("created_at",{ascending:false})
    ]);
    const failed = results.find(r => r.error);
    if (failed) setError("Veriler yüklenemedi: " + failed.error.message);
    setPersonnel(results[0].data || []); setShifts(results[1].data || []);
    setAssignments(results[2].data || []); setRecords(results[3].data || []);
    setOvertimes(results[4].data || []); setBarcodes(results[5].data || []); setLoading(false);
  }, []);
  useEffect(() => { loadData(); }, [loadData]);

  const people = useMemo(() => Object.fromEntries(personnel.map(p => [String(p.id),p])),[personnel]);
  const shiftMap = useMemo(() => Object.fromEntries(shifts.map(s => [String(s.id),s])),[shifts]);
  const activePersonnel = personnel.filter(p => p.status !== "inactive");

  const save = async (operation) => {
    setSaving(true); setError("");
    const result = await operation();
    setSaving(false);
    if (result.error) { setError(result.error.message); return false; }
    await loadData(); return true;
  };

  const addShift = async e => {
    e.preventDefault();
    if (!shiftForm.name.trim()) return setError("Vardiya adı zorunludur.");
    if (!shiftForm.is_overnight && shiftForm.end_time <= shiftForm.start_time) return setError("Gece vardiyası değilse bitiş saati başlangıçtan sonra olmalıdır.");
    const ok = await save(() => supabase.from("hr_shifts").insert([{
      name:shiftForm.name.trim(), start_time:shiftForm.start_time, end_time:shiftForm.end_time,
      break_minutes:Number(shiftForm.break_minutes), is_overnight:shiftForm.is_overnight, status:"active"
    }]));
    if (ok) setShiftForm(blankShift);
  };

  const addAssignment = async e => {
    e.preventDefault();
    if (!assignmentForm.personnel_id || !assignmentForm.shift_id || !assignmentForm.start_date) return setError("Personel, vardiya ve başlangıç tarihi zorunludur.");
    if (!assignmentForm.weekdays.length) return setError("En az bir çalışma günü seçin.");
    const ok = await save(() => supabase.from("hr_shift_assignments").insert([{
      personnel_id:Number(assignmentForm.personnel_id), shift_id:Number(assignmentForm.shift_id),
      start_date:assignmentForm.start_date, end_date:assignmentForm.end_date || null,
      weekdays:assignmentForm.weekdays.map(Number)
    }]));
    if (ok) setAssignmentForm(blankAssignment);
  };

  const addAttendance = async e => {
    e.preventDefault();
    if (!attendanceForm.personnel_id || !attendanceForm.work_date) return setError("Personel ve çalışma tarihi zorunludur.");
    const makeStamp = time => time ? new Date(attendanceForm.work_date + "T" + time + ":00").toISOString() : null;
    if (attendanceForm.check_in && attendanceForm.check_out && attendanceForm.check_out < attendanceForm.check_in) return setError("Çıkış saati giriş saatinden önce olamaz. Gece vardiyası kayıtları için tarih/saat alanlarını ayrıca düzenlemek gerekir.");
    const payload = {
      personnel_id:Number(attendanceForm.personnel_id), work_date:attendanceForm.work_date,
      shift_id:attendanceForm.shift_id ? Number(attendanceForm.shift_id) : null,
      check_in:makeStamp(attendanceForm.check_in), check_out:makeStamp(attendanceForm.check_out),
      break_minutes:Number(attendanceForm.break_minutes), status:attendanceForm.status,
      note:attendanceForm.note.trim() || null, created_by:user?.id || null
    };
    const ok = await save(() => supabase.from("hr_attendance_records").upsert([payload],{onConflict:"personnel_id,work_date"}));
    if (ok) setAttendanceForm(blankAttendance);
  };

  const addOvertime = async e => {
    e.preventDefault();
    if (!overtimeForm.personnel_id || !overtimeForm.work_date || !overtimeForm.start_time || !overtimeForm.end_time) return setError("Fazla mesai alanlarını doldurun.");
    const start = new Date(overtimeForm.work_date + "T" + overtimeForm.start_time + ":00");
    let end = new Date(overtimeForm.work_date + "T" + overtimeForm.end_time + ":00");
    if (end <= start) end = new Date(end.getTime() + 24*60*60*1000);
    const ok = await save(() => supabase.from("hr_overtime_requests").insert([{
      personnel_id:Number(overtimeForm.personnel_id), work_date:overtimeForm.work_date,
      start_time:start.toISOString(), end_time:end.toISOString(), reason:overtimeForm.reason.trim() || null
    }]));
    if (ok) setOvertimeForm(blankOvertime);
  };

  const decideOvertime = async (item,status) => {
    if (!window.confirm(status === "approved" ? "Fazla mesai talebini onaylıyor musunuz?" : "Fazla mesai talebini reddediyor musunuz?")) return;
    await save(() => supabase.from("hr_overtime_requests").update({
      status, reviewed_by:user?.id || null, reviewed_at:new Date().toISOString()
    }).eq("id",item.id).eq("status","pending"));
  };

  const assignBarcode = async personnelId => {
    if (barcodes.some(b => String(b.personnel_id) === String(personnelId) && b.is_active)) {
      setError("Bu personelin zaten aktif barkodu var."); return;
    }
    const bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    const code = "DF" + Array.from(bytes, b => b.toString(16).padStart(2,"0")).join("").toUpperCase();
    const result = await save(() => supabase.from("hr_personnel_barcodes").upsert([{
      personnel_id:Number(personnelId), barcode_value:code, is_active:true, created_by:user?.id || null
    }], {onConflict:"personnel_id"}));
    if (result) setScanMessage("Yeni personel barkodu oluşturuldu.");
  };

  const processBarcode = async (raw, source) => {
    const code = String(raw || "").trim().toUpperCase();
    if (!code || scanLock.current) return;

    const now = Date.now();
    if (lastScan.current.value === code && now - lastScan.current.at < 5000) return;

    scanLock.current = true;
    lastScan.current = { value: code, at: now };
    setScanBusy(true);
    setScanMessage("");

    try {
      const { data, error: scanError } = await supabase.rpc("hr_register_barcode_punch", {
        p_barcode: code,
        p_source: source
      });

      if (scanError) {
        lastScan.current = { value: "", at: 0 };
        setScanMessage("İşlem başarısız: " + scanError.message);
        return;
      }

      if (data?.duplicate) {
        setScanMessage((data.personnel || "Personel") + " için mükerrer okutma engellendi.");
        return;
      }

      setScanMessage(
        (data?.personnel || "Personel") + " · " +
        (data?.event_type === "IN" ? "GİRİŞ" : "ÇIKIŞ") +
        " kaydedildi · " +
        new Date(data?.scanned_at || Date.now()).toLocaleTimeString("tr-TR")
      );
      await loadData();
    } catch (scanException) {
      lastScan.current = { value: "", at: 0 };
      setScanMessage("Barkod okutma hatası: " + (scanException?.message || "Bilinmeyen hata"));
    } finally {
      scanLock.current = false;
      setScanBusy(false);
      if (source === "usb") scannerInput.current?.focus();
    }
  };

  const stopCamera = () => {
    if (cameraTimer.current) window.clearInterval(cameraTimer.current);
    cameraTimer.current = null;
    if (cameraStream.current) cameraStream.current.getTracks().forEach(track => track.stop());
    cameraStream.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraActive(false);
  };

  const startCamera = async () => {
    setScanMessage("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setScanMessage("Kamera erişimi için HTTPS bağlantısı ve desteklenen bir tarayıcı gerekir."); return;
    }
    if (!("BarcodeDetector" in window)) {
      setScanMessage("Bu tarayıcı barkod algılamayı desteklemiyor. USB okuyucu kullanın veya güncel Chrome ile tekrar deneyin."); return;
    }
    try {
      const detector = new window.BarcodeDetector({formats:["code_39","code_128","ean_13","ean_8","qr_code","upc_a","upc_e"]});
      const stream = await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"}},audio:false});
      cameraStream.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
      cameraTimer.current = window.setInterval(async () => {
        if (!videoRef.current || videoRef.current.readyState < 2 || scanBusy) return;
        try {
          const found = await detector.detect(videoRef.current);
          if (found?.length) await processBarcode(found[0].rawValue,"camera");
        } catch (_) { /* Bir sonraki kamera karesini dene. */ }
      }, 450);
    } catch (cameraError) {
      stopCamera();
      setScanMessage("Kamera başlatılamadı: " + cameraError.message);
    }
  };

  useEffect(() => () => {
    if (cameraTimer.current) window.clearInterval(cameraTimer.current);
    if (cameraStream.current) cameraStream.current.getTracks().forEach(track => track.stop());
  }, []);

  const dateLabel = value => value ? new Date(value + "T12:00:00").toLocaleDateString("tr-TR") : "—";
  const stampLabel = value => value ? new Date(value).toLocaleString("tr-TR") : "—";
  const toggleDay = day => setAssignmentForm(v => ({...v,weekdays:v.weekdays.includes(day) ? v.weekdays.filter(x=>x!==day) : [...v.weekdays,day]}));
  const tabs = [["attendance","Puantaj"],["barcode","Barkod Okutma"],["shifts","Vardiyalar"],["assignments","Vardiya Atamaları"],["overtime","Fazla Mesai"]];

  return <div className="attendance-page">
    <header className="attendance-header"><div><span>İNSAN KAYNAKLARI</span><h1>Puantaj ve Vardiya Yönetimi</h1><p>Vardiyaları tanımlayın, personele atayın, günlük çalışma ve fazla mesai kayıtlarını yönetin.</p></div><button type="button" onClick={loadData}>↻ Yenile</button></header>
    <nav className="attendance-tabs">{tabs.map(([id,label])=><button key={id} className={tab===id?"active":""} onClick={()=>{setTab(id);setError("");}}>{label}</button>)}</nav>
    {error && <div className="attendance-error">{error}</div>}
    {loading ? <div className="attendance-panel">Veriler yükleniyor...</div> : <>
      {tab==="barcode" && <><section className="attendance-panel">
        <h2>Otomatik Barkod Puantajı</h2>
        <p className="attendance-hint">İlk okutma giriş, açık giriş kaydı bulunan personelin sonraki okutması çıkış olarak kaydedilir. Zaman damgası sunucu tarafından oluşturulur.</p>
        <div className="attendance-scan-modes">
          <button type="button" className={scanSource==="usb"?"selected":""} onClick={()=>{stopCamera();setScanSource("usb");setTimeout(()=>scannerInput.current?.focus(),0);}}>USB Barkod Okuyucu</button>
          <button type="button" className={scanSource==="camera"?"selected":""} onClick={()=>setScanSource("camera")}>Telefon Kamerası</button>
        </div>
        {scanSource==="usb" ? <div className="attendance-scan-box">
          <label htmlFor="attendance-barcode-input">Barkodu okutun</label>
          <input id="attendance-barcode-input" ref={scannerInput} autoFocus value={barcodeInput}
            onChange={e=>setBarcodeInput(e.target.value)}
            onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();const v=barcodeInput;setBarcodeInput("");processBarcode(v,"usb");}}}
            placeholder="USB okuyucuyu bağlayın ve barkodu okutun" autoComplete="off"/>
          <p className="attendance-hint">Okuyucu Enter tuşu gönderdiğinde kayıt otomatik işlenir. Sayfa açık ve giriş alanı odakta olmalıdır.</p>
        </div> : <div className="attendance-scan-box">
          <div className="attendance-camera-actions">
            {!cameraActive ? <button type="button" onClick={startCamera}>Kamerayı Başlat</button> : <button type="button" className="secondary" onClick={stopCamera}>Kamerayı Durdur</button>}
          </div>
          <video ref={videoRef} className="attendance-camera" muted playsInline />
          <p className="attendance-hint">Telefon kamerası için tarayıcı kamera izni ve HTTPS gerekir. Barkodu kameranın önünde sabit tutun.</p>
        </div>}
        {scanMessage && <div className="attendance-scan-result" role="status">{scanMessage}</div>}
        {scanBusy && <p className="attendance-hint">Okutma işleniyor...</p>}
      </section>
      <section className="attendance-panel"><div className="attendance-barcode-heading"><h2>Personel Barkodları</h2><button type="button" onClick={()=>window.print()}>Barkodları Yazdır</button></div>
        <p className="attendance-hint">Her personele rastgele ve tahmin edilmesi zor bir barkod kodu atanır. Mevcut personel numarası veya T.C. kimlik numarası barkod olarak kullanılmaz.</p>
        <div className="attendance-table-wrap"><table><thead><tr><th>Personel</th><th>Personel No</th><th>Barkod Kodu</th><th>Durum</th><th>İşlem</th></tr></thead><tbody>
          {activePersonnel.map(p=>{const b=barcodes.find(x=>String(x.personnel_id)===String(p.id)&&x.is_active);return <tr key={p.id}><td>{p.full_name}</td><td>{p.employee_number||"—"}</td><td>{b?<><BarcodeGraphic value={b.barcode_value}/><small className="attendance-barcode-code">{b.barcode_value}</small></>:"Henüz atanmadı"}</td><td>{b?"Aktif":"—"}</td><td>{!b&&<button type="button" disabled={saving} onClick={()=>assignBarcode(p.id)}>Barkod Oluştur</button>}</td></tr>;})}
          {!activePersonnel.length&&<tr><td colSpan="5">Aktif personel bulunamadı.</td></tr>}
        </tbody></table></div>
      </section></>}

      {tab==="shifts" && <><section className="attendance-panel"><h2>Yeni Vardiya Tanımla</h2><form className="attendance-form" onSubmit={addShift}>
        <label>Vardiya adı<input value={shiftForm.name} onChange={e=>setShiftForm(v=>({...v,name:e.target.value}))} placeholder="Örn. Gündüz" required /></label>
        <label>Başlangıç<input type="time" value={shiftForm.start_time} onChange={e=>setShiftForm(v=>({...v,start_time:e.target.value}))} required /></label>
        <label>Bitiş<input type="time" value={shiftForm.end_time} onChange={e=>setShiftForm(v=>({...v,end_time:e.target.value}))} required /></label>
        <label>Mola (dakika)<input type="number" min="0" value={shiftForm.break_minutes} onChange={e=>setShiftForm(v=>({...v,break_minutes:e.target.value}))} /></label>
        <label className="attendance-check"><input type="checkbox" checked={shiftForm.is_overnight} onChange={e=>setShiftForm(v=>({...v,is_overnight:e.target.checked}))}/> Gece vardiyası</label>
        <button disabled={saving}>Vardiyayı Kaydet</button></form></section>
        <section className="attendance-panel"><h2>Tanımlı Vardiyalar</h2><div className="attendance-table-wrap"><table><thead><tr><th>Ad</th><th>Başlangıç</th><th>Bitiş</th><th>Mola</th><th>Tür</th><th>Durum</th></tr></thead><tbody>{shifts.map(s=><tr key={s.id}><td>{s.name}</td><td>{s.start_time?.slice(0,5)}</td><td>{s.end_time?.slice(0,5)}</td><td>{s.break_minutes} dk</td><td>{s.is_overnight?"Gece":"Normal"}</td><td>{s.status}</td></tr>)}{!shifts.length&&<tr><td colSpan="6">Henüz vardiya tanımı yok.</td></tr>}</tbody></table></div></section></>}

      {tab==="assignments" && <><section className="attendance-panel"><h2>Personele Vardiya Ata</h2><form className="attendance-form" onSubmit={addAssignment}>
        <label>Personel<select value={assignmentForm.personnel_id} onChange={e=>setAssignmentForm(v=>({...v,personnel_id:e.target.value}))} required><option value="">Personel seçin</option>{activePersonnel.map(p=><option key={p.id} value={p.id}>{p.full_name}{p.employee_number?" · "+p.employee_number:""}</option>)}</select></label>
        <label>Vardiya<select value={assignmentForm.shift_id} onChange={e=>setAssignmentForm(v=>({...v,shift_id:e.target.value}))} required><option value="">Vardiya seçin</option>{shifts.filter(s=>s.status==="active").map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <label>Başlangıç tarihi<input type="date" value={assignmentForm.start_date} onChange={e=>setAssignmentForm(v=>({...v,start_date:e.target.value}))} required /></label>
        <label>Bitiş tarihi (isteğe bağlı)<input type="date" min={assignmentForm.start_date} value={assignmentForm.end_date} onChange={e=>setAssignmentForm(v=>({...v,end_date:e.target.value}))}/></label>
        <fieldset className="attendance-days"><legend>Çalışma günleri (1=Pazartesi, 7=Pazar)</legend>{[["1","Pzt"],["2","Sal"],["3","Çar"],["4","Per"],["5","Cum"],["6","Cmt"],["7","Paz"]].map(([v,l])=><label key={v}><input type="checkbox" checked={assignmentForm.weekdays.includes(v)} onChange={()=>toggleDay(v)}/>{l}</label>)}</fieldset>
        <button disabled={saving}>Atamayı Kaydet</button></form></section>
        <section className="attendance-panel"><h2>Vardiya Atamaları</h2><div className="attendance-table-wrap"><table><thead><tr><th>Personel</th><th>Vardiya</th><th>Başlangıç</th><th>Bitiş</th><th>Günler</th></tr></thead><tbody>{assignments.map(a=><tr key={a.id}><td>{people[String(a.personnel_id)]?.full_name || "Personel bulunamadı"}</td><td>{shiftMap[String(a.shift_id)]?.name || "—"}</td><td>{dateLabel(a.start_date)}</td><td>{dateLabel(a.end_date)}</td><td>{(a.weekdays||[]).map(d=>["","Pzt","Sal","Çar","Per","Cum","Cmt","Paz"][d]).join(", ")}</td></tr>)}{!assignments.length&&<tr><td colSpan="5">Henüz vardiya ataması yok.</td></tr>}</tbody></table></div></section></>}

      {tab==="attendance" && <><section className="attendance-panel"><h2>Günlük Puantaj Kaydı</h2><form className="attendance-form" onSubmit={addAttendance}>
        <label>Personel<select value={attendanceForm.personnel_id} onChange={e=>setAttendanceForm(v=>({...v,personnel_id:e.target.value}))} required><option value="">Personel seçin</option>{activePersonnel.map(p=><option key={p.id} value={p.id}>{p.full_name}{p.employee_number?" · "+p.employee_number:""}</option>)}</select></label>
        <label>Çalışma tarihi<input type="date" value={attendanceForm.work_date} onChange={e=>setAttendanceForm(v=>({...v,work_date:e.target.value}))} required /></label>
        <label>Vardiya<select value={attendanceForm.shift_id} onChange={e=>{const s=shifts.find(x=>String(x.id)===e.target.value);setAttendanceForm(v=>({...v,shift_id:e.target.value,check_in:s?.start_time?.slice(0,5)||v.check_in,check_out:s?.end_time?.slice(0,5)||v.check_out,break_minutes:String(s?.break_minutes??v.break_minutes)}));}}><option value="">Vardiya seçin</option>{shifts.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <label>Giriş saati<input type="time" value={attendanceForm.check_in} onChange={e=>setAttendanceForm(v=>({...v,check_in:e.target.value}))}/></label>
        <label>Çıkış saati<input type="time" value={attendanceForm.check_out} onChange={e=>setAttendanceForm(v=>({...v,check_out:e.target.value}))}/></label>
        <label>Mola (dakika)<input type="number" min="0" value={attendanceForm.break_minutes} onChange={e=>setAttendanceForm(v=>({...v,break_minutes:e.target.value}))}/></label>
        <label>Durum<select value={attendanceForm.status} onChange={e=>setAttendanceForm(v=>({...v,status:e.target.value}))}><option value="present">Geldi</option><option value="absent">Gelmedi</option><option value="late">Geç geldi</option><option value="leave">İzinli</option><option value="holiday">Tatil</option></select></label>
        <label className="attendance-wide">Not<input value={attendanceForm.note} onChange={e=>setAttendanceForm(v=>({...v,note:e.target.value}))} placeholder="İsteğe bağlı açıklama"/></label>
        <button disabled={saving}>Puantajı Kaydet</button></form><p className="attendance-hint">Aynı personel ve tarih için kayıt varsa yeni kayıt eklemek yerine mevcut kayıt güncellenir.</p></section>
        <section className="attendance-panel"><h2>Son Puantaj Kayıtları</h2><div className="attendance-table-wrap"><table><thead><tr><th>Tarih</th><th>Personel</th><th>Vardiya</th><th>Giriş</th><th>Çıkış</th><th>Mola</th><th>Durum</th><th>Not</th></tr></thead><tbody>{records.map(r=><tr key={r.id}><td>{dateLabel(r.work_date)}</td><td>{people[String(r.personnel_id)]?.full_name||"—"}</td><td>{shiftMap[String(r.shift_id)]?.name||"—"}</td><td>{r.check_in?new Date(r.check_in).toLocaleTimeString("tr-TR",{hour:"2-digit",minute:"2-digit"}):"—"}</td><td>{r.check_out?new Date(r.check_out).toLocaleTimeString("tr-TR",{hour:"2-digit",minute:"2-digit"}):"—"}</td><td>{r.break_minutes} dk</td><td><span className={"attendance-status "+r.status}>{statusText[r.status]||r.status}</span></td><td>{r.note||"—"}</td></tr>)}{!records.length&&<tr><td colSpan="8">Henüz puantaj kaydı yok.</td></tr>}</tbody></table></div></section></>}

      {tab==="overtime" && <><section className="attendance-panel"><h2>Fazla Mesai Talebi Oluştur</h2><form className="attendance-form" onSubmit={addOvertime}>
        <label>Personel<select value={overtimeForm.personnel_id} onChange={e=>setOvertimeForm(v=>({...v,personnel_id:e.target.value}))} required><option value="">Personel seçin</option>{activePersonnel.map(p=><option key={p.id} value={p.id}>{p.full_name}</option>)}</select></label>
        <label>Çalışma tarihi<input type="date" value={overtimeForm.work_date} onChange={e=>setOvertimeForm(v=>({...v,work_date:e.target.value}))} required /></label>
        <label>Başlangıç saati<input type="time" value={overtimeForm.start_time} onChange={e=>setOvertimeForm(v=>({...v,start_time:e.target.value}))} required /></label>
        <label>Bitiş saati<input type="time" value={overtimeForm.end_time} onChange={e=>setOvertimeForm(v=>({...v,end_time:e.target.value}))} required /></label>
        <label className="attendance-wide">Açıklama<input value={overtimeForm.reason} onChange={e=>setOvertimeForm(v=>({...v,reason:e.target.value}))} placeholder="Fazla mesai nedeni"/></label>
        <button disabled={saving}>Talep Oluştur</button></form></section>
        <section className="attendance-panel"><h2>Fazla Mesai Talepleri</h2><div className="attendance-table-wrap"><table><thead><tr><th>Tarih</th><th>Personel</th><th>Saat aralığı</th><th>Süre</th><th>Açıklama</th><th>Durum</th><th>İşlem</th></tr></thead><tbody>{overtimes.map(o=><tr key={o.id}><td>{dateLabel(o.work_date)}</td><td>{people[String(o.personnel_id)]?.full_name||"—"}</td><td>{stampLabel(o.start_time)} – {stampLabel(o.end_time)}</td><td>{o.requested_hours} saat</td><td>{o.reason||"—"}</td><td><span className={"attendance-status "+o.status}>{statusText[o.status]||o.status}</span></td><td>{o.status==="pending"? <div className="attendance-actions"><button type="button" onClick={()=>decideOvertime(o,"approved")}>Onayla</button><button type="button" className="secondary" onClick={()=>decideOvertime(o,"rejected")}>Reddet</button></div>:"—"}</td></tr>)}{!overtimes.length&&<tr><td colSpan="7">Henüz fazla mesai talebi yok.</td></tr>}</tbody></table></div></section></>}
    </>}
  </div>;
}
export default AttendanceManagement;
