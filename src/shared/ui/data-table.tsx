import { DataTableFilterMenu } from "./data-table-filter-menu";
import { DataTablePagination } from "./data-table-pagination";
import { ArrowDown } from "@phosphor-icons/react/dist/csr/ArrowDown";
import { ArrowUp } from "@phosphor-icons/react/dist/csr/ArrowUp";
import { useId, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { tableRows } from "./table-state";
import type { TableColumn } from "./table-state";
import "./data-table.css";

export function DataTable<T>({
  rows,
  columns,
  children,
  label,
  className = "",
  empty,
  search,
}: {
  rows: readonly T[];
  columns: readonly TableColumn<T>[];
  label: string;
  children: (row: T, originalIndex: number) => ReactNode;
  className?: string;
  empty?: ReactNode;
  search?: { query: string; onQueryChange: (query: string) => void };
}) {
  const [sort, setSort] = useState<number>();
  const [ascending, setAscending] = useState(true);
  const [localQuery, setLocalQuery] = useState("");
  const query = search?.query ?? localQuery;
  const setQuery = search?.onQueryChange ?? setLocalQuery;
  const [filters, setFilters] = useState<Record<number, string>>({});
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [previousQuery, setPreviousQuery] = useState(query);
  if (query !== previousQuery) {
    setPreviousQuery(query);
    setPage(1);
  }
  const [size, setSize] = useState("10");
  const [position, setPosition] = useState({ top: 0, left: 0, width: 280, maxHeight: 400 });
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const shown = tableRows(rows, columns, query, filters, sort, ascending);
  const pages = Math.max(1, Math.ceil(shown.length / Number(size)));
  const current = Math.min(page, pages);
  const visible = shown.slice((current - 1) * Number(size), current * Number(size));
  const filtered = !!query || Object.values(filters).some(Boolean);
  const reset = () => {
    setQuery("");
    setFilters({});
    setSort(undefined);
    setAscending(true);
    setPage(1);
  };
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const rect = trigger.current?.getBoundingClientRect();
      if (!rect) return;
      const width = Math.min(280, innerWidth - 32);
      const below = innerHeight - rect.bottom - 16;
      const top = below < 400 && rect.top > below ? Math.max(16, rect.top - 408) : rect.bottom + 8;
      setPosition({
        top,
        left: Math.max(16, Math.min(rect.right - width, innerWidth - width - 16)),
        width,
        maxHeight: Math.max(64, innerHeight - top - 16),
      });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);
  const menu = (
    <DataTableFilterMenu
      open={open}
      setOpen={setOpen}
      trigger={trigger}
      filtered={filtered}
      label={label}
      position={position}
      id={id}
      sort={sort}
      columns={columns}
      ascending={ascending}
      externalSearch={!!search}
      query={query}
      filters={filters}
      rows={rows}
      shownCount={shown.length}
      reset={reset}
      onSort={(value) => {
        setSort(value);
        setPage(1);
      }}
      onAscending={(value) => {
        setAscending(value);
        setPage(1);
      }}
      onQuery={(value) => {
        setQuery(value);
        setPage(1);
      }}
      onFilter={(index, value) => {
        setFilters((old) => ({ ...old, [index]: value }));
        setPage(1);
      }}
    />
  );
  return (
    <div className="data-table">
      <table className={`table ${className}`} aria-label={label}>
        <thead>
          <tr>
            {columns.map((column, index) => (
              <th
                key={index}
                scope="col"
                className={column.className}
                aria-sort={sort === index ? (ascending ? "ascending" : "descending") : undefined}
              >
                <div className="data-table-heading">
                  {column.value ? (
                    <button
                      type="button"
                      className="table-sort"
                      data-active={sort === index}
                      onClick={() => {
                        setAscending(sort === index ? !ascending : true);
                        setSort(index);
                        setPage(1);
                      }}
                    >
                      {column.label}
                      {sort === index &&
                        (ascending ? (
                          <ArrowUp size={15} aria-hidden="true" />
                        ) : (
                          <ArrowDown size={15} aria-hidden="true" />
                        ))}
                    </button>
                  ) : (
                    <span>{column.label}</span>
                  )}
                  {index === columns.length - 1 && menu}
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {visible.map(({ row, index }) => children(row, index))}
          {!visible.length && (
            <tr>
              <td colSpan={columns.length}>
                {!rows.length && empty ? (
                  empty
                ) : (
                  <div className="data-table-empty">
                    {rows.length ? "Tidak ada baris sesuai filter." : "Belum ada baris."}
                    {filtered && (
                      <button type="button" className="inline-link" onClick={reset}>
                        Reset tabel
                      </button>
                    )}
                  </div>
                )}
              </td>
            </tr>
          )}
        </tbody>
      </table>
      {rows.length > 10 && (
        <DataTablePagination
          label={label}
          size={size}
          current={current}
          pages={pages}
          onSize={(value) => {
            setSize(value);
            setPage(1);
          }}
          onPage={setPage}
        />
      )}
    </div>
  );
}
