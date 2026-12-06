import { ArrowCounterClockwise } from "@phosphor-icons/react/dist/csr/ArrowCounterClockwise";
import { useEffect, useId, useRef, useState } from "react";
import { Hint } from "../../../shared/ui/hint";
import type { TkdnOption } from "../application/what-if";
import type { CostSection, TkdnAdjust } from "../domain/what-if";
import { percent } from "../application/what-if-format";

const adjustNames: Record<TkdnAdjust, string> = {
  total: "Biaya Total tetap",
  foreign: "Biaya Luar Negeri",
  domestic: "Biaya Dalam Negeri",
};

/**
 * The TKDN field of one section, in place of a cell's rupiah field, and "Yang menyesuaikan". Each
 * keystroke goes into the simulation as the final TKDN; a refused one shows its reason and changes
 * nothing. An option that cannot reach the TKDN is disabled, its reason in a tooltip.
 */
export function WhatIfTkdnPanel({
  section,
  current,
  titikAwal,
  typed,
  adjust,
  options,
  onEdit,
  onChoose,
  onReset,
  onInvalid,
  onDone,
  onClose,
}: {
  section: CostSection;
  /** TKDN simulasi of the section now and at the Titik Awal, as ratios. */
  current: string;
  titikAwal: string;
  /** Whether the Evaluator typed this TKDN, so it can be reset. */
  typed: boolean;
  /** "Yang menyesuaikan" now. */
  adjust: TkdnAdjust;
  /** The options for TKDN `text`, or for the one typed before. */
  options: (text?: string) => TkdnOption[];
  /** Returns why the TKDN was refused. */
  onEdit: (text: string) => string | undefined;
  /** Picks what adjusts, for TKDN `text` or the one typed before; returns why it was refused. */
  onChoose: (adjust: TkdnAdjust, text?: string) => string | undefined;
  onReset: () => void;
  /** Whether the field holds a refused TKDN, which blocks saving the simulation. */
  onInvalid: (invalid: boolean) => void;
  /** Enter in the field and Esc: hand focus back to the TKDN card. */
  onDone: () => void;
  /** Esc: close the entry. */
  onClose: () => void;
}) {
  const word = section === "goods" ? "Barang" : "Jasa";
  const input = useRef<HTMLInputElement>(null);
  const errorId = useId();
  const labelId = useId();
  const [draft, setDraft] = useState("");
  const [focused, setFocused] = useState(false);
  const [error, setError] = useState<string>();
  const formatted = percent(current).replace("%", "");
  // A refused TKDN stays in the field: the options are for it, not for the TKDN in the table.
  const pending = error ? draft : undefined;

  useEffect(() => onInvalid(!!error), [error, onInvalid]);

  // Opening the entry puts the cursor in the field with the TKDN selected.
  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);

  return (
    // Esc closes the entry from anywhere in it: the field, an option or Reset TKDN.
    <div
      className="what-if-edit what-if-tkdn-entry"
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        onDone();
        onClose();
      }}
    >
      <div className="what-if-tkdn-entry-top">
        <div className="what-if-tkdn-input">
          <span className="what-if-currency" aria-hidden="true">
            TKDN {word}
          </span>
          <input
            ref={input}
            className="what-if-amount"
            inputMode="decimal"
            autoComplete="off"
            aria-label={`TKDN ${word} baru`}
            aria-invalid={!!error}
            aria-describedby={error ? errorId : undefined}
            value={focused || error ? draft : formatted}
            onFocus={(event) => {
              setFocused(true);
              if (!error) setDraft(formatted);
              event.currentTarget.select();
            }}
            onBlur={() => setFocused(false)}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              onDone();
            }}
            onChange={(event) => {
              setDraft(event.target.value);
              setError(onEdit(event.target.value));
            }}
          />
          <span className="what-if-tkdn-suffix" aria-hidden="true">
            %
          </span>
        </div>
        <div className="what-if-edit-meta">
          <span className="what-if-edit-was">
            <span className="what-if-label">Titik Awal</span>
            {percent(titikAwal)}
          </span>
          <button
            type="button"
            className="what-if-link"
            disabled={!typed}
            onClick={() => {
              setError(undefined);
              onReset();
              // The button turns disabled; keep focus in the field once the Titik Awal is shown.
              requestAnimationFrame(() => input.current?.focus());
            }}
          >
            <ArrowCounterClockwise size={16} aria-hidden="true" /> Reset TKDN
          </button>
        </div>
      </div>
      {error && (
        <p className="what-if-edit-error" id={errorId} role="alert">
          {error}
        </p>
      )}
      <div className="what-if-tkdn-adjust">
        <span className="what-if-label" id={labelId}>
          Yang menyesuaikan
        </span>
        <div className="what-if-segments" role="radiogroup" aria-labelledby={labelId}>
          {options(pending).map((option) => {
            const segment = (
              <button
                key={option.adjust}
                type="button"
                role="radio"
                aria-checked={option.adjust === adjust}
                aria-disabled={!!option.reason}
                onClick={() => {
                  if (!option.reason) setError(onChoose(option.adjust, pending));
                }}
              >
                {adjustNames[option.adjust]}
              </button>
            );
            return option.reason ? (
              <Hint key={option.adjust} label={option.reason}>
                {segment}
              </Hint>
            ) : (
              segment
            );
          })}
        </div>
      </div>
    </div>
  );
}
