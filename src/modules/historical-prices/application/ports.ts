import type { DocumentRecord } from "../../documents/domain/models";
import type { EstimateOutcome } from "../domain/models";
import type { EstimateRequest } from "../domain/estimate-aid";
import type { BinarySource } from "../../../shared/kernel/binary-source";
import type { Snapshot } from "../../evaluations/domain/models";
import type { OeNode, OeStatus, OeWorkbook } from "../domain/oe-workspace";
import type { FolderCheckProgress } from "../../../shared/kernel/drive-folder";
import type { HistoricalFolderCheck } from "../domain/historical-folder";
import type { AidRequest, FinishedOe, UnitPriceAid } from "../domain/oe-workspace-prices";
import type { DocumentsUseCases } from "../../documents/application/commands";

/** An OE table as the OE reader reads a file. */
type OeSheet = Awaited<
  ReturnType<DocumentsUseCases["prepareOwnerEstimate"]>
>["sheets"][number]["table"];

export interface HistoricalPricesGateway {
  /**
   * Reads an OE Historis with the OE reader into a Draft that belongs to no Pengadaan. A file whose
   * contents are already in Bank Data OE is refused.
   */
  uploadHistorical(file: BinarySource, progress: (label: string) => void): Promise<DocumentRecord>;
  /**
   * Set where the server reads OE Historis: it takes .xlsx, .xlsm and .xls up to this many bytes.
   * Absent: .xlsx up to 10 MiB.
   */
  readonly historicalMaxBytes?: number | undefined;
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
   * Bantuan Estimasi from every Referensi Historis in Bank Data OE, kept when the references used
   * give a price. When the words find fewer than 3, the Acuan Mirip come too: unused until
   * `useSimilar` asks for them. Refused with INSUFFICIENT_DATA when neither the words nor the
   * meaning find a reference and nothing failed.
   */
  estimate(input: EstimateRequest): Promise<EstimateOutcome>;
  /**
   * Bantuan Estimasi per satuan for the Item Pekerjaan of an OE Workspace, in request order, from
   * the same Referensi Historis and rule as `estimate`. Nothing is kept.
   */
  unitPriceAids(requests: readonly AidRequest[]): Promise<UnitPriceAid[]>;
  createBankSnapshot(referenceIds: string[]): Promise<Snapshot>;
  /**
   * Keeps the OE Workspace tree of a Pengadaan. Without a Draft an empty tree keeps
   * nothing and the status stays Belum ada; the first work starts the Draft. A Pengadaan whose OE
   * is uploaded, or whose OE is Selesai, is refused.
   */
  saveWorkspaceDraft(procurementId: string, tree: readonly OeNode[]): Promise<OeStatus>;
  /** Deletes the Draft; the OE goes back to Belum ada. */
  discardWorkspaceDraft(procurementId: string): Promise<void>;
  /**
   * Marks the Draft Selesai once `documentId`, the OE written from it, is the confirmed OE of the
   * Pengadaan. From then on the OE Workspace only reads, with the harga it was finished with.
   */
  finishWorkspaceDraft(
    procurementId: string,
    oe: FinishedOe,
    documentId: string,
  ): Promise<OeStatus>;
  /**
   * Where the server finishes an OE in one step: it keeps the tree, puts the written OE file in as
   * the confirmed OE Pengadaan and makes the Draft Selesai, or changes nothing. Absent where the OE
   * upload and `finishWorkspaceDraft` do it one after another.
   */
  completeWorkspaceDraft?(input: {
    procurementId: string;
    oe: FinishedOe;
    fileName: string;
    bytes: Uint8Array<ArrayBuffer>;
    /** The written file as the OE reader read it. */
    sheet: OeSheet;
  }): Promise<OeStatus>;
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

/** Writes the OE file of an OE Workspace and hands it to the Evaluator. */
export interface OeWorkbookPort {
  /** The XLSX in the layout of an OE Pertamina, which the OE reader reads back. */
  write(oe: OeWorkbook): Promise<Uint8Array<ArrayBuffer>>;
  download(bytes: Uint8Array<ArrayBuffer>, fileName: string): void;
}
