import { X } from "@phosphor-icons/react/dist/csr/X";
import { Trash } from "@phosphor-icons/react/dist/csr/Trash";
import "../review-leave-dialog.css";
import { Modal } from "../../../../shared/ui/modal";

/**
 * Leaving a review screen while an upload is not confirmed (Hery, 22 November 2026): keep it as
 * a draft to review later, or discard it so nothing of it stays.
 */
export function UnconfirmedUploadDialog({
  open,
  subject,
  busy,
  failure,
  onDraft,
  onDiscard,
  onSaveAll,
  onStay,
}: {
  open: boolean;
  /** The file name, or how many files of a batch, that are not confirmed. */
  subject: string;
  busy: "draft" | "discard" | "save" | undefined;
  failure: string;
  onDraft: () => void;
  onDiscard: () => void;
  /** A batch review (Drive, Form A5 upload): "Simpan semua" confirms the rest at once. */
  onSaveAll?: () => void;
  onStay: () => void;
}) {
  return (
    <Modal
      className={onSaveAll ? "review-leave-dialog review-leave-dialog-wide" : "review-leave-dialog"}
      open={open}
      onOpenChange={(value) => {
        if (!value && !busy) onStay();
      }}
      title={onSaveAll ? `${subject} belum dikonfirmasi` : "Simpan sebagai draf atau buang?"}
      description={onSaveAll ? undefined : `${subject} belum dikonfirmasi.`}
    >
      <button
        type="button"
        className="icon-button review-leave-close"
        aria-label="Kembali memeriksa"
        disabled={!!busy}
        onClick={onStay}
      >
        <X size={20} aria-hidden="true" />
      </button>
      {failure && (
        <div className="alert error" role="alert">
          {failure}
        </div>
      )}
      <div className="modal-actions">
        <button type="button" className="btn danger" disabled={!!busy} onClick={onDiscard}>
          <Trash aria-hidden="true" />{" "}
          {busy === "discard" ? "Membuang…" : onSaveAll ? "Buang semua" : "Buang"}
        </button>
        <button
          type="button"
          className={onSaveAll ? "btn" : "btn primary"}
          disabled={!!busy}
          onClick={onDraft}
        >
          {busy === "draft" ? "Menyimpan…" : "Simpan sebagai draf"}
        </button>
        {onSaveAll && (
          <button type="button" className="btn primary" disabled={!!busy} onClick={onSaveAll}>
            {busy === "save" ? "Menyimpan…" : "Simpan semua"}
          </button>
        )}
      </div>
    </Modal>
  );
}
