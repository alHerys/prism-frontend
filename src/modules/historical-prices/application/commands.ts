import type { Snapshot } from "../../evaluations/domain/models";
import type { DocumentsUseCases } from "../../documents/application/commands";
import type { HistoricalPricesGateway } from "./ports";
import type { ReadStore } from "../../../shared/kernel/read-store";
import type { DocumentRecord } from "../../documents/domain/models";
import type { HistoricalFolderState } from "../domain/historical-folder";
import type { OeNode, OeStatus, OeWorkbook } from "../domain/oe-workspace";
import type { UnitPrice } from "../domain/oe-workspace-prices";

/** "Link Google Drive" in "Tambah OE Historis"; its state is the open dialog's. */
export interface HistoricalFolderUseCases extends ReadStore<HistoricalFolderState> {
  /**
   * Changes the link; an error or check of the previous link disappears. Not while checking or
   * taking.
   */
  edit(link: string): void;
  /** Checks the link. Does nothing without a link or while a check runs. */
  check(): Promise<void>;
  /** Stops a running check; the link stays and no error shows. */
  cancel(): void;
  /** Forgets the link and any check, as the dialog closes. Not while taking. */
  reset(): void;
  /**
   * "Ambil N berkas": every OE not yet in Bank Data OE becomes a Draft OE Historis, all or nothing.
   * On failure nothing is kept and the preview stays with the reason.
   */
  take(): Promise<DocumentRecord[] | undefined>;
}
export interface HistoricalPricesUseCases {
  exportReferences(ids: string[]): Promise<Snapshot>;
  uploadHistorical: HistoricalPricesGateway["uploadHistorical"];
  historicalMaxBytes: HistoricalPricesGateway["historicalMaxBytes"];
  /** Only where Drive can be read for OE Historis (the mock runtime). */
  folder?: HistoricalFolderUseCases;
  confirmDocument: HistoricalPricesGateway["confirmHistorical"];
  /** Original files, to open the source of a Referensi Historis. */
  availableSources: DocumentsUseCases["availableSources"];
  setHistoricalMetadata: HistoricalPricesGateway["setHistoricalMetadata"];
  publishHistory: HistoricalPricesGateway["publishHistory"];
  setComparable: HistoricalPricesGateway["setComparable"];
  estimate: HistoricalPricesGateway["estimate"];
  unitPriceAids: HistoricalPricesGateway["unitPriceAids"];
  createBankSnapshot: HistoricalPricesGateway["createBankSnapshot"];
  saveWorkspaceDraft: HistoricalPricesGateway["saveWorkspaceDraft"];
  discardWorkspaceDraft: HistoricalPricesGateway["discardWorkspaceDraft"];
  /** "Ekspor Excel": downloads the OE as an XLSX named after the Pengadaan number. */
  exportOe(oe: OeWorkbook): Promise<void>;
  /**
   * "Selesaikan OE": with every Item priced as `prices` shows, writes the OE file as Ekspor Excel
   * does, puts it in as the confirmed OE Pengadaan through the OE upload, and makes the Workspace
   * Selesai. Refused while an Item has no harga, and for an OE that is uploaded or Selesai.
   */
  finishOe(input: {
    procurement: OeWorkbook["procurement"] & { id: string };
    tree: readonly OeNode[];
    prices: Readonly<Record<string, UnitPrice | undefined>>;
  }): Promise<OeStatus>;
}
