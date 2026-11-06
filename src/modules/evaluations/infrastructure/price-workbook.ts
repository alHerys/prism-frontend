import type ExcelJS from "exceljs";
import type {
  PriceDeviationReport,
  PriceDeviationReportRow,
  PriceReportTotals,
} from "./price-deviation-report";
import { priceReportLayout as layout } from "./price-report-layout";
import { priceReportNumber } from "./price-report-number";
import { priceRowStyles, type PriceRowStyle } from "./price-report-styles";

const black = { argb: "FF000000" };
const thin: ExcelJS.Border = { style: "thin", color: black };
const medium: ExcelJS.Border = { style: "medium", color: black };
const hair: ExcelJS.Border = { style: "hair", color: black };
const fill = (argb: string): ExcelJS.Fill => ({
  type: "pattern",
  pattern: "solid",
  fgColor: { argb },
});

const edgeStyle: Record<string, ExcelJS.Border | undefined> = {
  n: undefined,
  h: hair,
  t: thin,
  m: medium,
};

/** Fill, bold and edges of one line, copied from the reference's dominant pattern. */
function applyRowStyle(sheet: ExcelJS.Worksheet, row: number, kind: PriceRowStyle) {
  priceRowStyles[kind].forEach((spec, index) => {
    const [rgb, bold, edges] = spec.split("|");
    const cell = sheet.getCell(row, index + 1);
    if (rgb) cell.fill = fill(`FF${rgb}`);
    cell.font = { name: "Arial", size: 9, ...cell.font, bold: bold === "1", color: black };
    cell.border = {
      top: edgeStyle[edges[0]],
      bottom: edgeStyle[edges[1]],
      left: edgeStyle[edges[2]],
      right: edgeStyle[edges[3]],
    };
  });
}

/** Neighbouring cells share an edge; draw the stronger of the two on both sides. */
function shareEdges(sheet: ExcelJS.Worksheet, lastRow: number) {
  const rank = { hair: 1, thin: 2, medium: 3 } as Record<string, number>;
  const stronger = (a?: Partial<ExcelJS.Border>, b?: Partial<ExcelJS.Border>) =>
    (rank[a?.style ?? ""] ?? 0) >= (rank[b?.style ?? ""] ?? 0) ? a : b;
  for (let row = 7; row <= lastRow; row++)
    for (let column = 1; column <= layout.columnCount; column++) {
      const cell = sheet.getCell(row, column);
      // Neighbours outside A:AC and below the footer are never created.
      if (row < lastRow) {
        const below = sheet.getCell(row + 1, column);
        const bottom = stronger(cell.border?.bottom, below.border?.top);
        cell.border = { ...cell.border, bottom };
        below.border = { ...below.border, top: bottom };
      }
      if (column < layout.columnCount) {
        const right = sheet.getCell(row, column + 1);
        const side = stronger(cell.border?.right, right.border?.left);
        cell.border = { ...cell.border, right: side };
        right.border = { ...right.border, left: side };
      }
    }
}

function lineStyle(item: PriceDeviationReportRow): PriceRowStyle {
  const priced = item.components.length > 0;
  const level = item.level;
  if (item.kind === "TITLE" && level === 0) return "BAB";
  const dash = item.kind === "NOTE" || !item.number;
  if (level === undefined) return "ITEM_A_res";
  if (dash) return priced ? "DASH_res" : "DASH_nores";
  if (level <= 1) return priced ? "ITEM_A_res" : "ITEM_A_nores";
  return priced ? "NUM_B_res" : "NUM_B_nores";
}

function addHeaders(sheet: ExcelJS.Worksheet) {
  for (const header of layout.headers) {
    sheet.mergeCells(header.range);
    const cell = sheet.getCell(header.range.split(":")[0]);
    const group = Number(cell.row) === 7 && Number(cell.col) >= 14;
    cell.value = header.label;
    cell.font = {
      name: group ? "Aptos Narrow" : "Arial",
      size: group ? 14 : cell.address === "Z8" || cell.address === "AB8" ? 12 : 9,
      bold: true,
      color: black,
    };
    cell.fill = fill(layout.colors[header.color]);
    cell.alignment = { horizontal: "center", vertical: "middle" };
    cell.border = { top: medium, bottom: thin, left: medium, right: medium };
  }
  for (let column = 14; column <= layout.columnCount; column++) {
    const cell = sheet.getCell(9, column);
    cell.value = column % 2 === 0 ? "MATERIAL" : "JASA";
    cell.font = { name: "Arial", size: 9, bold: true, color: black };
    cell.alignment = { horizontal: "center", vertical: "middle" };
    cell.fill = fill(
      column < 18
        ? layout.colors.oeDetail
        : column < 22
          ? layout.colors.initialDetail
          : column < 26
            ? layout.colors.offerDetail
            : layout.colors.comparisonDetail,
    );
    cell.border = { left: thin, right: thin, bottom: medium };
  }
  sheet.getRow(6).height = 18.6;
  sheet.getRow(7).height = 18.95;
  sheet.getRow(8).height = 15.6;
  sheet.getRow(9).height = 15.95;
}

