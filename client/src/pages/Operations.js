import { useEffect, useMemo, useState } from "react";
import { supabase } from "../services/supabase";
import "../styles/Operations.css";

const EMPTY_FORM = {
  company_id: "",
  vehicle_id: "",
  operation_type: "Servis",
  operation_date: "",
  status: "Bekliyor",
};

const STATUS_OPTIONS = ["Bekliyor", "Devam Ediyor", "Tamamlandı", "İptal"];
const TYPE_OPTIONS = [
  "Servis",
  "Bakım",
  "Arıza",
  "İş Emri",
  "Lojistik",
  "Sevkiyat",
  "Diğer",
];

function Operations() {
  const [operations, setOperations] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("Tümü");
  const [typeFilter, setTypeFilter] = useState("Tümü");
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    setLoading(true);
    setErrorMessage("");

    try {
      const [operationsResult, companiesResult, vehiclesResult] =
        await Promise.all([
          supabase
            .from("operations")
            .select("*")
            .order("created_at", { ascending: false }),
          supabase.from("companies").select("id, company_name"),
          supabase
            .from("vehicles")
            .select("id, plate, brand")
            .order("plate"),
        ]);

      const firstError =
        operationsResult.error || companiesResult.error || vehiclesResult.error;
      if (firstError) {
        throw firstError;
      }

      setOperations(operationsResult.data || []);
      setCompanies(companiesResult.data || []);
      setVehicles(vehiclesResult.data || []);
    } catch (error) {
      console.error("Operasyon verileri yüklenemedi:", error);
      setErrorMessage(
        "Veriler yüklenemedi. Supabase bağlantısını ve tablo izinlerini kontrol edin."
      );
    } finally {
      setLoading(false);
    }
  }

  function openNewForm() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setErrorMessage("");
    setShowForm(true);
  }

  function openEditForm(operation) {
    setEditingId(operation.id);
    setForm({
      company_id: operation.company_id ? String(operation.company_id) : "",
      vehicle_id: operation.vehicle_id ? String(operation.vehicle_id) : "",
      operation_type: operation.operation_type || "Servis",
      operation_date: operation.operation_date || "",
      status: operation.status || "Bekliyor",
    });
    setErrorMessage("");
    setShowForm(true);
  }

  function closeForm() {
    setShowForm(false);
    setEditingId(null);
    setForm(EMPTY_FORM);
    setErrorMessage("");
  }

  function updateField(event) {
    const { name, value } = event.target;
    setForm((previous) => ({ ...previous, [name]: value }));
  }

  async function saveOperation(event) {
    event.preventDefault();
    setErrorMessage("");

    if (!form.operation_type.trim()) {
      setErrorMessage("Operasyon türü seçilmelidir.");
      return;
    }

    setSaving(true);
    const payload = {
      company_id: form.company_id ? Number(form.company_id) : null,
      vehicle_id: form.vehicle_id ? Number(form.vehicle_id) : null,
      operation_type: form.operation_type.trim(),
      operation_date: form.operation_date || null,
      status: form.status,
    };

    try {
      let result;
      if (editingId !== null) {
        result = await supabase
          .from("operations")
          .update(payload)
          .eq("id", editingId);
      } else {
        result = await supabase.from("operations").insert(payload);
      }

      if (result.error) {
        throw result.error;
      }

      closeForm();
      await loadData();
    } catch (error) {
      console.error("Operasyon kaydedilemedi:", error);
      setErrorMessage(
        error.message || "Kayıt kaydedilemedi. Veritabanı izinlerini kontrol edin."
      );
    } finally {
      setSaving(false);
    }
  }

  async function deleteOperation(operation) {
    const approved = window.confirm(
      "Bu operasyon kaydını silmek istediğinize emin misiniz?"
    );
    if (!approved) {
      return;
    }

    setErrorMessage("");
    try {
      const { error } = await supabase
        .from("operations")
        .delete()
        .eq("id", operation.id);
      if (error) {
        throw error;
      }
      await loadData();
    } catch (error) {
      console.error("Operasyon silinemedi:", error);
      setErrorMessage(
        error.message || "Kayıt silinemedi. Veritabanı izinlerini kontrol edin."
      );
    }
  }

  const companyMap = useMemo(
    () =>
      Object.fromEntries(
        companies.map((company) => [
          String(company.id),
          company.company_name,
        ])
      ),
    [companies]
  );

  const vehicleMap = useMemo(
    () =>
      Object.fromEntries(
        vehicles.map((vehicle) => [
          String(vehicle.id),
          `${vehicle.plate || ""} ${
            vehicle.brand ? `- ${vehicle.brand}` : ""
          }`.trim(),
        ])
      ),
    [vehicles]
  );

  const filteredOperations = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("tr-TR");

    return operations.filter((operation) => {
      const companyName = companyMap[String(operation.company_id)] || "";
      const vehicleName = vehicleMap[String(operation.vehicle_id)] || "";
      const matchesSearch = [
        operation.id,
        operation.operation_type,
        operation.status,
        companyName,
        vehicleName,
      ].some((value) =>
        String(value || "")
          .toLocaleLowerCase("tr-TR")
          .includes(term)
      );
      const matchesStatus =
        statusFilter === "Tümü" ||
        (operation.status || "Bekliyor") === statusFilter;
      const matchesType =
        typeFilter === "Tümü" || operation.operation_type === typeFilter;

      return matchesSearch && matchesStatus && matchesType;
    });
  }, [operations, companyMap, vehicleMap, search, statusFilter, typeFilter]);

  const counts = useMemo(
    () => ({
      total: operations.length,
      waiting: operations.filter(
        (item) => !item.status || item.status === "Bekliyor"
      ).length,
      active: operations.filter((item) => item.status === "Devam Ediyor").length,
      completed: operations.filter((item) => item.status === "Tamamlandı").length,
    }),
    [operations]
  );

  return (
    <section className="operations-page">
      <header className="operations-header">
        <div>
          <span className="operations-eyebrow">AUTOFLOW ERP</span>
          <h1>Operasyon Merkezi</h1>
          <p>
            Operasyonları, araçları ve firma bağlantılarını tek ekrandan yönetin.
          </p>
        </div>
        <button
          className="operation-primary-button"
          type="button"
          onClick={openNewForm}
        >
          + Yeni Operasyon
        </button>
      </header>

      {errorMessage && !showForm && (
        <div className="operation-alert" role="alert">
          {errorMessage}
          <button
            type="button"
            onClick={() => setErrorMessage("")}
            aria-label="Mesajı kapat"
          >
            ×
          </button>
        </div>
      )}

      <div className="operation-stat-grid">
        <article className="operation-stat-card">
          <span>Toplam Operasyon</span>
          <strong>{counts.total}</strong>
          <small>Tüm kayıtlar</small>
        </article>
        <article className="operation-stat-card">
          <span>Bekleyen</span>
          <strong>{counts.waiting}</strong>
          <small>İşlem bekliyor</small>
        </article>
        <article className="operation-stat-card">
          <span>Devam Eden</span>
          <strong>{counts.active}</strong>
          <small>Üzerinde çalışılıyor</small>
        </article>
        <article className="operation-stat-card">
          <span>Tamamlanan</span>
          <strong>{counts.completed}</strong>
          <small>Sonuçlandırılan işler</small>
        </article>
      </div>

      <section className="operation-list-card">
        <div className="operation-list-heading">
          <div>
            <h2>Operasyon Kayıtları</h2>
            <p>Arama, durum ve operasyon türüne göre filtreleme.</p>
          </div>
          <button
            type="button"
            className="operation-secondary-button"
            onClick={loadData}
            disabled={loading}
          >
            ↻ Yenile
          </button>
        </div>

        <div className="operation-filters">
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Operasyon, firma, araç veya ID ara..."
            aria-label="Operasyonlarda ara"
          />
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            aria-label="Duruma göre filtrele"
          >
            <option value="Tümü">Tüm Durumlar</option>
            {STATUS_OPTIONS.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
          <select
            value={typeFilter}
            onChange={(event) => setTypeFilter(event.target.value)}
            aria-label="Operasyon türüne göre filtrele"
          >
            <option value="Tümü">Tüm Türler</option>
            {TYPE_OPTIONS.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>
        </div>

        {loading ? (
          <div className="operation-empty-state">Operasyonlar yükleniyor...</div>
        ) : (
          <div className="operation-table-wrapper">
            <table className="operation-table">
              <thead>
                <tr>
                  <th>Operasyon No</th>
                  <th>Tür</th>
                  <th>Firma</th>
                  <th>Araç</th>
                  <th>Tarih</th>
                  <th>Durum</th>
                  <th>İşlemler</th>
                </tr>
              </thead>
              <tbody>
                {filteredOperations.map((operation) => (
                  <tr key={operation.id}>
                    <td>OP-{operation.id}</td>
                    <td>{operation.operation_type || "—"}</td>
                    <td>
                      {companyMap[String(operation.company_id)] || "Atanmamış"}
                    </td>
                    <td>
                      {vehicleMap[String(operation.vehicle_id)] || "Atanmamış"}
                    </td>
                    <td>
                      {operation.operation_date
                        ? new Date(
                            `${operation.operation_date}T00:00:00`
                          ).toLocaleDateString("tr-TR")
                        : "—"}
                    </td>
                    <td>
                      <span
                        className={`operation-status status-${(
                          operation.status || "Bekliyor"
                        )
                          .toLocaleLowerCase("tr-TR")
                          .replaceAll(" ", "-")}`}
                      >
                        {operation.status || "Bekliyor"}
                      </span>
                    </td>
                    <td>
                      <div className="operation-row-actions">
                        <button
                          type="button"
                          onClick={() => openEditForm(operation)}
                        >
                          Düzenle
                        </button>
                        <button
                          type="button"
                          className="operation-delete-button"
                          onClick={() => deleteOperation(operation)}
                        >
                          Sil
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredOperations.length === 0 && (
                  <tr>
                    <td colSpan="7">
                      <div className="operation-empty-state">
                        {operations.length === 0
                          ? "Henüz operasyon kaydı yok. Yeni Operasyon düğmesiyle başlayabilirsiniz."
                          : "Filtrelere uygun operasyon bulunamadı."}
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {showForm && (
        <div
          className="operation-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              closeForm();
            }
          }}
        >
          <section
            className="operation-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="operation-form-title"
          >
            <div className="operation-modal-heading">
              <div>
                <h2 id="operation-form-title">
                  {editingId !== null
                    ? "Operasyonu Düzenle"
                    : "Yeni Operasyon"}
                </h2>
                <p>Operasyonun temel bilgilerini girin.</p>
              </div>
              <button
                type="button"
                className="operation-close-button"
                onClick={closeForm}
                aria-label="Pencereyi kapat"
              >
                ×
              </button>
            </div>

            {errorMessage && (
              <div className="operation-alert" role="alert">
                {errorMessage}
              </div>
            )}

            <form onSubmit={saveOperation}>
              <label>
                Operasyon Türü *
                <select
                  name="operation_type"
                  value={form.operation_type}
                  onChange={updateField}
                  required
                >
                  {TYPE_OPTIONS.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Firma
                <select
                  name="company_id"
                  value={form.company_id}
                  onChange={updateField}
                >
                  <option value="">Firma seçilmedi</option>
                  {companies.map((company) => (
                    <option key={company.id} value={company.id}>
                      {company.company_name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Araç
                <select
                  name="vehicle_id"
                  value={form.vehicle_id}
                  onChange={updateField}
                >
                  <option value="">Araç seçilmedi</option>
                  {vehicles.map((vehicle) => (
                    <option key={vehicle.id} value={vehicle.id}>
                      {vehicle.plate}
                      {vehicle.brand ? ` - ${vehicle.brand}` : ""}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Operasyon Tarihi
                <input
                  type="date"
                  name="operation_date"
                  value={form.operation_date}
                  onChange={updateField}
                />
              </label>
              <label>
                Durum
                <select
                  name="status"
                  value={form.status}
                  onChange={updateField}
                  required
                >
                  {STATUS_OPTIONS.map((status) => (
                    <option key={status} value={status}>
                      {status}
                    </option>
                  ))}
                </select>
              </label>
              <div className="operation-form-actions">
                <button
                  type="button"
                  className="operation-secondary-button"
                  onClick={closeForm}
                  disabled={saving}
                >
                  Vazgeç
                </button>
                <button
                  type="submit"
                  className="operation-primary-button"
                  disabled={saving}
                >
                  {saving
                    ? "Kaydediliyor..."
                    : editingId !== null
                      ? "Değişiklikleri Kaydet"
                      : "Operasyonu Oluştur"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </section>
  );
}

export default Operations;
