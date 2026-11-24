import type { Worksheet } from "exceljs";
import {
  ACCOUNTING,
  box,
  center,
  detailColumns,
  detailHeader,
  deterministic as deterministicAt,
  font,
  formula,
  kop,
  solid,
  title,
  workbook as workbookAt,
  writeDetail,
} from "../../../owner-estimate/writer";
import type { DetailEntry, Profile } from "../../../owner-estimate/writer";
import { OWNER_NAME } from "./data";
import type { SyntheticOffer, SyntheticProcurement, SyntheticVendor } from "./data";
import { formatDate } from "./form-a5";
import {
  COLUMNS as C,
  FILLS,
  SHEETS,
  detailAmounts,
  detailRows,
  oeKop,
  pricesOf,
  signatureRows,
  terbilang,
} from "./price-files";
import type { UnitPrices, WorkLine } from "./works";

// Writes the OE and Penawaran workbooks of a synthetic Pengadaan with the app's OE writer. Only the
// generator and the tests use it; the app reads the written files from `public/files/`. The
// Rekapitulasi amounts are formulas whose results are stored with them.

interface Totals {
  material: number;
  services: number;
}
/**
 * The detail table: one row per printed line, a SUBTOTAL closing each Bab and a TOTAL. Returns the
 * SUBTOTAL of each Bab, by Bab number, with its row.
 */
function detail(
  sheet: Worksheet,
  profile: Profile,
  lines: readonly WorkLine[],
  prices: (line: Extract<WorkLine, { kind: "item" }>) => UnitPrices,
) {
  const amounts = detailAmounts(lines, prices);
  const subtotals = new Map<string, Totals & { row: number }>();
  const entries = detailRows(lines).map((entry): DetailEntry => {
    const { row } = entry;
    const amount = amounts.get(row);
    if (entry.kind === "subtotal") {
      subtotals.set(entry.bab, {
        row,
        material: amount!.material!.result,
        services: amount!.services!.result,
      });
      return { row, amount, kind: "subtotal", label: `SUBTOTAL BAB ${entry.bab}` };
    }
    if (entry.kind === "total") return { row, amount, kind: "total", label: "TOTAL" };
    const { line } = entry;
    switch (line.kind) {
      case "bab":
        return { row, amount, kind: "top", number: line.number, description: line.description };
      case "group":
        return { row, amount, kind: "group", number: line.number, description: line.description };
      case "note":
        return { row, amount, kind: "note", description: line.description };
      case "item":
        return {
          row,
          amount,
          kind: "item",
          number: line.number,
          description: line.description,
          volume: line.volume,
          unit: line.unit,
          price: prices(line),
        };
    }
  });
  writeDetail(sheet, profile, entries);
  return subtotals;
}

/** The Rekapitulasi table: Bab I–IV with Jumlah Harga Material and Jasa from the detail sheet. */
function summaryTable(
  sheet: Worksheet,
  profile: Profile,
  top: number,
  detailName: string,
  babs: { number: string; description: string; totals: Totals & { row: number } }[],
  color: string,
) {
  const money = ACCOUNTING[profile];
  [6, 3, 3, 46, 20, 20, 22].forEach((width, index) => {
    sheet.getColumn(index + 1).width = width;
  });
  sheet.mergeCells(`A${top}:A${top + 1}`);
  sheet.mergeCells(`B${top}:D${top + 1}`);
  sheet.mergeCells(`E${top}:F${top}`);
  sheet.mergeCells(`G${top}:G${top + 1}`);
  sheet.getCell(`A${top}`).value = "NO.";
  sheet.getCell(`B${top}`).value = "URAIAN PEKERJAAN";
  sheet.getCell(`E${top}`).value = "JUMLAH HARGA";
  sheet.getCell(`G${top}`).value = "JUMLAH";
  sheet.getCell(`E${top + 1}`).value = "MATERIAL";
  sheet.getCell(`F${top + 1}`).value = "JASA";
  for (const row of [top, top + 1])
    for (const column of "ABCDEFG") {
      const cell = sheet.getCell(`${column}${row}`);
      cell.font = font({ bold: true });
      cell.fill = solid(color);
      cell.border = box;
      cell.alignment = center;
    }
  const reference = `'${detailName}'!`;
  let row = top + 2;
  for (const bab of babs) {
    sheet.getCell(`A${row}`).value = bab.number;
    sheet.getCell(`B${row}`).value = bab.description;
    sheet.getCell(`E${row}`).value = formula(
      `${reference}${C.amountMaterial}${bab.totals.row}`,
      bab.totals.material,
    );
    sheet.getCell(`F${row}`).value = formula(
      `${reference}${C.amountServices}${bab.totals.row}`,
      bab.totals.services,
    );
    sheet.getCell(`G${row}`).value = formula(
      `E${row}+F${row}`,
      bab.totals.material + bab.totals.services,
    );
    row++;
  }
  for (let r = top + 2; r < row; r++)
    for (const column of "ABCDEFG") {
      const cell = sheet.getCell(`${column}${r}`);
      cell.font = font();
      cell.border = box;
      if ("EFG".includes(column)) cell.numFmt = money;
    }
  sheet.getCell(`A${top + 2}`).alignment = { horizontal: "center" };
  return { first: top + 2, last: row - 1, next: row };
}

