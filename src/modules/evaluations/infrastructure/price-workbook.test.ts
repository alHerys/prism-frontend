import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import type { Snapshot } from "../domain/models";
import { buildPriceDeviationReport } from "./price-deviation-report";
import { buildSnapshotWorkbook } from "./workbook";
import { priceReportLayout as layout } from "./price-report-layout";
import { priceReportNumber } from "./price-report-number";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const snapshot: Snapshot = {
  id: "price-report-test",
  procurementId: "p1",
  module: "PRICE_DEVIATION",
  actor: null,
  createdAt: "2026-10-15T00:00:00Z",
  status: "PARTIAL",
  policy: "saved-policy",
  vendorId: "vendor-a",
  vendorName: "Synthetic Supplier A",
  inputs: {
    oe: { id: "oe", name: "oe.xlsx", kind: "OE", procurementId: "p1" },
    offer: {
      id: "offer-a",
      name: "offer.xlsx",
      kind: "OFFER",
      procurementId: "p1",
      vendorId: "vendor-a",
    },
  },
  excluded: ["Unconfirmed item"],
  rows: [
    {
      description: "Synthetic material",
      category: "MATERIAL",
      unit: "m",
      oe: "100000",
      offer: "125000",
      percentageAgainstOE: "1.25",
      deviation: "0.25",
      classification: "TIMPANG",
    },
    {
      description: "Synthetic service",
      category: "SERVICE",
      unit: "set",
      oe: "50000.125",
      offer: "0",
      percentageAgainstOE: "0",
      classification: "TIDAK_TIMPANG",
    },
    {
      description: "Synthetic material",
      category: "MATERIAL",
      unit: "m",
      oe: "1234567890123456.123456789",
      percentageAgainstOE: "0.1234567890123456789",
    },
    {
      description: "Unclassified component",
      category: "OTHER",
      unit: "unit",
      oe: "12",
      classification: "UNKNOWN",
    },
  ],
};

describe("price report number representation", () => {
  it.each([
    [undefined, null],
    ["", null],
    ["0", 0],
    ["0.000", 0],
    [".125", 0.125],
    ["00125.00", 125],
    ["999999999999999", 999999999999999],
    ["1000000000000000", 1e15],
    ["0.00000001", 1e-8],
    ["-0.125", -0.125],
    ["9999999999999999", 1e16],
    ["1.000000000000001", 1.000000000000001],
    ["0.1234567890123456789", 0.12345678901234568],
    ["89734349.991425902", 89734349.991425902],
    ["=SUM(A1:A2)", "=SUM(A1:A2)"],
    ["1e309", "1e309"],
    ["not numeric", "not numeric"],
  ])("preserves %s without rounding or formulas", (input, expected) => {
    expect(priceReportNumber(input)).toBe(expected);
  });
  it("keeps overflow, underflow and subnormal decimals as text", () => {
    for (const value of [
      "1" + "0".repeat(309),
      "0." + "0".repeat(309) + "1",
      "0." + "0".repeat(323) + "5",
    ])
      expect(priceReportNumber(value)).toBe(value);
  });
});

it("projects only saved results, keeping duplicate descriptions separate and missing categories empty", () => {
  const before = structuredClone(snapshot);
  const report = buildPriceDeviationReport(snapshot);
  expect(report.rows.map((row) => row.kind)).toEqual(["ITEM", "ITEM", "ITEM", "ITEM", "SUBTOTAL"]);
  expect(report.rows[0].components[0]).toMatchObject({
    oe: "100000",
    ratio: "1.25",
    classification: "Harga Timpang",
  });
  expect(report.rows[2].components[0].classification).toBeUndefined();
  expect(report.rows[3].components).toEqual([]);
  expect(snapshot).toEqual(before);
  expect(() => buildPriceDeviationReport({ ...snapshot, module: "HEA" })).toThrow(
    "hanya untuk Harga Timpang",
  );
});

