import { ArrowCounterClockwise } from "@phosphor-icons/react/dist/csr/ArrowCounterClockwise";
import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import type { WhatIfCell } from "../domain/what-if";
import { percentChange, rupiah, rupiahDigits, sliderPercent } from "../application/what-if-format";

/**
 * The rupiah field, the percent slider and the percent field for the selected cell. Each keystroke
 * or slider step goes into the simulation; a refused entry shows its reason and changes nothing.
 * Percent is always against the cell's Titik Awal value. Disabled until a cell is selected.
 */
export function WhatIfEditPanel({
  cell,
  label,
  value,
  titikAwal,
  typed,
  onEdit,
  onPercent,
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
  /** A percent change of the Titik Awal value; returns why it was refused. */
  onPercent: (text: string) => string | undefined;
  onReset: () => void;
  /** Whether a field holds a refused amount or percent, which blocks saving the simulation. */
  onInvalid: (invalid: boolean) => void;
  /** Enter: hand focus back to the selected cell. */
  onDone: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const errorId = useId();
  const [draft, setDraft] = useState("");
  const [focused, setFocused] = useState(false);
  const [error, setError] = useState<string>();
  const [percentDraft, setPercentDraft] = useState("");
  const [percentFocused, setPercentFocused] = useState(false);
  const [percentError, setPercentError] = useState<string>();
  const formatted = value === undefined ? "" : rupiahDigits(value);
  // No percent without a selected cell, or of a zero Titik Awal value.
  const known = !!cell && value !== undefined && titikAwal !== undefined;
  const change = known ? percentChange(titikAwal, value) : undefined;
  const position = known ? sliderPercent(titikAwal, value) : 0;
  const tone = change?.startsWith("+") ? " is-up" : change?.startsWith("\u2212") ? " is-down" : "";

  // A refused amount or percent blocks saving the simulation.
  useEffect(() => onInvalid(!!error || !!percentError), [error, percentError, onInvalid]);

  // Every selection puts the cursor in the rupiah field with the amount selected.
  useEffect(() => {
    setError(undefined);
    setPercentError(undefined);
    if (!cell) return;
    input.current?.focus();
    input.current?.select();
  }, [cell]);

  function percent(text: string) {
    const refused = onPercent(text);
    // A percent the simulation took replaces a refused rupiah amount.
    if (!refused) setError(undefined);
    return refused;
  }

  // Enter hands focus back to the cell; without preventDefault it would also press that cell.
  function finish(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    onDone();
  }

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
          aria-describedby={error && !percentError ? errorId : undefined}
          disabled={!cell}
          value={focused || error ? draft : formatted}
          onFocus={(event) => {
            setFocused(true);
            if (!error) setDraft(formatted);
            event.currentTarget.select();
          }}
          onBlur={() => setFocused(false)}
          onKeyDown={finish}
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
      {/* The percent field's reason first: it only lasts while that field is being typed in. */}
      {(percentError ?? error) && (
        <p className="what-if-edit-error" id={errorId} role="alert">
          {percentError ?? error}
        </p>
      )}
      <div className="what-if-slider-row">
        <span className="what-if-label" aria-hidden="true">
          −50%
        </span>
        <div className="what-if-slider">
          <input
            type="range"
            min={-50}
            max={50}
            step={0.5}
            value={position}
            aria-label="Persen perubahan"
            aria-valuetext={`${change ?? "0"}%`}
            disabled={change === undefined}
            onChange={(event) => percent(event.target.value)}
          />
          <span className="what-if-slider-zero" aria-hidden="true">
            0%
          </span>
        </div>
        <span className="what-if-label" aria-hidden="true">
          +50%
        </span>
        <label className={`what-if-percent${tone}`}>
          <input
            className="what-if-percent-field"
            inputMode="decimal"
            autoComplete="off"
            aria-label="Persen perubahan dari Titik Awal"
            aria-invalid={!!percentError}
            aria-describedby={percentError ? errorId : undefined}
            disabled={change === undefined}
            value={percentFocused ? percentDraft : (change ?? "–")}
            onFocus={(event) => {
              setPercentFocused(true);
              setPercentDraft(change ?? "");
              event.currentTarget.select();
            }}
            // Leaving the field drops a refused percent and shows the change again.
            onBlur={() => {
              setPercentFocused(false);
              setPercentError(undefined);
            }}
            onKeyDown={finish}
            onChange={(event) => {
              const text = event.target.value;
              setPercentDraft(text);
              // An empty field or a lone sign is still being typed: nothing to take or refuse yet.
              setPercentError(/^[+\-\u2212]?%?$/.test(text.trim()) ? undefined : percent(text));
            }}
          />
          %
        </label>
      </div>
    </div>
  );
}
