import type { DocumentRecord } from "../../documents/domain/models";
import type { Estimate } from "../domain/models";
import type { EstimateRequest } from "../domain/estimate-aid";
import type { BinarySource } from "../../../shared/kernel/binary-source";
import type { Snapshot } from "../../evaluations/domain/models";
import type { OeNode, OeStatus } from "../domain/oe-workspace";

export interface HistoricalPricesGateway {
  /**
   * Reads an OE Historis with the OE reader into a Draft that belongs to no Pengadaan. A file whose
   * contents are already in Bank Data OE is refused.
   */
  uploadHistorical(file: BinarySource, progress: (label: string) => void): Promise<DocumentRecord>;
  setHistoricalMetadata(
    id: string,
    input: {
      functionName: string;
      period: string;
    },
    expectedRevision: number,
  ): Promise<DocumentRecord>;
  /** Confirms an OE Historis Draft; its source warnings need acknowledging. */
  confirmHistorical(
    id: string,
    expectedRevision: number,
    acknowledged: boolean,
  ): Promise<DocumentRecord>;
  publishHistory(id: string, expectedRevision: number): Promise<DocumentRecord>;
  setComparable(id: string, value: boolean): Promise<void>;
  /**
   * Bantuan Estimasi from every Referensi Historis in Bank Data OE. Without a matching reference
   * it is refused with INSUFFICIENT_DATA.
   */
  estimate(input: EstimateRequest): Promise<Estimate>;
  createBankSnapshot(referenceIds: string[]): Promise<Snapshot>;
  /**
   * Keeps the OE Workspace tree of a Pengadaan in the browser. Without a Draft an empty tree keeps
   * nothing and the status stays Belum ada; the first work starts the Draft. A Pengadaan whose OE
   * is uploaded, or whose OE is Selesai, is refused.
   */
  saveWorkspaceDraft(procurementId: string, tree: readonly OeNode[]): Promise<OeStatus>;
  /** Deletes the Draft; the OE goes back to Belum ada. */
  discardWorkspaceDraft(procurementId: string): Promise<void>;
}
