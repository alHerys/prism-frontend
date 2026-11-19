import type { SpreadsheetSheet } from "../domain/spreadsheet";

export interface PreparedSpreadsheet {
  id: string;
  name: string;
  /** The detail tables found, in workbook order; `table` is the table as read. */
  sheets: { id: string; name: string; rows: number; table: SpreadsheetSheet }[];
}
