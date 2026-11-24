import type { UploadInput } from "../../../modules/documents/domain/models";
import type { Procurement, Vendor } from "../../../modules/procurement/domain/models";
import type { DocumentRecord } from "../../../modules/documents/domain/models";
import type { HistoricalItem, Estimate } from "../../../modules/historical-prices/domain/models";
import type { Snapshot, Activity } from "../../../modules/evaluations/domain/models";

export interface LocalState {
  procurements: Procurement[];
  vendors: Vendor[];
  documents: LocalDocumentRecord[];
  snapshots: Snapshot[];
  historicalItems: HistoricalItem[];
  events: Activity[];
  estimates: Estimate[];
  /**
   * Bank Data OE as the server counts it. The server runtime keeps only the Referensi Historis an
   * estimate brought; without it the count and Satuan come from `historicalItems`.
   */
  bankSummary?: { referenceCount: number; units: string[] };
}

export type LocalDocumentRecord = Omit<DocumentRecord, "sourceId"> & { fixtureId: string };
export type LocalUploadInput = Omit<UploadInput, "sourceId"> & { fixtureId: string };

/** A session with no records at all, as PRISM opens when it is connected to the server. */
export function emptyLocalState(): LocalState {
  return {
    procurements: [],
    vendors: [],
    documents: [],
    snapshots: [],
    historicalItems: [],
    events: [],
    estimates: [],
  };
}
