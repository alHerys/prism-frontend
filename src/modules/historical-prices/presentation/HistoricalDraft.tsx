import { DataTable } from "../../../shared/ui/data-table";
import { CheckCircle } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { FileXls } from "@phosphor-icons/react/dist/csr/FileXls";
import { useEffect, useRef, useState } from "react";
import { bankMoney as money } from "../../../shared/formatting/display";
import "./bank.css";
import type { BankPageModel } from "./view-models";
import { FUNGSI } from "../../../shared/kernel/fungsi";
import { Field } from "../../../shared/ui/field";
import { SelectField } from "../../../shared/ui/select-field";

const fungsiItems = FUNGSI.map((name) => ({ value: name, label: name }));
export function HistoricalDraft({
  functionName,
  setFunctionName,
  period,
  setPeriod,
  busy,
  draft,
  saveDraft,
  confirmDraft,
  publishDraft,
}: Pick<
  BankPageModel,
  | "functionName"
  | "setFunctionName"
  | "period"
  | "setPeriod"
  | "busy"
  | "draft"
  | "saveDraft"
  | "confirmDraft"
  | "publishDraft"
>) {
  const heading = useRef<HTMLHeadingElement>(null);
  const draftId = draft?.id;
  // "Perlu dicek": only the Items the server's reader labelled.
  const [onlyLabelled, setOnlyLabelled] = useState(false);
  // Opening a draft (after upload or from "Lanjutkan") moves focus to it, so it is seen and read.
  useEffect(() => {
    setOnlyLabelled(false);
    if (draftId) heading.current?.focus();
  }, [draftId]);
  const items = draft?.historicalItems ?? [];
  const labelled = items.filter((item) => item.checks?.length);
  return (
    <>
      {draft && (
        <section className="panel bank-draft" aria-labelledby="bank-draft-title">
          <div className="bank-section-heading">
            <div>
              <h2 id="bank-draft-title" ref={heading} tabIndex={-1}>
                Review dokumen historis
              </h2>
              <p className="muted">
                {draft.name} · revisi {draft.revision}
              </p>
            </div>
            <span className={`badge ${draft.status === "CONFIRMED" ? "success" : "warning"}`}>
              {draft.status === "CONFIRMED" ? "Terkonfirmasi" : "Draft"}
            </span>
          </div>
          <ol className="bank-publication-stages" aria-label="Tahap publikasi historis">
            <li data-complete={!!draft.functionName && !!draft.period}>Lengkapi metadata</li>
            <li data-complete={draft.status === "CONFIRMED"}>Konfirmasi dokumen</li>
            <li>Publikasikan referensi</li>
          </ol>
          <div className="bank-two-col bank-details">
            <div>
              <h3 className="bank-source-title">
                <FileXls size={20} /> Bukti sumber
              </h3>
              <p className="muted">
                {[...new Set(draft.sources.map((source) => source.location))].join(" · ") ||
                  "Periksa berkas sumber"}
              </p>
              {draft.warnings.length > 0 && (
                <div className="bank-source-warning">
                  {draft.warnings.map((warning) => (
                    <p key={warning}>{warning}</p>
                  ))}
                </div>
              )}
              {labelled.length > 0 && (
                <div className="bank-segmented" role="group" aria-label="Tampilkan">
                  {(
                    [
                      [false, `Semua ${items.length}`],
                      [true, `Perlu dicek ${labelled.length}`],
                    ] as const
                  ).map(([only, text]) => (
                    <button
                      key={text}
                      type="button"
                      aria-pressed={onlyLabelled === only}
                      onClick={() => setOnlyLabelled(only)}
                    >
                      {text}
                    </button>
                  ))}
                </div>
              )}
              <div className="table-scroll">
                <DataTable
                  rows={onlyLabelled ? labelled : items}
                  label="Harga dokumen historis"
                  columns={[
                    { label: "Pekerjaan", value: (item) => item.description },
                    { label: "Satuan", value: (item) => item.unit, filter: (item) => item.unit },
                    {
                      label: "Material",
                      value: (item) => item.material ?? "",
                      type: "decimal",
                      className: "numeric",
                    },
                    {
                      label: "Jasa",
                      value: (item) => item.service ?? "",
                      type: "decimal",
                      className: "numeric",
                    },
                  ]}
                >
                  {(item) => (
                    <tr key={item.id}>
                      <td>
                        {item.description}
                        {item.checks?.length ? (
                          <span className="bank-checks">
                            {item.checks.map((reason) => (
                              <span key={reason} className="bank-check-status">
                                {reason}
                              </span>
                            ))}
                          </span>
                        ) : null}
                      </td>
                      <td>{item.unit}</td>
                      <td className="numeric">{item.material ? money(item.material) : "–"}</td>
                      <td className="numeric">{item.service ? money(item.service) : "–"}</td>
                    </tr>
                  )}
                </DataTable>
              </div>
            </div>
            <div className="bank-draft-form">
              <h3 className="bank-source-title">Metadata publikasi</h3>
              <Field label="Fungsi" htmlFor="bank-draft-fungsi">
                <SelectField
                  id="bank-draft-fungsi"
                  ariaLabel="Fungsi"
                  placeholder="Pilih Fungsi"
                  items={fungsiItems}
                  value={functionName}
                  onValueChange={setFunctionName}
                />
              </Field>
              <label className="field">
                Periode
                <input
                  inputMode="numeric"
                  maxLength={4}
                  value={period}
                  onChange={(e) => setPeriod(e.target.value)}
                  placeholder="Tahun sumber dokumen"
                />
              </label>
              <div className="toolbar">
                <button
                  className="btn"
                  disabled={!!busy || !functionName || !period}
                  onClick={saveDraft}
                >
                  Simpan metadata
                </button>
                <button
                  className="btn"
                  disabled={
                    !!busy ||
                    !draft.functionName ||
                    draft.functionName !== functionName ||
                    draft.period !== period ||
                    draft.status === "CONFIRMED"
                  }
                  onClick={confirmDraft}
                >
                  <CheckCircle size={16} />
                  Konfirmasi
                </button>
                <button
                  className="btn primary"
                  disabled={
                    !!busy ||
                    draft.status !== "CONFIRMED" ||
                    draft.functionName !== functionName ||
                    draft.period !== period
                  }
                  onClick={publishDraft}
                >
                  Publikasikan
                </button>
              </div>
            </div>
          </div>
        </section>
      )}
    </>
  );
}
