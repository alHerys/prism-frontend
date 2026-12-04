import { X } from "@phosphor-icons/react/dist/csr/X";
import { Modal } from "../../../../shared/ui/modal";
import { A5ConflictDialog } from "./A5ConflictDialog";
import { UnconfirmedUploadDialog } from "../common/UnconfirmedUploadDialog";
import type { A5IntakeReviewModel } from "./useA5IntakeReview";
import type { IntakeBatch } from "../../domain/intake";
import { FilePdf } from "@phosphor-icons/react/dist/csr/FilePdf";
import { CONFIRMING_STEPS } from "../reading/progress";
import { ReadingStepList } from "../reading/ReadingStatus";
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
  | "upload"
  | "unconfirmedSubject"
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
  upload,
  unconfirmedSubject,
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
          publishing
            ? undefined
            : active?.target?.document
              ? `A5 ${active.vendorName} akan mengganti dokumen lama.`
              : active?.target
                ? `Form A5 untuk ${active.target.name} akan ditambahkan.`
                : `Vendor ${active?.vendorName ?? ""} dan nilai Form A5 akan ditambahkan.`
        }
      >
        {publishing ? (
          // The same step card as a Form A5 being read, until the save ends.
          <div className="reading-card a5-confirming">
            <p className="reading-file">
              <FilePdf size={20} aria-hidden="true" />
              <strong>{active?.source.name}</strong>
            </p>
            <ReadingStepList steps={CONFIRMING_STEPS} label="Langkah konfirmasi" />
          </div>
        ) : (
          <div className="modal-actions">
            <button className="btn" onClick={() => setConfirm(false)}>
              Kembali memeriksa
            </button>
            <button className="btn primary" onClick={() => void confirmActive()}>
              Konfirmasi
            </button>
          </div>
        )}
      </Modal>
      <UnconfirmedUploadDialog
        open={upload.open}
        subject={unconfirmedSubject}
        busy={upload.busy}
        failure={upload.failure}
        onDraft={upload.draft}
        onDiscard={upload.discard}
        onSaveAll={upload.saveAll}
        onStay={upload.stay}
      />
    </>
  );
}
