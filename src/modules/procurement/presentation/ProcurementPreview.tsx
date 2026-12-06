import { ArrowRight } from "@phosphor-icons/react/dist/csr/ArrowRight";
import { Check } from "@phosphor-icons/react/dist/csr/Check";
import { Circle } from "@phosphor-icons/react/dist/csr/Circle";
import { FileXls } from "@phosphor-icons/react/dist/csr/FileXls";
import { WarningCircle } from "@phosphor-icons/react/dist/csr/WarningCircle";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { roundedMoney } from "../../../shared/formatting/display";
import { ActivityIcon } from "../../../shared/ui/activity-icon";
import { functionAccent } from "../../../shared/ui/function-accent";
import { Status } from "../../../shared/ui/status";
import { useWorkspaceTimeParts } from "../../../shared/ui/workspace-time";
import type { DocumentRecord } from "../../documents/domain/models";
import type { Snapshot } from "../../evaluations/domain/models";
import { WorkStageMark } from "../../../shared/ui/work-stages";
import { nextWorkStage, workStageList } from "../application/stage";
import type { WorkStageKey, WorkStages } from "../application/stage";
import { rankText } from "./procurement-overview";
import type { ProcurementOverview } from "./procurement-overview";

/** One small dot per Tahap Kerja, for a list row. */
export function StageDots({ stages }: { stages: WorkStages }) {
  return (
    <span className="procurement-stage-dots" aria-hidden="true">
      {workStageList(stages).map((stage) => (
        <span key={stage.key} className="procurement-stage-status-dot" data-status={stage.status} />
      ))}
    </span>
  );
}

/** The tab of Detail Pengadaan each Tahap Kerja opens. */
const stageTab: Record<WorkStageKey, "dokumen" | "hea" | "harga"> = {
  documents: "dokumen",
  hea: "hea",
  priceDeviation: "harga",
};

/**
 * Dokumen, HEA and Harga Timpang side by side, each a link to its stage in Detail Pengadaan. The
 * next stage is lit and carries the page's one primary button.
 */
