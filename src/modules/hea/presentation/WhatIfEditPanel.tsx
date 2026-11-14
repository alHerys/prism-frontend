import { ArrowCounterClockwise } from "@phosphor-icons/react/dist/csr/ArrowCounterClockwise";
import { useEffect, useId, useRef, useState } from "react";
import type { WhatIfCell } from "../domain/what-if";
import { rupiah, rupiahDigits } from "./what-if-format";

/**
 * The rupiah field for the selected cell. Each keystroke goes into the simulation; a refused
 * amount shows its reason and changes nothing. Disabled until a cell is selected.
 */
export function WhatIfEditPanel({
  cell,
  label,
  value,
  titikAwal,
  typed,
  onEdit,
  onReset,
  onInvalid,
  onDone,
}: {
  cell?: WhatIfCell;
  /** What the selected cell is, for assistive technology. */
  label?: string;
  value?: string;
  titikAwal?: string;
  /** Whether the Evaluator typed in this cell, so it can be reset. */
  typed: boolean;
  /** Returns why the amount was refused. */
  onEdit: (text: string) => string | undefined;
  onReset: () => void;
  /** Whether the field holds a refused amount, which blocks saving the simulation. */
  onInvalid: (invalid: boolean) => void;
  /** Enter: hand focus back to the selected cell. */
  onDone: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const errorId = useId();
  const [draft, setDraft] = useState("");
  const [focused, setFocused] = useState(false);
  const [error, setError] = useState<string>();
  const formatted = value === undefined ? "" : rupiahDigits(value);

  useEffect(() => onInvalid(!!error), [error, onInvalid]);

  // Every selection puts the cursor in the field with the amount selected.
  useEffect(() => {
    setError(undefined);
    if (!cell) return;
    input.current?.focus();
    input.current?.select();
  }, [cell]);

  return (
    <div className={`what-if-edit${cell ? "" : " is-disabled"}`}>
      <div className="what-if-edit-top">
        <span className="what-if-currency" aria-hidden="true">
          Rp
        </span>
        <input
          ref={input}
          className="what-if-amount"
          inputMode="numeric"
          autoComplete="off"
          aria-label={label ? `Nilai baru ${label}` : "Nilai baru"}
          aria-invalid={!!error}
          aria-describedby={error ? errorId : undefined}
          disabled={!cell}
          value={focused || error ? draft : formatted}
          onFocus={(event) => {
            setFocused(true);
            if (!error) setDraft(formatted);
            event.currentTarget.select();
          }}
          onBlur={() => setFocused(false)}
          onKeyDown={(event) => {
            if (event.key === "Enter") onDone();
          }}
          onChange={(event) => {
            setDraft(event.target.value);
            setError(onEdit(event.target.value));
          }}
        />
      </div>
      <div className="what-if-edit-meta">
        <span className="what-if-edit-was">
          <span className="what-if-label">Titik Awal</span>
          {cell && titikAwal !== undefined ? rupiah(titikAwal) : "–"}
        </span>
        <button
          type="button"
          className="what-if-link"
          disabled={!cell || !typed}
          onClick={() => {
            setError(undefined);
            onReset();
            // The button turns disabled; keep focus in the panel once the Titik Awal is shown.
            requestAnimationFrame(() => input.current?.focus());
          }}
        >
          <ArrowCounterClockwise size={16} aria-hidden="true" /> Reset sel
        </button>
      </div>
      {error && (
        <p className="what-if-edit-error" id={errorId} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
