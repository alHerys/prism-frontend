export interface PreparedSpreadsheet {
  id: string;
  name: string;
  sheets: { id: string; name: string; rows: number }[];
}
