import type { HistoricalItem } from "../../../modules/historical-prices/domain/models";
import type { LocalDocumentRecord, LocalState } from "../state/state";
import { historicalItemsOf } from "./historical-upload";

/** The year in WIB of an instant, the periode an OE Pengadaan enters Bank Data OE with. */
export const wibYear = (at: string) =>
  String(new Date(Date.parse(at) + 7 * 3_600_000).getUTCFullYear());

/**
 * The Referensi Historis of an OE Pengadaan: while it is the current, confirmed OE of its
 * Pengadaan, each Item Pekerjaan of its table with a Satuan, with the Fungsi of the Pengadaan and
 * the year it was confirmed. Replaced or removed, it has none.
 */
export function procurementOeReferences(
  state: Pick<LocalState, "procurements">,
  document: LocalDocumentRecord,
): HistoricalItem[] {
  if (
    document.kind !== "OE" ||
    document.status !== "CONFIRMED" ||
    document.removedAt ||
    document.supersededBy ||
    !document.ownerEstimate
  )
    return [];
  const procurement = state.procurements.find((p) => p.id === document.procurementId);
  if (!procurement) return [];
  const sheet = document.ownerEstimate.reviewed ?? document.ownerEstimate.candidate;
  const period = wibYear(document.confirmedAt ?? document.uploadedAt);
  return historicalItemsOf(sheet, document).map((item) => ({
    ...item,
    functionName: procurement.functionName,
    period,
  }));
}

/**
 * Every Referensi Historis in Bank Data OE: those of each published OE Historis, kept when it was
 * published, and those of each current, confirmed OE Pengadaan, which always follow its OE. With the
 * server, Bank Data OE is the server's and only what it sent is known here.
 */
export function bankReferences(state: LocalState): HistoricalItem[] {
  if (state.bankSummary) return state.historicalItems;
  return [
    ...state.historicalItems,
    ...state.documents.flatMap((document) => procurementOeReferences(state, document)),
  ];
}
