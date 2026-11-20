import { MagnifyingGlass } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import { X } from "@phosphor-icons/react/dist/csr/X";
import { Link } from "react-router";
import { ActivityIcon } from "../../shared/ui/activity-icon";
import { DataTablePagination } from "../../shared/ui/data-table-pagination";
import { EmptyState } from "../../shared/ui/empty-state";
import { useWorkspaceTime } from "../../shared/ui/workspace-time";
import { activityTypeLabel, moduleLabel } from "./history-labels";
import type { HistoryPageModel } from "./view-models";

export function HistoryActivity({
  filters,
  setFilter,
  procurements,
  chips,
  clearChip,
  clearAll,
  total,
  rows,
  procurementName,
  size,
  setSize,
  current,
  pages,
  setPage,
}: Pick<
  HistoryPageModel,
  | "filters"
  | "setFilter"
  | "procurements"
  | "chips"
  | "clearChip"
  | "clearAll"
  | "total"
  | "rows"
  | "procurementName"
  | "size"
  | "setSize"
  | "current"
  | "pages"
  | "setPage"
>) {
  const time = useWorkspaceTime();
  const known = new Set(procurements.map((p) => p.id));
  return (
    <section className="history-card history-activity" aria-labelledby="history-activity-title">
      <h2 id="history-activity-title" className="sr-only">
        Aktivitas
      </h2>
      <div className="history-filters" role="region" aria-label="Filter riwayat">
        <label className="search">
          <MagnifyingGlass aria-hidden="true" />
          <input
            aria-label="Cari aktivitas"
            data-workspace-search
            placeholder="Cari aktivitas"
            value={filters.query}
            onChange={(e) => setFilter("query", e.target.value)}
          />
        </label>
        <select
          aria-label="Modul"
          value={filters.module}
          onChange={(e) => setFilter("module", e.target.value)}
        >
          <option value="">Semua modul</option>
          {Object.entries(moduleLabel).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <select
          aria-label="Pengadaan"
          value={filters.procurement}
          onChange={(e) => setFilter("procurement", e.target.value)}
        >
          <option value="">Semua pengadaan</option>
          {procurements.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <span className="history-dates">
          <input
            type="date"
            aria-label="Dari tanggal"
            value={filters.start}
            max={filters.end || undefined}
            onChange={(e) => setFilter("start", e.target.value)}
          />
          <span aria-hidden="true">–</span>
          <input
            type="date"
            aria-label="Sampai tanggal"
            value={filters.end}
            min={filters.start || undefined}
            onChange={(e) => setFilter("end", e.target.value)}
          />
        </span>
        <span className="history-count" aria-live="polite">
          {total} aktivitas
        </span>
      </div>
      {chips.length > 0 && (
        <div className="history-chips">
          {chips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              className="history-chip"
              aria-label={`Hapus filter ${chip.label}`}
              onClick={() => clearChip(chip.key)}
            >
              {chip.label}
              <X size={12} aria-hidden="true" />
            </button>
          ))}
          <button type="button" className="inline-link" onClick={clearAll}>
            Hapus semua
          </button>
        </div>
      )}
      <div className="table-wrap">
        <table className="table history-table" aria-label="Aktivitas">
          <thead>
            <tr>
              <th scope="col">Waktu</th>
              <th scope="col">Aktivitas</th>
              <th scope="col">Oleh</th>
              <th scope="col">Jenis</th>
              <th scope="col">Pengadaan</th>
              <th scope="col">Modul</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((event) => (
              <tr key={event.id}>
                <td className="history-nowrap">
                  <time dateTime={event.createdAt}>{time(event.createdAt)}</time>
                </td>
                <td className="history-event-cell">
                  <span className="history-event">
                    <span className="history-event-icon">
                      <ActivityIcon event={event} size={16} />
                    </span>
                    <span>{event.summary}</span>
                  </span>
                </td>
                <td className="history-nowrap">{event.actor?.name ?? "—"}</td>
                <td className="history-nowrap">{activityTypeLabel(event.type)}</td>
                <td>
                  {event.procurementId && known.has(event.procurementId) ? (
                    <Link to={`/pengadaan/${event.procurementId}`}>
                      {procurementName(event.procurementId)}
                    </Link>
                  ) : (
                    <span className="history-muted">{procurementName(event.procurementId)}</span>
                  )}
                </td>
                <td className="history-nowrap">
                  <span className="history-module">
                    <span
                      className="history-module-dot"
                      data-module={event.module}
                      aria-hidden="true"
                    />
                    {moduleLabel[event.module]}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <EmptyState title="Tidak ada aktivitas" />}
      </div>
      {total > 10 && (
        <DataTablePagination
          label="aktivitas"
          size={size}
          current={current}
          pages={pages}
          onSize={setSize}
          onPage={setPage}
        />
      )}
    </section>
  );
}
