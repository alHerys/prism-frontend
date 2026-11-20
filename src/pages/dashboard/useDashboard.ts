import { useEffect, useState } from "react";
import type { DashboardModel } from "./view-models";
import { useProcurementData } from "../../modules/procurement/presentation/binding";
import { useDriveBatchData } from "../../modules/documents/presentation/binding";
import { driveDrafts } from "../../modules/documents/application/queries";
import { useWorkspacePreferences } from "../../shared/ui/workspace-preferences";
import { useSession } from "../../shared/ui/session";
import { dateTimeParts } from "../../shared/formatting/display";
import {
  activityRows,
  documentSummary,
  greetingFor,
  hourIn,
  longDate,
  pendingWork,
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
  const drafts = driveDrafts(useDriveBatchData());
  const { preferences } = useWorkspacePreferences();
  const { timeZone } = preferences.profile;
  const firstName = useSession().account?.name.trim().split(/\s+/)[0];
  const now = useNow();
  const documents = documentSummary(state.documents);
  return {
    date: longDate(now, timeZone),
    greeting: `${greetingFor(hourIn(now, timeZone))}${firstName ? `, ${firstName}` : ""}`,
    hero: [
      { label: "Pengadaan", value: state.procurements.length, to: "/pengadaan" },
      { label: "Draft", value: documents.review + drafts.length, to: "/pengadaan" },
      { label: "Hasil Evaluasi", value: state.snapshots.length, to: "/riwayat" },
    ],
    recent: recentProcurements(state, 3),
    pending: pendingWork(state, drafts),
    activities: activityRows(state, 5),
    documents,
    activityTime(value) {
      const parts = dateTimeParts(value, timeZone);
      return `${parts.date} · ${parts.time}`;
    },
  };
}
