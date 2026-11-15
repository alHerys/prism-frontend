import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { createTestSession } from "./testing/test-session";
import { SYNTHETIC_PROCUREMENTS } from "./fixtures/synthetic/data";
import { workItems } from "./fixtures/synthetic/works";
import { buildPriceDeviationReport } from "../../modules/evaluations/infrastructure/price-deviation-report";
import { buildSnapshotWorkbook } from "../../modules/evaluations/infrastructure/workbook";
import type { ResultRow } from "../../modules/evaluations/domain/models";
import { spreadsheetIssues } from "../../modules/documents/domain/spreadsheet";

const PROCUREMENT = "proc-pipa-penyalur";
const pipeline = SYNTHETIC_PROCUREMENTS.find((p) => p.id === PROCUREMENT)!;
const items = workItems(pipeline.ownerEstimate!.lines);

function openSession() {
  const session = createTestSession(true, true);
  const state = session.getState();
  const results = state.snapshots.filter(
    (s) => s.module === "PRICE_DEVIATION" && s.procurementId === PROCUREMENT,
  );
  const result = (vendorId: string) => results.find((s) => s.vendorId === vendorId)!;
  return { session, state, results, result };
}
const component = (rows: ResultRow[], number: string, category: "MATERIAL" | "SERVICE") =>
  rows.filter((r) => !r.group && r.number === number && r.category === category);

// Expected values from scripts/price-deviation-oracle.py (Python Decimal, precision 50) on the
// Komponen Item of the data module: [Material, Jasa] per Bab, OE then Penawaran.
const OE_SECTIONS = {
  I: ["184180400", "391541900"],
  II: ["441199400", "589881300"],
  III: ["3011886800", "969467500"],
  IV: ["255593200", "285290700"],
};
const ORACLE: Record<string, { timpang: [number, number]; offer: Record<string, string[]> }> = {
  "vendor-tanjung-arus": {
    timpang: [4, 8],
    offer: {
      I: ["203024000", "372945000"],
      II: ["442629000", "562323000"],
      III: ["2866766000", "954258000"],
      IV: ["239272000", "267015000"],
    },
  },
  "vendor-selat-baruna": {
    timpang: [14, 20],
    offer: {
      I: ["180782000", "414435000"],
      II: ["431718000", "592151000"],
      III: ["3134850000", "967633000"],
      IV: ["260164000", "305944000"],
    },
  },
  "vendor-lintang-pesisir": {
    timpang: [15, 19],
    offer: {
      I: ["212755000", "406202000"],
      II: ["420412000", "534380000"],
      III: ["2837025000", "894756000"],
      IV: ["236484000", "254762000"],
    },
  },
  "vendor-bumi-kenanga": {
    timpang: [10, 6],
    offer: {
      I: ["204406000", "400853000"],
      II: ["454840000", "616663000"],
      III: ["3064917000", "986813000"],
      IV: ["266538000", "293754000"],
    },
  },
};
const pair = ([material, services]: string[]) => ({ MATERIAL: material, SERVICE: services });
const sum = (values: string[]) => values.reduce((total, value) => total + BigInt(value), 0n);

