import { CircleNotch } from "@phosphor-icons/react/dist/csr/CircleNotch";
import { CloudArrowUp } from "@phosphor-icons/react/dist/csr/CloudArrowUp";
import { Modal } from "../../../shared/ui/modal";
import "./bank.css";
import type { BankPageModel } from "./view-models";

export function HistoricalUpload({
  showUpload,
  setShowUpload,
  busy,
  error,
  upload,
  uploaded,
}: Pick<BankPageModel, "showUpload" | "setShowUpload" | "busy" | "error" | "upload" | "uploaded">) {
  return (
    <Modal
      className="bank-upload-dialog"
      open={showUpload}
      onOpenChange={setShowUpload}
      title="Tambah OE Historis"
      // A file read opens its Draft review, which takes the focus.
      closeFocus={uploaded ? "#bank-draft-title" : undefined}
    >
      <label
        className="bank-dropzone"
        data-busy={!!busy}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (!busy) void upload(e.dataTransfer.files[0]);
        }}
      >
        <CloudArrowUp size={28} aria-hidden="true" />
        <strong>Pilih file atau tarik dokumen ke sini</strong>
        <span className="muted">XLSX · maksimal 10 MiB</span>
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
      {busy && (
        <p role="status" className="bank-notice">
          <CircleNotch size={16} className="spin" /> {busy}…
        </p>
      )}
      {error && (
        <p role="alert" className="bank-notice bank-error">
          {error}
        </p>
      )}
      <div className="modal-actions">
        <button
          type="button"
          className="btn"
          disabled={!!busy}
          onClick={() => setShowUpload(false)}
        >
          Tutup
        </button>
      </div>
    </Modal>
  );
}