it("round-trips a single reference-shaped sheet with exact snapshot values and no calculated totals", async () => {
  const before = structuredClone(snapshot);
  const workbook = await buildSnapshotWorkbook(snapshot, {
    name: "Synthetic procurement",
    number: "TEST-001",
  });
  const reopened = new ExcelJS.Workbook();
  await reopened.xlsx.load(await workbook.xlsx.writeBuffer());
  expect(reopened.worksheets.map((sheet) => sheet.name)).toEqual([layout.sheetName]);
  const sheet = reopened.worksheets[0];
  expect(sheet.getCell("B5").value).toBe("Vendor: Synthetic Supplier A");
  expect(sheet.getCell("B10").value).toBe("Synthetic material");
  expect(sheet.getCell("M10").value).toBe("m");
  expect(sheet.getCell("N10").value).toBe(100000);
  expect(sheet.getCell("V10").value).toBe(125000);
  expect(sheet.getCell("Z10").value).toBe(1.25);
  expect(sheet.getCell("AB10").value).toBe("Harga Timpang");
  expect(sheet.getCell("O11").value).toBe(50000.125);
  expect(sheet.getCell("W11").value).toBe(0);
  expect(sheet.getCell("AA11").value).toBe(0);
  expect(sheet.getCell("AC11").value).toBe("Harga Tidak Timpang");
  expect(sheet.getCell("N12").value).toBe(Number(snapshot.rows[2].oe));
  expect(sheet.getCell("Z12").value).toBe(Number(snapshot.rows[2].percentageAgainstOE));
  expect(typeof sheet.getCell("N12").value).toBe("number");
  for (const address of [
    "A10",
    "C10",
    "L10",
    "O10",
    "P10",
    "Q10",
    "R10",
    "S10",
    "T10",
    "U10",
    "X10",
    "Y10",
    "V12",
    "AB12",
    "N13",
    "AB13",
    "Q17",
    "Y17",
  ])
    expect(sheet.getCell(address).value, address).toBeNull();
  expect([...sheet.model.merges].sort()).toEqual(
    ["B5:Y5", ...layout.headers.map((header) => header.range)].sort(),
  );
  layout.widths.forEach((width, index) => expect(sheet.getColumn(index + 1).width).toBe(width));
  for (let column = 1; column <= 29; column++)
    expect(sheet.getColumn(column).hidden).toBe(column >= 18 && column <= 21);
  expect(sheet.getCell("N10").numFmt).toBe(layout.formats.accounting2.replaceAll("\\", ""));
  expect(sheet.getCell("V10").numFmt).toBe(layout.formats.accounting.replaceAll("\\", ""));
  expect(sheet.getCell("Z10").numFmt).toBe("0%");
  expect(sheet.getCell("N7").fill).toMatchObject({ fgColor: { argb: "FF4EA72E" } });
  expect(sheet.getCell("V7").fill).toMatchObject({ fgColor: { argb: "FFFF0000" } });
  expect(sheet.getCell("Z8").fill).toMatchObject({ fgColor: { argb: "FFFFFF00" } });
  expect(sheet.getCell("B15").value).toBe("SUBTOTAL");
  expect(sheet.getCell("B15").alignment.horizontal).toBe("centerContinuous");
  expect(sheet.getCell("B15").fill).toMatchObject({ fgColor: { argb: "FFB4E5A2" } });
  expect(sheet.getCell("B22").value).toBe("TERBILANG:");
  expect(sheet.getCell("N10").font).toMatchObject({ name: "Arial", size: 9 });
  expect(sheet.getCell("N10").border.bottom?.style).toBe("hair");
  expect(sheet.getRow(7).height).toBe(18.95);
  expect(sheet.views[0]).toMatchObject({
    state: "normal",
    style: "pageBreakPreview",
    zoomScale: 57,
  });
  expect(sheet.pageSetup).toMatchObject({
    orientation: "portrait",
    paperSize: 9,
    scale: 20,
    fitToPage: false,
    printArea: "A5:AC22",
    margins: { left: 0.7, right: 0.7, top: 0.75, bottom: 0.75, header: 0.3, footer: 0.3 },
  });
  expect(JSON.stringify(sheet.model)).not.toContain('"formula"');
  expect(snapshot).toEqual(before);
  if (process.env.PRISM_PRICE_REPORT_QA_DIR) {
    const directory = process.env.PRISM_PRICE_REPORT_QA_DIR;
    await mkdir(directory, { recursive: true });
    await writeFile(
      path.join(directory, "price-synthetic.xlsx"),
      new Uint8Array(await workbook.xlsx.writeBuffer()),
    );
    const long = await buildSnapshotWorkbook(
      {
        ...snapshot,
        rows: Array.from({ length: 222 }, (_, index) => ({
          ...snapshot.rows[index % 2],
          description: `Synthetic inspection component ${index + 1} with a descriptive work specification`,
        })),
      },
      { name: "Synthetic procurement", number: "TEST-001" },
    );
    await writeFile(
      path.join(directory, "price-synthetic-long.xlsx"),
      new Uint8Array(await long.xlsx.writeBuffer()),
    );
  }
});

it("keeps formula-like text literal and closes an empty report without inventing rows", async () => {
  const workbook = await buildSnapshotWorkbook(
    {
      ...snapshot,
      rows: [
        {
          description: '=HYPERLINK("https://example.invalid")',
          category: "MATERIAL",
          offer: "=1+1",
        },
      ],
    },
    { name: "Test", number: "T1" },
  );
  const sheet = workbook.worksheets[0];
  expect(sheet.getCell("B10").type).toBe(ExcelJS.ValueType.String);
  expect(sheet.getCell("V10").type).toBe(ExcelJS.ValueType.String);
  const empty = await buildSnapshotWorkbook(
    { ...snapshot, rows: [] },
    { name: "Test", number: "T1" },
  );
  expect(empty.worksheets[0].getCell("B10").value).toBeNull();
  expect(empty.worksheets[0].getCell("B11").value).toBe("SUBTOTAL");
  expect(empty.worksheets[0].pageSetup.printArea).toBe("A5:AC18");
});

