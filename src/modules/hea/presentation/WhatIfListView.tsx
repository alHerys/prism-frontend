import { CaretRight } from "@phosphor-icons/react/dist/csr/CaretRight";
import { FunnelSimple } from "@phosphor-icons/react/dist/csr/FunnelSimple";
import { MagnifyingGlass } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import * as Dialog from "@radix-ui/react-dialog";
import { useState } from "react";
import { Link } from "react-router";
import { DataTablePagination } from "../../../shared/ui/data-table-pagination";
import { EmptyState } from "../../../shared/ui/empty-state";
import { useWorkspaceTimeParts } from "../../../shared/ui/workspace-time";
import type { WhatIfEntry } from "../application/what-if";
import type { WhatIfListModel, WhatIfSort } from "./useWhatIfList";
import "../../../shared/styles/focus.css";
import "./what-if.css";
import "./what-if-list.css";

const sortChoices: [WhatIfSort, string][] = [
  ["titikAwal", "Titik Awal terbaru"],
  ["name", "Nama Pengadaan A–Z"],
];

function SortMenu({ sort, setSort }: Pick<WhatIfListModel, "sort" | "setSort">) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen} modal={false}>
      <div className="what-if-sort">
        <Dialog.Trigger asChild>
          <button type="button" className="btn what-if-sort-trigger">
            <FunnelSimple size={17} aria-hidden="true" />
            Urutkan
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

function Row({ entry }: { entry: WhatIfEntry }) {
  const timeParts = useWorkspaceTimeParts();
  const { procurement, status, titikAwal } = entry;
  const ready = status === "ready";
  const name = <strong>{procurement.name}</strong>;
  const when = titikAwal && timeParts(titikAwal.createdAt);
  return (
    <tr data-ready={ready}>
      <td>
        <div className="what-if-name">
          {ready ? <Link to={`/what-if/${procurement.id}`}>{name}</Link> : name}
          <small>
            {procurement.number} · {procurement.functionName}
          </small>
        </div>
      </td>
      <td>
        {when ? (
          `${when.date}, ${when.time}`
        ) : status === "none" ? (
          <span className="what-if-status">Belum ada Hasil Evaluasi HEA</span>
        ) : (
          <span className="what-if-muted">–</span>
        )}
      </td>
      <td>
        {ready ? (
          <Link
            className="table-open"
            to={`/what-if/${procurement.id}`}
            aria-label={`Buka What-if ${procurement.name}`}
          >
            <CaretRight size={20} />
          </Link>
        ) : (
          <Link className="what-if-link" to={`/pengadaan/${procurement.id}`}>
            Buka Pengadaan
          </Link>
        )}
      </td>
    </tr>
  );
}

export function WhatIfListView(model: WhatIfListModel) {
  const { total, search, setSearch, filtered, shown } = model;
  return (
    <div className="page what-if-list-page">
      <section className="panel what-if-list-panel" aria-label="Daftar What-if">
        <div className="table-toolbar">
          <div className="search">
            <MagnifyingGlass aria-hidden="true" />
            <input
              aria-label="Cari Pengadaan"
              data-workspace-search
              placeholder="Cari nama atau nomor Pengadaan"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <SortMenu sort={model.sort} setSort={model.setSort} />
          <span className="what-if-count">{filtered.length} pengadaan</span>
        </div>
        <div className="table-wrap">
          <table className="table what-if-table">
            <thead>
              <tr>
                <th scope="col">Pengadaan</th>
                <th scope="col">Titik Awal</th>
                <th scope="col">
                  <span className="sr-only">Buka</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((entry) => (
                <Row key={entry.procurement.id} entry={entry} />
              ))}
            </tbody>
          </table>
          {!shown.length &&
            (total ? (
              <div className="what-if-empty">
                <strong>Tidak ditemukan</strong>
                <button type="button" className="what-if-link" onClick={() => setSearch("")}>
                  Hapus pencarian
                </button>
              </div>
            ) : (
              <EmptyState title="Belum ada pengadaan" />
            ))}
        </div>
        <DataTablePagination
          label="pengadaan"
          size={model.size}
          current={model.current}
          pages={model.pages}
          onSize={model.setSize}
          onPage={model.setPage}
        />
      </section>
    </div>
  );
}
