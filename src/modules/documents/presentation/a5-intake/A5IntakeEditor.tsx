import type { IntakeItem } from "../../domain/intake";
import { intakeWarnings } from "../../domain/intake";
import type { A5IntakeUseCases } from "../../application/intake-commands";
import { CheckCircle } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { FilePdf } from "@phosphor-icons/react/dist/csr/FilePdf";
import { pdfReadingSteps } from "../reading/progress";
import { ReadingStepList } from "../reading/ReadingStatus";
import { A5ValueFields } from "../common/A5ValueFields";
import { CostComponentsTable } from "../common/CostComponentsTable";
import { editedWarnings } from "../common/cost-totals";
import { intakeValuePatch, typedIntakeValues } from "../common/intake-values";

export function A5IntakeEditor({
  item,
  onEdit,
  onRetry,
  onSkip,
  saveConfirms,
  pending,
  conflict,
  onConflict,
  onConfirm,
  error,
}: {
  item: IntakeItem;
  onEdit: (patch: Parameters<A5IntakeUseCases["edit"]>[2]) => void;
  onRetry: () => void;
  onSkip: () => void;
  saveConfirms: boolean;
  pending: boolean;
  conflict: boolean;
  onConflict: () => void;
  onConfirm: () => void;
  error: string;
}) {
  const fixed = item.phase === "confirmed" || item.phase === "skipped";
  const warnings = item.candidate
    ? editedWarnings(() => intakeWarnings(item), item.candidate.warnings)
    : [];
  return (
    <section className="panel review-editor a5-intake-editor">
      <div className="panel-header">
        <div>
          <h2>Periksa vendor & data</h2>
          <p>Sesuaikan identitas dan nilai dengan Form A5.</p>
        </div>
      </div>
      {item.phase === "queued" || item.phase === "reading" ? (
        // The same card as a spreadsheet being read; no Lewati, the reading runs to its end.
        <div className="reading-card">
          <p className="reading-file">
            <FilePdf size={20} aria-hidden="true" />
            <strong>{item.source.name}</strong>
          </p>
          <ReadingStepList steps={pdfReadingSteps(item.phase === "queued")} />
          {conflict && (
            <button className="btn small" onClick={onConflict}>
              Pilih PDF yang digunakan
            </button>
          )}
        </div>
      ) : !item.candidate ? (
        <div className="a5-extraction-state" role="status">
          <strong>{item.phase === "failed" ? "PDF belum dapat dibaca" : "Dokumen dilewati"}</strong>
          {item.error && <p>{item.error}</p>}
          {conflict && (
            <button className="btn" onClick={onConflict}>
              Pilih PDF yang digunakan
            </button>
          )}
          {item.phase === "failed" && (
            <button className="btn" onClick={onRetry}>
              Coba lagi
            </button>
          )}
          {!fixed && (
            <button className="btn quiet" onClick={onSkip}>
              Lewati dokumen
            </button>
          )}
        </div>
      ) : (
        <>
          <fieldset disabled={fixed || item.publishing} className="a5-intake-fields">
            <div className="field">
              <label htmlFor="intake-vendor-name">Nama vendor</label>
              <input
                id="intake-vendor-name"
                value={item.vendorName}
                maxLength={200}
                onChange={(e) => onEdit({ vendorName: e.target.value })}
              />
              {item.candidate.sources.find((s) => s.field === "vendor_name")?.quote && (
                <small className="a5-identity-evidence">
                  Sumber: {item.candidate.sources.find((s) => s.field === "vendor_name")!.quote}
                </small>
              )}
            </div>
            <A5ValueFields
              values={typedIntakeValues(item)}
              candidate={item.candidate.values}
              onChange={(key, value) => onEdit(intakeValuePatch(item, key, value))}
              idPrefix="intake-"
            />
            {item.values.komponen_biaya && (
              <CostComponentsTable
                table={item.values.komponen_biaya}
                extracted={item.candidate.values.komponen_biaya}
                knb={item.values.knb}
                onChange={(komponen_biaya) =>
                  onEdit({ values: { ...item.values, komponen_biaya } })
                }
              />
            )}
            {warnings.length > 0 && (
              <div className="alert review-warning">
                <strong>Perlu diperiksa</strong>
                {warnings.map((w, i) => (
                  <p key={i}>{w}</p>
                ))}
                {!saveConfirms && (
                  <label className="notice">
                    <input
                      type="checkbox"
                      checked={item.acknowledged}
                      onChange={(e) => onEdit({ acknowledged: e.target.checked })}
                    />
                    Saya telah memeriksa peringatan dan memastikan data sesuai sumber.
                  </label>
                )}
              </div>
            )}
          </fieldset>
          {item.target && (
            <p className="a5-target-notice">
              {item.target.document
                ? `Mengganti ${item.target.document.name}`
                : `Menambahkan A5 untuk ${item.target.name}`}
            </p>
          )}
          {(error || item.error) && (
            <p className="alert error" role="alert">
              {error || item.error}
            </p>
          )}
          {fixed ? (
            <div className="a5-target-notice" role="status">
              {item.phase === "confirmed"
                ? saveConfirms
                  ? "Vendor dan data telah disimpan."
                  : "Vendor dan data telah dikonfirmasi."
                : "Dokumen ini dilewati."}
            </div>
          ) : (
            <div className="review-action">
              {conflict ? (
                <button className="btn" onClick={onConflict}>
                  Pilih A5 yang digunakan
                </button>
              ) : (
                <button
                  className="btn primary"
                  disabled={
                    pending ||
                    item.publishing ||
                    (!saveConfirms && warnings.length > 0 && !item.acknowledged)
                  }
                  onClick={onConfirm}
                >
                  <CheckCircle aria-hidden="true" />
                  {item.publishing
                    ? "Menyimpan…"
                    : saveConfirms
                      ? "Simpan"
                      : "Konfirmasi vendor & data"}
                </button>
              )}
              {pending && <small>Menunggu pembacaan batch selesai.</small>}
              <button className="btn quiet" disabled={item.publishing} onClick={onSkip}>
                Lewati dokumen
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
