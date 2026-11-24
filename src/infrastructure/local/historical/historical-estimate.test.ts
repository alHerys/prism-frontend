import { expect, it } from "vitest";
import { LocalStore } from "../state/store";
import { buildEstimate } from "./historical";
it("includes all matching-unit prices once, excludes other units and preserves previous results", () => {
  const store = new LocalStore();
  const base = {
    documentId: "doc-1",
    documentName: "OE-Historis-2025.xlsx",
    description: "Pengecatan",
    functionName: "Asset Operation Kalimantan",
    period: "2025",
    unit: "m²",
    source: "Rincian OE · D12",
    comparable: false,
  };
  // The reference price is Material plus Jasa; an empty side counts as 0.
  store.state.historicalItems = [
    { ...base, id: "price-0", material: "4", service: "6" },
    { ...base, id: "price-1", service: "20" },
    { ...base, id: "price-2", material: "30" },
    { ...base, id: "price-3", material: "25", service: "15" },
  ];
  store.state.historicalItems.push({ ...base, id: "foreign", material: "1000", unit: "unit" });
  const input = {
    description: "Pekerjaan baru",
    unit: "m²",
    quantity: "2.5",
    referenceIds: ["foreign"],
  };
  const result = buildEstimate(store, input);
  expect(result).toMatchObject({
    total: "62.5",
    median: "25",
    referenceIds: ["price-0", "price-1", "price-2", "price-3"],
  });
  expect(input.referenceIds).toEqual(["foreign"]);
  store.state.historicalItems[0].material = "44";
  const next = buildEstimate(store, input);
  expect(next.total).toBe("87.5");
  expect(store.state.estimates[1].total).toBe("62.5");
  expect(result.total).toBe("62.5");
  const previous = structuredClone(store.state.estimates);
  expect(() => buildEstimate(store, { ...input, quantity: "-1" })).toThrow();
  expect(store.state.estimates).toEqual(previous);
});
