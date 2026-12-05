import { Link } from "react-router";
import { workStageLabels } from "../../modules/procurement/application/stage";
import type { WorkStageKey, WorkStages } from "../../modules/procurement/application/stage";
import { WorkStageMark } from "../../shared/ui/work-stages";
import type { WorkStageTab } from "./view-models";

/** The Tahap Kerja of Detail Pengadaan, in order, by their `?tab=` value. */
export const detailStages = [
  { tab: "dokumen", key: "documents", group: "Siapkan" },
  { tab: "hea", key: "hea", group: "Evaluasi" },
  { tab: "harga", key: "priceDeviation", group: "Evaluasi" },
] as const satisfies readonly { tab: WorkStageTab; key: WorkStageKey; group: string }[];

/** The cards of Dokumen that its OE and Vendor rows bring into view. */
export type DocumentCard = "oe" | "vendors";

const documentRows = [
  { card: "oe", label: "OE" },
  { card: "vendors", label: "Vendor" },
] as const satisfies readonly { card: DocumentCard; label: string }[];

export const isWorkStageTab = (value: string): value is WorkStageTab =>
  detailStages.some((stage) => stage.tab === value);

/** A stage's place in the order, its label and its status. */
export function stageAt(stages: WorkStages, tab: WorkStageTab) {
  const index = detailStages.findIndex((stage) => stage.tab === tab);
  const { key } = detailStages[index];
  return { index, label: workStageLabels[key], ...stages[key] };
}

const groups = [...new Set(detailStages.map((stage) => stage.group))];

/**
 * The column of Tahap Kerja: every stage opens at any time, a locked one names its condition. Each
 * stage is a link, so moving between them is a step in the browser history.
 */
export function WorkStageRail({
  stages,
  tab,
  stageSearch,
  onDocumentCard,
}: {
  stages: WorkStages;
  tab: WorkStageTab;
  stageSearch: (tab: WorkStageTab) => string;
  /** An OE or Vendor row was chosen: Dokumen opens and brings that card into view. */
  onDocumentCard: (card: DocumentCard) => void;
}) {
  return (
    <nav className="work-stage-rail" aria-label="Tahap Kerja">
      {groups.map((group) => (
        <div key={group} className="work-stage-rail-group">
          <p className="work-stage-rail-heading">{group}</p>
          <ol>
            {detailStages
              .filter((stage) => stage.group === group)
              .map((stage) => {
                const { index, label, status, note } = stageAt(stages, stage.tab);
                return (
                  <li key={stage.tab}>
                    <Link
                      className="work-stage-rail-item"
                      to={stageSearch(stage.tab)}
                      aria-current={stage.tab === tab ? "step" : undefined}
                      data-status={status}
                    >
                      <WorkStageMark status={status} number={index + 1} />
                      <span className="work-stage-rail-label">{label}</span>
                      <span className="work-stage-rail-note"> {note}</span>
                    </Link>
                    {stage.tab === "dokumen" && (
                      <ol className="work-stage-rail-rows" aria-label={label}>
                        {documentRows.map((row) => {
                          const { status: rowStatus, note: rowNote } = stages.documents[row.card];
                          return (
                            <li key={row.card}>
                              <Link
                                className="work-stage-rail-row"
                                to={stageSearch("dokumen")}
                                onClick={() => onDocumentCard(row.card)}
                                data-status={rowStatus}
                              >
                                <span className="work-stage-rail-status-dot" aria-hidden="true" />
                                <span>{row.label}</span>
                                <span className="work-stage-rail-note"> {rowNote}</span>
                              </Link>
                            </li>
                          );
                        })}
                      </ol>
                    )}
                  </li>
                );
              })}
          </ol>
        </div>
      ))}
    </nav>
  );
}
