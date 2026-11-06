import { describe, expect, it } from "vitest";
import { validateCatalog } from "./catalog";
import { syntheticCatalog } from "./test-data";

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
