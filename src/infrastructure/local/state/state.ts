import type { UploadInput } from "../../../modules/documents/domain/models";
import type { Procurement, Vendor } from "../../../modules/procurement/domain/models";
import type { DocumentRecord } from "../../../modules/documents/domain/models";
import type { HistoricalItem, Estimate } from "../../../modules/historical-prices/domain/models";
import type { Snapshot, Activity } from "../../../modules/evaluations/domain/models";
import type { OeWorkspaceDraft } from "../../../modules/historical-prices/domain/oe-workspace";

export interface LocalState {
  procurements: Procurement[];
  vendors: Vendor[];
  documents: LocalDocumentRecord[];
  snapshots: Snapshot[];
  historicalItems: HistoricalItem[];
  events: Activity[];
  estimates: Estimate[];
  /** OE Workspace Drafts; they live in the browser only, also with the server. */
  workspaceDrafts: OeWorkspaceDraft[];
  /**
   * Bank Data OE as the server counts it. The server runtime keeps only the Referensi Historis an
   * estimate brought; without it the count and Satuan come from `historicalItems`.
   */
  bankSummary?: { referenceCount: number; units: string[] };
}

export type LocalDocumentRecord = Omit<DocumentRecord, "sourceId"> & {
  fixtureId: string;
  /** When an OE Pengadaan was last confirmed; its periode in Bank Data OE is that year. */
  confirmedAt?: string;
};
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
    workspaceDrafts: [],
  };
}
