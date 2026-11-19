import { CheckCircle } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { WarningCircle } from "@phosphor-icons/react/dist/csr/WarningCircle";
import { Button } from "../../../../shared/ui/button";
import type { DriveBatchUseCases } from "../../application/drive-batch-commands";
import type { DriveA5Item } from "../../domain/drive-batch";
import { intakeWarnings } from "../../domain/intake";
import { A5ValueFields } from "../common/A5ValueFields";
import { CostComponentsTable } from "../common/CostComponentsTable";
import { editedWarnings } from "../common/cost-totals";
import { intakeValuePatch, typedIntakeValues } from "../common/intake-values";

/** The PDF beside the Vendor name and figures, as on the Form A5 upload review. */
export function DriveA5Panel({
  item,
  saveConfirms,
  error,
  onEdit,
  onRetry,
  onSave,
  onSkip,
}: {
  item: DriveA5Item;
  saveConfirms: boolean;
  error: string;
  onEdit: (patch: Parameters<DriveBatchUseCases["edit"]>[2]) => void;
  onRetry: () => void;
  onSave: () => void;
  onSkip: () => void;
}) {
  const fixed = item.phase !== "ready";
  const busy = Boolean(item.publishing || item.reading);
  const warnings = item.candidate
    ? editedWarnings(() => intakeWarnings(item), item.candidate.warnings)
    : [];
  const message = error || item.error;
  return (
    <div className="drive-a5">
      <embed
        key={item.id}
        className="drive-a5-pdf"
        src={item.source.path}
        type="application/pdf"
        title={`Preview PDF ${item.source.name}`}
      />
      <section className="drive-a5-editor review-editor" aria-label="Vendor dan angka Form A5">
        {item.unread && !fixed && (
          <div className="drive-banner" role="status">
            <WarningCircle size={20} weight="fill" aria-hidden="true" />
            <span>Form A5 belum terbaca. Isi angkanya dari PDF.</span>
            <Button className="small" disabled={busy} onClick={onRetry}>
              {item.reading ? "Membaca…" : "Coba lagi"}
            </Button>
          </div>
        )}
        <fieldset disabled={fixed || busy}>
          <div className="field">
            <label htmlFor="drive-vendor-name">Nama Vendor</label>
            <input
              id="drive-vendor-name"
              value={item.vendorName}
              maxLength={200}
              onChange={(event) => onEdit({ vendorName: event.target.value })}
            />
          </div>
          {item.candidate && (
            <A5ValueFields
              values={typedIntakeValues(item)}
              candidate={item.candidate.values}
              onChange={(key, value) => onEdit(intakeValuePatch(item, key, value))}
              idPrefix="drive-"
              markUnread
            />
          )}
          {item.values.komponen_biaya && (
            <CostComponentsTable
              table={item.values.komponen_biaya}
              extracted={item.candidate?.values.komponen_biaya}
              knb={item.values.knb}
              onChange={(komponen_biaya) => onEdit({ values: { ...item.values, komponen_biaya } })}
            />
          )}
          {warnings.length > 0 && (
            <div className="alert review-warning">
              <strong>Perlu diperiksa</strong>
              {warnings.map((warning, index) => (
                <p key={index}>{warning}</p>
              ))}
              {!saveConfirms && (
                <label className="notice">
                  <input
                    type="checkbox"
                    checked={item.acknowledged}
                    onChange={(event) => onEdit({ acknowledged: event.target.checked })}
                  />
                  Saya telah memeriksa peringatan dan memastikan data sesuai sumber.
                </label>
              )}
            </div>
          )}
        </fieldset>
        {item.target && !fixed && (
          <p className="drive-a5-target">
            {item.target.document
              ? `Mengganti ${item.target.document.name}`
              : `Menambahkan Form A5 untuk ${item.target.name}`}
          </p>
        )}
        {message && !fixed && (
          <p className="alert error" role="alert">
            {message}
          </p>
        )}
        <div className="drive-a5-actions">
          {item.phase === "confirmed" ? (
            <span className="drive-a5-done">
              <CheckCircle size={18} weight="fill" aria-hidden="true" />
              Terkonfirmasi
            </span>
          ) : item.phase === "skipped" ? (
            <span className="drive-a5-skipped">Dilewati</span>
          ) : (
            <>
              <Button variant="quiet" disabled={busy} onClick={onSkip}>
                Lewati dokumen
              </Button>
              <Button
                variant="primary"
                disabled={busy || (!saveConfirms && warnings.length > 0 && !item.acknowledged)}
                onClick={onSave}
              >
                {item.publishing ? "Menyimpan…" : "Simpan"}
              </Button>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
