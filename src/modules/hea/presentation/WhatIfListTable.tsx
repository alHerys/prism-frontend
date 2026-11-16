import { ArrowRight } from "@phosphor-icons/react/dist/csr/ArrowRight";
import { shortFungsi } from "../../../shared/kernel/fungsi";
import { useId } from "react";
import { Link } from "react-router";
import { useWorkspaceTimeParts } from "../../../shared/ui/workspace-time";
import { BlockedStatus, Found, GroupTitle, ScenarioMatch, whatIfPath } from "./WhatIfListParts";
import type { WhatIfRow } from "./useWhatIfList";

/** Same column widths in both tables, so ready and blocked rows line up. */
function Columns() {
  return (
    <colgroup>
      <col className="what-if-col-name" />
      <col className="what-if-col-titik-awal" />
      <col className="what-if-col-count" />
      <col className="what-if-col-action" />
    </colgroup>
  );
}

function Name({ row, query, linked }: { row: WhatIfRow; query: string; linked: boolean }) {
  const { procurement } = row;
  const name = (
    <strong>
      <Found text={procurement.name} query={query} />
    </strong>
  );
  return (
    <div className="what-if-name">
      {linked ? <Link to={whatIfPath(procurement.id)}>{name}</Link> : name}
      <small>
        <Found text={procurement.number} query={query} /> · {shortFungsi(procurement.functionName)}
      </small>
    </div>
  );
}

function ReadyRow({ row, query }: { row: WhatIfRow; query: string }) {
  const timeParts = useWorkspaceTimeParts();
  const { procurement, titikAwal, count, matches } = row;
  const when = titikAwal && timeParts(titikAwal.createdAt);
  return (
    <>
      <tr data-ready="true" className={matches.length ? "what-if-group-head" : undefined}>
        <td>
          <Name row={row} query={query} linked />
        </td>
        <td className="what-if-time">{when ? `${when.date}, ${when.time}` : "–"}</td>
        <td className="numeric">{count}</td>
        <td className="what-if-action">
          <Link
            className="btn small what-if-open"
            to={whatIfPath(procurement.id)}
            aria-label={`Buka What-if ${procurement.name}`}
          >
            Buka What-if
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </td>
      </tr>
      {matches.map((listing) => (
        <tr key={listing.scenario.id} className="what-if-scenario-row" data-ready="true">
          <td colSpan={4}>
            <ScenarioMatch listing={listing} procurementId={procurement.id} query={query} />
          </td>
        </tr>
      ))}
    </>
  );
}

function BlockedRow({ row, query }: { row: WhatIfRow; query: string }) {
  return (
    <tr data-ready="false">
      <td>
        <Name row={row} query={query} linked={false} />
      </td>
      <td colSpan={2}>
        <BlockedStatus row={row} />
      </td>
      <td className="what-if-action">
        <Link className="btn small" to={`/pengadaan/${row.procurement.id}`}>
          Buka Pengadaan
          <ArrowRight size={14} aria-hidden="true" />
        </Link>
      </td>
    </tr>
  );
}

function Group({ rows, ready, query }: { rows: WhatIfRow[]; ready: boolean; query: string }) {
  const id = useId();
  return (
    <section className="what-if-list-table-panel" aria-labelledby={id}>
      <div className="what-if-list-table-head">
        <GroupTitle id={id} ready={ready} count={rows.length} />
      </div>
      <div className="table-wrap">
        <table className="table what-if-table" aria-labelledby={id}>
          <Columns />
          <thead>
            <tr>
              <th scope="col">Pengadaan</th>
              {ready ? (
                <>
                  <th scope="col">Titik Awal</th>
                  <th scope="col" className="numeric">
                    Skenario Tersimpan
                  </th>
                </>
              ) : (
                <th scope="col" colSpan={2}>
                  Status
                </th>
              )}
              <th scope="col">
                <span className="sr-only">Aksi</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) =>
              ready ? (
                <ReadyRow key={row.procurement.id} row={row} query={query} />
              ) : (
                <BlockedRow key={row.procurement.id} row={row} query={query} />
              ),
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** Every Pengadaan as a table row, those that can be simulated first. */
export function WhatIfListTable({
  ready,
  blocked,
  query,
}: {
  ready: WhatIfRow[];
  blocked: WhatIfRow[];
  query: string;
}) {
  return (
    <>
      {ready.length > 0 && <Group rows={ready} ready query={query} />}
      {blocked.length > 0 && <Group rows={blocked} ready={false} query={query} />}
    </>
  );
}
