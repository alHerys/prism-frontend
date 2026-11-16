import { ArrowRight } from "@phosphor-icons/react/dist/csr/ArrowRight";
import { BookmarkSimple } from "@phosphor-icons/react/dist/csr/BookmarkSimple";
import { Flag } from "@phosphor-icons/react/dist/csr/Flag";
import { useId } from "react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { FunctionChip, functionAccent } from "../../../shared/ui/function-accent";
import { useWorkspaceTimeParts } from "../../../shared/ui/workspace-time";
import { BlockedStatus, Found, GroupTitle, ScenarioMatch, whatIfPath } from "./WhatIfListParts";
import type { WhatIfRow } from "./useWhatIfList";

/** The card frame, coloured by the fungsi of its Pengadaan. */
function Card({
  row,
  titleId,
  children,
}: {
  row: WhatIfRow;
  titleId: string;
  children: ReactNode;
}) {
  return (
    <article
      className="what-if-list-card"
      data-ready={row.status === "ready"}
      data-accent={functionAccent(row.procurement.functionName).accent}
      aria-labelledby={titleId}
    >
      {children}
    </article>
  );
}

/** Fungsi band, name and number: the same top for ready and blocked cards. */
function CardTop({ row, query, titleId }: { row: WhatIfRow; query: string; titleId: string }) {
  const { procurement } = row;
  const { icon: FunctionIcon } = functionAccent(procurement.functionName);
  return (
    <>
      <div className="what-if-list-card-band function-tint">
        <FunctionChip name={procurement.functionName} />
        <FunctionIcon
          className="what-if-list-card-mark"
          size={56}
          weight="duotone"
          aria-hidden="true"
        />
      </div>
      <div className="what-if-list-card-head">
        <h3 id={titleId} className="what-if-list-card-title">
          <Found text={procurement.name} query={query} />
        </h3>
        <span className="what-if-list-card-number">
          <Found text={procurement.number} query={query} />
        </span>
      </div>
    </>
  );
}

function ReadyCard({ row, query }: { row: WhatIfRow; query: string }) {
  const titleId = useId();
  const timeParts = useWorkspaceTimeParts();
  const { procurement, titikAwal, count, matches } = row;
  const when = titikAwal && timeParts(titikAwal.createdAt);
  return (
    <Card row={row} titleId={titleId}>
      <CardTop row={row} query={query} titleId={titleId} />
      <dl className="what-if-list-card-facts">
        <div>
          <dt>
            <Flag size={14} aria-hidden="true" />
            Titik Awal
          </dt>
          <dd>
            <b>{when ? when.date : "–"}</b>
            {when && <small>{when.time}</small>}
          </dd>
        </div>
        <div>
          <dt>
            <BookmarkSimple size={14} aria-hidden="true" />
            Skenario Tersimpan
          </dt>
          <dd className="what-if-list-card-count function-ink">{count}</dd>
        </div>
      </dl>
      <div className="what-if-list-card-foot">
        <Link
          className="what-if-list-card-open"
          to={whatIfPath(procurement.id)}
          aria-label={`Buka What-if ${procurement.name}`}
        >
          Buka What-if
          <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </div>
      {matches.length > 0 && (
        <ul className="what-if-list-card-matches" aria-label="Skenario Tersimpan yang ditemukan">
          {matches.map((listing) => (
            <li key={listing.scenario.id}>
              <ScenarioMatch listing={listing} procurementId={procurement.id} query={query} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function BlockedCard({ row, query }: { row: WhatIfRow; query: string }) {
  const titleId = useId();
  return (
    <Card row={row} titleId={titleId}>
      <CardTop row={row} query={query} titleId={titleId} />
      <div className="what-if-list-card-reason">
        <BlockedStatus row={row} />
      </div>
      <div className="what-if-list-card-foot">
        <Link className="what-if-link" to={`/pengadaan/${row.procurement.id}`}>
          Buka Pengadaan
          <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </div>
    </Card>
  );
}

function Group({ rows, ready, query }: { rows: WhatIfRow[]; ready: boolean; query: string }) {
  const id = useId();
  const RowCard = ready ? ReadyCard : BlockedCard;
  return (
    <section className="what-if-list-group" aria-labelledby={id}>
      <GroupTitle id={id} ready={ready} count={rows.length} />
      <div className="what-if-list-grid">
        {rows.map((row) => (
          <RowCard key={row.procurement.id} row={row} query={query} />
        ))}
      </div>
    </section>
  );
}

/** Every Pengadaan as a card, those that can be simulated first. */
export function WhatIfListGallery({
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
