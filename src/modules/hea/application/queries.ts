import type { ReadStore } from "../../../shared/kernel/read-store";
import type { DocumentRecord } from "../../documents/domain/models";
import type { Vendor } from "../../procurement/domain/models";
import type { Snapshot } from "../../evaluations/domain/models";
import type { SavedScenario } from "./what-if";

export interface HEAData {
  readonly documents: readonly DocumentRecord[];
  readonly vendors: readonly Vendor[];
  readonly snapshots: readonly Snapshot[];
  /** Skenario Tersimpan of every Pengadaan, newest first. */
  readonly scenarios: readonly SavedScenario[];
}
export type HEAQueries = ReadStore<HEAData>;
