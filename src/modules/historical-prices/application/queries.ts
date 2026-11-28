import type { ReadStore } from "../../../shared/kernel/read-store";
import type { HistoricalItem } from "../domain/models";
import type { Estimate } from "../domain/models";
import type { Procurement } from "../../procurement/domain/models";
import type { DocumentRecord } from "../../documents/domain/models";
import type { OeWorkspaceDraft } from "../domain/oe-workspace";

export interface HistoricalPricesData {
  readonly historicalItems: readonly HistoricalItem[];
  /** Every Referensi Historis in Bank Data OE, and their Satuan. */
  readonly referenceCount: number;
  readonly units: readonly string[];
  readonly estimates: readonly Estimate[];
  readonly procurements: readonly Procurement[];
  readonly documents: readonly DocumentRecord[];
  /** OE Workspace Drafts: in the browser in the mock runtime, from the server otherwise. */
  readonly workspaceDrafts: readonly OeWorkspaceDraft[];
}
export type HistoricalPricesQueries = ReadStore<HistoricalPricesData>;
