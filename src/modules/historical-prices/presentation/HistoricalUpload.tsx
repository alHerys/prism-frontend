import { CircleNotch } from "@phosphor-icons/react/dist/csr/CircleNotch";
import { CloudArrowUp } from "@phosphor-icons/react/dist/csr/CloudArrowUp";
import { WORKBOOK_EXTENSIONS } from "../../../shared/kernel/binary-source";
import { ErrorState } from "../../../shared/ui/error-state";
import { Modal } from "../../../shared/ui/modal";
import "./bank.css";
import { HistoricalDriveSection } from "./HistoricalDriveSection";
import type { BankPageModel } from "./view-models";

/** "Tambah OE Historis": a Drive folder above, where Drive is offered, then a file upload. */
export function HistoricalUpload({
  showUpload,
  setShowUpload,
  busy,
  error,
  upload,
  uploadLimit,
  retry,
  uploaded,
  folder,
  takingFolder,
  takeFolder,
}: Pick<
  BankPageModel,
  | "showUpload"
  | "setShowUpload"
  | "busy"
  | "error"
  | "upload"
  | "uploadLimit"
  | "retry"
  | "uploaded"
  | "folder"
  | "takingFolder"
  | "takeFolder"
>) {
  return (
    <Modal
      className={`bank-upload-dialog${folder ? " bank-upload-dialog-drive" : ""}`}
      open={showUpload}
      onOpenChange={setShowUpload}
      title="Tambah OE Historis"
      // A file read opens its Draft review, which takes the focus.
      closeFocus={uploaded ? "#bank-draft-title" : undefined}
    >
      {folder && (
        <>
          <HistoricalDriveSection folder={folder} disabled={!!busy} onTaken={takeFolder} />
          <div className="bank-or" role="separator">
            <span>atau</span>
          </div>
        </>
      )}
      <label
        className="bank-dropzone"
        data-busy={!!busy || takingFolder}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (!busy && !takingFolder) void upload(e.dataTransfer.files[0]);
        }}
      >
        <CloudArrowUp size={28} aria-hidden="true" />
        <strong>Pilih file atau tarik dokumen ke sini</strong>
        <span className="muted">{uploadLimit}</span>
        <input
          aria-label="Pilih OE historis"
          type="file"
          accept={WORKBOOK_EXTENSIONS.join(",")}
          disabled={!!busy || takingFolder}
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
      {error &&
        (retry && !busy ? (
          <ErrorState message={error} onRetry={retry} />
        ) : (
          <p role="alert" className="bank-notice bank-error">
            {error}
          </p>
        ))}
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
