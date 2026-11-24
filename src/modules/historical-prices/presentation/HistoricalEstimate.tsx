import { Calculator } from "@phosphor-icons/react/dist/csr/Calculator";
import { shortFungsi } from "../../../shared/kernel/fungsi";
import { bankMoney as money, exactMoney } from "../../../shared/formatting/display";
import { useWorkspaceTimeParts } from "../../../shared/ui/workspace-time";
import type { Estimate, HistoricalItem } from "../domain/models";
import "./bank.css";
import type { BankPageModel } from "./view-models";

export function HistoricalEstimate({
  busy,
  need,
  setNeed,
  unit,
  units,
  setUnit,
  quantity,
  setQuantity,
  quantityError,
  estimate,
  estimateReferences,
  selected,
  createEstimate,
  draft,
}: Pick<
  BankPageModel,
  | "busy"
  | "need"
  | "setNeed"
  | "unit"
  | "units"
  | "setUnit"
  | "quantity"
  | "setQuantity"
  | "quantityError"
  | "estimate"
  | "estimateReferences"
  | "selected"
  | "createEstimate"
  | "draft"
>) {
  return (
    <section className="panel bank-estimate" aria-labelledby="bank-estimate-title">
      <form
        className="bank-estimate-form"
        onSubmit={(e) => {
          e.preventDefault();
          void createEstimate();
        }}
      >
        <h2 id="bank-estimate-title">
          <Calculator size={20} aria-hidden="true" />
          Buat estimasi
        </h2>
        <div className="bank-estimate-fields">
          <label className="field">
            Uraian pekerjaan
            <input
              required
              value={need}
              onChange={(e) => setNeed(e.target.value)}
              placeholder="Pengecatan tangki"
            />
          </label>
          <label className="field">
            Satuan
            <select value={unit} onChange={(e) => setUnit(e.target.value)}>
              {units.map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
          <div className="bank-quantity">
            <label className="field">
              Kuantitas
              <input
                required
                inputMode="decimal"
                value={quantity}
                aria-invalid={!!quantityError}
                aria-describedby={quantityError ? "bank-quantity-error" : undefined}
                onChange={(e) => setQuantity(e.target.value)}
              />
            </label>
            {quantityError && (
              <span id="bank-quantity-error" role="alert" className="bank-field-error">
                {quantityError}
              </span>
            )}
          </div>
        </div>
        <div className="bank-estimate-submit">
          <span className="bank-reference-status" data-available={selected.length > 0}>
            {selected.length} referensi · {unit}
          </span>
          <button className={draft ? "btn" : "btn primary"} disabled={!!busy || !selected.length}>
            <Calculator size={16} />
            Buat estimasi
          </button>
        </div>
      </form>
      <div className="bank-estimate-result" aria-live="polite" data-stale={!!quantityError}>
        {estimate ? (
          <EstimateResult estimate={estimate} references={estimateReferences} />
        ) : (
          <p className="bank-none">Belum ada estimasi</p>
        )}
      </div>
    </section>
  );
}

function EstimateResult({
  estimate,
  references,
}: {
  estimate: Estimate;
  references: HistoricalItem[];
}) {
  const timeParts = useWorkspaceTimeParts();
  return (
    <>
      <div className="bank-result-top">
        <h3>
          <span className="sr-only">Hasil estimasi · </span>
          {estimate.description}
        </h3>
        <span>
          {estimate.referenceIds.length} referensi · {timeParts(estimate.createdAt).date}
        </span>
      </div>
      <strong className="bank-result-total" title={exactMoney(estimate.total)}>
        {money(estimate.total)}
      </strong>
      <dl className="bank-result-facts">
        <div>
          <dt>Harga satuan</dt>
          <dd>
            {money(estimate.unitPrice)} / {estimate.unit}
          </dd>
        </div>
        <div>
          <dt>Kuantitas</dt>
          <dd>
            {estimate.quantity} {estimate.unit}
          </dd>
        </div>
      </dl>
      <ReferenceRange estimate={estimate} />
      {references.length > 0 && (
        <ul className="bank-result-references" aria-label="Referensi yang dipakai">
          {references.map((item) => (
            <li key={item.id}>
              <span className="bank-result-reference-name">{item.documentName}</span>
              <span>
                {[item.period, item.functionName && shortFungsi(item.functionName)]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
              <strong>
                {money(estimate.referencePrices[item.id] ?? "")} / {item.unit}
              </strong>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** Lowest to highest reference price, with the median marked. Geometry only, not a calculation. */
function ReferenceRange({ estimate }: { estimate: Estimate }) {
  const min = Number(estimate.min);
  const max = Number(estimate.max);
  const median = Number(estimate.median);
  const at = max > min ? Math.min(100, Math.max(0, ((median - min) / (max - min)) * 100)) : 50;
  return (
    <figure
      className="bank-range"
      role="img"
      aria-label={`Rentang referensi ${money(estimate.min)} – ${money(estimate.max)}, median ${money(estimate.median)}`}
    >
      <span className="bank-range-head" aria-hidden="true">
        <span>Rentang referensi</span>
        <span>Median {money(estimate.median)}</span>
      </span>
      <span className="bank-range-track">
        <span className="bank-range-mark" style={{ left: `${at}%` }} />
      </span>
      <span className="bank-range-labels" aria-hidden="true">
        <span>{money(estimate.min)}</span>
        <span>{money(estimate.max)}</span>
      </span>
    </figure>
  );
}
