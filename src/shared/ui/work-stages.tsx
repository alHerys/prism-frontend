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

/** The numbered circle of one Tahap Kerja, coloured by its status; no icon inside. */
export function WorkStageMark({ status, number }: { status: WorkStageStatus; number: number }) {
  return (
    <span className="work-stage-status" data-status={status} aria-hidden="true">
      {number}
    </span>
  );
}

/** Tahap Kerja in a row, each with its circle and short note; compact shows the circles only. */
export function WorkStageSteps({
  items,
  compact = false,
}: {
  items: readonly WorkStageItem[];
  compact?: boolean;
}) {
  return (
    <ol className="work-stages" data-compact={compact} aria-label="Tahap Kerja">
      {items.map((item, index) => (
        <li key={item.key} data-status={item.status} title={compact ? item.note : undefined}>
          <WorkStageMark status={item.status} number={index + 1} />
          <span className="work-stage-text">
            <strong>{item.label}</strong>
            {compact ? <span className="sr-only">: {item.note}</span> : <small>{item.note}</small>}
          </span>
          {!compact && item.rows && (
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
