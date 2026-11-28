import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { registry } from "./registry";
describe("registered source files", () => {
  it("matches every downloadable file to its SHA-256 registry entry", () => {
    expect(registry).toHaveLength(37);
    expect(new Set(registry.map((d) => d.id)).size).toBe(37);
    expect(new Set(registry.map((d) => d.name)).size).toBe(37);
    for (const file of registry) {
      const bytes = readFileSync(new URL("../../../../public" + file.path, import.meta.url));
      expect(createHash("sha256").update(bytes).digest("hex")).toBe(file.sha256);
      expect(bytes.byteLength).toBeGreaterThan(500);
      // An OE Historis is read from its file; its sources come from that reading.
      if (file.kind !== "HISTORICAL_OE") expect(file.sources.length).toBeGreaterThan(0);
    }
  });
  it("uses contract decimal strings and individually identified historical periods", () => {
    expect(registry.find((d) => d.id === "a5-rimba-arus")!.values!.hpb).toBe("3720000000");
    expect(registry.find((d) => d.id === "a5-sungai-lebar")!.values!.tkdn_barang).toBe("0.249");
    expect(registry.filter((d) => d.kind === "HISTORICAL_OE").map((d) => d.period)).toEqual([
      "2024",
      "2025",
      "2026",
      "2023",
      "2022",
      "2022",
      "2023",
      "2023",
      "2024",
      "2025",
      "2025",
      "2026",
    ]);
  });
});
