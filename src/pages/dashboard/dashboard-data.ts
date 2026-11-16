import type { ProcurementData } from "../../modules/procurement/application/queries";
import type { DocumentRecord } from "../../modules/documents/domain/models";
import {
  currentProcurementStage,
  procurementStageLabels,
} from "../../modules/procurement/application/stage";
import type {
  ActivityRow,
  DocumentKindCount,
  DocumentSummary,
  RecentProcurement,
} from "./view-models";

/** Time-of-day greeting for an hour from 0 to 23. */
export function greetingFor(hour: number) {
  if (hour >= 4 && hour < 11) return "Selamat pagi";
  if (hour >= 11 && hour < 15) return "Selamat siang";
  if (hour >= 15 && hour < 18) return "Selamat sore";
  return "Selamat malam";
}

/** The hour of `now` in the Evaluator's time zone. */
export function hourIn(now: Date, timeZone: string) {
  return (
    Number(
      new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone }).format(now),
    ) % 24
  );
}

export function longDate(now: Date, timeZone: string) {
  return new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone,
  }).format(now);
}

/** Documents of a Pengadaan that still count: not replaced, not removed, not Bank Data OE. */
export function activeProcurementDocuments(documents: readonly DocumentRecord[]) {
  return documents.filter(
    (document) =>
      document.kind !== "HISTORICAL_OE" && !document.supersededBy && !document.removedAt,
  );
}

const confirmed = (document: DocumentRecord) => document.status === "CONFIRMED";

/** The Pengadaan touched most recently first, by creation, documents and activity. */
export function recentProcurements(state: ProcurementData, limit: number): RecentProcurement[] {
  const documents = activeProcurementDocuments(state.documents);
  return state.procurements
    .map((procurement) => {
      const own = documents.filter((document) => document.procurementId === procurement.id);
      const lastActivity = [
        procurement.createdAt,
        ...own.map((document) => document.uploadedAt),
        ...state.events
          .filter((event) => event.procurementId === procurement.id)
          .map((event) => event.createdAt),
      ].reduce((latest, value) => (Date.parse(value) > Date.parse(latest) ? value : latest));
      const stage = currentProcurementStage(procurement.id, state.snapshots);
      const done = own.filter(confirmed).length;
      return {
        id: procurement.id,
        name: procurement.name,
        number: procurement.number,
        functionName: procurement.functionName,
        vendors: state.vendors
          .filter((vendor) => vendor.procurementId === procurement.id)
          .map((vendor) => vendor.name),
        documents: own.length,
        confirmed: done,
        review: own.length - done,
        stage,
        stageLabel: procurementStageLabels[stage],
        lastActivity,
      };
    })
    .sort((a, b) => Date.parse(b.lastActivity) - Date.parse(a.lastActivity))
    .slice(0, limit);
}

const kinds: [DocumentKindCount["kind"], string][] = [
  ["FORM_A5", "Form A5"],
  ["OE", "OE"],
  ["OFFER", "Penawaran"],
];

export function documentSummary(documents: readonly DocumentRecord[]): DocumentSummary {
  const active = activeProcurementDocuments(documents);
  const done = active.filter(confirmed).length;
  return {
    confirmed: done,
    review: active.length - done,
    kinds: kinds.map(([kind, label]) => {
      const all = active.filter((document) => document.kind === kind);
      return { kind, label, confirmed: all.filter(confirmed).length, total: all.length };
    }),
  };
}

/** The file type an activity names, so its icon can show it. */
export function activityFile(summary: string): ActivityRow["file"] {
  if (/\.pdf\b/i.test(summary)) return "pdf";
  if (/\.xlsx?\b/i.test(summary)) return "xls";
  return undefined;
}

export function activityRows(state: ProcurementData, limit: number): ActivityRow[] {
  return state.events.slice(0, limit).map((event) => {
    const procurement = state.procurements.find((item) => item.id === event.procurementId);
    return {
      id: event.id,
      summary: event.summary,
      createdAt: event.createdAt,
      module: event.module,
      type: event.type,
      file: activityFile(event.summary),
      procurement: procurement
        ? { name: procurement.name, functionName: procurement.functionName }
        : undefined,
      to: procurement ? `/pengadaan/${procurement.id}?tab=riwayat` : "/riwayat",
    };
  });
}

/** Up to two initials of a Vendor, without its legal form. */
export function vendorInitials(name: string) {
  const words = name
    .replace(/^(PT|CV|UD|Koperasi)\.?\s+/i, "")
    .split(/\s+/)
    .filter(Boolean);
  return (
    words
      .slice(0, 2)
      .map((word) => word[0])
      .join("")
      .toLocaleUpperCase("id-ID") || "?"
  );
}