/** A row of the Rekapitulasi below the Bab: a label and one amount, or Material and Jasa too. */
function summaryLine(
  sheet: Worksheet,
  profile: Profile,
  row: number,
  label: string,
  amount: { formula: string; result: number },
  split?: [{ formula: string; result: number }, { formula: string; result: number }],
) {
  sheet.mergeCells(`A${row}:D${row}`);
  sheet.getCell(`A${row}`).value = label;
  if (split) {
    sheet.getCell(`E${row}`).value = split[0];
    sheet.getCell(`F${row}`).value = split[1];
  }
  sheet.getCell(`G${row}`).value = amount;
  for (const column of "ABCDEFG") {
    const cell = sheet.getCell(`${column}${row}`);
    cell.font = font({ bold: true });
    cell.border = box;
    if ("EFG".includes(column)) cell.numFmt = ACCOUNTING[profile];
  }
  sheet.getCell(`A${row}`).alignment = { horizontal: "right" };
}

function terbilangLine(sheet: Worksheet, row: number, amount: number) {
  sheet.mergeCells(`A${row}:G${row}`);
  const cell = sheet.getCell(`A${row}`);
  cell.value = `TERBILANG : ${terbilang(amount)}`;
  cell.font = font({ italic: true, bold: true });
  cell.border = box;
  cell.alignment = { wrapText: true, vertical: "middle" };
  sheet.getRow(row).height = 28;
}

function babsOf(lines: readonly WorkLine[], subtotals: Map<string, Totals & { row: number }>) {
  return lines.flatMap((line) =>
    line.kind === "bab"
      ? [
          {
            number: line.number,
            description: line.description,
            totals: subtotals.get(line.number)!,
          },
        ]
      : [],
  );
}

const at = (date: string) => new Date(`${date}T08:00:00Z`);
const workbook = (author: string, date: string) => workbookAt(author, at(date));
const deterministic = (book: ReturnType<typeof workbook>, date: string) =>
  deterministicAt(book, at(date));

/** OWNER ESTIMATE (OE): Rekapitulasi and the detail sheet. */
export async function renderOwnerEstimateXlsx(procurement: SyntheticProcurement) {
  const oe = procurement.ownerEstimate!;
  const book = workbook(OWNER_NAME, oe.date);
  const summary = book.addWorksheet(SHEETS.oe.summary, {
    pageSetup: { paperSize: 9, orientation: "portrait", fitToPage: true, fitToWidth: 1 },
    views: [{ showGridLines: false }],
  });
  const sheet = book.addWorksheet(SHEETS.oe.detail);
  detailColumns(sheet);
  kop(
    sheet,
    oeKop(procurement, oe).map(([address, text], index) => ({ address, text, title: index < 2 })),
  );
  detailHeader(sheet, FILLS.oeHead);
  const subtotals = detail(sheet, "oe", oe.lines, pricesOf({}));

  // Rekapitulasi: an empty logo box beside the title block.
  summary.mergeCells("A1:B4");
  summary.getCell("A1").border = box;
  for (const [address, text, size] of [
    ["C1", "OWNER ESTIMATE (OE)", 11],
    ["C2", OWNER_NAME, 11],
  ] as const)
    title(summary, address, text, size);
  summary.getCell("C3").value = oe.workUnit;
  summary.getCell("C4").value = `Pekerjaan : ${procurement.name}`;
  summary.getCell("C5").value = `Lokasi : ${procurement.location}`;
  for (const address of ["C3", "C4", "C5"]) summary.getCell(address).font = font({ size: 10 });
  const babs = babsOf(oe.lines, subtotals);
  const table = summaryTable(summary, "oe", 7, SHEETS.oe.detail, babs, FILLS.oeHead);
  const material = babs.reduce((s, b) => s + b.totals.material, 0);
  const services = babs.reduce((s, b) => s + b.totals.services, 0);
  const total = material + services;
  // OE prices are whole hundreds, so a whole percent gives whole rupiah.
  const profit = (total * oe.profitAndRisk) / 100;
  if (!Number.isInteger(profit)) throw new Error("Keuntungan & Resiko tidak bulat");
  const rounded = Math.floor((total + profit) / 1_000) * 1_000;
  const range = (column: string) => `SUM(${column}${table.first}:${column}${table.last})`;
  const [sub, risk, withRisk, rounding] = [0, 1, 2, 3].map((offset) => table.next + offset);
  summaryLine(summary, "oe", sub, "TOTAL SUB JUMLAH", formula(range("G"), total), [
    formula(range("E"), material),
    formula(range("F"), services),
  ]);
  summaryLine(
    summary,
    "oe",
    risk,
    `KEUNTUNGAN & RESIKO ${oe.profitAndRisk}%`,
    formula(`G${sub}*${oe.profitAndRisk}%`, profit),
  );
  summaryLine(
    summary,
    "oe",
    withRisk,
    "TOTAL + KEUNTUNGAN & RESIKO",
    formula(`G${sub}+G${risk}`, total + profit),
  );
  summaryLine(
    summary,
    "oe",
    rounding,
    "PEMBULATAN",
    formula(`ROUNDDOWN(G${withRisk},-3)`, rounded),
  );
  terbilangLine(summary, rounding + 1, rounded);
  const row = rounding + 4;
  for (const [column, label, person] of [
    ["B", "Dibuat oleh,", oe.preparedBy],
    ["F", "Diperiksa oleh,", oe.checkedBy],
  ] as const) {
    summary.getCell(`${column}${row}`).value = label;
    summary.getCell(`${column}${row + 5}`).value = person.name;
    summary.getCell(`${column}${row + 5}`).font = font({ bold: true, underline: true });
    summary.getCell(`${column}${row + 6}`).value = person.title;
  }
  summary.getCell(`B${row}`).font = font();
  summary.getCell(`F${row}`).font = font();
  return deterministic(book, oe.date);
}

