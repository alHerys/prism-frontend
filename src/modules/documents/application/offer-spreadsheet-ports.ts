import type { BinarySource } from "../../../shared/kernel/binary-source";
import type { DocumentRecord } from "../domain/models";
import type { SpreadsheetEdit } from "../domain/spreadsheet";
import type { PreparedSpreadsheet, ReadingWatch } from "./spreadsheet-ports";

export interface OfferSpreadsheetPort {
  /**
   * Reads the file's detail tables. With a `watch`, a reader that reports its steps tells them and
   * stops when its signal aborts.
   */
  prepare(
    file: BinarySource,
    progress: (label: string) => void,
    watch?: ReadingWatch,
  ): Promise<PreparedSpreadsheet>;
  /** True where `prepare` reports the reading's steps to a `watch`. */
  readonly reportsSteps?: boolean;
  /** The largest workbook `prepare` takes, in bytes; 10 MiB when absent. */
  readonly maxBytes?: number;
  publish(input: {
    pendingId: string;
    sheetId: string;
    procurementId: string;
    vendorId: string;
  }): Promise<DocumentRecord>;
  release(id: string): void;
  saveAndConfirm(input: {
    documentId: string;
    expectedRevision: number;
    edits: SpreadsheetEdit[];
    acknowledged: boolean;
  }): Promise<DocumentRecord>;
}
