import { useEffect, useState } from "react";
import type { DashboardModel } from "./view-models";
import { useProcurementData } from "../../modules/procurement/presentation/binding";
import { useHEACommands, useHEAData } from "../../modules/hea/presentation/binding";
import { useHistoricalPricesData } from "../../modules/historical-prices/presentation/binding";
import { useWorkspacePreferences } from "../../shared/ui/workspace-preferences";
import { dateTimeParts } from "../../shared/formatting/display";
import {
  activityRows,
  documentSummary,
  greetingFor,
  hourIn,
  longDate,
  recentProcurements,
} from "./dashboard-data";

/** The current time, refreshed every minute so the greeting follows the clock. */
function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

export function useDashboard(): DashboardModel {
  const state = useProcurementData();
  const { whatIf } = useHEACommands();
  const hea = useHEAData();
  const bank = useHistoricalPricesData();
  const { preferences } = useWorkspacePreferences();
  const { timeZone } = preferences.profile;
  const firstName = preferences.profile.name.trim().split(/\s+/)[0];
  const now = useNow();
  const documents = documentSummary(state.documents);
  const ready = whatIf
    .entries(state.procurements, hea.snapshots)
    .filter((entry) => entry.status === "ready").length;
  return {
    date: longDate(now, timeZone),
    greeting: `${greetingFor(hourIn(now, timeZone))}${firstName ? `, ${firstName}` : ""}`,
    hero: [
      { label: "Pengadaan", value: state.procurements.length, to: "/pengadaan" },
      { label: "Draft", value: documents.review, to: "/pengadaan" },
      { label: "Hasil Evaluasi", value: state.snapshots.length, to: "/riwayat" },
    ],
    quickActions: [
      { key: "add", label: "Tambah pengadaan", to: "/pengadaan?baru=1" },
      {
        key: "bank",
        label: "Bank Data OE",
        to: "/bank",
        count: `${bank.historicalItems.length} referensi`,
      },
      { key: "what-if", label: "What-if", to: "/what-if", count: `${ready} siap` },
      {
        key: "history",
        label: "Riwayat",
        to: "/riwayat",
        count: `${state.events.length} aktivitas`,
      },
    ],
    recent: recentProcurements(state, 3),
    activities: activityRows(state, 5),
    documents,
    activityTime(value) {
      const parts = dateTimeParts(value, timeZone);
      return `${parts.date} · ${parts.time}`;
    },
  };
}
