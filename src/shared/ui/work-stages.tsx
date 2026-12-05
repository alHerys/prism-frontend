import { Check } from "@phosphor-icons/react/dist/csr/Check";
import { ExclamationMark } from "@phosphor-icons/react/dist/csr/ExclamationMark";
import { LockSimple } from "@phosphor-icons/react/dist/csr/LockSimple";
import type { ReactNode } from "react";
import "./work-stages.css";

export type WorkStageStatus = "done" | "pending" | "error" | "locked" | "todo";

export interface WorkStageItem {
  key: string;
  label: string;
  status: WorkStageStatus;
  note: string;
  /** Rows under the stage, such as OE and Vendor under Dokumen. */
  rows?: { label: string; status: WorkStageStatus; note: string }[];
}

const markIcon = { size: 13, weight: "bold", "aria-hidden": true } as const;

/**
 * The circle of one Tahap Kerja, coloured by its status: a check when done, an exclamation mark
 * when it needs work or failed, a lock when locked, its number otherwise. `current` marks the stage
 * that is open; `icon` replaces the number for a link such as What-if.
 */
export function WorkStageMark({
  status,
  number,
  current = false,
  icon,
}: {
  status: WorkStageStatus;
  number?: number;
  current?: boolean;
  icon?: ReactNode;
}) {
  const inner =
    status === "done" ? (
      <Check {...markIcon} />
    ) : status === "locked" ? (
      <LockSimple {...markIcon} />
    ) : status === "pending" || status === "error" ? (
      <ExclamationMark {...markIcon} />
    ) : (
      (icon ?? number)
    );
  return (
    <span
      className="work-stage-status"
      data-status={status}
      data-current={current || undefined}
      aria-hidden="true"
    >
      {inner}
    </span>
  );
}

/** Tahap Kerja in a row, each with its circle and short note. */
export function WorkStageSteps({ items }: { items: readonly WorkStageItem[] }) {
  return (
    <ol className="work-stages" aria-label="Tahap Kerja">
      {items.map((item, index) => (
        <li key={item.key} data-status={item.status}>
          <WorkStageMark status={item.status} number={index + 1} />
          <span className="work-stage-text">
            <strong>{item.label}</strong>
            <small>{item.note}</small>
          </span>
          {item.rows && (
            <ul className="work-stage-rows">
              {item.rows.map((row) => (
                <li key={row.label} data-status={row.status}>
                  <span>{row.label}</span>
                  <b>{row.note}</b>
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ol>
  );
}
