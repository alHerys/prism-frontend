import type { DocumentRecord } from "../../documents/domain/models";
import type { Estimate } from "../domain/models";
import type { EstimateRequest } from "../domain/estimate-aid";
import type { BinarySource } from "../../../shared/kernel/binary-source";
import type { Snapshot } from "../../evaluations/domain/models";
import type { FolderCheckProgress } from "../../../shared/kernel/drive-folder";
import type { HistoricalFolderCheck } from "../domain/historical-folder";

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
}

/**
 * Reads a Drive folder of OE Historis through PRISM, without a Pengadaan and without keeping the
 * link. Only the main folder is read; `alreadyPresent` marks an OE whose contents are already in
 * Bank Data OE. A check answers READY or FAILED; it rejects only when cancelled or unreadable.
 */
export interface HistoricalDrivePort {
  check(
    link: string,
    requestId: string,
    onProgress?: (progress: FolderCheckProgress) => void,
  ): Promise<HistoricalFolderCheck>;
  cancel(requestId: string): void;
  /**
   * Reads every OE of the check not yet in Bank Data OE into one Draft OE Historis each, all or
   * nothing: when one is refused (not an OE, or already in Bank Data OE), none is kept.
   */
  take(checkId: string): Promise<DocumentRecord[]>;
}
