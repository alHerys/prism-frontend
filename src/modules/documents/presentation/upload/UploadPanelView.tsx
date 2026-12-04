import "../../../../shared/styles/focus.css";
import "./upload-panel.css";
import { ErrorState } from "../../../../shared/ui/error-state";
import { LoadingState } from "../../../../shared/ui/loading-state";
import { UploadZone } from "../../../../shared/ui/upload-zone";
import { WORKBOOK_EXTENSIONS } from "../../../../shared/kernel/binary-source";
import type { UploadPanelModel } from "./models";
import { OwnerEstimateDocument } from "../OwnerEstimateDocument";
import { PencilSimple } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { X } from "@phosphor-icons/react/dist/csr/X";
import { Trash } from "@phosphor-icons/react/dist/csr/Trash";
import { Modal } from "../../../../shared/ui/modal";
import { OwnerEstimateRemoval } from "../OwnerEstimateRemoval";
import { OESheetChoice } from "../OESheetChoice";
import { Link } from "react-router";
import { Table } from "@phosphor-icons/react/dist/csr/Table";
import { ReadingStatus } from "../reading/ReadingStatus";

export function UploadPanelView({
  scope,
  embedded,
  kind,
  setKind,
  busy: working,
  processing,
  failure,
  retry,
  giveUp,
  upload,
  currentDocument,
  replacing,
  beginReplacement,
  cancelReplacement,
  removalTarget,
  removalFailure,
  requestRemoval,
  cancelRemoval,
  removeOwnerEstimate,
  offerChoice,
  chooseOfferSheet,
  cancelOfferImport,
  oeChoice,
  chooseOESheet,
  cancelOEImport,
  oeWorkspace,
  oeReading,
  offerReading,
}: UploadPanelModel) {
  const drafting = Boolean(oeWorkspace?.drafting);
  const reading = scope === "procurement" ? oeReading : kind === "OFFER" ? offerReading : undefined;
  // While Lihat opens a reading's review, nothing else on the card can be pressed.
  const busy = working || Boolean(reading?.publishing);
  const title =
    scope === "vendor"
      ? "Unggah dokumen"
      : currentDocument || drafting
        ? "Owner Estimate (OE)"
        : "Unggah Owner Estimate (OE)";
  const failureState =
    failure &&
    (retry ? (
      <ErrorState message={failure} onRetry={retry} onCancel={giveUp} />
    ) : (
      <ErrorState message={`${failure} Pilih berkas kembali untuk mencoba ulang.`} />
    ));
  const uploadContent = (
    <div className="upload-panel-content">
      {offerChoice ? (
        <OESheetChoice
          key={offerChoice.id}
          label="Penawaran"
          choice={offerChoice}
          busy={busy}
          onChoose={chooseOfferSheet}
          onCancel={cancelOfferImport}
        />
      ) : oeChoice ? (
        <OESheetChoice
          key={oeChoice.id}
          choice={oeChoice}
          busy={busy}
          onChoose={chooseOESheet}
          onCancel={cancelOEImport}
        />
      ) : reading ? (
        <ReadingStatus reading={reading} />
      ) : (
        <UploadZone
          ariaLabel={currentDocument ? "Pilih berkas OE terbaru" : "Pilih berkas dokumen"}
          accept={kind === "FORM_A5" ? ".pdf" : WORKBOOK_EXTENSIONS.join(",")}
          disabled={busy}
          onFiles={(files) => {
            if (files[0]) void upload(files[0]);
          }}
        >
          <p>
            <strong>{busy ? `${processing}…` : "Tarik dokumen ke sini atau pilih berkas"}</strong>
          </p>
          <small>Dokumen akan diperiksa sebelum digunakan untuk evaluasi.</small>
          {busy && <LoadingState label={processing} />}
        </UploadZone>
      )}
      {failureState}
    </div>
  );

  return (
    <section
      className={`upload-card ${embedded ? "upload-panel-embedded" : "panel"}`}
      aria-busy={busy}
    >
      <div className="panel-header">
        <div>
          <h2>{title}</h2>
          {scope === "vendor" && <p>Pilih Form A5 atau penawaran untuk vendor ini.</p>}
        </div>
        {scope === "vendor" && <span className="badge">PDF / XLSX · maks. 10 MiB</span>}
      </div>
      {currentDocument && (
        <OwnerEstimateDocument
          document={currentDocument}
          busy={busy}
          onReplace={beginReplacement}
        />
      )}
      {/* While Ganti OE is open, the new file's reading shows there. */}
      {currentDocument && !replacing && (
        <>
          {reading && <ReadingStatus reading={reading} />}
          {failureState}
        </>
      )}
      {scope === "vendor" && (
        <div className="upload-document-options">
          <div className="field document-kind-field">
            <span className="field-label">Jenis dokumen</span>
            <div className="document-kind-actions" role="group" aria-label="Jenis dokumen">
              <button
                type="button"
                className={`btn ${kind === "FORM_A5" ? "selected" : ""}`}
                aria-pressed={kind === "FORM_A5"}
                disabled={busy}
                onClick={() => setKind("FORM_A5")}
              >
                Form A5 · PDF
              </button>
              <button
                type="button"
                className={`btn ${kind === "OFFER" ? "selected" : ""}`}
                aria-pressed={kind === "OFFER"}
                disabled={busy}
                onClick={() => setKind("OFFER")}
              >
                Penawaran vendor · XLSX
              </button>
            </div>
          </div>
        </div>
      )}
      {!currentDocument &&
        (oeWorkspace?.drafting ? (
          <div className="owner-estimate-document">
            <div className="owner-estimate-identity">
              <span className="owner-estimate-symbol">
                <Table size={28} aria-hidden="true" />
              </span>
              <strong>OE sedang disusun di OE Workspace</strong>
            </div>
            <div className="owner-estimate-actions">
              <Link className="btn small" to={oeWorkspace.to}>
                Lanjutkan
              </Link>
            </div>
          </div>
        ) : (
          <>
            {uploadContent}
            {oeWorkspace && !oeChoice && !reading && (
              <p className="upload-workspace-link">
                <Link className="inline-link" to={oeWorkspace.to}>
                  <Table size={16} aria-hidden="true" /> Susun di OE Workspace
                </Link>
              </p>
            )}
          </>
        ))}
      <Modal
        className="owner-estimate-edit"
        open={replacing}
        onOpenChange={(open) => {
          if (!open && !busy) cancelReplacement();
        }}
        title={
          <span className="owner-estimate-edit-title">
            <PencilSimple size={24} aria-hidden="true" /> Ganti Owner Estimate (OE)
          </span>
        }
        description="Ganti berkas XLSX atau hapus OE. Berkas baru perlu dibuka sebelum dihitung."
      >
        <button
          type="button"
          className="icon-button owner-estimate-edit-close"
          aria-label="Tutup ganti OE"
          disabled={busy}
          onClick={cancelReplacement}
        >
          <X size={22} aria-hidden="true" />
        </button>
        {uploadContent}
        <div className="modal-actions owner-estimate-edit-actions">
          <button type="button" className="btn danger" disabled={busy} onClick={requestRemoval}>
            <Trash size={17} aria-hidden="true" /> Hapus
          </button>
        </div>
      </Modal>
      <OwnerEstimateRemoval
        removalTarget={removalTarget}
        removalFailure={removalFailure}
        busy={busy}
        cancelRemoval={cancelRemoval}
        removeOwnerEstimate={removeOwnerEstimate}
      />
    </section>
  );
}
