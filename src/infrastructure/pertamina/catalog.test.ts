import { describe, expect, it } from "vitest";
import { validateCatalog } from "./catalog";
import { syntheticCatalog, syntheticCostComponents } from "./test-data";

describe("Komponen Biaya tables in the Pertamina catalog", () => {
  it("accepts a Form A5 with a printed table next to one without", () => {
    const catalog = validateCatalog(syntheticCatalog());
    expect(catalog.a5[0].candidate.values.komponen_biaya).toEqual(syntheticCostComponents());
    expect(catalog.a5[1].candidate.values).not.toHaveProperty("komponen_biaya");
  });

  it("rejects a table that is not shaped like the printed Form A5 table", () => {
    const broken = [
      (t: Record<string, unknown>) => delete t.services,
      (t: { goods: { name: string }[] }) => (t.goods[0].name = " "),
      (t: { goods: { domestic: string }[] }) => (t.goods[1].domestic = "-1"),
      (t: { printed: { combined: { total: string } } }) => (t.printed.combined.total = "1,400"),
      (t: Record<string, unknown>) => delete t.printed,
    ];
    for (const breakTable of broken) {
      const catalog = syntheticCatalog();
      breakTable(catalog.a5[0].candidate.values.komponen_biaya as never);
      expect(() => validateCatalog(catalog)).toThrow();
    }
  });
});

describe("price rows in the Pertamina catalog", () => {
  it("accepts title lines that carry only numbering and depth", () => {
    const catalog = syntheticCatalog();
    catalog.priceRows.unshift({
      description: "PEKERJAAN PERSIAPAN",
      group: true,
      number: "I",
      level: 0,
    });
    expect(() => validateCatalog(structuredClone(catalog))).not.toThrow();
  });

  it("rejects a title line with no depth or description", () => {
    for (const bad of [
      { description: "Judul", group: true },
      { group: true, level: 0 },
    ]) {
      const catalog = syntheticCatalog();
      catalog.priceRows.unshift(bad);
      expect(() => validateCatalog(structuredClone(catalog))).toThrow("Hasil harga sumber");
    }
  });

  it("still rejects a Komponen Item without a classification", () => {
    const catalog = syntheticCatalog();
    catalog.priceRows.unshift({ description: "Tanpa status", category: "MATERIAL", level: 1 });
    expect(() => validateCatalog(structuredClone(catalog))).toThrow("Hasil harga sumber");
  });
});
