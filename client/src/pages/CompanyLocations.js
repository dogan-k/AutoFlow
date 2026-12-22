import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../services/supabase";
import { useAuth } from "../context/AuthContext";

import "../styles/CompanyLocations.css";

function CompanyLocations() {
  const { profile } = useAuth();
  const isAdmin = profile?.role === "admin";
  const [locations, setLocations] = useState([]);
  const [companyQrs, setCompanyQrs] = useState([]);
  const qrCanvasRef = useRef(null);
  const [selectedId, setSelectedId] = useState("");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [radius, setRadius] = useState("100");
  const [userId, setUserId] = useState("");
  const [editors, setEditors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const [{ data, error: loadError }, { data: qrData, error: qrError }] = await Promise.all([
      supabase.rpc("hr_get_manageable_company_locations"),
      supabase.rpc("hr_get_manageable_company_qrs")
    ]);
    if (loadError) setError(loadError.message);
    if (qrError) setError(qrError.message);
    setCompanyQrs(qrData || []);
    const rows = data || [];
    setLocations(rows);
    if (rows.length) {
      setSelectedId(current =>
        rows.some(x => String(x.company_id) === String(current))
          ? current
          : String(rows[0].company_id)
      );
    }
    if (isAdmin) {
      const { data: permissionRows, error: permissionError } = await supabase
        .from("hr_company_location_editors")
        .select("id,company_id,user_id,created_at,is_active")
        .eq("is_active", true)
        .order("created_at", { ascending: false });
      if (!permissionError) setEditors(permissionRows || []);
    }
    setLoading(false);
  }, [isAdmin]);

  useEffect(() => { load(); }, [load]);

  const selected = locations.find(x => String(x.company_id) === String(selectedId));
  const selectedQr = companyQrs.find(x => String(x.company_id) === String(selectedId));

  useEffect(() => {
    if (!qrCanvasRef.current || !selectedQr?.qr_token || !window.QRCode) return;
    qrCanvasRef.current.innerHTML = "";
    try { new window.QRCode(qrCanvasRef.current, { text: "DUFFY-ATTENDANCE:" + selectedQr.qr_token, width: 280, height: 280, colorDark: "#111827", colorLight: "#ffffff", correctLevel: window.QRCode.CorrectLevel.H }); }
    catch (e) { setError("QR kod oluşturulamadı: " + e.message); }
  }, [selectedQr?.qr_token]);

  useEffect(() => {
    if (!selected) return;
    setLatitude(selected.latitude == null ? "" : String(selected.latitude));
    setLongitude(selected.longitude == null ? "" : String(selected.longitude));
    setRadius(String(selected.allowed_radius_m || 100));
  }, [selectedId, locations, selected]);

  const useCurrentLocation = () => {
    setMessage("");
    setError("");
    if (!navigator.geolocation) {
      setError("Tarayıcınız konum hizmetini desteklemiyor.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      position => {
        setLatitude(position.coords.latitude.toFixed(7));
        setLongitude(position.coords.longitude.toFixed(7));
        setMessage("Mevcut GPS konumu alındı. Kaydetmeden önce şirket adresiyle eşleştiğini kontrol edin.");
      },
      geoError => setError(geoError.code === 1 ? "Konum izni verilmedi." : "Konum alınamadı. Konum servislerini açıp tekrar deneyin."),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  const saveLocation = async event => {
    event.preventDefault();
    setBusy(true); setError(""); setMessage("");
    const { error: saveError } = await supabase.rpc("hr_set_company_location", {
      p_company_id: Number(selectedId),
      p_latitude: Number(latitude),
      p_longitude: Number(longitude),
      p_allowed_radius_m: Number(radius)
    });
    setBusy(false);
    if (saveError) { setError(saveError.message); return; }
    setMessage("Şirket konumu ve izin verilen mesafe kaydedildi.");
    await load();
  };

  const grant = async event => {
    event.preventDefault();
    setBusy(true); setError(""); setMessage("");
    const { error: grantError } = await supabase.rpc("hr_grant_company_location_editor", {
      p_company_id: Number(selectedId), p_user_id: userId.trim()
    });
    setBusy(false);
    if (grantError) { setError(grantError.message); return; }
    setUserId("");
    setMessage("Kullanıcıya bu şirketin konumunu düzenleme izni verildi.");
    await load();
  };

  const revoke = async editor => {
    if (!window.confirm("Bu kullanıcının şirket konumu düzenleme izni kaldırılsın mı?")) return;
    setBusy(true); setError(""); setMessage("");
    const { error: revokeError } = await supabase.rpc("hr_revoke_company_location_editor", {
      p_company_id: editor.company_id, p_user_id: editor.user_id
    });
    setBusy(false);
    if (revokeError) { setError(revokeError.message); return; }
    setMessage("Düzenleme izni kaldırıldı.");
    await load();
  };

  if (loading) return <div className="company-locations"><p>Şirket konumları yükleniyor...</p></div>;

  return (
    <div className="company-locations">
      <header><div><h1>Şirket GPS Konumları</h1><p>Her şirket için QR okutma alanını ve konum düzenleme yetkilerini yönetin.</p></div></header>
      {error && <div className="cl-alert error">{error}</div>}
      {message && <div className="cl-alert success">{message}</div>}
      {!locations.length ? <section className="cl-card"><p>Bu ekranda yönetebileceğiniz şirket bulunamadı. Admin iseniz şirket kayıtlarını kontrol edin; yetkili kullanıcıysanız admininizden izin isteyin.</p></section> : <>
        <section className="cl-card cl-qr-card">
          <h2>Şirketin ortak personel QR kodu</h2>
          <p>Bu tek QR kod, seçili şirketteki tüm personel tarafından kullanılır. Personel ayrı ayrı kod almaz; okutma yapan kişi oturumundan tanınır.</p>
          {selectedQr?.qr_token ? <>
            <div className="cl-qr-print-area">
              <div className="cl-qr-company">{selected?.company_name || "Şirket"}</div>
              <div ref={qrCanvasRef} className="cl-qr-image" aria-label="Şirket puantaj QR kodu" />
              <div className="cl-qr-caption">GİRİŞ / ÇIKIŞ PUANTAJI</div>
            </div>
            <div className="cl-actions">
              <button type="button" onClick={() => window.print()}>QR Kodunu Yazdır</button>
              <button type="button" className="secondary" onClick={() => {
                const link = document.querySelector(".cl-qr-image canvas")?.toDataURL("image/png");
                if (!link) { setError("QR görseli henüz hazır değil."); return; }
                const a=document.createElement("a"); a.href=link; a.download="sirket-puantaj-qr.png"; a.click();
              }}>PNG Olarak İndir</button>
            </div>
            <small>Güvenlik: QR kodu herkese açık paylaşmayın. Kod şirket personelinin giriş/çıkış işlemlerinde kullanılır.</small>
          </> : <div className="cl-alert">Önce şirketin GPS konumunu kaydedin. QR kod otomatik oluşturulacaktır.</div>}
        </section>
        <section className="cl-card">
          <h2>Şirket konumunu düzenle</h2>
          <label>Şirket
            <select value={selectedId} onChange={e => setSelectedId(e.target.value)}>
              {locations.map(item => <option key={item.company_id} value={item.company_id}>{item.company_name}</option>)}
            </select>
          </label>
          <form onSubmit={saveLocation}>
            <div className="cl-grid">
              <label>Enlem (Latitude)<input required type="number" step="any" value={latitude} onChange={e => setLatitude(e.target.value)} placeholder="Örn. 41.0082" /></label>
              <label>Boylam (Longitude)<input required type="number" step="any" value={longitude} onChange={e => setLongitude(e.target.value)} placeholder="Örn. 28.9784" /></label>
              <label>İzin verilen yarıçap (metre)<input required type="number" min="20" max="1000" value={radius} onChange={e => setRadius(e.target.value)} /></label>
            </div>
            <div className="cl-actions">
              <button type="button" className="secondary" onClick={useCurrentLocation}>Telefonumun mevcut konumunu al</button>
              <button type="submit" disabled={busy || !selectedId}>{busy ? "Kaydediliyor..." : "Konumu Kaydet"}</button>
            </div>
          </form>
          <small>Konum alırken telefonun şirket sahasında bulunmalıdır. Tarayıcı konum izni ve HTTPS gerekir. GPS noktasını kaydetmeden önce doğrulayın.</small>
        </section>
        {isAdmin && <section className="cl-card">
          <h2>Konum düzenleme yetkisi ver</h2>
          <p>Yetki yalnızca yukarıda seçili şirket için geçerli olur. Kullanıcının Supabase Auth kullanıcı UUID bilgisini girin.</p>
          <form className="cl-actions" onSubmit={grant}>
            <input aria-label="Kullanıcı UUID" required value={userId} onChange={e => setUserId(e.target.value)} placeholder="Kullanıcı UUID" />
            <button type="submit" disabled={busy}>Yetki Ver</button>
          </form>
          <h3>Mevcut yetkiler</h3>
          <div className="cl-table-wrap"><table><thead><tr><th>Şirket</th><th>Kullanıcı UUID</th><th>İşlem</th></tr></thead><tbody>
            {editors.map(editor => <tr key={editor.id}><td>{locations.find(x => String(x.company_id) === String(editor.company_id))?.company_name || editor.company_id}</td><td>{editor.user_id}</td><td><button className="danger" type="button" disabled={busy} onClick={() => revoke(editor)}>Yetkiyi Kaldır</button></td></tr>)}
            {!editors.length && <tr><td colSpan="3">Henüz ek yetki verilmemiş.</td></tr>}
          </tbody></table></div>
        </section>}
      </>}
    </div>
  );
}

export default CompanyLocations;
