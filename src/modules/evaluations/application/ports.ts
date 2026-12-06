import type { Snapshot } from "../domain/models";
import type { BeritaAcara } from "./berita-acara";

/** What a download made from a Hasil Evaluasi was: the Excel report, or a Berita Acara. */
export type ExportKind = "EXCEL" | "BERITA_ACARA";

export interface EvaluationsGateway {
  /** Notes a download in Riwayat Aktivitas; without a kind it was the Excel report. */
  recordExport(snapshotId: string, kind?: ExportKind): Promise<void>;
}

export interface SnapshotExporter {
  download(snapshot: Snapshot, procurement: { name: string; number: string }): Promise<void>;
  previewHEA?(
    snapshot: Snapshot,
    procurement: { name: string; number: string },
  ): Promise<Uint8Array>;
  /** Writes the Berita Acara as a Word file and downloads it under that name. */
  downloadBeritaAcara?(content: BeritaAcara, filename: string): Promise<void>;
}