it("exports distinct vendor names, components and filenames for two supplier results", async () => {
  const { priceData } = await import("../../price-deviation/testing/fixtures");
  const { snapshotWorkbookFilename } = await import("./workbook");
  const data = priceData(),
    before = structuredClone(data);
  for (const saved of data.snapshots) {
    const workbook = await buildSnapshotWorkbook(saved, { name: "Test", number: "TEST-001" });
    const reopened = new ExcelJS.Workbook();
    await reopened.xlsx.load(await workbook.xlsx.writeBuffer());
    const report = reopened.worksheets[0];
    expect(report.getCell("B5").value).toBe(`Vendor: ${saved.vendorName}`);
    expect(report.getCell("AB10").value).toBe(
      saved.vendorId === "a" ? "Harga Timpang" : "Harga Tidak Timpang",
    );
    expect(report.getCell(`B${11 + saved.rows.length}`).value).toBe("SUBTOTAL");
    expect(snapshotWorkbookFilename(saved, { number: "TEST-001" })).toContain(
      saved.vendorName!.replace(/[^\w-]/g, "-"),
    );
  }
  expect(data).toEqual(before);
});

it("lays out a structured result like the reference: numbering, volume, amounts, Bab subtotals and totals", async () => {
  const item = (
    number: string | undefined,
    description: string,
    level: number,
    category: "MATERIAL" | "SERVICE",
    oe: string,
    offer: string,
  ) => ({
    ...(number ? { number } : {}),
    description,
    level,
    category,
    unit: "m",
    volume: "2",
    oe,
    offer,
    oeTotal: String(Number(oe) * 2),
    offerTotal: String(Number(offer) * 2),
    percentageAgainstOE: "1.5",
    classification: "TIMPANG",
  });
  const workbook = await buildSnapshotWorkbook(
    {
      ...snapshot,
      rows: [
        { number: "I", description: "PERSIAPAN", level: 0, group: true },
        item("1.1", "Mobilisasi", 1, "SERVICE", "100", "150"),
        { description: "Catatan mobilisasi", level: 2, group: true },
        { number: "II", description: "SIPIL", level: 0, group: true },
        { number: "2.1", description: "Pondasi", level: 1, group: true },
        item("2.1.1", "Galian", 2, "MATERIAL", "10", "12"),
      ],
      summary: {
        sections: {
          I: {
            oe: { MATERIAL: "0", SERVICE: "200" },
            offer: { MATERIAL: "0", SERVICE: "300" },
          },
          II: {
            oe: { MATERIAL: "20", SERVICE: "0" },
            offer: { MATERIAL: "24", SERVICE: "0" },
          },
        },
        totals: {
          oe: { MATERIAL: "20", SERVICE: "200" },
          offer: { MATERIAL: "24", SERVICE: "300" },
        },
        combined: { oe: "220", offer: "324" },
      },
    },
    { name: "Test", number: "T1" },
  );
  const sheet = workbook.worksheets[0];
  expect([sheet.getCell("A10").value, sheet.getCell("B10").value]).toEqual(["I", "PERSIAPAN"]);
  expect([sheet.getCell("A11").value, sheet.getCell("B11").value]).toEqual(["1.1", "Mobilisasi"]);
  expect([sheet.getCell("L11").value, sheet.getCell("M11").value]).toEqual([2, "m"]);
  expect([sheet.getCell("O11").value, sheet.getCell("Q11").value]).toEqual([100, 200]);
  expect([sheet.getCell("W11").value, sheet.getCell("Y11").value]).toEqual([150, 300]);
  expect([sheet.getCell("B12").value, sheet.getCell("C12").value]).toEqual([
    "-",
    "Catatan mobilisasi",
  ]);
  expect(sheet.getCell("B13").value).toBeNull();
  expect(sheet.getCell("B14").value).toBe("SUBTOTAL");
  expect([sheet.getCell("Q14").value, sheet.getCell("Y14").value]).toEqual([200, 300]);
  expect([sheet.getCell("A16").value, sheet.getCell("B16").value]).toEqual(["II", "SIPIL"]);
  expect([sheet.getCell("A17").value, sheet.getCell("B17").value]).toEqual(["2.1", "Pondasi"]);
  expect([sheet.getCell("B18").value, sheet.getCell("C18").value]).toEqual(["2.1.1", "Galian"]);
  expect([sheet.getCell("P18").value, sheet.getCell("X18").value]).toEqual([20, 24]);
  expect(sheet.getCell("B20").value).toBe("SUBTOTAL");
  expect([sheet.getCell("P20").value, sheet.getCell("X20").value]).toEqual([20, 24]);
  expect(sheet.getCell("B22").value).toBe("TOTAL SUB JUMLAH I-II");
  expect([sheet.getCell("P22").value, sheet.getCell("Q22").value]).toEqual([20, 200]);
  expect([sheet.getCell("X22").value, sheet.getCell("Y22").value]).toEqual([24, 300]);
  expect([sheet.getCell("Q23").value, sheet.getCell("Y23").value]).toEqual([220, 324]);
  expect(sheet.getCell("B24").value).toBe("KEUNTUNGAN & RESIKO*");
  expect(sheet.getCell("Q24").value).toBeNull();
});
