import { CloudArrowUp } from "@phosphor-icons/react/dist/csr/CloudArrowUp";
import "./bank.css";
import type { BankPageModel } from "./view-models";
export function HistoricalUpload({
  showUpload,
  setShowUpload,
  busy,
  upload,
}: Pick<BankPageModel, "showUpload" | "setShowUpload" | "busy" | "upload">) {
  return (
    <>
      {showUpload && (
        <section className="panel">
          <div className="bank-section-heading">
            <h2>Unggah OE historis</h2>
            <button className="btn" onClick={() => setShowUpload(false)}>
              Tutup
            </button>
          </div>
          <div className="bank-draft-form">
            <label
              className="bank-dropzone"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (!busy) void upload(e.dataTransfer.files[0]);
              }}
            >
              <CloudArrowUp size={28} />
              <strong>Pilih file atau tarik dokumen ke sini</strong>
              <span className="muted">OE dalam format XLSX · maksimal 10 MiB</span>
              <input
                aria-label="Pilih OE historis"
                type="file"
                accept=".xlsx"
                disabled={!!busy}
                onChange={(e) => {
                  void upload(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
          </div>
        </section>
      )}
    </>
  );
}
