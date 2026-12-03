import type { BinarySource } from "../../../shared/kernel/binary-source";
import type { DocumentRecord, UploadInput } from "../domain/models";
import type { OEEdit } from "../domain/owner-estimate";

export type { PreparedSpreadsheet as PreparedOE } from "./spreadsheet-ports";
import type { PreparedSpreadsheet as PreparedOE, ReadingWatch } from "./spreadsheet-ports";
export interface OwnerEstimatePort {
  /**
   * Reads the file's detail tables. With a `watch`, a reader that reports its steps tells them and
   * stops when its signal aborts.
   */
  prepare(
    file: BinarySource,
    progress: (label: string) => void,
    watch?: ReadingWatch,
  ): Promise<PreparedOE>;
  /** True where `prepare` reports the reading's steps to a `watch`. */
  readonly reportsSteps?: boolean;
  publish(input: {
    pendingId: string;
    sheetId: string;
    procurementId: string;
    replacement?: UploadInput["replacement"];
  }): Promise<DocumentRecord>;
  release(pendingId: string): void;
  saveAndConfirm(input: {
    documentId: string;
    expectedRevision: number;
    edits: OEEdit[];
    acknowledged: boolean;
  }): Promise<DocumentRecord>;
}
