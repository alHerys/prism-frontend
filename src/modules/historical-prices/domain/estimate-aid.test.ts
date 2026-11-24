import { describe, expect, it } from "vitest";
import { estimateAid } from "./estimate-aid";
import type { HistoricalItem } from "./models";

const reference = (
  id: string,
  description: string,
  unit: string,
  material?: string,
  service?: string,
): HistoricalItem => ({
  id,
  documentId: `doc-${id}`,
  documentName: `OE-${id}.xlsx`,
  description,
  functionName: "Asset Operation Kalimantan",
  period: "2025",
  unit,
  ...(material === undefined ? {} : { material }),
  ...(service === undefined ? {} : { service }),
  source: "Rincian OE · B12",
  comparable: false,
});

const painting = [
  reference("2024", "Pengecatan tangki timbun", "m²", "55000", "30000"),
  reference("2025", "Pengecatan tangki", "m²", "60000", "30000"),
  reference("2026", "Pengecatan ulang tangki timbun", "m²", "65000", "30000"),
];

describe("Bantuan Estimasi", () => {
  it("matches only the same unit and an uraian holding every typed word", () => {
    const references = [
      ...painting,
      reference("lis", "Pengecatan tangki (lis)", "m", "18000", "9000"),
      reference("pagar", "Pengecatan pagar", "m²", "25000", "15000"),
      reference("blast", "Pembersihan tangki dengan sandblasting", "m²", undefined, "42000"),
    ];
    const aid = estimateAid(references, {
      description: "pengecatan tangki",
      unit: "m²",
      quantity: "10",
    });
    expect(aid.references.map((item) => item.id)).toEqual(["2024", "2025", "2026"]);
    // The words may sit apart and in another order.
    expect(
      estimateAid(references, { description: "TIMBUN  ulang", unit: "m²", quantity: "1" })
        .references,
    ).toEqual([painting[2]]);
  });

  it("ignores the difference between capital and small letters", () => {
    const aid = estimateAid(painting, {
      description: "PENGECATAN Tangki",
      unit: "m²",
      quantity: "1",
    });
    expect(aid.references).toHaveLength(3);
  });

  it("takes the middle Material and Jasa of three references, and totals from the quantity", () => {
    const aid = estimateAid(painting, {
      description: "Pengecatan tangki",
      unit: "m²",
      quantity: "10",
    });
    expect(aid.price).toEqual({
      material: "60000",
      service: "30000",
      unitPrice: "90000",
      totalMaterial: "600000",
      totalService: "300000",
      total: "900000",
    });
  });

  it("averages the two middle values of an even number of references", () => {
    const aid = estimateAid(painting.slice(0, 2), {
      description: "tangki",
      unit: "m²",
      quantity: "2.5",
    });
    expect(aid.price).toMatchObject({
      material: "57500",
      service: "30000",
      unitPrice: "87500",
      total: "218750",
    });
  });

  it("uses the prices of a single reference", () => {
    const aid = estimateAid(painting, { description: "ulang", unit: "m²", quantity: "3" });
    expect(aid.price).toMatchObject({
      material: "65000",
      service: "30000",
      unitPrice: "95000",
      totalMaterial: "195000",
      totalService: "90000",
      total: "285000",
    });
  });

  it("counts an empty Material or Jasa as 0", () => {
    const references = [
      reference("a", "Galian tanah", "m³", undefined, "95000"),
      reference("b", "Galian tanah", "m³", "10000", "98000"),
      reference("c", "Galian tanah", "m³", "20000"),
    ];
    const aid = estimateAid(references, { description: "galian", unit: "m³", quantity: "2" });
    // Material 0, 10.000, 20.000; Jasa 0, 95.000, 98.000.
    expect(aid.price).toEqual({
      material: "10000",
      service: "95000",
      unitPrice: "105000",
      totalMaterial: "20000",
      totalService: "190000",
      total: "210000",
    });
  });

  it("gives no price without a matching reference", () => {
    expect(estimateAid(painting, { description: "Pengecatan", unit: "m", quantity: "1" })).toEqual({
      references: [],
    });
    expect(estimateAid(painting, { description: "pagar", unit: "m²", quantity: "1" })).toEqual({
      references: [],
    });
    expect(estimateAid(painting, { description: "  ", unit: "m²", quantity: "1" })).toEqual({
      references: [],
    });
  });

  it("keeps decimal precision and refuses a quantity that is not a number", () => {
    const references = [
      reference("a", "Kabel", "m", "9007199254740993.125"),
      reference("b", "Kabel", "m", "9007199254740993.375"),
    ];
    expect(
      estimateAid(references, { description: "kabel", unit: "m", quantity: "0.1" }).price,
    ).toMatchObject({ material: "9007199254740993.25", total: "900719925474099.325" });
    for (const quantity of ["", "-1", "1,2", "NaN"])
      expect(() =>
        estimateAid(painting, { description: "tangki", unit: "m²", quantity }),
      ).toThrow();
  });
});
