import type { ReadStore } from "../../../shared/kernel/read-store";
import type { Snapshot } from "../domain/models";
import type { Activity } from "../domain/models";
import type { Procurement } from "../../procurement/domain/models";

export interface EvaluationsData {
  readonly snapshots: readonly Snapshot[];
  readonly events: readonly Activity[];
  readonly procurements: readonly Procurement[];
}
export type EvaluationsQueries = ReadStore<EvaluationsData>;

/**
 * The latest Hasil Evaluasi HEA of a Pengadaan, by the time it was made. Tahap Kerja and Berita
 * Acara both read it, so they agree on when a Berita Acara can be made.
 */
export function latestHEAResult(
  snapshots: readonly Snapshot[],
  procurementId: string,
): Snapshot | undefined {
  return snapshots
    .filter((s) => s.procurementId === procurementId && s.module === "HEA")
    .reduce<Snapshot | undefined>(
      (latest, s) =>
        !latest || Date.parse(s.createdAt) > Date.parse(latest.createdAt) ? s : latest,
      undefined,
    );
}
