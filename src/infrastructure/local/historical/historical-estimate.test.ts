import { expect, it } from "vitest";
import { LocalStore } from "../state/store";
import { buildEstimate } from "./historical";

const base = {
  documentId: "doc-1",
  documentName: "OE-Historis-2025.xlsx",
  functionName: "Asset Operation Kalimantan",
  period: "2025",
  source: "Rincian OE · D12",
  comparable: false,
};

it("estimates from every matching reference and keeps earlier results", () => {
  const store = new LocalStore();
  store.state.historicalItems = [
    { ...base, id: "a", description: "Pengecatan tangki", unit: "m²", material: "4", service: "6" },
    { ...base, id: "b", description: "Pengecatan tangki timbun", unit: "m²", service: "20" },
    { ...base, id: "c", description: "Pengecatan tangki", unit: "m²", material: "30" },
    { ...base, id: "d", description: "Pengecatan pagar", unit: "m²", material: "99" },
    { ...base, id: "e", description: "Pengecatan tangki", unit: "m", material: "1000" },
  ];
  const input = { description: "pengecatan TANGKI", unit: "m²", quantity: "2.5" };
  const result = buildEstimate(store, input).estimate!;
  // Material 0, 4, 30 → 4; Jasa 0, 6, 20 → 6.
  expect(result).toMatchObject({
    referenceIds: ["a", "b", "c"],
    material: "4",
    service: "6",
    unitPrice: "10",
    totalMaterial: "10",
    totalService: "15",
    total: "25",
  });
  expect(store.state.events[0]).toMatchObject({ module: "BANK", type: "ESTIMATED" });
  store.state.historicalItems[0].material = "44";
  const next = buildEstimate(store, input).estimate!;
  // Material 0, 30, 44 → 30.
  expect(next.total).toBe("90");
  expect(store.state.estimates.map((e) => e.total)).toEqual(["90", "25"]);
  expect(result.total).toBe("25");
});

it("refuses without a matching reference or with an invalid quantity, keeping state", () => {
  const store = new LocalStore();
  store.state.historicalItems = [
    { ...base, id: "a", description: "Galian tanah", unit: "m³", service: "95000" },
  ];
  const previous = structuredClone(store.state);
  expect(() =>
    buildEstimate(store, { description: "Galian tanah", unit: "m²", quantity: "1" }),
  ).toThrow("Tidak ada acuan harga yang cocok.");
  expect(() =>
    buildEstimate(store, { description: "Galian batu", unit: "m³", quantity: "1" }),
  ).toThrow("Tidak ada acuan harga yang cocok.");
  expect(() =>
    buildEstimate(store, { description: "Galian", unit: "m³", quantity: "-1" }),
  ).toThrow();
  expect(() => buildEstimate(store, { description: " ", unit: "m³", quantity: "1" })).toThrow(
    "Uraian pekerjaan wajib diisi.",
  );
  expect(store.state).toEqual(previous);
});
