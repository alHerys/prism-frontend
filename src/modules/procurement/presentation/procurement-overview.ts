import type { ProcurementData } from "../application/queries";
import { matchFungsi } from "../../../shared/kernel/fungsi";
import { procurementWorkStages } from "../application/stage";
import type { WorkStageExtras, WorkStages } from "../application/stage";
import type { Procurement, Vendor } from "../domain/models";
import type { DocumentRecord } from "../../documents/domain/models";
import type { Activity, Snapshot } from "../../evaluations/domain/models";

/**
 * Terbaru, A–Z, or Per Fungsi: grouped by Fungsi, Terbaru inside each group. Each is its value
 * in `?urut=`, where no value means Terbaru.
 */
export const PROCUREMENT_SORTS = ["terbaru", "nama", "fungsi"] as const;
export type ProcurementSort = (typeof PROCUREMENT_SORTS)[number];

export interface ProcurementListItem {
  id: string;
  name: string;
  functionName: string;
}

/** The Pengadaan of one Fungsi, in the order of the list. */
export interface ProcurementGroup {
  functionName: string;
  items: ProcurementListItem[];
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
  const hea = newestFirst(
    state.snapshots.filter((s) => s.procurementId === procurementId && s.module === "HEA"),
    (s) => s.createdAt,
  )[0];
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
): ProcurementListItem[] {
  const needle = search.trim().toLocaleLowerCase("id-ID");
  const lastActivity = new Map(state.procurements.map((p) => [p.id, p.createdAt]));
  for (const event of state.events) {
    const id = event.procurementId;
    if (id && lastActivity.has(id) && lastActivity.get(id)! < event.createdAt)
      lastActivity.set(id, event.createdAt);
  }
  const byName = (a: Procurement, b: Procurement) => a.name.localeCompare(b.name, "id");
  // Per Fungsi keeps Terbaru inside its groups.
  const ordered = [...state.procurements].sort((a, b) =>
    sort === "nama"
      ? byName(a, b)
      : lastActivity.get(b.id)!.localeCompare(lastActivity.get(a.id)!) || byName(a, b),
  );
  return ordered.flatMap((procurement) => {
    const vendors = state.vendors.filter((v) => v.procurementId === procurement.id);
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
    return [{ id: procurement.id, name: procurement.name, functionName: procurement.functionName }];
  });
}

/**
 * Per Fungsi: the items grouped by Fungsi, keeping their order inside each group. Groups come in
 * the order of their first item, so Terbaru items put the Fungsi with the newest Pengadaan first.
 * A name outside the 15 Fungsi is a group of its own.
 */
export function procurementGroups(items: readonly ProcurementListItem[]): ProcurementGroup[] {
  const groups = new Map<string, ProcurementGroup>();
  for (const item of items) {
    const functionName = matchFungsi(item.functionName) ?? item.functionName.trim();
    const group = groups.get(functionName) ?? { functionName, items: [] };
    group.items.push(item);
    groups.set(functionName, group);
  }
  return [...groups.values()];
}
