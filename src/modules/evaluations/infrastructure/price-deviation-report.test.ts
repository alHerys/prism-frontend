import { describe, expect, it } from "vitest";
import type { PriceAmounts, PriceSummary, ResultRow, Snapshot } from "../domain/models";
import { buildPriceDeviationReport } from "./price-deviation-report";

const snapshotOf = (rows: ResultRow[], summary?: PriceSummary): Snapshot => ({
  id: "r1",
  procurementId: "p1",
  module: "PRICE_DEVIATION",
  actor: null,
  createdAt: "2026-11-06T00:00:00Z",
  status: "COMPLETE",
  policy: "saved",
  vendorId: "v1",
  vendorName: "Vendor A",
  inputs: {
    oe: { id: "oe", name: "oe.xlsx", kind: "OE", procurementId: "p1" },
    offer: { id: "o", name: "o.xlsx", kind: "OFFER", procurementId: "p1", vendorId: "v1" },
  },
  excluded: [],
  rows,
  ...(summary ? { summary } : {}),
});
const title = (number: string, description: string, level: number): ResultRow => ({
  number,
  description,
  level,
  group: true,
});
const note = (description: string, level: number): ResultRow => ({
  description,
  level,
  group: true,
});
const part = (
  number: string | undefined,
  description: string,
  level: number,
  category: "MATERIAL" | "SERVICE",
  volume: string,
  oe: string,
  offer: string,
  oeTotal?: string,
  offerTotal?: string,
): ResultRow => ({
  ...(number ? { number } : {}),
  description,
  level,
  category,
  volume,
  unit: "m",
  oe,
  offer,
  ...(oeTotal ? { oeTotal, offerTotal } : {}),
  percentageAgainstOE: "1",
  classification: "TIMPANG",
});

const amounts = (om: string, os: string, fm: string, fs: string): PriceAmounts => ({
  oe: { MATERIAL: om, SERVICE: os },
  offer: { MATERIAL: fm, SERVICE: fs },
});

describe("laporan Harga Timpang mengikuti struktur referensi", () => {
  // The totals below are deliberately NOT volume × price: the report must show what the result says.
  const summary: PriceSummary = {
    sections: { I: amounts("30", "215", "36", "312"), II: amounts("4", "100", "4", "50") },
    totals: amounts("34", "315", "40", "362"),
    combined: { oe: "349", offer: "402" },
  };
  const rows: ResultRow[] = [
    title("I", "PERSIAPAN", 0),
    part("1.1", "Mobilisasi", 1, "SERVICE", "2", "100", "150", "777", "888"),
    part("1.2", "Cat", 1, "MATERIAL", "3", "10", "12", "30", "36"),
    part("1.2", "Cat", 1, "SERVICE", "3", "5", "4", "15", "12"),
    note("Catatan cat", 2),
    title("II", "SIPIL", 0),
    title("2.1", "Pondasi", 1),
    part("2.1.1", "Galian", 2, "SERVICE", "0.5", "200", "100", "100", "50"),
    part(undefined, "Urugan", 3, "MATERIAL", "4", "1", "1", "4", "4"),
  ];
  const report = buildPriceDeviationReport(snapshotOf(rows, summary));

  it("memberi jenis tiap baris: judul, butir, keterangan, dan subtotal per Bab", () => {
    expect(report.rows.map((row) => [row.kind, row.number ?? row.description])).toEqual([
      ["TITLE", "I"],
      ["ITEM", "1.1"],
      ["ITEM", "1.2"],
      ["NOTE", "Catatan cat"],
      ["SUBTOTAL", "SUBTOTAL"],
      ["TITLE", "II"],
      ["TITLE", "2.1"],
      ["ITEM", "2.1.1"],
      ["ITEM", "Urugan"],
      ["SUBTOTAL", "SUBTOTAL"],
    ]);
  });

  it("menyatukan Material dan Jasa satu butir menjadi satu baris", () => {
    const cat = report.rows.find((row) => row.number === "1.2")!;
    expect(cat.components.map((c) => c.category)).toEqual(["MATERIAL", "SERVICE"]);
    expect(cat.volume).toBe("3");
  });

  it("menampilkan Jumlah Harga dari hasil tanpa menghitung ulang", () => {
    const mob = report.rows.find((row) => row.number === "1.1")!.components[0];
    expect([mob.oeTotal, mob.offerTotal]).toEqual(["777", "888"]);
  });

  it("memakai subtotal dan total dari hasil, bukan menjumlahkan sendiri", () => {
    const [first, second] = report.rows.filter((row) => row.kind === "SUBTOTAL");
    expect(first.totals).toEqual(summary.sections.I);
    expect(second.totals).toEqual(summary.sections.II);
    expect(report.totals).toEqual(summary.totals);
    expect(report.combined).toEqual(summary.combined);
    expect(report.range).toBe("I-II");
  });

  it("tidak menampilkan jumlah apa pun bila hasil tidak membawa ringkasan", () => {
    const flat = buildPriceDeviationReport(
      snapshotOf([{ description: "Pipa", category: "MATERIAL", oe: "5", offer: "6" }]),
    );
    expect(flat.rows.map((row) => row.kind)).toEqual(["ITEM", "SUBTOTAL"]);
    expect(flat.priced).toBe(false);
    expect(flat.rows[0].components[0].oeTotal).toBeUndefined();
    expect(flat.range).toBeUndefined();
  });

  it("memakai total keseluruhan untuk satu subtotal bila hasil tanpa Bab", () => {
    const flat = buildPriceDeviationReport(
      snapshotOf([{ description: "Pipa", category: "MATERIAL", oe: "5", offer: "6" }], {
        sections: {},
        totals: amounts("5", "0", "6", "0"),
        combined: { oe: "5", offer: "6" },
      }),
    );
    expect(flat.priced).toBe(true);
    expect(flat.rows.at(-1)?.totals).toEqual(amounts("5", "0", "6", "0"));
  });
});
