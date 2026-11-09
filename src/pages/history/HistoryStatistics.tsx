import { DataTable } from "../../shared/ui/data-table";
import { historyChartDay } from "../../shared/formatting/display";
import { EmptyState } from "../../shared/ui/empty-state";
import "./history.css";
import type { HistoryPageModel } from "./view-models";

export function HistoryStatistics({
  tab,
  events,
  results,
  activityChart,
  maxCount,
  visibleDocuments,
}: Pick<
  HistoryPageModel,
  "tab" | "events" | "results" | "activityChart" | "maxCount" | "visibleDocuments"
>) {
  if (tab !== "Statistik Aktivitas") return null;
  const stats = [
    {
      label: "Pengadaan terkait",
      value: new Set(
        events.filter((event) => event.procurementId).map((event) => event.procurementId),
      ).size,
    },
    { label: "Aktivitas tercatat", value: events.length },
    { label: "Hasil evaluasi", value: results.length },
    { label: "Dokumen diproses", value: visibleDocuments.length },
    {
      label: "Dokumen perlu review",
      value: visibleDocuments.filter((document) => document.status === "REVIEW_REQUIRED").length,
    },
  ];
  return (
    <>
      <section className="history-summary" aria-label="Ringkasan statistik aktivitas">
        {stats.map((stat) => (
          <div key={stat.label}>
            <span>{stat.label}</span>
            <strong>{stat.value}</strong>
          </div>
        ))}
      </section>
      <div className="history-stat-layout">
        <section className="panel">
          <div className="panel-header">
            <div>
              <h2>Aktivitas per hari</h2>
              <p>Jumlah aktivitas sesuai filter yang dipilih.</p>
            </div>
          </div>
          {activityChart.length ? (
            <div
              className="history-bars"
              role="img"
              aria-label={`Aktivitas per hari: ${activityChart.map(([day, count]) => `${day}: ${count}`).join(", ")}`}
            >
              {activityChart.map(([day, count]) => (
                <div className="history-bar-column" key={day}>
                  <strong>{count}</strong>
                  <div
                    className="history-bar"
                    style={{ height: `${Math.max(8, (count / maxCount) * 160)}px` }}
                  />
                  <span>
                    {day.slice(8, 10)}/{day.slice(5, 7)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState title="Belum cukup aktivitas untuk ditampilkan">
              Aktivitas yang tercatat akan membentuk grafik dan rincian di halaman ini.
            </EmptyState>
          )}
        </section>
        {activityChart.length > 0 && (
          <section className="panel">
            <div className="panel-header">
              <h2>Rincian harian</h2>
              <span className="history-count">{activityChart.length} hari</span>
            </div>
            <div className="history-table">
              <DataTable
                rows={activityChart}
                label="Rincian harian"
                columns={[
                  { label: "Tanggal", value: (row) => row[0] },
                  { label: "Aktivitas", value: (row) => row[1], className: "numeric" },
                ]}
              >
                {([day, count]) => (
                  <tr key={day}>
                    <td>{historyChartDay(day)}</td>
                    <td className="numeric">{count}</td>
                  </tr>
                )}
              </DataTable>
            </div>
          </section>
        )}
      </div>
    </>
  );
}
