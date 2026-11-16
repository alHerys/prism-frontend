import { DayColumns, ModuleDonut, PartBars } from "./HistoryCharts";
import type { HistoryPageModel } from "./view-models";

export function HistoryStatistics({
  figures,
  days,
  selectedDay,
  toggleDay,
  types,
  toggleType,
  modules,
  toggleModule,
}: Pick<
  HistoryPageModel,
  | "figures"
  | "days"
  | "selectedDay"
  | "toggleDay"
  | "types"
  | "toggleType"
  | "modules"
  | "toggleModule"
>) {
  return (
    <>
      <section className="history-figures" aria-label="Ringkasan riwayat">
        {figures.map((figure) => (
          <div className="history-figure" key={figure.label}>
            <span>{figure.label}</span>
            <strong>{figure.value}</strong>
          </div>
        ))}
      </section>
      <div className="history-charts">
        <section className="history-card" aria-labelledby="history-per-day">
          <h2 id="history-per-day">Aktivitas per hari</h2>
          <DayColumns
            days={days}
            labelledBy="history-per-day"
            selected={selectedDay}
            onSelect={toggleDay}
          />
        </section>
        <section className="history-card" aria-labelledby="history-per-type">
          <h2 id="history-per-type">Per jenis</h2>
          <PartBars parts={types} onSelect={toggleType} label="Aktivitas per jenis" />
        </section>
        <section className="history-card" aria-labelledby="history-per-module">
          <h2 id="history-per-module">Per modul</h2>
          <ModuleDonut parts={modules} onSelect={toggleModule} label="Aktivitas per modul" />
        </section>
      </div>
    </>
  );
}
