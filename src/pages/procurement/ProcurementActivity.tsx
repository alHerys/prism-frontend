import type { Activity } from "../../modules/evaluations/domain/models";
import { ActivityIcon } from "../../shared/ui/activity-icon";
import { EmptyState as Empty } from "../../shared/ui/empty-state";

/** The activity of one Pengadaan, newest first, with who did it and when. */
export function ProcurementActivity({
  events,
  dateTime,
}: {
  events: readonly Activity[];
  dateTime: (value: string) => string;
}) {
  if (!events.length) return <Empty title="Belum ada aktivitas" />;
  return (
    <ol className="procurement-activity-log">
      {events.map((event) => (
        <li key={event.id}>
          <span className="procurement-activity-log-icon">
            <ActivityIcon event={event} size={16} />
          </span>
          <div>
            <span>{event.summary}</span>
            <small>
              {event.actor && <>{event.actor.name} · </>}
              <time dateTime={event.createdAt}>{dateTime(event.createdAt)}</time>
            </small>
          </div>
        </li>
      ))}
    </ol>
  );
}