describe("Harga Timpang of Pengadaan Penggantian Pipa Penyalur BBM Terminal", () => {
  it("has a confirmed OE, a confirmed Penawaran per Vendor and a result for each", () => {
    const { state, results } = openSession();
    const documents = state.documents.filter((d) => d.procurementId === PROCUREMENT);
    const oe = documents.filter((d) => d.kind === "OE");
    const offers = documents.filter((d) => d.kind === "OFFER");
    expect(oe.map((d) => [d.name, d.status])).toEqual([
      ["OE-Penggantian-Pipa-Penyalur.xlsx", "CONFIRMED"],
    ]);
    expect(offers.map((d) => [d.vendorId, d.status, d.selectedGroup])).toEqual(
      pipeline.vendors.map((v) => [v.id, "CONFIRMED", "Harga satuan material dan jasa"]),
    );
    for (const offer of offers) {
      expect(offer.pairs).toHaveLength(314);
      expect(offer.pairs.every((p) => p.matched && p.confirmed)).toBe(true);
    }
    // The review pages show the full detail table, with nothing left to resolve.
    expect(oe[0].ownerEstimate!.candidate.rows).toHaveLength(254);
    expect(spreadsheetIssues(oe[0].ownerEstimate!.candidate)).toEqual([]);
    for (const offer of offers) {
      expect(offer.offerSpreadsheet).toMatchObject({ status: "CONFIRMED", acknowledged: true });
      expect(spreadsheetIssues(offer.offerSpreadsheet!.candidate)).toEqual([]);
    }
    // One result per Penawaran, newest first.
    expect(results.map((r) => [r.vendorName, r.status, r.excluded]).reverse()).toEqual(
      pipeline.vendors.map((v) => [v.name, "COMPLETE", []]),
    );
  });

  it("sums Material and Jasa per Bab as the Python Decimal oracle does", () => {
    const { result } = openSession();
    for (const [vendorId, expected] of Object.entries(ORACLE)) {
      const { summary, rows } = result(vendorId);
      expect(summary!.sections).toEqual(
        Object.fromEntries(
          Object.entries(OE_SECTIONS).map(([bab, oe]) => [
            bab,
            { oe: pair(oe), offer: pair(expected.offer[bab]) },
          ]),
        ),
      );
      const total = (side: Record<string, string[]>, index: number) =>
        String(sum(Object.values(side).map((values) => values[index])));
      expect(summary!.totals).toEqual({
        oe: { MATERIAL: total(OE_SECTIONS, 0), SERVICE: total(OE_SECTIONS, 1) },
        offer: { MATERIAL: total(expected.offer, 0), SERVICE: total(expected.offer, 1) },
      });
      const timpang = (category: string) =>
        rows.filter((r) => r.category === category && r.classification === "TIMPANG").length;
      expect([timpang("MATERIAL"), timpang("SERVICE")]).toEqual(expected.timpang);
      // Every Komponen Item is judged, and only above 110% is Timpang.
      for (const row of rows.filter((r) => !r.group)) {
        const above = BigInt(row.offer!) * 10n > BigInt(row.oe!) * 11n;
        expect(row.classification).toBe(above ? "TIMPANG" : "TIDAK_TIMPANG");
      }
    }
  });

  it("lays the result out in Bab I–IV with Kelompok Pekerjaan, Item and Keterangan", () => {
    const { result } = openSession();
    const { rows } = result("vendor-tanjung-arus");
    expect(rows.filter((r) => r.group && r.level === 0).map((r) => r.number)).toEqual([
      "I",
      "II",
      "III",
      "IV",
    ]);
    expect(rows.find((r) => r.number === "3.2")).toMatchObject({
      group: true,
      level: 1,
      description: "Jalur Penerimaan ke Tangki Timbun (dia. 8 inci)",
    });
    expect(rows.filter((r) => r.group && r.number === undefined).length).toBeGreaterThan(10);
    expect(rows.filter((r) => !r.group)).toHaveLength(314);
    const report = buildPriceDeviationReport(result("vendor-tanjung-arus"));
    expect(report.range).toBe("I-IV");
    expect(report.rows.filter((r) => r.kind === "SUBTOTAL")).toHaveLength(4);
    // Material and Jasa of one Item Pekerjaan share a line.
    expect(report.rows.find((r) => r.number === "3.1.1")!.components).toHaveLength(2);
  });

  it("shows exactly 110% and a valid Rp0 as Tidak Timpang", () => {
    const { result } = openSession();
    const tanjung = result("vendor-tanjung-arus").rows;
    const selat = result("vendor-selat-baruna").rows;
    const lintang = result("vendor-lintang-pesisir").rows;
    // The 8 inci gate valve: exactly 110% of OE, then Rp1.000 above it.
    expect(component(tanjung, "3.2.10", "MATERIAL")).toEqual([
      expect.objectContaining({
        oe: "18750000",
        offer: "20625000",
        percentageAgainstOE: "1.10",
        classification: "TIDAK_TIMPANG",
      }),
    ]);
    expect(component(selat, "3.2.10", "MATERIAL")).toEqual([
      expect.objectContaining({ offer: "20626000", classification: "TIMPANG" }),
    ]);
    expect(component(lintang, "1.2.1", "SERVICE")).toEqual([
      expect.objectContaining({
        oe: "48500000",
        offer: "53350000",
        percentageAgainstOE: "1.10",
        classification: "TIDAK_TIMPANG",
      }),
    ]);
    for (const [rows, number] of [
      [lintang, "1.2.3"],
      [tanjung, "4.3.5"],
    ] as const)
      expect(component(rows, number, "SERVICE")).toEqual([
        expect.objectContaining({
          offer: "0",
          percentageAgainstOE: "0.00",
          classification: "TIDAK_TIMPANG",
          offerTotal: "0",
        }),
      ]);
  });

  it("keeps Items with only Material or only Jasa", () => {
    const { result } = openSession();
    const { rows } = result("vendor-bumi-kenanga");
    const categories = (number: string) =>
      rows.filter((r) => !r.group && r.number === number).map((r) => r.category);
    const only = (side: "material" | "services") =>
      items.filter((i) => Object.keys(i.price).join() === side);
    expect(only("material").length).toBeGreaterThan(10);
    expect(only("services").length).toBeGreaterThan(10);
    for (const item of only("material")) expect(categories(item.number)).toEqual(["MATERIAL"]);
    for (const item of only("services")) expect(categories(item.number)).toEqual(["SERVICE"]);
    expect(categories("1.3.6")).toEqual(["MATERIAL"]);
    expect(categories("1.1.1")).toEqual(["SERVICE"]);
  });

  it("exports Bab, Volume and Jumlah Harga to Excel", async () => {
    const { result } = openSession();
    const vendor = pipeline.vendors.find((v) => v.id === "vendor-lintang-pesisir")!;
    const book = await buildSnapshotWorkbook(result(vendor.id), pipeline);
    const reopened = new ExcelJS.Workbook();
    await reopened.xlsx.load(await book.xlsx.writeBuffer());
    const sheet = reopened.worksheets[0];
    const value = (row: number, column: number) => sheet.getCell(row, column).value;
    const babs: string[] = [];
    const subtotals: unknown[][] = [];
    let checked = 0;
    for (let row = 10; row <= sheet.rowCount; row++) {
      if (value(row, 2) === "SUBTOTAL") {
        subtotals.push([16, 17, 24, 25].map((column) => value(row, column)));
        continue;
      }
      const roman = value(row, 1);
      if (typeof roman === "string" && /^[IVX]+$/.test(roman)) babs.push(roman);
      const item = items.find((i) => i.number === value(row, 2));
      if (!item) continue;
      checked++;
      const offer = vendor.offer!.prices[item.number];
      expect(value(row, 3)).toBe(item.description);
      expect(value(row, 12)).toBe(item.volume);
      for (const [side, oeColumn, offerColumn] of [
        ["material", 16, 24],
        ["services", 17, 25],
      ] as const) {
        const oe = item.price[side];
        expect(value(row, oeColumn)).toBe(oe === undefined ? null : item.volume * oe);
        expect(value(row, offerColumn)).toBe(oe === undefined ? null : item.volume * offer[side]!);
      }
    }
    expect(babs).toEqual(["I", "II", "III", "IV"]);
    expect(checked).toBe(items.length);
    expect(subtotals).toEqual(
      Object.entries(OE_SECTIONS).map(([bab, oe]) =>
        [...oe, ...ORACLE[vendor.id].offer[bab]].map(Number),
      ),
    );
  });
});
