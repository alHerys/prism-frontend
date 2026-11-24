import Decimal from "decimal.js";
import ExcelJS from "exceljs";
import type { Alignment, Borders, Fill, Font, Worksheet } from "exceljs";
import JSZip from "jszip";
import type { OeSheetLine, OeWorkbook } from "../../modules/historical-prices/domain/oe-workspace";
import { OE_COLUMNS as C, OE_DETAIL, OE_FILLS } from "./layout";

// Writes OE detail tables in the layout of an OE Pertamina: No, Uraian pekerjaan, Volume, Satuan,
// Harga Satuan and Jumlah Harga Material and Jasa. "Ekspor Excel" of OE Workspace and the synthetic
// OE and Penawaran files use it. Jumlah Harga, SUBTOTAL and TOTAL are formulas whose results are
// stored with them, so a reader that does not calculate still sees every amount.

export const ACCOUNTING = {
  /** OE: two decimals, "-" for zero. */
  oe: '_(* #,##0.00_);_(* \\(#,##0.00\\);_(* "-"??_);_(@_)',
  /** Penawaran: no decimals, "-" for zero. */
  offer: '_(* #,##0_);_(* \\(#,##0\\);_(* "-"_);_(@_)',
};
export type Profile = keyof typeof ACCOUNTING;

export const font = (extra: Partial<Font> = {}): Partial<Font> => ({
  name: "Arial",
  size: 9,
  ...extra,
});
export const solid = (argb: string): Fill => ({
  type: "pattern",
  pattern: "solid",
  fgColor: { argb },
});
const thin = { style: "thin" as const, color: { argb: "FF000000" } };
export const box: Partial<Borders> = { top: thin, left: thin, bottom: thin, right: thin };
const sides: Partial<Borders> = { left: thin, right: thin };
export const center: Partial<Alignment> = {
  horizontal: "center",
  vertical: "middle",
  wrapText: true,
};
/**
 * A Kelompok Pekerjaan below the top: a light fill of theme colour 6, which the OE reader takes
 * as a Kelompok even when nothing is in it yet.
 */
// ExcelJS writes a theme colour's tint, though its types leave it out.
const CATEGORY = {
  type: "pattern",
  pattern: "solid",
  fgColor: { theme: 6, tint: 0.8 },
} as unknown as Fill;

/** A number with the formula that gives it; the result is stored with the formula. */
export interface StoredFormula {
  formula: string;
  result: number;
}
export const formula = (text: string, result: number): StoredFormula => ({
  formula: text,
  result,
});

export function title(sheet: Worksheet, address: string, text: string, size = 11) {
  const cell = sheet.getCell(address);
  cell.value = text;
  cell.font = font({ size, bold: true });
}

/** Kop cells above the table: a title in bold, the rest in plain 10 pt. */
export function kop(
  sheet: Worksheet,
  cells: readonly { address: string; text: string; title?: boolean }[],
) {
  for (const { address, text, title: bold } of cells)
    if (bold) title(sheet, address, text);
    else sheet.getCell(address).value = text;
  for (const { address, title: bold } of cells)
    if (!bold) sheet.getCell(address).font = font({ size: 10 });
}

export function detailHeader(sheet: Worksheet, color: string) {
  const top = OE_DETAIL.headerRow,
    sub = top + 1;
  const ranges: [string, string][] = [
    [`${C.no}${top}:${C.no}${sub}`, "NO."],
    [`${C.bab}${top}:${C.item}${sub}`, "URAIAN PEKERJAAN"],
    [`${C.volume}${top}:${C.volume}${sub}`, "VOLUME"],
    [`${C.unit}${top}:${C.unit}${sub}`, "SAT."],
    [`${C.priceMaterial}${top}:${C.priceServices}${top}`, "HARGA SATUAN"],
    [`${C.amountMaterial}${top}:${C.amountServices}${top}`, "JUMLAH HARGA"],
  ];
  for (const [range, text] of ranges) {
    sheet.mergeCells(range);
    sheet.getCell(range.split(":")[0]).value = text;
  }
  for (const [column, text] of [
    [C.priceMaterial, "MATERIAL"],
    [C.priceServices, "JASA"],
    [C.amountMaterial, "MATERIAL"],
    [C.amountServices, "JASA"],
  ])
    sheet.getCell(`${column}${sub}`).value = text;
  for (const row of [top, sub])
    for (const column of "ABCDEFGHIJ") {
      const cell = sheet.getCell(`${column}${row}`);
      cell.font = font({ bold: true });
      cell.fill = solid(color);
      cell.border = box;
      cell.alignment = center;
    }
}

export function detailColumns(sheet: Worksheet) {
  [8, 3, 3, 52, 9, 7, 16, 16, 19, 19].forEach((width, index) => {
    sheet.getColumn(index + 1).width = width;
  });
  sheet.views = [{ state: "frozen", ySplit: OE_DETAIL.headerRow + 1, showGridLines: false }];
  sheet.pageSetup = {
    paperSize: 9,
    orientation: "landscape",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    printTitlesRow: `${OE_DETAIL.headerRow}:${OE_DETAIL.headerRow + 1}`,
  };
}

