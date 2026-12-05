import type { ProcurementData } from "../application/queries";
import { procurementWorkStages } from "../application/stage";
import type { WorkStageExtras, WorkStages } from "../application/stage";
import type { Procurement, Vendor } from "../domain/models";
import type { DocumentRecord } from "../../documents/domain/models";
import type { Activity, Snapshot } from "../../evaluations/domain/models";

export type ProcurementSort = "terbaru" | "nama";

export interface ProcurementListItem {
  id: string;
  name: string;
  number: string;
  vendorCount: number;
  stages: WorkStages;
  /** Current documents of this Pengadaan that are not confirmed yet. */
  pending: number;
}

export interface VendorOverview {
  vendor: Vendor;
  a5?: DocumentRecord;
  offer?: DocumentRecord;
  rank?: string;
}

export interface ProcurementOverview {
  procurement: Procurement;
  stages: WorkStages;
  vendors: VendorOverview[];
  oe?: DocumentRecord;
  hea?: Snapshot;
  deviations: Snapshot[];
  events: Activity[];
}

const isCurrent = (document: DocumentRecord) => !document.supersededBy && !document.removedAt;

const newestFirst = <T>(items: readonly T[], time: (item: T) => string) =>
  [...items].sort((a, b) => time(b).localeCompare(time(a)));

/** Peringkat Vendor as shown to the Evaluator, marking a Seri. */
export function rankText(rank: number | undefined, ranks: readonly (number | undefined)[]) {
  if (rank === undefined) return undefined;
  return ranks.filter((other) => other === rank).length > 1 ? `${rank} · Seri` : String(rank);
}

function currentDocuments(state: ProcurementData, procurementId: string) {
  return state.documents.filter((d) => d.procurementId === procurementId && isCurrent(d));
}

/** Everything the preview shows about one Pengadaan, read from the session data as it is. */
export function procurementOverview(
  state: ProcurementData,
  procurementId: string,
  extras: WorkStageExtras = {},
): ProcurementOverview | undefined {
  const procurement = state.procurements.find((p) => p.id === procurementId);
  if (!procurement) return undefined;
  const documents = newestFirst(currentDocuments(state, procurementId), (d) => d.uploadedAt);
  const results = newestFirst(
    state.snapshots.filter((s) => s.procurementId === procurementId),
    (s) => s.createdAt,
  );
  const hea = results.find((s) => s.module === "HEA");
  const ranks = hea?.rows.map((row) => row.rank) ?? [];
  const vendors = state.vendors
    .filter((v) => v.procurementId === procurementId)
    .map((vendor) => {
      const own = documents.filter((d) => d.vendorId === vendor.id);
      const row = hea?.rows.find((r) => r.vendorId === vendor.id);
      return {
        vendor,
        a5: own.find((d) => d.kind === "FORM_A5"),
        offer: own.find((d) => d.kind === "OFFER"),
        rank: rankText(row?.rank, ranks),
      };
    });
  return {
    procurement,
    stages: procurementWorkStages(state, procurementId, extras),
    vendors,
    oe: documents.find((d) => d.kind === "OE"),
    hea,
    deviations: results.filter((s) => s.module === "PRICE_DEVIATION"),
    events: newestFirst(
      state.events.filter((e) => e.procurementId === procurementId),
      (e) => e.createdAt,
    ),
  };
}

/** The rows of the list: searched by name, number, fungsi, Vendor and document names. */
export function procurementListItems(
  state: ProcurementData,
  search: string,
  sort: ProcurementSort,
  extras: WorkStageExtras = {},
): ProcurementListItem[] {
  const needle = search.trim().toLocaleLowerCase("id-ID");
  const lastActivity = new Map(state.procurements.map((p) => [p.id, p.createdAt]));
  for (const event of state.events) {
    const id = event.procurementId;
    if (id && lastActivity.has(id) && lastActivity.get(id)! < event.createdAt)
      lastActivity.set(id, event.createdAt);
  }
  const byName = (a: Procurement, b: Procurement) => a.name.localeCompare(b.name, "id");
  const ordered = [...state.procurements].sort((a, b) =>
    sort === "nama"
      ? byName(a, b)
      : lastActivity.get(b.id)!.localeCompare(lastActivity.get(a.id)!) || byName(a, b),
  );
  return ordered.flatMap((procurement) => {
    const vendors = state.vendors.filter((v) => v.procurementId === procurement.id);
    const documents = currentDocuments(state, procurement.id);
    const text = [
      procurement.name,
      procurement.number,
      procurement.functionName,
      ...vendors.map((v) => v.name),
      ...state.documents.filter((d) => d.procurementId === procurement.id).map((d) => d.name),
    ]
      .join(" ")
      .toLocaleLowerCase("id-ID");
    if (needle && !text.includes(needle)) return [];
    return [
      {
        id: procurement.id,
        name: procurement.name,
        number: procurement.number,
        vendorCount: vendors.length,
        stages: procurementWorkStages(state, procurement.id, extras),
        pending: documents.filter((d) => d.status !== "CONFIRMED").length,
      },
    ];
  });
}
