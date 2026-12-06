import { ArrowSquareOut } from "@phosphor-icons/react/dist/csr/ArrowSquareOut";
import { ClockCounterClockwise } from "@phosphor-icons/react/dist/csr/ClockCounterClockwise";
import { DownloadSimple } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { FileDoc } from "@phosphor-icons/react/dist/csr/FileDoc";
import { SlidersHorizontal } from "@phosphor-icons/react/dist/csr/SlidersHorizontal";
import { useState } from "react";
import { Link } from "react-router";
import { useEvaluationsCommands } from "../../modules/evaluations/presentation/binding";
import { workStageLabels } from "../../modules/procurement/application/stage";
import type { WorkStageKey, WorkStages } from "../../modules/procurement/application/stage";
import { errorMessage } from "../../shared/kernel/error-message";
import { useToast } from "../../shared/ui/toast-provider";
import { WorkStageMark } from "../../shared/ui/work-stages";
import type { WorkStageTab } from "./view-models";

/** The Tahap Kerja of Detail Pengadaan worked in order, by their `?tab=` value. */
export const detailStages = [
  { tab: "dokumen", key: "documents", group: "Siapkan" },
  { tab: "hea", key: "hea", group: "Evaluasi" },
  { tab: "harga", key: "priceDeviation", group: "Evaluasi" },
] as const satisfies readonly { tab: WorkStageTab; key: WorkStageKey; group: string }[];

export type OrderedStageTab = (typeof detailStages)[number]["tab"];

/** Riwayat Aktivitas, below the line: a Tahap Kerja outside the order. */
export const activityStage = { tab: "riwayat", label: "Riwayat Aktivitas" } as const;

/** The cards of Dokumen that its OE and Vendor rows light up. */
export type DocumentCard = "oe" | "vendors";

const documentRows = [
  { card: "oe", label: "OE" },
  { card: "vendors", label: "Vendor" },
] as const satisfies readonly { card: DocumentCard; label: string }[];

export const isWorkStageTab = (value: string): value is WorkStageTab =>
  value === activityStage.tab || detailStages.some((stage) => stage.tab === value);

/** A stage's place in the order, its label and its status. */
export function stageAt(stages: WorkStages, tab: OrderedStageTab) {
  const index = detailStages.findIndex((stage) => stage.tab === tab);
  const { key } = detailStages[index];
  return { index, label: workStageLabels[key], ...stages[key] };
}

const groups = [...new Set(detailStages.map((stage) => stage.group))];

/** What-if opens the simulation in the same tab, or names what it still needs. */
function WhatIfLink({
  procurementId,
  whatIf,
  onChoose,
}: {
  procurementId: string;
  whatIf: WorkStages["whatIf"];
  onChoose?: () => void;
}) {
  if (!whatIf.open)
    return (
      <span
        className="work-stage-rail-item work-stage-rail-link"
        role="link"
        aria-disabled="true"
        data-status="locked"
      >
        <WorkStageMark status="locked" />
        <span className="work-stage-rail-label">What-if</span>
        <span className="work-stage-rail-note"> {whatIf.note}</span>
      </span>
    );
  return (
    <Link
      className="work-stage-rail-item work-stage-rail-link"
      to={`/what-if/${procurementId}?dari=pengadaan`}
      onClick={() => onChoose?.()}
    >
      <WorkStageMark
        status="todo"
        icon={<SlidersHorizontal size={13} weight="bold" aria-hidden="true" />}
      />
      <span className="work-stage-rail-label">What-if</span>
      <ArrowSquareOut className="work-stage-rail-go" size={16} aria-hidden="true" />
      <span className="work-stage-rail-note"> Bisa disimulasikan</span>
    </Link>
  );
}

/** Berita Acara downloads its Word file at once, or names what it still needs. */
function BeritaAcaraButton({
  procurementId,
  beritaAcara,
}: {
  procurementId: string;
  beritaAcara: WorkStages["beritaAcara"];
}) {
  const commands = useEvaluationsCommands();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const download = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await commands.downloadBeritaAcara(procurementId);
    } catch (failure) {
      toast(errorMessage(failure), true);
    } finally {
      setBusy(false);
    }
  };
  const locked = !beritaAcara.open;
  return (
    <button
      type="button"
      className="work-stage-rail-item work-stage-rail-link work-stage-rail-button"
      disabled={locked}
      aria-disabled={locked || busy || undefined}
      aria-busy={busy || undefined}
      data-status={locked ? "locked" : undefined}
      onClick={() => void download()}
    >
      <WorkStageMark
        status={locked ? "locked" : "todo"}
        icon={<FileDoc size={13} weight="bold" aria-hidden="true" />}
      />
      <span className="work-stage-rail-label">Berita Acara</span>
      {!locked && <DownloadSimple className="work-stage-rail-go" size={16} aria-hidden="true" />}
      <span className="work-stage-rail-note">
        {" "}
        {!beritaAcara.open ? beritaAcara.note : busy ? "Sedang dibuat…" : "Siap diunduh"}
      </span>
    </button>
  );
}

/**
 * The column of Tahap Kerja: every stage opens at any time, a locked one names its condition. Each
 * stage is a link, so moving between them is a step in the browser history.
 */
export function WorkStageRail({
  procurementId,
  stages,
  tab,
  stageSearch,
  onDocumentCard,
  onChoose,
}: {
  procurementId: string;
  stages: WorkStages;
  tab: WorkStageTab;
  stageSearch: (tab: WorkStageTab) => string;
  /** An OE or Vendor row was chosen: Dokumen opens and lights up that card. */
  onDocumentCard: (card: DocumentCard) => void;
  /** A stage, What-if or Riwayat Aktivitas was chosen; an OE or Vendor row calls onDocumentCard. */
  onChoose?: () => void;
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
                      onClick={() => onChoose?.()}
                    >
                      <WorkStageMark
                        status={status}
                        number={index + 1}
                        current={stage.tab === tab}
                      />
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
      <div className="work-stage-rail-group">
        <p className="work-stage-rail-heading">Hasil</p>
        <ul>
          <li>
            <WhatIfLink procurementId={procurementId} whatIf={stages.whatIf} onChoose={onChoose} />
          </li>
          <li>
            <BeritaAcaraButton procurementId={procurementId} beritaAcara={stages.beritaAcara} />
          </li>
        </ul>
      </div>
      <Link
        className="work-stage-rail-item work-stage-rail-tool"
        to={stageSearch(activityStage.tab)}
        aria-current={tab === activityStage.tab ? "step" : undefined}
        onClick={() => onChoose?.()}
      >
        <ClockCounterClockwise className="work-stage-rail-icon" size={16} aria-hidden="true" />
        <span className="work-stage-rail-label">{activityStage.label}</span>
      </Link>
    </nav>
  );
}
