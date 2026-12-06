import { CaretDown } from "@phosphor-icons/react/dist/csr/CaretDown";
import { MagnifyingGlass } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import { Plus } from "@phosphor-icons/react/dist/csr/Plus";
import { X } from "@phosphor-icons/react/dist/csr/X";
import { useLayoutEffect, useRef } from "react";
import "../../../shared/styles/focus.css";
import { Button } from "../../../shared/ui/button";
import { shortFungsi } from "../../../shared/kernel/fungsi";
import { functionAccent } from "../../../shared/ui/function-accent";
import { HeaderAction } from "../../../shared/ui/header-action";
import { PROCUREMENT_SORTS } from "./procurement-overview";
import type { ProcurementListItem, ProcurementSort } from "./procurement-overview";
import { NewProcurementDialog } from "./NewProcurementDialog";
import { ProcurementPreview } from "./ProcurementPreview";
import type { ProcurementListModel } from "./view-models";
import "./procurement.css";

const sortLabels: Record<ProcurementSort, string> = {
  terbaru: "Terbaru",
  nama: "A–Z",
  fungsi: "Per Fungsi",
};

/** The fold button heading the Pengadaan of one Fungsi in Per Fungsi. */
function GroupHead({
  functionName,
  count,
  expanded,
  toggle,
}: {
  functionName: string;
  count: number;
  expanded: boolean;
  toggle: () => void;
}) {
  const { accent, icon: FunctionIcon } = functionAccent(functionName);
  return (
    <button
      type="button"
      className="procurement-group-head"
      data-procurement-group
      aria-expanded={expanded}
      title={functionName}
      onClick={toggle}
    >
      <span className="function-ink procurement-group-name" data-accent={accent}>
        <FunctionIcon size={16} weight="bold" aria-hidden="true" />
        <span>{shortFungsi(functionName)}</span>
      </span>
      <span className="procurement-group-count">
        {count}
        <span className="sr-only"> pengadaan</span>
      </span>
      <CaretDown size={14} aria-hidden="true" className="procurement-group-caret" />
    </button>
  );
}

export function ProcurementListView({
  items,
  groups,
  toggleGroup,
  total,
  search,
  setSearch,
  sort,
  setSort,
  selectedId,
  tabStopId,
  select,
  openProcurement,
  preview,
  open,
  setOpen,
  created,
}: ProcurementListModel) {
  // A newly chosen Pengadaan is previewed from its head and Tahap Kerja.
  const previewRegion = useRef<HTMLElement>(null);
  const previewedId = preview?.procurement.id;
  useLayoutEffect(() => {
    if (previewRegion.current) previewRegion.current.scrollTop = 0;
  }, [previewedId]);
  const row = (item: ProcurementListItem) => (
    <li key={item.id}>
      <button
        type="button"
        className="procurement-row"
        data-procurement-row={item.id}
        aria-current={item.id === selectedId ? "true" : undefined}
        tabIndex={item.id === tabStopId ? 0 : -1}
        onClick={() =>
          window.matchMedia?.("(max-width: 1023px)").matches
            ? openProcurement(item.id)
            : select(item.id)
        }
        onDoubleClick={() => openProcurement(item.id)}
        onKeyDown={(event) => {
          if (event.key !== "Enter") return;
          event.preventDefault();
          openProcurement(item.id);
        }}
      >
        {item.name}
      </button>
    </li>
  );
  return (
    <div className="page procurement-list-page">
      <HeaderAction>
        <Button onClick={() => setOpen(true)}>
          <Plus />
          Tambah pengadaan
        </Button>
      </HeaderAction>
      <div className="procurement-split" data-single={preview ? undefined : ""}>
        <section className="procurement-list" aria-label="Daftar pengadaan">
          <div className="procurement-list-head">
            <div className="search procurement-search" data-procurement-search>
              <MagnifyingGlass aria-hidden="true" />
              <input
                aria-label="Cari pengadaan"
                data-workspace-search
                placeholder="Cari pengadaan, vendor, dokumen"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              {search && (
                <button
                  type="button"
                  className="procurement-search-clear"
                  aria-label="Hapus pencarian"
                  onClick={() => setSearch("")}
                >
                  <X size={14} aria-hidden="true" />
                </button>
              )}
            </div>
            <div className="procurement-sort" role="group" aria-label="Urutkan pengadaan">
              {PROCUREMENT_SORTS.map((key) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={sort === key}
                  onClick={() => setSort(key)}
                >
                  {sortLabels[key]}
                </button>
              ))}
            </div>
          </div>
          {items.length === 0 ? (
            <div className="procurement-list-empty">
              <p role="status">{total ? "Pengadaan tidak ditemukan" : "Belum ada pengadaan"}</p>
              {search && (
                <button type="button" className="procurement-link" onClick={() => setSearch("")}>
                  Hapus pencarian
                </button>
              )}
            </div>
          ) : groups ? (
            <div className="procurement-rows">
              {groups.map((group) => (
                <div key={group.functionName} className="procurement-group">
                  <GroupHead
                    functionName={group.functionName}
                    count={group.items.length}
                    expanded={group.expanded}
                    toggle={() => toggleGroup(group.functionName)}
                  />
                  {group.expanded && (
                    <ul aria-label={group.functionName}>{group.items.map(row)}</ul>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <ul className="procurement-rows">{items.map(row)}</ul>
          )}
        </section>
        {preview && (
          <section
            ref={previewRegion}
            className="procurement-preview"
            aria-label="Pratinjau pengadaan"
          >
            <ProcurementPreview overview={preview} />
          </section>
        )}
      </div>
      <NewProcurementDialog open={open} onOpenChange={setOpen} onCreated={created} />
    </div>
  );
}