/** BILL OF QUANTITY (BoQ) of one Vendor: Rekapitulasi and BOQ, with the Vendor's kop. */
export async function renderOfferXlsx(procurement: SyntheticProcurement, vendor: SyntheticVendor) {
  const oe = procurement.ownerEstimate!;
  const offer: SyntheticOffer = vendor.offer!;
  const book = workbook(vendor.name, offer.date);
  const footer = `&L&8${vendor.name} · ${vendor.address.join(", ")}&R&8Halaman &P dari &N`;
  const summary = book.addWorksheet(SHEETS.offer.summary, {
    pageSetup: { paperSize: 9, orientation: "portrait", fitToPage: true, fitToWidth: 1 },
    headerFooter: { oddFooter: footer },
    views: [{ showGridLines: false }],
  });
  const sheet = book.addWorksheet(SHEETS.offer.detail, { headerFooter: { oddFooter: footer } });
  detailColumns(sheet);
  const kop = (target: Worksheet) => {
    title(target, "A1", vendor.name, 12);
    target.getCell("A2").value = vendor.address[0];
    target.getCell("A3").value = vendor.address[1];
    for (const address of ["A2", "A3"]) target.getCell(address).font = font({ size: 9 });
  };
  kop(sheet);
  title(sheet, "A5", "BILL OF QUANTITY (BoQ)");
  sheet.getCell("A6").value = `Pekerjaan : ${procurement.name}`;
  sheet.getCell("A6").font = font({ size: 10 });
  detailHeader(sheet, FILLS.offerHead);
  const subtotals = detail(sheet, "offer", oe.lines, pricesOf({ offer }));
  const babs = babsOf(oe.lines, subtotals);
  const material = babs.reduce((s, b) => s + b.totals.material, 0);
  const services = babs.reduce((s, b) => s + b.totals.services, 0);
  const signature = (target: Worksheet, above: number, column: string) => {
    const rows = signatureRows(above);
    const cell = (row: number) => target.getCell(`${column}${row}`);
    cell(rows.place).value = `${offer.city}, ${formatDate(offer.date)}`;
    cell(rows.vendor).value = vendor.name;
    cell(rows.signer).value = vendor.signer;
    cell(rows.title).value = "Direktur";
    cell(rows.place).font = font();
    cell(rows.vendor).font = font({ bold: true });
    cell(rows.signer).font = font({ bold: true, underline: true });
    cell(rows.title).font = font();
  };
  const last = detailRows(oe.lines).at(-1)!.row;
  // Outside the Uraian and Jumlah Harga columns, so readers take these as empty lines.
  signature(sheet, last, C.priceMaterial);

  kop(summary);
  title(summary, "A5", "BILL OF QUANTITY (BoQ)");
  summary.mergeCells("A5:G5");
  summary.getCell("A5").alignment = { horizontal: "center" };
  summary.getCell("A6").value = `Pekerjaan : ${procurement.name}`;
  summary.getCell("A7").value = `Lokasi : ${procurement.location}`;
  for (const address of ["A6", "A7"]) summary.getCell(address).font = font({ size: 10 });
  const table = summaryTable(summary, "offer", 9, SHEETS.offer.detail, babs, FILLS.offerHead);
  const range = (column: string) => `SUM(${column}${table.first}:${column}${table.last})`;
  summaryLine(summary, "offer", table.next, "TOTAL", formula(range("G"), material + services), [
    formula(range("E"), material),
    formula(range("F"), services),
  ]);
  terbilangLine(summary, table.next + 1, material + services);
  signature(summary, table.next + 1, "F");
  return deterministic(book, offer.date);
}
