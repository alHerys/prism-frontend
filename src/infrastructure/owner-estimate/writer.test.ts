import ExcelJS from "exceljs";
import { expect, it } from "vitest";
import { parseOwnerEstimate } from "./parser";
import { writeOwnerEstimateXlsx } from "./writer";
import { buildWorkTree } from "../../modules/documents/presentation/spreadsheet/work-tree";
import type { WorkNode } from "../../modules/documents/presentation/spreadsheet/work-tree";
import { oeWorkbook } from "../../modules/historical-prices/domain/oe-workspace";
import type { OeNode } from "../../modules/historical-prices/domain/oe-workspace";
import { historicalItemsOf, kopFungsi } from "../local/historical/historical-upload";

const item = (
  id: string,
  description: string,
  quantity: string,
  unit: string,
  typed?: { material: string; service: string },
): OeNode => ({
  id,
  kind: "item",
  description,
  quantity,
  unit,
  ...(typed ? { typed } : {}),
  children: [],
});
const group = (id: string, description: string, children: OeNode[]): OeNode => ({
  id,
  kind: "group",
  description,
  children,
});

const TREE: OeNode[] = [
  group("a", "Pekerjaan Persiapan", [
    item("a1", "Mobilisasi dan demobilisasi", "1", "Ls", { material: "0", service: "12500000" }),
    group("a2", "Pengukuran", [
      item("a21", "Pengukuran ulang lokasi", "2,5", "hari", {
        material: "150000.5",
        service: "875000",
      }),
      item("a22", "Patok batas", "12", "bh"),
    ]),
    group("a3", "Kelompok tanpa isi", []),
  ]),
  group("b", "Pekerjaan Tangki", [
    item("b1", "Pengecatan dinding tangki", "340.25", "m²", {
      material: "48500",
      service: "36750",
    }),
  ]),
  group("c", "Kelompok teratas kosong", []),
];

const PROCUREMENT = {
  name: "Perbaikan Tangki Timbun",
  number: "PRC-2026-031",
  functionName: "Asset Operation Kalimantan",
};

/**
 * A read tree with only what the OE carries: kind, number, uraian, and the printed values.
 * Subtotals and the total are compared by their numbers below.
 */
function shape(nodes: WorkNode[]): unknown[] {
  const value = (amount?: { state: string; value: string | null }) =>
    amount?.state === "VALUE" ? amount.value : null;
  return nodes
    .filter((node) => node.kind !== "SUM")
    .map((node) => ({
      kind: node.kind,
      number: node.row.number,
      description: node.row.description,
      ...(node.kind === "ITEM"
        ? {
            volume: value(node.row.volume),
            unit: value(node.row.unit),
            price: [value(node.row.unitPrice?.material), value(node.row.unitPrice?.services)],
            amount: [value(node.row.material), value(node.row.services)],
          }
        : { children: shape(node.children) }),
    }));
}

it("writes an OE Workspace tree that the OE reader reads back with the same tree and numbers", async () => {
  const bytes = await writeOwnerEstimateXlsx(
    oeWorkbook(PROCUREMENT, "draft", TREE),
    new Date("2026-11-24T08:00:00Z"),
  );
  const sheets = await parseOwnerEstimate(bytes.slice().buffer);
  expect(sheets).toHaveLength(1);
  const [sheet] = sheets;
  const priced = (
    number: string,
    description: string,
    volume: string,
    unit: string,
    price: [string | null, string | null],
    amount: [string | null, string | null],
  ) => ({ kind: "ITEM", number, description, volume, unit, price, amount });
  expect(shape(buildWorkTree(sheet))).toEqual([
    {
      kind: "GROUP",
      number: "I",
      description: "Pekerjaan Persiapan",
      children: [
        priced(
          "1.1",
          "Mobilisasi dan demobilisasi",
          "1",
          "Ls",
          [null, "12500000"],
          [null, "12500000"],
        ),
        {
          kind: "GROUP",
          number: "1.2",
          description: "Pengukuran",
          children: [
            priced(
              "1.2.1",
              "Pengukuran ulang lokasi",
              "2.5",
              "hari",
              ["150000.5", "875000"],
              ["375001.25", "2187500"],
            ),
            // No price is made up: the price and amount cells stay empty.
            priced("1.2.2", "Patok batas", "12", "bh", [null, null], [null, null]),
          ],
        },
        { kind: "GROUP", number: "1.3", description: "Kelompok tanpa isi", children: [] },
      ],
    },
    {
      kind: "GROUP",
      number: "II",
      description: "Pekerjaan Tangki",
      children: [
        priced(
          "2.1",
          "Pengecatan dinding tangki",
          "340.25",
          "m²",
          ["48500", "36750"],
          ["16502125", "12504187.5"],
        ),
      ],
    },
    { kind: "GROUP", number: "III", description: "Kelompok teratas kosong", children: [] },
  ]);
  // Subtotals and the total add up what is priced.
  const sums = sheet.rows
    .filter((row) => row.kind === "SUBTOTAL" || row.kind === "TOTAL")
    .map((row) => [row.description, row.material.value, row.services.value]);
  expect(sums).toEqual([
    ["SUBTOTAL I", "375001.25", "14687500"],
    ["SUBTOTAL II", "16502125", "12504187.5"],
    ["SUBTOTAL III", "0", "0"],
    ["TOTAL", "16877126.25", "27191687.5"],
  ]);
  // The kop names the Pengadaan and its Fungsi.
  expect(sheet.heading).toEqual(
    expect.arrayContaining([
      "Pekerjaan : Perbaikan Tangki Timbun",
      "No. Pengadaan : PRC-2026-031",
      "Draft",
    ]),
  );
  expect(kopFungsi(sheet.heading)).toBe("Asset Operation Kalimantan");
  // Bank Data OE takes the same Item Pekerjaan from the file.
  expect(
    historicalItemsOf(sheet, { id: "d", name: "OE.xlsx" }).map((i) => [
      i.description,
      i.unit,
      i.material,
      i.service,
    ]),
  ).toEqual([
    ["Mobilisasi dan demobilisasi", "Ls", undefined, "12500000"],
    ["Pengukuran ulang lokasi", "hari", "150000.5", "875000"],
    ["Patok batas", "bh", undefined, undefined],
    ["Pengecatan dinding tangki", "m²", "48500", "36750"],
  ]);
});

it("marks a finished OE as Selesai in the kop", async () => {
  const bytes = await writeOwnerEstimateXlsx(
    oeWorkbook(PROCUREMENT, "done", TREE),
    new Date("2026-11-24T08:00:00Z"),
  );
  const [sheet] = await parseOwnerEstimate(bytes.slice().buffer);
  expect(sheet.heading).toContain("Selesai");
});

it("shows a decimal volume with its decimals", async () => {
  const bytes = await writeOwnerEstimateXlsx(
    oeWorkbook(PROCUREMENT, "draft", TREE),
    new Date("2026-11-24T08:00:00Z"),
  );
  const [sheet] = await parseOwnerEstimate(bytes.slice().buffer);
  const volume = (number: string) => sheet.rows.find((row) => row.number === number)?.volume?.cell;
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(bytes.slice().buffer);
  const format = (number: string) => book.worksheets[0].getCell(volume(number)!).numFmt;
  expect([format("1.1"), format("1.2.1"), format("2.1")]).toEqual(["#,##0", "#,##0.0", "#,##0.00"]);
});
