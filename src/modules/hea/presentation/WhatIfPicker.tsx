import { CaretDown } from "@phosphor-icons/react/dist/csr/CaretDown";
import { MagnifyingGlass } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import * as Dialog from "@radix-ui/react-dialog";
import { useRef, useState } from "react";
import type { KeyboardEvent } from "react";

export interface WhatIfPickerItem {
  value: string;
  label: string;
  /** A short status under the label. */
  note?: string;
  disabled?: boolean;
  /** Shows a dot: this Vendor has been changed in the simulation. */
  marked?: boolean;
}

function Mark({ item }: { item?: WhatIfPickerItem }) {
  return item?.marked ? (
    <span className="what-if-dot">
      <span className="sr-only">Diubah</span>
    </span>
  ) : null;
}

/** A dropdown with a search field, for choosing a Pengadaan or a Vendor. */
export function WhatIfPicker({
  label,
  searchLabel,
  value,
  items,
  disabled = false,
  onChange,
}: {
  label: string;
  searchLabel: string;
  disabled?: boolean;
  value: string;
  items: readonly WhatIfPickerItem[];
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const list = useRef<HTMLUListElement>(null);
  const current = items.find((item) => item.value === value);
  // Leave room for the dot on every row once any row has one, so the names stay aligned.
  const marking = items.some((item) => item.marked);
  const needle = query.trim().toLocaleLowerCase("id-ID");
  const shown = items.filter((item) => item.label.toLocaleLowerCase("id-ID").includes(needle));
  const options = () =>
    Array.from(list.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []);
  const move = (event: KeyboardEvent, step: 1 | -1) => {
    event.preventDefault();
    const all = options();
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    all[at < 0 ? (step > 0 ? 0 : all.length - 1) : (at + step + all.length) % all.length]?.focus();
  };
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setQuery("");
      }}
      modal={false}
    >
      <div className="what-if-picker">
        <Dialog.Trigger asChild>
          <button
            type="button"
            className="what-if-picker-trigger"
            aria-label={label}
            disabled={disabled}
          >
            <span className="what-if-picker-value">
              <Mark item={current} />
              {current?.label}
            </span>
            <CaretDown size={16} aria-hidden="true" />
          </button>
        </Dialog.Trigger>
        <Dialog.Content
          className="what-if-picker-panel"
          aria-describedby={undefined}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") move(event, 1);
            if (event.key === "ArrowUp") move(event, -1);
          }}
        >
          <Dialog.Title className="sr-only">{label}</Dialog.Title>
          <div className="what-if-picker-search">
            <MagnifyingGlass size={16} aria-hidden="true" />
            <input
              aria-label={searchLabel}
              placeholder={searchLabel}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <ul ref={list} role="listbox" aria-label={label}>
            {shown.map((item) => (
              <li key={item.value}>
                <button
                  type="button"
                  role="option"
                  aria-selected={item.value === value}
                  disabled={item.disabled}
                  onClick={() => {
                    setOpen(false);
                    if (item.value !== value) onChange(item.value);
                  }}
                >
                  <span className={marking ? "what-if-picker-item" : undefined}>
                    {marking &&
                      (item.marked ? <Mark item={item} /> : <span className="what-if-dot-space" />)}
                    <span>{item.label}</span>
                  </span>
                  {item.note && <small>{item.note}</small>}
                </button>
              </li>
            ))}
            {!shown.length && <li className="what-if-picker-empty">Tidak ditemukan</li>}
          </ul>
        </Dialog.Content>
      </div>
    </Dialog.Root>
  );
}
