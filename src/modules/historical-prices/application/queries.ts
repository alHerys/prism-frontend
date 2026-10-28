import type { ReadStore } from "../../../shared/kernel/read-store";
import type { HistoricalItem } from "../domain/models";
import type { Estimate } from "../domain/models";
import type { Procurement } from "../../procurement/domain/models";
import type { DocumentRecord } from "../../documents/domain/models";

export interface HistoricalPricesData {
  readonly historicalItems: readonly HistoricalItem[];
  readonly estimates: readonly Estimate[];
  readonly procurements: readonly Procurement[];
  readonly documents: readonly DocumentRecord[];
}
export type HistoricalPricesQueries = ReadStore<HistoricalPricesData>;
