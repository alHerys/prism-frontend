import { ArrowRight } from "@phosphor-icons/react/dist/csr/ArrowRight";
import { FilePdf } from "@phosphor-icons/react/dist/csr/FilePdf";
import { FileXls } from "@phosphor-icons/react/dist/csr/FileXls";
import { Link } from "react-router";
import { ActivityIcon } from "../../shared/ui/activity-icon";
import { functionAccent } from "../../shared/ui/function-accent";
import { DashboardAddCard, DashboardProcurementCard } from "./DashboardProcurementCard";
import { DashboardDocuments } from "./DashboardDocuments";
import { DashboardPendingWork } from "./DashboardPendingWork";
import type { ActivityRow, DashboardModel } from "./view-models";
import "./dashboard.css";

function ActivityFileIcon({ activity }: { activity: ActivityRow }) {
  const tone = activity.file ?? activity.module.toLowerCase();
  return (
    <span className="dashboard-file" data-tone={tone} aria-hidden="true">
      {activity.file === "pdf" ? (
        <FilePdf size={20} weight="duotone" />
      ) : activity.file === "xls" ? (
        <FileXls size={20} weight="duotone" />
      ) : (
        <ActivityIcon event={activity} size={20} />
      )}
    </span>
  );
}

function ActivityPlace({ activity }: { activity: ActivityRow }) {
  if (!activity.procurement) return activity.module === "BANK" ? <span>Bank Data OE</span> : null;
  const { accent, icon: FunctionIcon } = functionAccent(activity.procurement.functionName);
  return (
    <>
      <FunctionIcon
        className="function-ink"
        data-accent={accent}
        size={14}
        weight="bold"
        aria-hidden="true"
      />
      <span className="dashboard-ellipsis">{activity.procurement.name}</span>
    </>
  );
}

/** Who did it, then the Pengadaan or Bank Data OE it concerns. On a phone the name moves next to the time. */
function ActivityContext({ activity }: { activity: ActivityRow }) {
  const hasPlace = Boolean(activity.procurement) || activity.module === "BANK";
  if (!activity.actor && !hasPlace) return null;
  return (
    <small>
      {activity.actor && <span className="dashboard-activity-actor">{activity.actor}</span>}
      {activity.actor && hasPlace && (
        <span className="dashboard-activity-actor" aria-hidden="true">
          ·
        </span>
      )}
      {hasPlace && <ActivityPlace activity={activity} />}
    </small>
  );
}

export function DashboardView({
  date,
  greeting,
  hero,
  recent,
  pending,
  activities,
  documents,
  activityTime,
}: DashboardModel) {
  return (
    <div className="page dashboard-page">
      <section className="dashboard-hero" aria-labelledby="dashboard-title">
        <div className="dashboard-hero-text">
          <span className="dashboard-hero-date">{date}</span>
          <h1 id="dashboard-title">{greeting}</h1>
        </div>
        <dl className="dashboard-hero-counts">
          {hero.map((count) => (
            <div key={count.label} className="dashboard-hero-count">
              <dt>
                <Link className="dashboard-hero-link" to={count.to}>
                  {count.label}
                </Link>
              </dt>
              <dd>{count.value}</dd>
            </div>
          ))}
        </dl>
        <svg className="dashboard-hero-shapes" viewBox="0 0 320 160" aria-hidden="true">
          <rect x="190" y="18" width="88" height="64" rx="8" />
          <rect x="226" y="62" width="88" height="64" rx="8" />
          <circle cx="170" cy="120" r="26" />
          <circle cx="300" cy="20" r="12" />
        </svg>
      </section>

      <section className="dashboard-section" aria-labelledby="dashboard-recent-title">
        <div className="dashboard-section-head">
          <h2 id="dashboard-recent-title" className="dashboard-section-title">
            Terakhir diperbarui
          </h2>
          <Link to="/pengadaan" className="dashboard-more">
            Semua pengadaan <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>
        <div className="dashboard-cards">
          {recent.map((procurement) => (
            <DashboardProcurementCard key={procurement.id} procurement={procurement} />
          ))}
          <DashboardAddCard />
        </div>
      </section>

      <DashboardPendingWork pending={pending} />

      <div className="dashboard-bottom">
        <section className="dashboard-panel" aria-labelledby="dashboard-activity-title">
          <div className="dashboard-section-head">
            <h2 id="dashboard-activity-title" className="dashboard-panel-title">
              Aktivitas
            </h2>
            <Link to="/riwayat" className="dashboard-more">
              Riwayat <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
          {activities.length ? (
            <ol className="dashboard-activity">
              {activities.map((activity) => (
                <li key={activity.id}>
                  <ActivityFileIcon activity={activity} />
                  <Link className="dashboard-activity-main" to={activity.to}>
                    <strong>{activity.summary}</strong>
                    <ActivityContext activity={activity} />
                  </Link>
                  <span className="dashboard-activity-when">
                    {activity.actor && (
                      <span className="dashboard-activity-by">{activity.actor}</span>
                    )}
                    <time dateTime={activity.createdAt}>{activityTime(activity.createdAt)}</time>
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="dashboard-empty">Belum ada aktivitas</p>
          )}
        </section>
        <DashboardDocuments documents={documents} />
      </div>
    </div>
  );
}
