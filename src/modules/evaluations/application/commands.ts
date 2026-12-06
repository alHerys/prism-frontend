import type { Snapshot } from "../domain/models";
export interface EvaluationsUseCases {
  previewHEA(snapshot: Snapshot): Promise<Uint8Array>;
  exportSnapshot(snapshot: Snapshot): Promise<void>;
  /** Downloads the Berita Acara of the latest Hasil Evaluasi HEA of a Pengadaan, when complete. */
  downloadBeritaAcara(procurementId: string): Promise<void>;
}
