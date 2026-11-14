import type { InputHTMLAttributes } from "react";

/** An amount as the input shows it: dots between thousands and a decimal comma. */
export function formatAmount(value: string) {
  const match = /^(-?\d*)(?:\.(\d*))?$/.exec(value);
  if (!match) return value;
  const whole = match[1].replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return whole + (match[2] === undefined ? "" : `,${match[2]}`);
}

export function CurrencyInput({
  value,
  onValueChange,
  unit = "Rp",
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type"> & {
  value: string;
  onValueChange: (value: string) => void;
  /** Shown before the amount; empty where a column heading already names it. */
  unit?: string;
}) {
  return (
    <div className="currency-input">
      {unit && <span aria-hidden="true">{unit}</span>}
      <input
        {...props}
        type="text"
        inputMode="decimal"
        value={formatAmount(value)}
        onChange={(event) => {
          const input = event.currentTarget;
          const text = input.value;
          const offset = text
            .slice(0, input.selectionStart ?? text.length)
            .replaceAll(".", "").length;
          const raw = text.replaceAll(".", "").replace(",", ".");
          onValueChange(raw);
          requestAnimationFrame(() => {
            if (document.activeElement !== input) return;
            let position = 0;
            let count = 0;
            while (position < input.value.length && count < offset) {
              if (input.value[position] !== ".") count++;
              position++;
            }
            input.setSelectionRange(position, position);
          });
        }}
      />
    </div>
  );
}
