import { describe, expect, it } from "vitest";
import { estimateAid, priceRange } from "./estimate-aid";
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

  it("matches every spelling of the same Satuan Standar", () => {
    const rows = [
      ["m²", ["m2", "M2", "m²"]],
      ["m³", ["m3", "M3", "m³"]],
      ["kg", ["kg", "Kg", "KG"]],
      ["l", ["ltr", "liter", "l", "L"]],
      ["ls", ["ls", "Ls", "LS"]],
    ] as const;
    for (const [standard, spellings] of rows) {
      const references = spellings.map((unit) => reference(unit, "Pekerjaan uji", unit, "1000"));
      for (const unit of [standard, ...spellings, ` ${spellings[0]} `])
        expect(
          estimateAid(references, { description: "pekerjaan", unit, quantity: "1" }).references,
          `${unit} → ${standard}`,
        ).toEqual(references);
    }
  });

  it("keeps a spelling outside the list, and bh, Ea and m', apart", () => {
    const units = ["bh", "buah", "Ea", "pcs", "unit", "m", "m'", "Set", "set", "m²"];
    const references = units.map((unit) => reference(unit, "Pekerjaan uji", unit, "1000"));
    const found = (unit: string) =>
      estimateAid(references, { description: "pekerjaan", unit, quantity: "1" }).references.map(
        (item) => item.unit,
      );
    for (const unit of units.slice(0, -1)) expect(found(unit)).toEqual([unit]);
    // Spaces at either end never count; capital letters do outside the list.
    expect(found(" Set ")).toEqual(["Set"]);
    expect(found("M²")).toEqual([]);
  });

  it("matches a number in a typed word only whole, while letters may sit inside a longer word", () => {
    const found = (description: string, uraian: string[]) =>
      estimateAid(
        uraian.map((text, index) => reference(String(index), text, "bh", "1000")),
        { description, unit: "bh", quantity: "1" },
      ).references.map((item) => item.description);
    expect(
      found("pipa 4", [
        "Pipa 14 inch",
        "Pipa 40 inch",
        "Pipa 4,5 inch",
        'Pipa 4" Sch 40',
        "Pipa 4 inch",
      ]),
    ).toEqual(['Pipa 4" Sch 40', "Pipa 4 inch"]);
    expect(found("4", ["Tangki 4.000 KL", "Tangki 14 KL", "Tangki 4 KL"])).toEqual(["Tangki 4 KL"]);
    expect(found("1,5", ["Kabel 2x1,5mm", "Kabel 2x11,5mm", "Kabel 2x1,55mm"])).toEqual([
      "Kabel 2x1,5mm",
    ]);
    expect(found("5", ["Pipa 4,5 inch"])).toEqual([]);
    expect(found("dn50", ["Flange DN500", "Flange DN50", "Flange DN50 PN16"])).toEqual([
      "Flange DN50",
      "Flange DN50 PN16",
    ]);
    expect(found("cat", ["Pengecatan tangki"])).toEqual(["Pengecatan tangki"]);
    expect(found("PIPA 4", ["pipa 4 inch"])).toEqual(["pipa 4 inch"]);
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

  it("spreads from the lowest to the highest Material plus Jasa, exactly", () => {
    const references = [
      reference("a", "Kabel", "m", "9007199254740993.125", "0.5"),
      reference("b", "Kabel", "m", undefined, "125000"),
      reference("c", "Kabel", "m", "60000.75", "30000"),
      reference("d", "Kabel", "m"),
    ];
    expect(priceRange(references)).toEqual({ lowest: "0", highest: "9007199254740993.625" });
    expect(priceRange(references.slice(1, 3))).toEqual({
      lowest: "90000.75",
      highest: "125000",
    });
    expect(priceRange([references[1]])).toEqual({ lowest: "125000", highest: "125000" });
    expect(priceRange([])).toBeUndefined();
  });
});