function StageStrip({ procurementId, stages }: { procurementId: string; stages: WorkStages }) {
  const next = nextWorkStage(stages);
  return (
    <ol className="procurement-stage-strip" aria-label="Tahap Kerja">
      {workStageList(stages).map((stage, index) => {
        const href = `/pengadaan/${procurementId}?tab=${stageTab[stage.key]}`;
        return (
          <li
            key={stage.key}
            data-status={stage.status}
            data-next={stage.key === next || undefined}
          >
            <Link className="procurement-stage-link" to={href}>
              <WorkStageMark status={stage.status} number={index + 1} />
              <span>
                <strong>{stage.label}</strong>
                <small>{stage.note}</small>
              </span>
            </Link>
            {stage.key === next && (
              <Link className="btn primary" to={href}>
                Lanjutkan
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function When({ value, withTime = true }: { value: string; withTime?: boolean }) {
  const parts = useWorkspaceTimeParts()(value);
  return (
    <time dateTime={value}>
      {parts.date}
      {withTime && `, ${parts.time}`}
    </time>
  );
}

function Section({
  title,
  aside,
  className,
  children,
}: {
  title: string;
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={`procurement-preview-section ${className ?? ""}`}>
      <div className="procurement-preview-section-head">
        <h3>{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="procurement-preview-empty">{children}</p>;
}

function DocumentStatus({ label, document }: { label: string; document?: DocumentRecord }) {
  const state = !document ? "none" : document.status === "CONFIRMED" ? "ok" : "review";
  const word = state === "none" ? "belum ada" : state === "ok" ? "terkonfirmasi" : "Draft";
  return (
    <span className="procurement-doc-status" data-state={state} title={`${label}: ${word}`}>
      {state === "ok" ? (
        <Check size={12} weight="bold" aria-hidden="true" />
      ) : state === "review" ? (
        <WarningCircle size={13} weight="bold" aria-hidden="true" />
      ) : (
        <Circle size={11} aria-hidden="true" />
      )}
      {label}
      <span className="sr-only">: {word}</span>
    </span>
  );
}

/** Peringkat Vendor of one Hasil Evaluasi HEA, each HEA drawn as a bar from zero. */
function HeaBars({ snapshot }: { snapshot: Snapshot }) {
  const ranks = snapshot.rows.map((row) => row.rank);
  const rows = snapshot.rows
    .filter((row) => row.hea)
    .sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity));
  const max = Math.max(...rows.map((row) => Number(row.hea)), 1);
  return (
    <ol className="procurement-hea-bars" aria-label="Peringkat Vendor">
      {rows.map((row, index) => (
        <li key={row.vendorId ?? index} data-first={row.rank === 1}>
          <span className="procurement-rank-badge">{rankText(row.rank, ranks) ?? "–"}</span>
          <span className="procurement-bar-name" title={row.vendorName}>
            {row.vendorName}
          </span>
          <span className="procurement-bar-track" aria-hidden="true">
            <span style={{ width: `${Math.max(4, (Number(row.hea) / max) * 100)}%` }} />
          </span>
          <span className="procurement-bar-value">{roundedMoney(row.hea)}</span>
        </li>
      ))}
    </ol>
  );
}

export function ProcurementPreview({ overview }: { overview: ProcurementOverview }) {
  const { procurement, vendors, oe, hea, deviations, events, stages } = overview;
  const { accent, icon: FunctionIcon } = functionAccent(procurement.functionName);
  return (
    <article className="procurement-preview-body" aria-labelledby="procurement-preview-title">
      <header className="procurement-preview-head">
        <div className="procurement-preview-title">
          <h2 id="procurement-preview-title">{procurement.name}</h2>
          <p className="procurement-preview-meta">
            <span>{procurement.number}</span>
            <span className="function-ink procurement-function" data-accent={accent}>
              <FunctionIcon size={15} weight="bold" aria-hidden="true" />
              {procurement.functionName}
            </span>
            <span>{procurement.category}</span>
            <When value={procurement.createdAt} withTime={false} />
          </p>
        </div>
        <Link className="btn" to={`/pengadaan/${procurement.id}`}>
          Buka Pengadaan
          <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </header>

      <StageStrip procurementId={procurement.id} stages={stages} />

      <Section
        title="Vendor"
        aside={<span className="procurement-preview-count">{vendors.length}</span>}
      >
        {vendors.length ? (
          <table className="procurement-vendor-table">
            <thead>
              <tr>
                <th scope="col">Vendor</th>
                <th scope="col">Dokumen</th>
                {hea && (
                  <th scope="col" className="procurement-number">
                    Peringkat
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {vendors.map(({ vendor, a5, offer, rank }) => (
                <tr key={vendor.id}>
                  <td>{vendor.name}</td>
                  <td className="procurement-doc-cell">
                    <span className="procurement-doc-list">
                      <DocumentStatus label="Form A5" document={a5} />
                      <DocumentStatus label="Rincian Penawaran" document={offer} />
                    </span>
                  </td>
                  {hea && <td className="procurement-number">{rank ?? "–"}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Empty>Belum ada Vendor</Empty>
        )}
      </Section>

      {hea && (
        <Section
          title="Hasil Evaluasi HEA"
          aside={
            <small className="procurement-preview-count">
              <When value={hea.createdAt} />
            </small>
          }
        >
          <HeaBars snapshot={hea} />
        </Section>
      )}

      <div className="procurement-preview-columns">
        <div className="procurement-preview-stack">
          <Section title="OE">
            {oe ? (
              <div className="procurement-oe-file">
                <FileXls size={20} aria-hidden="true" />
                <div>
                  <strong title={oe.name}>{oe.name}</strong>
                  <small>
                    <When value={oe.uploadedAt} />
                  </small>
                </div>
                <Status value={oe.status} />
              </div>
            ) : (
              <Empty>Belum ada OE</Empty>
            )}
          </Section>
          {!hea && (
            <Section title="Hasil Evaluasi HEA">
              <Empty>Belum ada</Empty>
            </Section>
          )}
          {deviations.length > 0 && (
            <Section
              title="Harga Timpang"
              aside={<span className="procurement-preview-count">{deviations.length}</span>}
            >
              <ul className="procurement-deviation-list">
                {deviations.map((d) => (
                  <li key={d.id}>
                    <span>{d.vendorName ?? "Vendor"}</span>
                    <small>
                      <When value={d.createdAt} />
                    </small>
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </div>
        <Section title="Aktivitas terakhir">
          {events.length ? (
            <ol className="procurement-activity">
              {events.slice(0, 5).map((event) => (
                <li key={event.id}>
                  <span className="procurement-activity-icon">
                    <ActivityIcon event={event} size={16} />
                  </span>
                  <div>
                    <span>{event.summary}</span>
                    <small>
                      {event.actor && <>{event.actor.name} · </>}
                      <When value={event.createdAt} />
                    </small>
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <Empty>Belum ada aktivitas</Empty>
          )}
        </Section>
      </div>
    </article>
  );
}
