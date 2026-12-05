import type { ProcurementData } from "../../modules/procurement/application/queries";
import type { DocumentRecord } from "../../modules/documents/domain/models";
import type { DriveDraft } from "../../modules/documents/application/queries";
import { vendorNameKey } from "../../shared/kernel/vendor-name";
import { procurementWorkStages } from "../../modules/procurement/application/stage";
import type { WorkStageExtras } from "../../modules/procurement/application/stage";
import type {
  ActivityRow,
  DocumentKindCount,
  DocumentSummary,
  PendingProcurement,
  PendingTask,
  PendingWork,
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
export function recentProcurements(
  state: ProcurementData,
  limit: number,
  extras: WorkStageExtras = {},
): RecentProcurement[] {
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
        stages: procurementWorkStages(state, procurement.id, extras),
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

const documentKindLabels: Record<string, string> = {
  FORM_A5: "Form A5",
  OE: "OE",
  OFFER: "Rincian Penawaran",
};

/**
 * Unfinished work per Pengadaan: Draft documents, Vendor without Form A5 or Rincian Penawaran,
 * a missing Vendor or OE, and a complete Pengadaan that has no HEA result yet. Documents taken from
 * a Folder Pengadaan and not finished on their review page are Draft too.
 */
export function pendingWork(
  state: ProcurementData,
  {
    driveDrafts = [],
    oeWorkspaceDrafts = [],
  }: Omit<WorkStageExtras, "driveDrafts"> & { driveDrafts?: readonly DriveDraft[] } = {},
): PendingWork {
  const documents = activeProcurementDocuments(state.documents);
  const procurements = state.procurements.flatMap((procurement): PendingProcurement[] => {
    const to = `/pengadaan/${procurement.id}`;
    const own = documents.filter((document) => document.procurementId === procurement.id);
    const vendors = state.vendors.filter((vendor) => vendor.procurementId === procurement.id);
    const taken = driveDrafts.filter((draft) => draft.procurementId === procurement.id);
    // A Draft counts as the document its Vendor has, whether uploaded or taken from a folder.
    const has = (kind: string, vendor: { id: string; name: string }) =>
      own.some((document) => document.kind === kind && document.vendorId === vendor.id) ||
      taken.some(
        (draft) =>
          draft.kind === kind &&
          draft.vendorName !== undefined &&
          vendorNameKey(draft.vendorName) === vendorNameKey(vendor.name),
      );

    const review: PendingTask[] = [
      ...own
        .filter((document) => !confirmed(document))
        .map((document) => ({
          key: `review-${document.id}`,
          title: document.name,
          tags: [documentKindLabels[document.kind] ?? document.kind],
          tone: "pending" as const,
          action: "Review",
          to: `${to}/review/${document.id}`,
        })),
      ...taken.map((draft) => ({
        key: `drive-${draft.batchId}-${draft.itemId}`,
        title: draft.name,
        tags: [documentKindLabels[draft.kind]],
        tone: "pending" as const,
        action: "Review",
        to: `${to}/impor-drive/${encodeURIComponent(draft.batchId)}?dokumen=${encodeURIComponent(draft.itemId)}`,
      })),
    ];
    const incomplete: PendingTask[] = vendors.flatMap((vendor) => {
      const tags = [
        ...(has("FORM_A5", vendor) ? [] : ["Form A5"]),
        ...(has("OFFER", vendor) ? [] : ["Rincian Penawaran"]),
      ];
      return tags.length
        ? [
            {
              key: `vendor-${vendor.id}`,
              title: vendor.name,
              tags,
              tone: "error" as const,
              action: "Lengkapi",
              to: `${to}/vendor/${vendor.id}`,
            },
          ]
        : [];
    });
    const missing: PendingTask[] = [
      ...(vendors.length ? [] : [{ title: "Vendor", action: "Tambah vendor" }]),
      // A Draft OE counts as an OE, whether uploaded or taken from a Folder Pengadaan.
      ...(own.some((document) => document.kind === "OE") ||
      taken.some((draft) => draft.kind === "OE")
        ? []
        : [{ title: "OE", action: "Unggah OE" }]),
    ].map((item) => ({
      ...item,
      key: `missing-${item.title}`,
      tags: [],
      tone: "error",
      to,
    }));
    // Ready once nothing is left to do here and HEA is open without a Hasil Evaluasi yet.
    const ready =
      !review.length &&
      !incomplete.length &&
      !missing.length &&
      procurementWorkStages(state, procurement.id, { driveDrafts, oeWorkspaceDrafts }).hea
        .status === "todo";
    const tasks: PendingTask[] = ready
      ? [
          {
            key: `evaluate-${procurement.id}`,
            title: "HEA",
            tags: [],
            tone: "confirmed",
            action: "Evaluasi",
            to: `${to}?tab=hea`,
          },
        ]
      : [...review, ...incomplete, ...missing];
    if (!tasks.length) return [];
    return [
      {
        id: procurement.id,
        name: procurement.name,
        number: procurement.number,
        functionName: procurement.functionName,
        to,
        chips: [
          ...(review.length
            ? [{ text: `${review.length} dokumen direview`, tone: "pending" as const }]
            : []),
          ...(incomplete.length
            ? [{ text: `${incomplete.length} Vendor belum lengkap`, tone: "error" as const }]
            : []),
          ...missing.map((task) => ({ text: `Belum ada ${task.title}`, tone: "error" as const })),
          ...(ready ? [{ text: "Siap dievaluasi", tone: "confirmed" as const }] : []),
        ],
        tasks,
      },
    ];
  });
  return {
    total: procurements.reduce((sum, item) => sum + item.tasks.length, 0),
    // Array.prototype.sort is stable, so equally busy Pengadaan keep their order.
    procurements: procurements.sort((a, b) => b.tasks.length - a.tasks.length),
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
      actor: event.actor?.name,
      to: procurement ? `/pengadaan/${procurement.id}` : "/riwayat",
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