function styleDataRow(sheet: ExcelJS.Worksheet, row: number) {
  sheet.getRow(row).height = 14.45;
  for (let column = 1; column <= layout.columnCount; column++) {
    const cell = sheet.getCell(row, column);
    const comparison = column >= 26;
    cell.font = {
      name: comparison ? "Aptos Narrow" : "Arial",
      size: comparison ? 12 : 9,
      color: black,
    };
    cell.alignment = { vertical: "middle", horizontal: column < 12 ? "left" : "right" };
    cell.border =
      column < 12
        ? { top: hair, bottom: hair, left: column === 1 ? medium : column === 2 ? thin : undefined }
        : {
            top: comparison ? undefined : hair,
            bottom: comparison ? undefined : hair,
            left: [14, 18, 22, 26, 27, 28, 29].includes(column) ? medium : thin,
            right: [17, 21, 23, 25, 26, 27, 28, 29].includes(column) ? medium : thin,
          };
    if (column >= 14 && column <= 25)
      cell.numFmt = column <= 17 ? layout.formats.accounting2 : layout.formats.accounting;
    if (column === 26 || column === 27) cell.numFmt = layout.formats.percent;
    if (column === 12) cell.numFmt = layout.formats.accounting2;
  }
}

/** Places one line the way the reference does: A for Bab and item numbers, B for deeper numbers. */
function addLine(sheet: ExcelJS.Worksheet, row: number, item: PriceDeviationReportRow) {
  const level = item.level;
  if (level === undefined) {
    // Results saved without structure stay a plain list: description in B.
    sheet.getCell(row, 2).value = item.description ?? null;
  } else if (item.number && level <= 1) {
    sheet.getCell(row, 1).value = item.number;
    sheet.getCell(row, 2).value = item.description ?? null;
  } else {
    sheet.getCell(row, 2).value = item.number ?? "-";
    sheet.getCell(row, 3).value = item.description ?? null;
  }
  if (item.kind === "TITLE" && level === 0)
    for (const column of [1, 2])
      sheet.getCell(row, column).font = { name: "Arial", size: 9, bold: true, color: black };
  if (item.volume !== undefined) writeDecimal(sheet, row, 12, item.volume);
  sheet.getCell(row, 13).value = item.unit ?? null;
  sheet.getCell(row, 13).alignment = { horizontal: "left", vertical: "middle" };
  for (const component of item.components) {
    const side = component.category === "MATERIAL" ? 0 : 1;
    writeDecimal(sheet, row, 14 + side, component.oe);
    writeDecimal(sheet, row, 16 + side, component.oeTotal);
    writeDecimal(sheet, row, 22 + side, component.offer);
    writeDecimal(sheet, row, 24 + side, component.offerTotal);
    writeDecimal(sheet, row, 26 + side, component.ratio);
    sheet.getCell(row, 28 + side).value = component.classification ?? null;
    sheet.getCell(row, 28 + side).alignment = { horizontal: "left", vertical: "middle" };
  }
}

function writeDecimal(
  sheet: ExcelJS.Worksheet,
  row: number,
  column: number,
  value: string | undefined,
) {
  const cell = sheet.getCell(row, column);
  const representation = priceReportNumber(value);
  cell.value = representation;
  // The exact-text fallback may exceed a normal price cell. Wrap it rather than
  // clipping digits or shrinking the template's font to disguise precision loss.
  if (typeof representation === "string") {
    cell.alignment = { ...cell.alignment, wrapText: true };
    const lines = Math.ceil(representation.length / Math.floor(layout.widths[column - 1]));
    sheet.getRow(row).height = Math.max(sheet.getRow(row).height ?? 14.45, lines * 14.45);
  }
}

function writeTotals(sheet: ExcelJS.Worksheet, row: number, totals: PriceReportTotals) {
  writeDecimal(sheet, row, 16, totals.oe.MATERIAL);
  writeDecimal(sheet, row, 17, totals.oe.SERVICE);
  writeDecimal(sheet, row, 24, totals.offer.MATERIAL);
  writeDecimal(sheet, row, 25, totals.offer.SERVICE);
}

