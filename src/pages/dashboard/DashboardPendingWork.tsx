import { ArrowRight } from "@phosphor-icons/react/dist/csr/ArrowRight";
import { CaretDown } from "@phosphor-icons/react/dist/csr/CaretDown";
import { CheckCircle } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { useState } from "react";
import { Link } from "react-router";
import { functionAccent } from "../../shared/ui/function-accent";
import type { PendingProcurement, PendingWork } from "./view-models";

const LIMIT = 5;

function PendingRow({ procurement }: { procurement: PendingProcurement }) {
  const [open, setOpen] = useState(false);
  const { accent, icon: FunctionIcon } = functionAccent(procurement.functionName);
  const detailId = `dashboard-pending-${procurement.id}`;
  return (
    <li className="dashboard-pending-row">
      {/* The whole row opens the detail; the caret button is the same control for the keyboard. */}
      <div className="dashboard-pending-main" onClick={() => setOpen((value) => !value)}>
        <span className="dashboard-pending-mark function-tint" data-accent={accent}>
          <FunctionIcon
            className="function-ink"
            data-accent={accent}
            size={20}
            weight="bold"
            aria-hidden="true"
          />
        </span>
        <div className="dashboard-pending-text">
          <strong>{procurement.name}</strong>
          <span>{procurement.number}</span>
        </div>
        <span className="dashboard-pending-tags">
          {procurement.chips.map((chip) => (
            <span key={chip.text} className="dashboard-pending-badge" data-tone={chip.tone}>
              {chip.text}
            </span>
          ))}
        </span>
        <Link
          className="btn small"
          to={procurement.to}
          aria-label={`Buka ${procurement.name}`}
          onClick={(event) => event.stopPropagation()}
        >
          Buka
          <ArrowRight aria-hidden="true" />
        </Link>
        <button
          type="button"
          className="dashboard-pending-toggle"
          aria-expanded={open}
          aria-controls={detailId}
          aria-label={`Pekerjaan ${procurement.name}`}
        >
          <CaretDown size={16} aria-hidden="true" />
        </button>
      </div>
      {open && (
        <ul id={detailId} className="dashboard-pending-detail">
          {procurement.tasks.map((task) => (
            <li key={task.key}>
              <strong>{task.title}</strong>
              <span className="dashboard-pending-tags">
                {task.tags.map((tag) => (
                  <span key={tag} className="dashboard-pending-badge" data-tone={task.tone}>
                    {tag}
                  </span>
                ))}
              </span>
              <Link className="dashboard-more" to={task.to}>
                {task.action} <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

export function DashboardPendingWork({ pending }: { pending: PendingWork }) {
  const [all, setAll] = useState(false);
  const rows = all ? pending.procurements : pending.procurements.slice(0, LIMIT);
  return (
    <section className="dashboard-section" aria-labelledby="dashboard-pending-title">
      <div className="dashboard-section-head">
        <h2
          id="dashboard-pending-title"
          className="dashboard-section-title dashboard-pending-title"
        >
          Perlu tindakan
          <span className="dashboard-pending-count-badge" data-zero={pending.total === 0}>
            {pending.total}
          </span>
        </h2>
        {pending.procurements.length > LIMIT && (
          <button
            type="button"
            className="dashboard-more dashboard-pending-all"
            aria-expanded={all}
            onClick={() => setAll((value) => !value)}
          >
            {all ? "Ringkas" : "Semua"} <ArrowRight size={16} aria-hidden="true" />
          </button>
        )}
      </div>
      <div className="dashboard-pending">
        {rows.length ? (
          <ul className="dashboard-pending-rows">
            {rows.map((procurement) => (
              <PendingRow key={procurement.id} procurement={procurement} />
            ))}
          </ul>
        ) : (
          <p className="dashboard-pending-none">
            <CheckCircle size={18} weight="fill" aria-hidden="true" />
            Tidak ada
          </p>
        )}
      </div>
    </section>
  );
}
