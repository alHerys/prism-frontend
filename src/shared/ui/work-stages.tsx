import { Check } from "@phosphor-icons/react/dist/csr/Check";
import { ExclamationMark } from "@phosphor-icons/react/dist/csr/ExclamationMark";
import { LockSimple } from "@phosphor-icons/react/dist/csr/LockSimple";
import type { ReactNode } from "react";
import "./work-stages.css";

export type WorkStageStatus = "done" | "pending" | "error" | "locked" | "todo";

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
