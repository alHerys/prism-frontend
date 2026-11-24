import type { DocumentRecord } from "../../documents/domain/models";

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
