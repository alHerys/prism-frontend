import { X } from "@phosphor-icons/react/dist/csr/X";
import { Trash } from "@phosphor-icons/react/dist/csr/Trash";
import { Modal } from "../../../../shared/ui/modal";
import { A5ConflictDialog } from "./A5ConflictDialog";
import type { A5IntakeReviewModel } from "./useA5IntakeReview";
import type { IntakeBatch } from "../../domain/intake";
type Props = Pick<
  A5IntakeReviewModel,
  | "active"
  | "commands"
  | "batchId"
  | "hashOpen"
  | "rejectedOpen"
  | "hashConflicts"
  | "setHashOpen"
  | "conflictOpen"
  | "pending"
  | "conflicts"
  | "setConflictOpen"
  | "setRejectedOpen"
  | "confirm"
  | "publishing"
  | "setConfirm"
  | "confirmActive"
  | "leave"
  | "blocker"
  | "setLeave"
  | "exit"
> & { batch: IntakeBatch };
export function A5IntakeDialogs({
  batch,
  active,
  commands,
  batchId,
  hashOpen,
  rejectedOpen,
  hashConflicts,
  setHashOpen,
  conflictOpen,
  pending,
  conflicts,
  setConflictOpen,
  setRejectedOpen,
  confirm,
  publishing,
  setConfirm,
  confirmActive,
  leave,
  blocker,
  setLeave,
  exit,
}: Props) {
  return (
    <>
      <A5ConflictDialog
        open={hashOpen && !(rejectedOpen && batch.rejected.length > 0)}
        conflicts={hashConflicts}
        onClose={() => setHashOpen(false)}
        onResolve={(key, selection) => commands.resolve(batchId, key, selection)}
      />
      <A5ConflictDialog
        open={conflictOpen && !pending}
        conflicts={conflicts}
        onClose={() => setConflictOpen(false)}
        onResolve={(key, selection) => commands.resolve(batchId, key, selection)}
      />
      <Modal
        open={rejectedOpen && batch.rejected.length > 0}
        onOpenChange={setRejectedOpen}
        title="Berkas tidak diproses"
        description="Berkas valid tetap dapat diperiksa."
      >
        <button
          className="icon-button a5-dialog-close"
          aria-label="Tutup informasi berkas"
          onClick={() => setRejectedOpen(false)}
        >
          <X size={20} aria-hidden="true" />
        </button>
        <ul className="a5-rejected-files">
          {batch.rejected.map((r, i) => (
            <li key={i}>
              <strong>{r.name}</strong>
              <p>{r.reason}</p>
            </li>
          ))}
        </ul>
      </Modal>
      <Modal
        open={confirm}
        onOpenChange={(value) => {
          if (!publishing) setConfirm(value);
        }}
        title="Konfirmasi vendor & data"
        description={
          active?.target?.document
            ? `A5 ${active.vendorName} akan mengganti dokumen lama.`
            : active?.target
              ? `Form A5 untuk ${active.target.name} akan ditambahkan.`
              : `Vendor ${active?.vendorName ?? ""} dan nilai Form A5 akan ditambahkan.`
        }
      >
        <div className="modal-actions">
          <button className="btn" disabled={publishing} onClick={() => setConfirm(false)}>
            Kembali memeriksa
          </button>
          <button
            className="btn primary"
            disabled={publishing}
            onClick={() => void confirmActive()}
          >
            {publishing ? "Mengonfirmasi…" : "Konfirmasi"}
          </button>
        </div>
      </Modal>
      <Modal
        open={leave || blocker.state === "blocked"}
        onOpenChange={(value) => {
          if (!value) {
            setLeave(false);
            if (blocker.state === "blocked") blocker.reset();
          }
        }}
        title="Review belum selesai"
        description="Kandidat tersisa akan dibuang. Vendor terkonfirmasi tetap ada dalam sesi."
      >
        <button
          className="icon-button a5-dialog-close"
          aria-label="Kembali memeriksa"
          onClick={() => {
            setLeave(false);
            if (blocker.state === "blocked") blocker.reset();
          }}
        >
          <X size={20} aria-hidden="true" />
        </button>
        <div className="modal-actions">
          <button className="btn danger" disabled={publishing} onClick={exit}>
            <Trash aria-hidden="true" />
            Buang kandidat tersisa
          </button>
        </div>
      </Modal>
    </>
  );
}
