import { FunnelSimple } from "@phosphor-icons/react/dist/csr/FunnelSimple";
import { X } from "@phosphor-icons/react/dist/csr/X";
import * as Dialog from "@radix-ui/react-dialog";
import type { CSSProperties, RefObject } from "react";
import type { TableColumn } from "./table-state";
export function DataTableFilterMenu<T>({
  open,
  setOpen,
  trigger,
  filtered,
  label,
  position,
  id,
  sort,
  columns,
  ascending,
  externalSearch,
  query,
  filters,
  rows,
  shownCount,
  reset,
  onSort,
  onAscending,
  onQuery,
  onFilter,
}: {
  open: boolean;
  setOpen: (open: boolean) => void;
  trigger: RefObject<HTMLButtonElement | null>;
  filtered: boolean;
  label: string;
  position: CSSProperties;
  id: string;
  sort: number | undefined;
  columns: readonly TableColumn<T>[];
  ascending: boolean;
  externalSearch: boolean;
  query: string;
  filters: Record<number, string>;
  rows: readonly T[];
  shownCount: number;
  reset: () => void;
  onSort: (sort: number | undefined) => void;
  onAscending: (ascending: boolean) => void;
  onQuery: (query: string) => void;
  onFilter: (index: number, value: string) => void;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={setOpen} modal={false}>
      <Dialog.Trigger asChild>
        <button
          ref={trigger}
          type="button"
          className="data-table-filter-trigger"
          data-filtered={filtered}
          aria-label={`Filter dan urutkan ${label}`}
        >
          <FunnelSimple size={17} aria-hidden="true" />
          <span>Filter</span>
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Content className="data-table-filter-menu" style={position}>
          <div className="data-table-filter-heading">
            <Dialog.Title>Filter dan urutkan {label}</Dialog.Title>
            <Dialog.Close asChild>
              <button type="button" aria-label={`Tutup filter ${label}`}>
                <X size={17} aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>
          <Dialog.Description className="sr-only">
            Pilihan langsung diterapkan pada tampilan baris tabel.
          </Dialog.Description>
          <fieldset>
            <legend>Urutkan berdasarkan</legend>
            <label>
              <input
                type="radio"
                name={`${id}-sort`}
                checked={sort === undefined}
                onChange={() => {
                  onSort(undefined);
                }}
              />
              Urutan awal
            </label>
            {columns.map(
              (column, index) =>
                column.value && (
                  <label key={index}>
                    <input
                      type="radio"
                      name={`${id}-sort`}
                      checked={sort === index}
                      onChange={() => {
                        onSort(index);
                      }}
                    />
                    {column.label}
                  </label>
                ),
            )}
          </fieldset>
          <fieldset>
            <legend>Arah urutan</legend>
            {[true, false].map((value) => (
              <label key={String(value)}>
                <input
                  type="radio"
                  name={`${id}-direction`}
                  checked={ascending === value}
                  disabled={sort === undefined}
                  onChange={() => {
                    onAscending(value);
                  }}
                />
                {value ? "Menaik" : "Menurun"}
              </label>
            ))}
          </fieldset>
          {!externalSearch && (
            <div className="data-table-query">
              <label htmlFor={`${id}-query`}>Cari di tabel</label>
              <input
                id={`${id}-query`}
                value={query}
                onChange={(event) => {
                  onQuery(event.target.value);
                }}
              />
            </div>
          )}
          {columns.map(
            (column, index) =>
              column.filter && (
                <fieldset key={index}>
                  <legend>{column.label}</legend>
                  <label>
                    <input
                      type="radio"
                      name={`${id}-filter-${index}`}
                      checked={!filters[index]}
                      onChange={() => {
                        onFilter(index, "");
                      }}
                    />
                    Semua
                  </label>
                  {[...new Set(rows.map((row) => column.filter!(row)))]
                    .filter(Boolean)
                    .sort()
                    .map((option) => (
                      <label key={option}>
                        <input
                          type="radio"
                          name={`${id}-filter-${index}`}
                          checked={filters[index] === option}
                          onChange={() => {
                            onFilter(index, option);
                          }}
                        />
                        {option}
                      </label>
                    ))}
                </fieldset>
              ),
          )}
          <p className="data-table-count" role="status">
            {shownCount} dari {rows.length} baris
          </p>
          <button type="button" className="btn small" onClick={reset}>
            Reset tabel
          </button>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
