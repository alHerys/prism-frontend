import { ArrowLeft } from "@phosphor-icons/react/dist/csr/ArrowLeft";
import { Eye } from "@phosphor-icons/react/dist/csr/Eye";
import { EyeSlash as EyeOff } from "@phosphor-icons/react/dist/csr/EyeSlash";
import { FileText } from "@phosphor-icons/react/dist/csr/FileText";
import { Trash } from "@phosphor-icons/react/dist/csr/Trash";
import { Link } from "react-router";
import { kindLabel } from "../../../../shared/formatting/display";
import "../../../../shared/styles/focus.css";
import { A5ReviewLayout } from "../common/A5ReviewLayout";
import { EmptyState as Empty } from "../../../../shared/ui/empty-state";
import { SkipToContent } from "../../../../shared/ui/skip-to-content";
import { Status } from "../../../../shared/ui/status";
import { ReviewConfirmation } from "./ReviewConfirmation";
import { ReviewEditor } from "./ReviewEditor";
import { ReviewLeaveDialog } from "../common/ReviewLeaveDialog";
import { UnconfirmedUploadDialog } from "../common/UnconfirmedUploadDialog";
import { ReviewSource } from "./ReviewSource";
import { OwnerEstimateArchiveNotice } from "../OwnerEstimateArchiveNotice";
import { ReviewRemoval } from "../common/ReviewRemoval";
import { editedWarnings } from "../common/cost-totals";
import { reviewWarnings } from "../../domain/review";

import type { ReviewModel } from "./models";
export function ReviewView({
  busy,
  documentContext,
  draft,
  confirmation,
  removal: removalModel,
  navigation,
}: ReviewModel) {
  const { d, p, vendor, source, showSource, setShowSource } = documentContext;
  const {
    focused,
    setFocused,
    values,
    pairs,
    group,
    setGroup,
    dirty,
    setDirty,
    failure,
    changeValue,
    changeCostComponents,
    save,
    editPair,
  } = draft;
  const { ack, setAck, confirm, setConfirm, confirmDocument } = confirmation;
  const { removalTarget, removalFailure, requestRemoval, cancelRemoval, removeDocument } =
    removalModel;
  const { leave, setLeave, blocker, leavePage, back, unconfirmed, upload } = navigation;
  if (!d)
    return (
      <main className="page focus-recovery">
        <Empty title="Dokumen tidak ditemukan" headingLevel={1}>
          Buka pengadaan untuk memilih dokumen yang tersedia.
        </Empty>
        <Link className="btn" to="/pengadaan">
          Kembali ke pengadaan
        </Link>
      </main>
    );
  const warnings = values
    ? editedWarnings(() => reviewWarnings(d, values), d.warnings)
    : d.warnings;
  const evidence = <ReviewSource d={d} focused={focused} p={p} vendor={vendor} source={source} />;
  const editor =
    d.removedAt || d.supersededBy ? (
      <OwnerEstimateArchiveNotice document={d} />
    ) : (
      <ReviewEditor
        d={d}
        ack={ack}
        setAck={setAck}
        busy={busy}
        setConfirm={setConfirm}
        setFocused={setFocused}
        values={values}
        pairs={pairs}
        group={group}
        setGroup={setGroup}
        dirty={dirty}
        setDirty={setDirty}
        failure={failure}
        changeValue={changeValue}
        changeCostComponents={changeCostComponents}
        editPair={editPair}
        save={save}
      />
    );
  const onBack = () => (dirty && !unconfirmed ? setLeave(true) : void back());
  const removal =
    ["FORM_A5", "OFFER"].includes(d.kind) && !d.removedAt && !d.supersededBy ? (
      <button
        className="icon-button review-remove"
        aria-label={`Hapus ${d.kind === "FORM_A5" ? "Form A5" : "Rincian Penawaran"}`}
        title="Hapus dokumen"
        disabled={busy}
        onClick={requestRemoval}
      >
        <Trash size={20} aria-hidden="true" />
      </button>
    ) : null;
  return (
    <div className={`focus-shell review-screen${d.kind === "FORM_A5" ? " a5-review" : ""}`}>
      {d.kind === "FORM_A5" ? (
        <A5ReviewLayout
          name={d.name}
          source={evidence}
          editor={editor}
          busy={busy}
          onBack={onBack}
          actions={removal}
          notice={
            warnings.length > 0 && (
              <div className="alert review-warning a5-review-notice" role="note">
                <strong>Perhatikan sebelum keluar</strong>
                {warnings.map((warning, index) => (
                  <p key={index}>{warning}</p>
                ))}
              </div>
            )
          }
        />
      ) : (
        <>
          <SkipToContent />
          <header className="focus-head">
            <div className="review-header-context">
              <button
                className="icon-button review-back"
                aria-label="Kembali ke pengadaan"
                title="Kembali ke pengadaan"
                disabled={busy}
                onClick={onBack}
              >
                <ArrowLeft size={28} aria-hidden="true" />
              </button>
              <div className="review-heading">
                <h1>Periksa {kindLabel[d.kind]}</h1>
                <p>
                  {p.number} · {vendor?.name || p.name}
                </p>
              </div>
            </div>
            {removal}
          </header>
          <main className="focus-content work-focus-main" id="main-content" tabIndex={-1}>
            <div className="review-document-bar">
              <div className="review-document-identity">
                <span className="review-file-icon">
                  <FileText aria-hidden="true" />
                </span>
                <div>
                  <strong>{d.name}</strong>
                </div>
                <Status value={dirty ? "REVIEW_REQUIRED" : d.status} />
              </div>
              <button
                className="btn"
                aria-expanded={showSource}
                aria-controls="review-source"
                onClick={() => setShowSource((shown) => !shown)}
              >
                {showSource ? <EyeOff /> : <Eye />}
                {showSource ? "Tutup bukti sumber" : "Tampilkan bukti sumber"}
              </button>
            </div>
            <div className={`review-grid${showSource ? "" : " review-grid-editor-only"}`}>
              {showSource && evidence}
              {editor}
            </div>
          </main>
        </>
      )}
      <ReviewConfirmation
        busy={busy}
        confirm={confirm}
        setConfirm={setConfirm}
        confirmDocument={confirmDocument}
      />
      <ReviewRemoval
        removalTarget={removalTarget}
        removalFailure={removalFailure}
        busy={busy}
        cancelRemoval={cancelRemoval}
        removeDocument={removeDocument}
      />
      {unconfirmed ? (
        <UnconfirmedUploadDialog
          open={upload.open}
          subject={d.name}
          busy={upload.busy}
          failure={upload.failure}
          onDraft={upload.draft}
          onDiscard={upload.discard}
          onStay={upload.stay}
        />
      ) : (
        <ReviewLeaveDialog
          busy={busy}
          leave={leave}
          setLeave={setLeave}
          setDirty={setDirty}
          blocker={blocker}
          leavePage={leavePage}
          save={save}
          failure={failure}
        />
      )}
    </div>
  );
}
