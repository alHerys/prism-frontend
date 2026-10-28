import type { Vendor } from "../../procurement/domain/models";
import type { ReadStore } from "../../../shared/kernel/read-store";
import type { DocumentRecord } from "../../documents/domain/models";
import type { Snapshot } from "../../evaluations/domain/models";

export interface PriceDeviationData {
  readonly documents: readonly DocumentRecord[];
  readonly vendors: readonly Vendor[];
  readonly snapshots: readonly Snapshot[];
}
export type PriceDeviationQueries = ReadStore<PriceDeviationData>;

export {
  resolvePriceSnapshotScope,
  requirePriceSnapshot,
  currentPriceSources,
} from "../domain/snapshot-scope";
