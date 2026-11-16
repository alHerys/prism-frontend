import { shortFungsi } from "../../../shared/kernel/fungsi";
import { functionAccent } from "../../../shared/ui/function-accent";
import "./bank.css";
import type { ReferenceCount } from "./bank-overview";

/** Small horizontal bar chart of reference counts; optionally pickable or in fungsi colours. */
export function ReferenceBars({
  title,
  rows,
  active,
  onPick,
  accented = false,
}: {
  title: string;
  rows: ReferenceCount[];
  active?: string;
  onPick?: (label: string) => void;
  accented?: boolean;
}) {
  const max = Math.max(1, ...rows.map((row) => row.count));
  return (
    <section className="panel bank-bars-card">
      <div className="bank-panel-head">
        <h2>{title}</h2>
      </div>
      {rows.length ? (
        <ul className="bank-bars" data-stacked={accented || undefined}>
          {rows.map(({ label, count }) => {
            const known = accented && label !== "–" ? functionAccent(label) : undefined;
            const Icon = known?.icon;
            const body = (
              <>
                <span className="bank-bar-label" title={known ? label : undefined}>
                  {Icon && <Icon size={14} weight="bold" className="function-ink" aria-hidden />}
                  <span className="bank-bar-name">{known ? shortFungsi(label) : label}</span>
                </span>
                <span className="bank-bar-track" aria-hidden="true">
                  <span
                    className={known ? "bank-bar-fill function-ink" : "bank-bar-fill"}
                    style={{ width: `${(count / max) * 100}%` }}
                  />
                </span>
                <span className="bank-bar-count">{count}</span>
              </>
            );
            const current = active === label;
            return (
              <li key={label} data-accent={known?.accent} data-active={current}>
                {onPick ? (
                  <button type="button" aria-pressed={current} onClick={() => onPick(label)}>
                    {body}
                  </button>
                ) : (
                  <div>{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="bank-none">Belum ada</p>
      )}
    </section>
  );
}
