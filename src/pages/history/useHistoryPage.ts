import type { Activity } from "../../modules/evaluations/domain/models";
import type { HistoryChipKey, HistoryFilters, HistoryPageModel } from "./view-models";
import { useState } from "react";
import { useEvaluationsData } from "../../modules/evaluations/presentation/binding";
import { useDocumentsData } from "../../modules/documents/presentation/binding";
import { historyChartDay, localDay } from "../../shared/formatting/display";
import { useWorkspacePreferences } from "../../shared/ui/workspace-preferences";
import { activityTypeLabel, moduleLabel } from "./history-labels";
import { countBy, lastDays } from "./history-statistics";

const noFilters: HistoryFilters = { query: "", module: "", procurement: "", start: "", end: "" };

/** Which filters to leave out, so a chart keeps showing the parts next to the one chosen. */
interface Skip {
  date?: boolean;
  type?: boolean;
  module?: boolean;
}

export function useHistoryPage(): HistoryPageModel {
  const state = { ...useEvaluationsData(), ...useDocumentsData() };
  const [filters, setFilters] = useState(noFilters);
  const [type, setType] = useState("");
  const [page, setPage] = useState(1);
  const [size, setSizeState] = useState("10");
  // Days, the date filter and the chart follow the Profil time zone, like the Waktu column.
  const { timeZone } = useWorkspacePreferences().preferences.profile;
  const dayOf = (date: string) => localDay(date, timeZone);
  const [now] = useState(() => new Date().toISOString());
  const today = dayOf(now);
  const { query, module, procurement, start, end } = filters;

  const procurementName = (id?: string) =>
    state.procurements.find((p) => p.id === id)?.name ?? "Bank Data OE";
  const search = query.toLocaleLowerCase("id");
  const inRange = (date: string) => {
    const day = dayOf(date);
    return (!start || day >= start) && (!end || day <= end);
  };
  const matches = (event: Activity, skip: Skip = {}) =>
    (skip.module || !module || event.module === module) &&
    (!procurement || event.procurementId === procurement) &&
    (skip.date || inRange(event.createdAt)) &&
    (skip.type || !type || event.type === type) &&
    `${event.summary} ${activityTypeLabel(event.type)} ${event.type} ${procurementName(event.procurementId)}`
      .toLocaleLowerCase("id")
      .includes(search);

  const events = state.events
    .filter((event) => matches(event))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const results = state.snapshots.filter(
    (result) =>
      (!module || result.module === module) &&
      (!procurement || result.procurementId === procurement) &&
      inRange(result.createdAt) &&
      `${moduleLabel[result.module]} ${state.procurements.find((p) => p.id === result.procurementId)?.name ?? ""}`
        .toLocaleLowerCase("id")
        .includes(search),
  );
  const documents = state.documents.filter(
    (d) =>
      (!procurement || d.procurementId === procurement) &&
      inRange(d.uploadedAt) &&
      (!module ||
        (d.kind === "FORM_A5" ? "HEA" : d.kind === "HISTORICAL_OE" ? "BANK" : "PRICE_DEVIATION") ===
          module),
  );

  const datedEvents = state.events.filter((event) => matches(event, { date: true }));
  const lastDay = [today, ...datedEvents.map((event) => dayOf(event.createdAt))].sort().at(-1)!;
  const days = lastDays(
    datedEvents.map((event) => event.createdAt),
    lastDay,
    undefined,
    timeZone,
  );
  const typeCounts = countBy(
    state.events.filter((event) => matches(event, { type: true })),
    (event) => event.type,
  );
  const moduleEvents = state.events.filter((event) => matches(event, { module: true }));

  const changed = (apply: () => void) => {
    apply();
    setPage(1);
  };
  const setFilter = (name: keyof HistoryFilters, value: string) =>
    changed(() => setFilters((old) => ({ ...old, [name]: value })));
  const selectedDay = start && start === end ? start : undefined;
  const clearChip = (key: HistoryChipKey) =>
    changed(() => {
      if (key === "type") setType("");
      else if (key === "date") setFilters((old) => ({ ...old, start: "", end: "" }));
      else setFilters((old) => ({ ...old, [key]: "" }));
    });

  const pages = Math.max(1, Math.ceil(events.length / Number(size)));
  const current = Math.min(page, pages);
  const dateLabel = (day: string) => (day ? historyChartDay(day) : "…");

  return {
    figures: [
      { label: "Aktivitas", value: events.length },
      { label: "Hari aktif", value: new Set(events.map((e) => dayOf(e.createdAt))).size },
      {
        label: "Pengadaan terkait",
        value: new Set(events.filter((e) => e.procurementId).map((e) => e.procurementId)).size,
      },
      { label: "Hasil Evaluasi", value: results.length },
      { label: "Dokumen diproses", value: documents.length },
      {
        label: "Dokumen Draft",
        value: documents.filter((d) => d.status === "REVIEW_REQUIRED").length,
      },
    ],
    days,
    selectedDay,
    toggleDay: (day) =>
      changed(() => {
        const next = selectedDay === day ? "" : day;
        setFilters((old) => ({ ...old, start: next, end: next }));
      }),
    types: typeCounts.map(([key, value]) => ({
      key,
      label: activityTypeLabel(key),
      value,
      active: type === key,
    })),
    toggleType: (key) => changed(() => setType((old) => (old === key ? "" : key))),
    modules: Object.entries(moduleLabel).map(([key, label]) => ({
      key,
      label,
      value: moduleEvents.filter((event) => event.module === key).length,
      active: module === key,
    })),
    toggleModule: (key) => setFilter("module", module === key ? "" : key),

    filters,
    setFilter,
    procurements: state.procurements,
    chips: [
      module && { key: "module" as const, label: moduleLabel[module] },
      procurement && { key: "procurement" as const, label: procurementName(procurement) },
      (start || end) && {
        key: "date" as const,
        label: selectedDay ? dateLabel(selectedDay) : `${dateLabel(start)} – ${dateLabel(end)}`,
      },
      type && { key: "type" as const, label: activityTypeLabel(type) },
    ].filter((chip) => !!chip),
    clearChip,
    clearAll: () =>
      changed(() => {
        setFilters(noFilters);
        setType("");
      }),

    total: events.length,
    rows: events.slice((current - 1) * Number(size), current * Number(size)),
    procurementName,
    size,
    setSize: (value) => changed(() => setSizeState(value)),
    current,
    pages,
    setPage,
  };
}
