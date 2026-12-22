import { useEffect, useRef, useState } from "react";
import { supabase } from "../services/supabase";
import { useAuth } from "../context/AuthContext";
import "../styles/AttendanceQR.css";

function AttendanceQR() {
  const { user } = useAuth();
  const [qrInput, setQrInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const timerRef = useRef(null);
  const lockRef = useRef(false);
  const lastScanRef = useRef({ token: "", at: 0 });

  const stopCamera = () => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    timerRef.current = null;
    if (streamRef.current) streamRef.current.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraActive(false);
  };

  const processQR = async raw => {
    const scanned = String(raw || "").trim();
    const token = scanned.startsWith("DUFFY-ATTENDANCE:") ? scanned.slice("DUFFY-ATTENDANCE:".length) : scanned;
    if (!token || lockRef.current) return;
    if (lastScanRef.current.token === token && Date.now() - lastScanRef.current.at < 5000) return;
    lockRef.current = true;
    lastScanRef.current = { token, at: Date.now() };
    setBusy(true); setError(""); setMessage("");
    try {
      if (!navigator.geolocation) throw new Error("Cihazınız GPS konumunu desteklemiyor.");
      const position = await new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(
        resolve,
        e => reject(new Error(e.code === 1 ? "Konum izni verilmedi. Puantaj için konum izni zorunludur." : "GPS konumu alınamadı. Konum servislerini açıp tekrar deneyin.")),
        { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }
      ));
      const { data, error: rpcError } = await supabase.rpc("hr_register_company_qr_punch", {
        p_qr_token: token,
        p_latitude: position.coords.latitude,
        p_longitude: position.coords.longitude,
        p_accuracy_m: position.coords.accuracy
      });
      if (rpcError) throw rpcError;
      stopCamera();
      setQrInput("");
      setMessage((data?.personnel || "Personel") + " · " + (data?.action === "IN" ? "GİRİŞ" : "ÇIKIŞ") +
        " kaydedildi · " + new Date(data?.scanned_at || Date.now()).toLocaleTimeString("tr-TR") +
        (data?.distance_m != null ? " · Şirkete uzaklık " + data.distance_m + " m" : ""));
    } catch (e) {
      lastScanRef.current = { token: "", at: 0 };
      stopCamera();
      setError(e?.message || "Puantaj kaydı yapılamadı.");
    } finally {
      lockRef.current = false;
      setBusy(false);
    }
  };

  const startCamera = async () => {
    setError(""); setMessage("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Kamera erişimi için HTTPS bağlantısı ve desteklenen tarayıcı gerekir."); return;
    }
    if (!("BarcodeDetector" in window)) {
      setError("Bu tarayıcıda otomatik QR algılama desteklenmiyor. QR içeriğini aşağıdaki alana girebilirsiniz."); return;
    }
    try {
      const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
      timerRef.current = window.setInterval(async () => {
        if (!videoRef.current || videoRef.current.readyState < 2 || lockRef.current) return;
        try {
          const found = await detector.detect(videoRef.current);
          if (found?.length) await processQR(found[0].rawValue);
        } catch (_) { /* Bir sonraki kamera karesini dene. */ }
      }, 450);
    } catch (e) {
      stopCamera();
      setError("Kamera başlatılamadı: " + (e?.message || "Kamera iznini kontrol edin."));
    }
  };

  useEffect(() => () => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    if (streamRef.current) streamRef.current.getTracks().forEach(track => track.stop());
  }, []);

  return <main className="attendance-qr-page">
    <section className="attendance-qr-card">
      <div className="attendance-qr-eyebrow">PERSONEL PUANTAJI</div>
      <h1>Şirket QR Koduyla Giriş / Çıkış</h1>
      <p>Şirketinizin ortak QR kodunu okutun. Sistem sizi oturumunuzdan tanır; giriş veya çıkış işlemini otomatik belirler.</p>
      <div className="attendance-qr-actions">
        {!cameraActive
          ? <button type="button" onClick={startCamera} disabled={busy}>Kamerayı Aç ve QR Okut</button>
          : <button type="button" className="secondary" onClick={stopCamera}>Kamerayı Kapat</button>}
      </div>
      <video ref={videoRef} className="attendance-qr-video" muted playsInline />
      <div className="attendance-qr-manual">
        <label htmlFor="company-attendance-qr-input">QR kod içeriği (kamera desteklenmiyorsa)</label>
        <input id="company-attendance-qr-input" value={qrInput} onChange={e => setQrInput(e.target.value)}
          placeholder="DUFFY-ATTENDANCE:..." autoComplete="off" />
        <button type="button" disabled={busy || !qrInput.trim()} onClick={() => processQR(qrInput)}>
          {busy ? "Konum doğrulanıyor..." : "GPS ile Giriş / Çıkış Yap"}
        </button>
      </div>
      {busy && <p className="attendance-qr-note">GPS konumu ve şirket mesafesi doğrulanıyor...</p>}
      {message && <div className="attendance-qr-success" role="status">{message}</div>}
      {error && <div className="attendance-qr-error" role="alert">{error}</div>}
      <p className="attendance-qr-note">Konum izni zorunludur. Şirketin izin verilen alanı dışında veya GPS doğruluğu yetersizse işlem kaydedilmez. Kamera için HTTPS gerekir.</p>
      <div className="attendance-qr-user">{user?.email || "Oturum açıldı"}</div>
    </section>
  </main>;
}

export default AttendanceQR;
