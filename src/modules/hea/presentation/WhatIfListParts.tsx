import { BookmarkSimple } from "@phosphor-icons/react/dist/csr/BookmarkSimple";
import { LockSimple } from "@phosphor-icons/react/dist/csr/LockSimple";
import { PlayCircle } from "@phosphor-icons/react/dist/csr/PlayCircle";
import { Link } from "react-router";
import { useWorkspaceTimeParts } from "../../../shared/ui/workspace-time";
import type { ScenarioListing } from "../application/what-if";
import { OLD_SCENARIO } from "../application/what-if-format";
import type { WhatIfRow } from "./useWhatIfList";

/** The part of the text the search found, marked. */
export function Found({ text, query }: { text: string; query: string }) {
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

export const whatIfPath = (procurementId: string) => `/what-if/${procurementId}`;

/** Why a Pengadaan cannot be simulated yet. */
export const blockedReason = (row: WhatIfRow) =>
  row.status === "partial" ? "Peringkat Parsial" : "Belum ada Hasil Evaluasi HEA";

export function BlockedStatus({ row }: { row: WhatIfRow }) {
  return (
    <span className="what-if-status what-if-blocked-status">
      <LockSimple size={14} weight="bold" aria-hidden="true" />
      {blockedReason(row)}
    </span>
  );
}

/** Title of the ready or blocked group, with its count. */
export function GroupTitle({ id, ready, count }: { id: string; ready: boolean; count: number }) {
  const Icon = ready ? PlayCircle : LockSimple;
  return (
    <h2 id={id} className="what-if-list-group-title" data-ready={ready}>
      <Icon size={20} weight="fill" aria-hidden="true" />
      {ready ? "Bisa disimulasikan" : "Belum bisa disimulasikan"}
      <span className="what-if-list-group-badge">{count}</span>
    </h2>
  );
}

/** A Skenario Tersimpan found by the search, under its Pengadaan; it opens on its own tab. */
export function ScenarioMatch({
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
  return (
    <div className="what-if-scenario">
      <Link
        to={`${whatIfPath(procurementId)}?skenario=${encodeURIComponent(scenario.id)}`}
        aria-label={`Buka ${scenario.name}`}
      >
        <BookmarkSimple size={14} weight="fill" aria-hidden="true" />
        <strong>
          <Found text={scenario.name} query={query} />
        </strong>
      </Link>
      <small>
        {scenario.actor && <>{scenario.actor.name} · </>}
        {when.date}, {when.time} · Peringkat 1: {leaders.join(", ")}
      </small>
      {scenario.note && (
        <span className="what-if-scenario-note">
          <Found text={scenario.note} query={query} />
        </span>
      )}
      {old && <span className="what-if-status">{OLD_SCENARIO}</span>}
    </div>
  );
}
