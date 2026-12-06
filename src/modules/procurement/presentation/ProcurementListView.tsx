import { MagnifyingGlass } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import { Plus } from "@phosphor-icons/react/dist/csr/Plus";
import { X } from "@phosphor-icons/react/dist/csr/X";
import { useLayoutEffect, useRef } from "react";
import "../../../shared/styles/focus.css";
import { Button } from "../../../shared/ui/button";
import { HeaderAction } from "../../../shared/ui/header-action";
import { workStageList } from "../application/stage";
import type { ProcurementSort } from "./procurement-overview";
import { NewProcurementDialog } from "./NewProcurementDialog";
import { ProcurementPreview, StageDots } from "./ProcurementPreview";
import type { ProcurementListModel } from "./view-models";
import "./procurement.css";

const sorts: [ProcurementSort, string][] = [
  ["terbaru", "Terbaru"],
  ["nama", "A–Z"],
];

export function ProcurementListView({
  items,
  total,
  search,
  setSearch,
  sort,
  setSort,
  selectedId,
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
            <div className="procurement-list-tools">
              <div className="procurement-sort" role="group" aria-label="Urutkan pengadaan">
                {sorts.map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={sort === key}
                    onClick={() => setSort(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <span className="procurement-list-count" role="status">
                {items.length > 0 && `${items.length} pengadaan`}
              </span>
            </div>
          </div>
          {items.length ? (
            <ul className="procurement-rows">
              {items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className="procurement-row"
                    data-procurement-row={item.id}
                    aria-current={item.id === selectedId ? "true" : undefined}
                    tabIndex={item.id === selectedId ? 0 : -1}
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
                    <StageDots stages={item.stages} />
                    <span className="procurement-row-main">
                      <strong>{item.name}</strong>
                      <small>
                        {item.number} · {item.vendorCount} Vendor
                        <span className="sr-only">
                          {workStageList(item.stages).map(
                            (stage) => ` · ${stage.label}: ${stage.note}`,
                          )}
                        </span>
                      </small>
                    </span>
                    {item.pending > 0 && (
                      <span className="procurement-review-badge" title="Draft">
                        {item.pending}
                        <span className="sr-only"> Draft</span>
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="procurement-list-empty">
              <p role="status">{total ? "Pengadaan tidak ditemukan" : "Belum ada pengadaan"}</p>
              {search && (
                <button type="button" className="procurement-link" onClick={() => setSearch("")}>
                  Hapus pencarian
                </button>
              )}
            </div>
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