function addSubtotal(sheet: ExcelJS.Worksheet, row: number, totals?: PriceReportTotals) {
  for (let column = 1; column <= 25; column++) {
    const cell = sheet.getCell(row, column);
    cell.fill = fill(
      column < 18
        ? layout.colors.subtotal
        : column < 22
          ? layout.colors.initialDetail
          : layout.colors.offerDetail,
    );
    cell.font = { name: "Arial", size: 9, bold: true, color: black };
    cell.border = {
      top: medium,
      bottom: medium,
      left: column === 1 ? medium : column >= 12 ? thin : undefined,
      right: column === 25 ? medium : undefined,
    };
    cell.alignment = {
      vertical: "middle",
      horizontal: column >= 2 && column <= 11 ? "centerContinuous" : "right",
    };
    cell.numFmt = column <= 17 ? layout.formats.accounting2 : layout.formats.accounting;
  }
  sheet.getCell(row, 2).value = "SUBTOTAL";
  applyRowStyle(sheet, row, "SUBTOTAL");
  sheet.getRow(row).height = 15;
  if (totals) writeTotals(sheet, row, totals);
}

/** Totals follow the reference; profit, rounding and the spelled-out amount depend on
 * rates the saved result does not carry, so those rows keep their labels only. */
function addFooter(sheet: ExcelJS.Worksheet, start: number, report: PriceDeviationReport) {
  layout.footerLabels.forEach((label, index) => {
    const row = start + index;
    sheet.getRow(row).height = index >= 4 ? 15 : 14.45;
    for (let column = 1; column <= 25; column++) {
      const cell = sheet.getCell(row, column);
      cell.font = { name: "Arial", size: column >= 16 ? 11 : 10, bold: true, color: black };
      cell.alignment = { vertical: "middle", horizontal: column < 16 ? "left" : "right" };
      cell.border = {
        top: index === 0 ? medium : thin,
        bottom: index === 5 ? medium : thin,
        left: column === 1 ? medium : [16, 17, 18, 22].includes(column) ? thin : undefined,
        right: [17, 21, 25].includes(column) ? thin : undefined,
      };
      cell.numFmt = column <= 17 ? layout.formats.accounting2 : layout.formats.accounting;
    }
    applyRowStyle(sheet, row, `FOOT${index}` as PriceRowStyle);
    sheet.getCell(row, 2).value = index === 0 && report.range ? `${label} ${report.range}` : label;
  });
  if (report.priced) {
    writeTotals(sheet, start, report.totals);
    writeDecimal(sheet, start + 1, 17, report.combined.oe);
    writeDecimal(sheet, start + 1, 25, report.combined.offer);
  }
  return start + layout.footerLabels.length - 1;
}

export function addPriceDeviationWorksheet(
  workbook: ExcelJS.Workbook,
  report: PriceDeviationReport,
) {
  const sheet = workbook.addWorksheet(layout.sheetName, {
    properties: { defaultRowHeight: 14.45 },
  });
  sheet.columns = layout.widths.map((width, index) => ({
    width,
    hidden: index >= 17 && index <= 20,
  }));
  sheet.mergeCells("B5:Y5");
  const identity = sheet.getCell("B5");
  identity.value = `Vendor: ${report.vendor.name}`;
  identity.font = { name: "Arial", size: 11, bold: true, color: black };
  identity.alignment = { vertical: "middle", wrapText: true };
  sheet.getRow(5).height = 28;
  addHeaders(sheet);
  for (const [row, kind] of [
    [7, "HEAD7"],
    [8, "HEAD8"],
    [9, "HEAD9"],
  ] as const)
    applyRowStyle(sheet, row, kind);
  let row = layout.firstDataRow;
  for (const item of report.rows) {
    if (item.kind === "SUBTOTAL") {
      // The reference leaves one empty line above and one below each SUBTOTAL.
      applyRowStyle(sheet, row, "BLANK");
      addSubtotal(sheet, row + 1, report.priced ? item.totals : undefined);
      applyRowStyle(sheet, row + 2, "BLANK");
      row += 3;
      continue;
    }
    styleDataRow(sheet, row);
    const kind = lineStyle(item);
    applyRowStyle(sheet, row, kind);
    sheet.getRow(row).height = kind === "BAB" ? 15 : 15.95;
    addLine(sheet, row, item);
    row++;
  }
  const lastRow = addFooter(sheet, row, report);
  shareEdges(sheet, lastRow);
  sheet.views = [{ state: "normal", style: "pageBreakPreview", zoomScale: 57 }];
  sheet.pageSetup = {
    orientation: "portrait",
    paperSize: 9,
    scale: 20,
    fitToPage: false,
    printArea: `A5:AC${lastRow}`,
    margins: { left: 0.7, right: 0.7, top: 0.75, bottom: 0.75, header: 0.3, footer: 0.3 },
  };
  return sheet;
}