/** Jumlah Harga Material and Jasa of a row, as far as it has them. */
export interface DetailAmounts {
  material?: StoredFormula;
  services?: StoredFormula;
}
/** One row of a detail table with its sheet row. */
export type DetailEntry = { row: number; amount?: DetailAmounts } & (
  | /** Bab, or a top Kelompok Pekerjaan: grey, uraian in column B. */
    { kind: "top"; number: string; description: string }
    /** A Kelompok Pekerjaan below the top: bold, uraian in column C. */
  | { kind: "group"; number: string; description: string; category?: boolean }
  /** Keterangan Pekerjaan: italic, no number, no price. */
  | { kind: "note"; description: string }
  | {
      kind: "item";
      number: string;
      description: string;
      volume: number;
      unit: string;
      price: { material?: number; services?: number };
    }
  | { kind: "subtotal"; label: string }
  | { kind: "total"; label: string }
);

/** The rows of a detail table under its header, styled as an OE Pertamina prints them. */
export function writeDetail(sheet: Worksheet, profile: Profile, entries: readonly DetailEntry[]) {
  const money = ACCOUNTING[profile];
  const style = (row: number, fill?: Fill, bold = false) => {
    for (const column of "ABCDEFGHIJ") {
      const cell = sheet.getCell(`${column}${row}`);
      cell.font = font({ bold });
      cell.border = fill ? box : sides;
      if (fill) cell.fill = fill;
      if ("GHIJ".includes(column)) cell.numFmt = money;
    }
    sheet.getCell(`${C.volume}${row}`).numFmt = "#,##0";
    sheet.getCell(`${C.no}${row}`).alignment = { horizontal: "center", vertical: "top" };
    sheet.getCell(`${C.unit}${row}`).alignment = { horizontal: "center" };
  };
  for (const entry of entries) {
    const { row, amount } = entry;
    if (amount?.material) sheet.getCell(`${C.amountMaterial}${row}`).value = amount.material;
    if (amount?.services) sheet.getCell(`${C.amountServices}${row}`).value = amount.services;
    switch (entry.kind) {
      case "subtotal":
      case "total":
        style(row, solid(OE_FILLS.subtotal), true);
        sheet.getCell(`${C.bab}${row}`).value = entry.label;
        break;
      case "top":
        style(row, solid(OE_FILLS.bab), true);
        sheet.getCell(`${C.no}${row}`).value = entry.number;
        sheet.getCell(`${C.bab}${row}`).value = entry.description;
        break;
      case "group":
        style(row, entry.category ? CATEGORY : undefined, true);
        sheet.getCell(`${C.no}${row}`).value = entry.number;
        sheet.getCell(`${C.group}${row}`).value = entry.description;
        break;
      case "note":
        style(row);
        // A Keterangan starts with "-" in the column next to No., like the Pertamina workbooks.
        sheet.getCell(`${C.bab}${row}`).value = "-";
        sheet.getCell(`${C.item}${row}`).value = entry.description;
        sheet.getCell(`${C.item}${row}`).font = font({ italic: true });
        break;
      case "item":
        style(row);
        sheet.getCell(`${C.no}${row}`).value = entry.number;
        sheet.getCell(`${C.item}${row}`).value = entry.description;
        sheet.getCell(`${C.item}${row}`).alignment = { wrapText: true, vertical: "top" };
        sheet.getCell(`${C.volume}${row}`).value = entry.volume;
        // A decimal kuantitas keeps its decimals on screen; a whole one stays "#,##0".
        const places = (String(entry.volume).split(".")[1] ?? "").length;
        if (places) sheet.getCell(`${C.volume}${row}`).numFmt = `#,##0.${"0".repeat(places)}`;
        sheet.getCell(`${C.unit}${row}`).value = entry.unit;
        if (entry.price.material !== undefined)
          sheet.getCell(`${C.priceMaterial}${row}`).value = entry.price.material;
        if (entry.price.services !== undefined)
          sheet.getCell(`${C.priceServices}${row}`).value = entry.price.services;
        break;
    }
  }
}

export function workbook(author: string, at: Date) {
  const book = new ExcelJS.Workbook();
  book.creator = author;
  book.lastModifiedBy = author;
  book.created = at;
  book.modified = at;
  book.calcProperties = { fullCalcOnLoad: true };
  return book;
}

/** ExcelJS stamps the zip entries with the current time; fixed stamps give fixed bytes. */
export async function deterministic(book: ExcelJS.Workbook, at: Date) {
  const written = await JSZip.loadAsync(await book.xlsx.writeBuffer());
  const zip = new JSZip();
  for (const [name, entry] of Object.entries(written.files)) {
    if (entry.dir) continue;
    zip.file(name, await entry.async("uint8array"), { date: at, createFolders: false });
  }
  return zip.generateAsync({
    type: "uint8array",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });
}

