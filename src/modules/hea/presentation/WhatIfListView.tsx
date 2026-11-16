import { ArrowsDownUp } from "@phosphor-icons/react/dist/csr/ArrowsDownUp";
import { ListBullets } from "@phosphor-icons/react/dist/csr/ListBullets";
import { MagnifyingGlass } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import { SquaresFour } from "@phosphor-icons/react/dist/csr/SquaresFour";
import * as Dialog from "@radix-ui/react-dialog";
import { useState } from "react";
import { EmptyState } from "../../../shared/ui/empty-state";
import { WhatIfListGallery } from "./WhatIfListGallery";
import { WhatIfListTable } from "./WhatIfListTable";
import type { WhatIfListModel, WhatIfSort, WhatIfView } from "./useWhatIfList";
import "./what-if.css";
import "./what-if-list.css";

const sortChoices: [WhatIfSort, string][] = [
  ["titikAwal", "Titik Awal terbaru"],
  ["name", "Nama Pengadaan A–Z"],
];

function SortMenu({ sort, setSort }: Pick<WhatIfListModel, "sort" | "setSort">) {
  const [open, setOpen] = useState(false);
  const current = sortChoices.find(([key]) => key === sort)?.[1];
  return (
    <Dialog.Root open={open} onOpenChange={setOpen} modal={false}>
      <div className="what-if-sort">
        <Dialog.Trigger asChild>
          <button
            type="button"
            className="btn what-if-sort-trigger"
            aria-label={`Urutkan: ${current}`}
          >
            <ArrowsDownUp size={16} aria-hidden="true" />
            {current}
          </button>
        </Dialog.Trigger>
        <Dialog.Content className="what-if-sort-menu" aria-describedby={undefined}>
          <Dialog.Title className="sr-only">Urutkan</Dialog.Title>
          <div role="group" aria-label="Urutkan">
            {sortChoices.map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={sort === key}
                onClick={() => {
                  setSort(key);
                  setOpen(false);
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </Dialog.Content>
      </div>
    </Dialog.Root>
  );
}

const viewChoices: [WhatIfView, string, typeof SquaresFour][] = [
  ["gallery", "Galeri", SquaresFour],
  ["table", "Tabel", ListBullets],
];

function ViewSwitch({ view, setView }: Pick<WhatIfListModel, "view" | "setView">) {
  return (
    <div className="what-if-list-view-switch" role="group" aria-label="Tampilan">
      {viewChoices.map(([key, label, Icon]) => (
        <button
          key={key}
          type="button"
          className="btn small"
          aria-pressed={view === key}
          onClick={() => setView(key)}
        >
          <Icon size={17} aria-hidden="true" />
          {label}
        </button>
      ))}
    </div>
  );
}

export function WhatIfListView(model: WhatIfListModel) {
  const { total, query, search, setSearch, filtered, matched, ready, blocked, view } = model;
  const Results = view === "table" ? WhatIfListTable : WhatIfListGallery;
  return (
    <div className="page what-if-list-page">
      <section className="what-if-list" aria-label="Daftar What-if" data-view={view}>
        <div className="what-if-list-toolbar">
          <div className="search">
            <MagnifyingGlass aria-hidden="true" />
            <input
              aria-label="Cari Pengadaan atau Skenario Tersimpan"
              data-workspace-search
              placeholder="Cari Pengadaan atau Skenario Tersimpan"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <SortMenu sort={model.sort} setSort={model.setSort} />
          <ViewSwitch view={view} setView={model.setView} />
          <span className="what-if-count">
            {filtered.length} pengadaan
            {query && ` · ${matched} Skenario Tersimpan`}
          </span>
        </div>
        {filtered.length ? (
          <Results ready={ready} blocked={blocked} query={query} />
        ) : (
          <div className="what-if-list-empty">
            {total ? (
              <>
                <strong>Tidak ditemukan</strong>
                <button type="button" className="what-if-link" onClick={() => setSearch("")}>
                  Hapus pencarian
                </button>
              </>
            ) : (
              <EmptyState title="Belum ada pengadaan" />
            )}
          </div>
        )}
      </section>
    </div>
  );
}
