import type { Workbook } from "exceljs";
import type { AuditSheet } from "../application/audit-report";

export function addAuditWorksheet(workbook: Workbook, { name, headers, rows }: AuditSheet) {
  const ws = workbook.addWorksheet(name);
  ws.columns = headers.map((header, i) => ({
    header,
    key: String(i),
    width:
      headers.length === 2
        ? i === 0
          ? 48
          : 78
        : header === "Sumber" || header === "Vendor" || header === "Uraian"
          ? 42
          : 30,
  }));
  rows.forEach((row) => ws.addRow(row));
  ws.views = [{ state: "frozen", ySplit: 1 }];
  ws.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: Math.max(1, rows.length + 1), column: headers.length },
  };
  ws.getRow(1).height = 30;
  ws.getRow(1).eachCell((cell) => {
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF006CB8" },
    };
    cell.font = {
      name: "Arial",
      size: 11,
      bold: true,
      color: { argb: "FFFFFFFF" },
    };
    cell.alignment = { vertical: "middle", wrapText: true };
  });
  ws.eachRow((row, index) => {
    if (index === 1) return;
    let height = 30;
    row.eachCell((cell) => {
      height = Math.max(height, Math.ceil(String(cell.value || "").length / 55) * 16 + 8);
    });
    row.height = height;
    row.eachCell((cell) => {
      cell.font = { name: "Arial", size: 11, color: { argb: "FF1E293B" } };
      cell.alignment = { vertical: "top", wrapText: true };
      cell.border = {
        bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
      };
      if (index % 2 === 0)
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FFF6F8FA" },
        };
    });
  });
  ws.pageSetup = {
    orientation: "landscape",
    paperSize: 9,
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
  };
  return ws;
}
