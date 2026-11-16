import type { DocumentRecord } from "../../documents/domain/models";
import type { HistoricalItem } from "../domain/models";

export type HistoricalDocumentState = "published" | "confirmed" | "draft";

export const historicalDocumentStates: readonly HistoricalDocumentState[] = [
  "published",
  "confirmed",
  "draft",
];

export const historicalDocumentStateLabel: Record<HistoricalDocumentState, string> = {
  published: "Dipublikasikan",
  confirmed: "Terkonfirmasi",
  draft: "Draft",
};

export interface ReferenceCount {
  label: string;
  count: number;
}

export interface HistoricalLibrary {
  /** Every current historical OE document, whatever its state. */
  total: number;
  counts: Record<HistoricalDocumentState, number>;
  /** Documents still to finish: not yet published, oldest upload first. */
  open: { document: DocumentRecord; state: HistoricalDocumentState }[];
}

export const historicalDocumentState = (document: DocumentRecord): HistoricalDocumentState =>
  document.published ? "published" : document.status === "CONFIRMED" ? "confirmed" : "draft";

export function historicalLibrary(documents: readonly DocumentRecord[]): HistoricalLibrary {
  const current = documents.filter(
    (document) =>
      document.kind === "HISTORICAL_OE" && !document.supersededBy && !document.removedAt,
  );
  const counts: Record<HistoricalDocumentState, number> = { published: 0, confirmed: 0, draft: 0 };
  const open: HistoricalLibrary["open"] = [];
  for (const document of current) {
    const state = historicalDocumentState(document);
    counts[state] += 1;
    if (state !== "published") open.push({ document, state });
  }
  return { total: current.length, counts, open };
}

/** Number of references per value, most first, then alphabetical. */
export function countReferences(
  items: readonly HistoricalItem[],
  pick: (item: HistoricalItem) => string,
): ReferenceCount[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    const label = pick(item).trim() || "–";
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "id-ID"));
}