type Side = "material" | "services";
const SIDES: readonly Side[] = ["material", "services"];
const AMOUNT_COLUMN = { material: C.amountMaterial, services: C.amountServices } as const;
const PRICE_COLUMN = { material: C.priceMaterial, services: C.priceServices } as const;

/**
 * The detail rows of an OE Workspace: each top Kelompok closes with its SUBTOTAL, then TOTAL.
 * Jumlah Harga is volume × harga satuan, worked out exactly and stored with its formula; an Item
 * without a price keeps empty price and amount cells.
 */
export function workspaceEntries(lines: readonly OeSheetLine[]): DetailEntry[] {
  const entries: DetailEntry[] = [];
  const amounts = new Map<number, Partial<Record<Side, Decimal>>>();
  let row: number = OE_DETAIL.firstRow;
  let open: { number: string; first: number } | undefined;
  const subtotals: number[] = [];
  const sum = (rows: number[], side: Side) =>
    rows.reduce((total, r) => total.plus(amounts.get(r)?.[side] ?? 0), new Decimal(0));
  const totals = (rows: number[], text: (column: string) => string) => {
    const kept: Partial<Record<Side, Decimal>> = {};
    const amount: DetailAmounts = {};
    for (const side of SIDES) {
      kept[side] = sum(rows, side);
      amount[side] = formula(text(AMOUNT_COLUMN[side]), kept[side].toNumber());
    }
    return { kept, amount };
  };
  const close = () => {
    if (!open) return;
    const rows = Array.from({ length: row - open.first }, (_, i) => open!.first + i);
    const { first } = open;
    const { kept, amount } = totals(rows, (c) => `SUM(${c}${first}:${c}${row - 1})`);
    entries.push({ row, kind: "subtotal", label: `SUBTOTAL ${open.number}`, amount });
    amounts.set(row, kept);
    subtotals.push(row++);
  };
  for (const line of lines) {
    if (line.kind === "group" && line.depth === 0) {
      close();
      open = { number: line.number, first: row };
      entries.push({ row: row++, kind: "top", number: line.number, description: line.description });
    } else if (line.kind === "group")
      entries.push({
        row: row++,
        kind: "group",
        number: line.number,
        description: line.description,
        category: true,
      });
    else {
      const volume = new Decimal(line.quantity ?? "0");
      const price: { material?: number; services?: number } = {};
      const kept: Partial<Record<Side, Decimal>> = {};
      const amount: DetailAmounts = {};
      for (const side of SIDES) {
        const text = side === "material" ? line.price?.material : line.price?.service;
        if (text === undefined) continue;
        const unit = new Decimal(text);
        price[side] = unit.toNumber();
        kept[side] = volume.times(unit);
        amount[side] = formula(
          `${C.volume}${row}*${PRICE_COLUMN[side]}${row}`,
          kept[side].toNumber(),
        );
      }
      amounts.set(row, kept);
      entries.push({
        row: row++,
        kind: "item",
        number: line.number,
        description: line.description,
        volume: volume.toNumber(),
        unit: line.unit ?? "",
        price,
        amount,
      });
    }
  }
  close();
  const { amount } = totals(subtotals, (c) =>
    subtotals.length ? subtotals.map((r) => `${c}${r}`).join("+") : "0",
  );
  entries.push({ row, kind: "total", label: "TOTAL", amount });
  return entries;
}

const STATUS = { draft: "Draft", done: "Selesai" } as const;
export const OE_SHEET = "Rincian OE";

/** "Ekspor Excel" of OE Workspace: the OE of one Pengadaan as one detail sheet. */
export async function writeOwnerEstimateXlsx(oe: OeWorkbook, at: Date) {
  const book = workbook("PRISM", at);
  const sheet = book.addWorksheet(OE_SHEET);
  detailColumns(sheet);
  const date = at.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
  kop(sheet, [
    { address: "A1", text: "RINCIAN OWNER ESTIMATE (OE)", title: true },
    ...(oe.procurement.functionName ? [{ address: "A3", text: oe.procurement.functionName }] : []),
    { address: "A4", text: `Pekerjaan : ${oe.procurement.name}` },
    { address: "A5", text: `No. Pengadaan : ${oe.procurement.number}` },
    { address: `${C.amountMaterial}5`, text: "Date :" },
    { address: `${C.amountServices}5`, text: date },
    { address: `${C.amountMaterial}6`, text: "Status :" },
    { address: `${C.amountServices}6`, text: STATUS[oe.status] },
  ]);
  detailHeader(sheet, OE_FILLS.oeHead);
  writeDetail(sheet, "oe", workspaceEntries(oe.lines));
  return deterministic(book, at);
}
