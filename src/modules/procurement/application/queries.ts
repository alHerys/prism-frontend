import type { ReadStore } from "../../../shared/kernel/read-store";
import type { Procurement } from "../domain/models";
import type { Vendor } from "../domain/models";
import type { DocumentRecord } from "../../documents/domain/models";
import type { Snapshot } from "../../evaluations/domain/models";
import type { Activity } from "../../evaluations/domain/models";

export interface ProcurementData {
  readonly procurements: readonly Procurement[];
  readonly vendors: readonly Vendor[];
  readonly documents: readonly DocumentRecord[];
  readonly snapshots: readonly Snapshot[];
  readonly events: readonly Activity[];
}
export type ProcurementQueries = ReadStore<ProcurementData>;
