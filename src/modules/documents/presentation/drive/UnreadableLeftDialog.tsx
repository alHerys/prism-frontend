import { X } from "@phosphor-icons/react/dist/csr/X";
import "../review-leave-dialog.css";
import { Modal } from "../../../../shared/ui/modal";

/**
 * Selesai on a Drive review whose documents left could none of them be read (Hery, 5 December
 * 2026): skip them and finish, or keep them for later.
 */
export function UnreadableLeftDialog({
  open,
  names,
  busy,
  onSkip,
  onDraft,
  onStay,
}: {
  open: boolean;
  /** The files left, none of which could be read. */
  names: string[];
  busy?: boolean;
  onSkip: () => void;
  onDraft: () => void;
  onStay: () => void;
}) {
  return (
    <Modal
      className="review-leave-dialog"
      open={open}
      onOpenChange={(value) => {
        if (!value && !busy) onStay();
      }}
      title={`${names.length === 1 ? names[0] : `${names.length} berkas`} belum bisa dibaca`}
    >
      <button
        type="button"
        className="icon-button review-leave-close"
        aria-label="Kembali memeriksa"
        disabled={busy}
        onClick={onStay}
      >
        <X size={20} aria-hidden="true" />
      </button>
      <div className="modal-actions">
        <button type="button" className="btn" disabled={busy} onClick={onDraft}>
          Simpan sebagai draf
        </button>
        <button type="button" className="btn primary" disabled={busy} onClick={onSkip}>
          Lewati dan selesai
        </button>
      </div>
    </Modal>
  );
}
