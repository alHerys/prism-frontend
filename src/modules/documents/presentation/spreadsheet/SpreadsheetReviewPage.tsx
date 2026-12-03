import { ArrowLeft } from "@phosphor-icons/react/dist/csr/ArrowLeft";
import { PencilSimple } from "@phosphor-icons/react/dist/csr/PencilSimple";
import type { ReactNode } from "react";
import { WorkTree } from "./WorkTree";
import type { SpreadsheetReviewModel } from "./useSpreadsheetReview";
import type { SpreadsheetProfile } from "./profiles";
import { Modal } from "../../../../shared/ui/modal";
import { UnconfirmedUploadDialog } from "../common/UnconfirmedUploadDialog";
import "../../../../shared/styles/focus.css";
import "../owner-estimate/owner-estimate-review.css";

export function SpreadsheetReviewPage({
  model,
  profile,
  name,
  label,
  editLabel,
  warnings,
  source,
  headerActions,
  missing,
}: {
  model: SpreadsheetReviewModel;
  profile: SpreadsheetProfile;
  name: string;
  label: string;
  editLabel: string;
  warnings: string[];
  source?: string;
  headerActions?: ReactNode;
  missing: ReactNode;
}) {
  const editing = model.edit && !model.archived;
  return (
    <div
      className={`focus-shell review-screen oe-review ${profile.className ?? ""}`}
      onKeyDown={(event) => {
        if (model.edit && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
          event.preventDefault();
          if (model.dirty) void model.save();
        }
      }}
    >
      <header className="oe-review-header">
        <button
          type="button"
          className="icon-button review-back"
          aria-label="Kembali ke pengadaan"
          disabled={model.busy}
          onClick={() => model.requestExit("back")}
        >
          <ArrowLeft size={24} aria-hidden="true" />
        </button>
        <div className="oe-review-title">
          <h1>{profile.title}</h1>
          <p>{name}</p>
        </div>
        <div className={`oe-review-actions${model.edit ? " is-editing" : ""}`}>
          {model.edit && <span className="oe-mode">Mode Edit</span>}
          {model.edit && model.changed.size > 0 && (
            <span className="oe-changed">{model.changed.size} sel diubah</span>
          )}
          {model.edit && model.dirty && (
            <button
              type="button"
              className="btn primary"
              disabled={model.busy || model.archived}
              onClick={() => void model.save()}
            >
              {model.busy ? "Menyimpan…" : "Simpan Perubahan"}
            </button>
          )}
          {model.unconfirmed && !model.dirty && model.baseline && (
            <button
              type="button"
              className="btn primary"
              disabled={model.busy}
              onClick={() => void model.confirm()}
            >
              {model.busy ? "Mengonfirmasi…" : "Konfirmasi"}
            </button>
          )}
          {model.edit ? (
            <button
              type="button"
              className="btn"
              disabled={model.busy}
              onClick={() => model.requestExit("mode")}
            >
              Keluar Mode Edit
            </button>
          ) : (
            <button
              type="button"
              className="btn oe-edit-button"
              disabled={!model.baseline || model.archived || model.busy}
              onClick={model.enterEdit}
            >
              <PencilSimple size={20} aria-hidden="true" /> {editLabel}
            </button>
          )}
          {headerActions}
        </div>
      </header>
      <main className="oe-review-main" aria-busy={model.busy}>
        {model.archived && (
          <div className="alert">
            Dokumen ini telah dihapus atau diganti. Data ditampilkan sebagai arsip dan tidak dapat
            diedit.
          </div>
        )}
        {model.baseline ? (
          <>
            {warnings.length > 0 && (
              <div className="oe-source-warning">
                {warnings.map((warning) => (
                  <p key={warning}>{warning}</p>
                ))}
              </div>
            )}
            {model.failure && !model.dialogOpen && (
              <div className="alert error" role="alert">
                {model.failure}
              </div>
            )}
            <WorkTree
              sheet={model.baseline}
              editing={editing ? model : undefined}
              attention={model.attention}
            />
            {source && (
              <footer className="oe-review-footer">
                <a className="btn" href={source} download={name}>
                  Buka berkas asli
                </a>
              </footer>
            )}
          </>
        ) : (
          <div className="oe-missing">{missing}</div>
        )}
      </main>
      <Modal
        open={model.dialogOpen}
        onOpenChange={(open) => {
          if (!open && !model.busy) model.continueEditing();
        }}
        title="Perubahan belum disimpan"
        description={`Simpan perubahan ${label}, buang perubahan, atau lanjut mengedit.`}
      >
        {model.failure && (
          <div className="alert error" role="alert">
            {model.failure}
          </div>
        )}
        <div className="modal-actions oe-leave-actions">
          <button
            type="button"
            className="btn primary"
            disabled={model.busy || model.archived}
            onClick={() => void model.save(true)}
          >
            {model.busy ? "Menyimpan…" : "Simpan Perubahan"}
          </button>
          <button
            type="button"
            className="btn danger"
            disabled={model.busy}
            onClick={model.discard}
          >
            Buang Perubahan
          </button>
          <button
            type="button"
            className="btn"
            disabled={model.busy}
            onClick={model.continueEditing}
          >
            Lanjut Mengedit
          </button>
        </div>
      </Modal>
      <UnconfirmedUploadDialog
        open={model.upload.open}
        subject={name}
        busy={model.upload.busy}
        failure={model.upload.failure}
        onDraft={model.upload.draft}
        onDiscard={model.upload.discard}
        onStay={model.upload.stay}
      />
    </div>
  );
}
