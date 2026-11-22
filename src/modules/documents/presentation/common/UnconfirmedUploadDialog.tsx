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
  onStay,
}: {
  open: boolean;
  /** The file name, or how many files of a batch, that are not confirmed. */
  subject: string;
  busy: "draft" | "discard" | undefined;
  failure: string;
  onDraft: () => void;
  onDiscard: () => void;
  onStay: () => void;
}) {
  return (
    <Modal
      className="review-leave-dialog"
      open={open}
      onOpenChange={(value) => {
        if (!value && !busy) onStay();
      }}
      title="Simpan sebagai draf atau buang?"
      description={`${subject} belum dikonfirmasi.`}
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
          <Trash aria-hidden="true" /> {busy === "discard" ? "Membuang…" : "Buang"}
        </button>
        <button type="button" className="btn primary" disabled={!!busy} onClick={onDraft}>
          {busy === "draft" ? "Menyimpan…" : "Simpan sebagai draf"}
        </button>
      </div>
    </Modal>
  );
}
