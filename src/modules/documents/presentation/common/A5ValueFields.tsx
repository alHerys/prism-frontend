import type { A5Field, A5Values } from "../../domain/models";
import { CurrencyInput } from "../../../../shared/ui/currency-input";
import { toPercent } from "../../../../shared/formatting/review-input";
import { fields } from "./review-fields";
import { computedPrices } from "./cost-totals";
import "./cost-components.css";

export function A5ValueFields({
  values,
  candidate,
  onChange,
  onFocus,
  idPrefix = "",
  markUnread = false,
}: {
  values: A5Values;
  candidate: A5Values;
  onChange: (key: A5Field, value: string) => void;
  onFocus?: (key: A5Field) => void;
  idPrefix?: string;
  /** Marks the fields extraction left empty and the Evaluator has not filled yet. */
  markUnread?: boolean;
}) {
  // With a table, HPB and HPJ follow it and are corrected through its lines.
  const computed = computedPrices(values);
  const extracted = computedPrices(candidate);
  return (
    <div className="form-grid review-values">
      {(["hpb", "hpj", "knb", "tkdn_barang", "tkdn_jasa"] as const).map((key) => {
        const id = `${idPrefix}${key}`;
        const followsTable = computed && (key === "hpb" || key === "hpj");
        const value = followsTable ? computed[key] : values[key];
        const original = key.startsWith("tkdn")
          ? candidate[key]
            ? toPercent(candidate[key])
            : ""
          : followsTable && extracted
            ? extracted[key]
            : candidate[key];
        return (
          <div
            className={`field review-value-field${key === "knb" ? " review-value-wide" : ""}${
              followsTable ? " review-value-computed" : ""
            }`}
            key={key}
          >
            <label htmlFor={id}>
              {fields[key]}
              {key.startsWith("tkdn") ? " (%)" : ""}
            </label>
            {key.startsWith("tkdn") ? (
              <input
                id={id}
                value={value}
                inputMode="decimal"
                onFocus={() => onFocus?.(key)}
                onChange={(e) => onChange(key, e.target.value)}
              />
            ) : (
              <CurrencyInput
                id={id}
                value={value}
                readOnly={followsTable}
                onFocus={() => onFocus?.(key)}
                onValueChange={(value) => onChange(key, value)}
              />
            )}
            {/* A TKDN typed with a dot is the same figure as with a comma. */}
            {(key.startsWith("tkdn") ? value.replace(".", ",") : value) !== original &&
              !(followsTable && !value) && (
                <div className="review-field-meta">
                  <span className="badge info">Dikoreksi</span>
                </div>
              )}
            {markUnread && !original && !value && (
              <div className="review-field-meta">
                <span className="badge warning">Belum terbaca</span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
