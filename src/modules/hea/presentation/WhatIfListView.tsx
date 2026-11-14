import { CaretRight } from "@phosphor-icons/react/dist/csr/CaretRight";
import { FunnelSimple } from "@phosphor-icons/react/dist/csr/FunnelSimple";
import { MagnifyingGlass } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import * as Dialog from "@radix-ui/react-dialog";
import { Fragment, useState } from "react";
import { Link } from "react-router";
import { DataTablePagination } from "../../../shared/ui/data-table-pagination";
import { EmptyState } from "../../../shared/ui/empty-state";
import { useWorkspaceTimeParts } from "../../../shared/ui/workspace-time";
import type { ScenarioListing } from "../application/what-if";
import { OLD_SCENARIO } from "./WhatIfScenarioTabs";
import type { WhatIfListModel, WhatIfRow, WhatIfSort } from "./useWhatIfList";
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

/** The part of the text the search found, marked. */
function Found({ text, query }: { text: string; query: string }) {
  const at = query ? text.toLocaleLowerCase("id-ID").indexOf(query.toLocaleLowerCase("id-ID")) : -1;
  if (at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <mark className="what-if-mark">{text.slice(at, at + query.length)}</mark>
      {text.slice(at + query.length)}
    </>
  );
}

/** A Skenario Tersimpan found by the search, under its Pengadaan; it opens on its own tab. */
function ScenarioRow({
  listing,
  procurementId,
  query,
}: {
  listing: ScenarioListing;
  procurementId: string;
  query: string;
}) {
  const timeParts = useWorkspaceTimeParts();
  const { scenario, old, leaders } = listing;
  const when = timeParts(scenario.savedAt);
  const to = `/what-if/${procurementId}?skenario=${encodeURIComponent(scenario.id)}`;
  return (
    <tr className="what-if-scenario-row" data-ready="true">
      <td colSpan={3}>
        <div className="what-if-scenario">
          <Link to={to}>
            <strong>
              <Found text={scenario.name} query={query} />
            </strong>
          </Link>
          <small>
            {when.date}, {when.time} · Peringkat 1: {leaders.join(", ")}
          </small>
          {scenario.note && <span className="what-if-scenario-note">{scenario.note}</span>}
          {old && <span className="what-if-status">{OLD_SCENARIO}</span>}
        </div>
      </td>
      <td>
        <Link className="table-open" to={to} aria-label={`Buka ${scenario.name}`}>
          <CaretRight size={20} />
        </Link>
      </td>
    </tr>
  );
}

function Row({ row, query }: { row: WhatIfRow; query: string }) {
  const timeParts = useWorkspaceTimeParts();
  const { procurement, status, titikAwal, count, matches } = row;
  const ready = status === "ready";
  const name = (
    <strong>
      <Found text={procurement.name} query={query} />
    </strong>
  );
  const when = titikAwal && timeParts(titikAwal.createdAt);
  return (
    <tr data-ready={ready} className={matches.length ? "what-if-group-head" : undefined}>
      <td>
        <div className="what-if-name">
          {ready ? <Link to={`/what-if/${procurement.id}`}>{name}</Link> : name}
          <small>
            <Found text={procurement.number} query={query} /> · {procurement.functionName}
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
      <td className="what-if-count-cell">
        {ready ? count : <span className="what-if-muted">–</span>}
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
  const { total, query, search, setSearch, filtered, matched, shown } = model;
  return (
    <div className="page what-if-list-page">
      <section className="panel what-if-list-panel" aria-label="Daftar What-if">
        <div className="table-toolbar">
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
          <span className="what-if-count">
            {filtered.length} pengadaan
            {query && ` · ${matched} Skenario Tersimpan`}
          </span>
        </div>
        <div className="table-wrap">
          <table className="table what-if-table">
            <thead>
              <tr>
                <th scope="col">Pengadaan</th>
                <th scope="col">Titik Awal</th>
                <th scope="col" className="what-if-count-cell">
                  Skenario Tersimpan
                </th>
                <th scope="col">
                  <span className="sr-only">Buka</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => (
                <Fragment key={row.procurement.id}>
                  <Row row={row} query={query} />
                  {row.matches.map((listing) => (
                    <ScenarioRow
                      key={listing.scenario.id}
                      listing={listing}
                      procurementId={row.procurement.id}
                      query={query}
                    />
                  ))}
                </Fragment>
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
