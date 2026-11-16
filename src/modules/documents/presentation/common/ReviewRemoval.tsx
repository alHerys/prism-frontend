import { Trash } from "@phosphor-icons/react/dist/csr/Trash";
import { Modal } from "../../../../shared/ui/modal";
import type { ReviewFields } from "../review/models";

export function ReviewRemoval({
  removalTarget,
  removalFailure,
  busy,
  cancelRemoval,
  removeDocument,
}: Pick<
  ReviewFields,
  "removalTarget" | "removalFailure" | "busy" | "cancelRemoval" | "removeDocument"
>) {
  const label = removalTarget?.kind === "FORM_A5" ? "Form A5" : "Rincian Penawaran";
  return (
    <Modal
      open={!!removalTarget}
      onOpenChange={(open) => {
        if (!open) cancelRemoval();
      }}
      title={`Hapus ${label}?`}
      description={`${removalTarget?.name ?? "Dokumen"} akan dilepas dari vendor. Jejak sumber dan hasil evaluasi lama tetap tersimpan.`}
    >
      {removalFailure && (
        <div className="alert error" role="alert">
          {removalFailure}
        </div>
      )}
      <div className="modal-actions">
        <button className="btn" disabled={busy} onClick={cancelRemoval}>
          Batal
        </button>
        <button className="btn danger" disabled={busy} onClick={() => void removeDocument()}>
          <Trash size={17} aria-hidden="true" />
          {busy ? "Menghapus…" : `Hapus ${label}`}
        </button>
      </div>
    </Modal>
  );
}
