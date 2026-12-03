import type { SpreadsheetSheet } from "../domain/spreadsheet";

export interface PreparedSpreadsheet {
  id: string;
  name: string;
  /** The detail tables found, in workbook order; `table` is the table as read. */
  sheets: { id: string; name: string; rows: number; table: SpreadsheetSheet }[];
  /** The table the reader chose, offered first; absent where the Evaluator picks one. */
  sheetId?: string;
}

/**
 * The code `prepare` rejects with when the file was not read this time; preparing the same file
 * again may read it.
 */
export const SPREADSHEET_NOT_READ = "SPREADSHEET_NOT_READ";

/** A step of the server's reading, as it reports it (data-contracts §22.9). */
export type ReadingStep = "OPEN" | "STORED" | "READ" | "CHECK";

/**
 * News of a reading: `done` of the `parts` requests answered, and `seconds`, a rough estimate of
 * the whole reading.
 */
export interface ReadingProgress {
  step: ReadingStep;
  done: number;
  parts: number;
  seconds: number;
}

/** What a caller of `prepare` may follow and stop, where the reader reports its steps. */
export interface ReadingWatch {
  signal?: AbortSignal;
  onProgress?: (progress: ReadingProgress) => void;
}
