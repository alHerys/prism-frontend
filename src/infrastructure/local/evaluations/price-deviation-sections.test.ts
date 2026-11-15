import { expect, it, vi } from "vitest";
import { createTestSession } from "../testing/test-session";
import { buildPriceDeviationReport } from "../../../modules/evaluations/infrastructure/price-deviation-report";

// The three-row OE laid out in Bab, as an OE with Kelompok Pekerjaan and numbering is registered.
vi.mock("../fixtures/file-registry.json", async (importOriginal) => {
  const original = (await importOriginal<{ default: { id: string; rows?: object[] }[] }>()).default;
  return {
    default: original.map((file) => {
      if (file.id !== "oe-terminal") return file;
      const [pipe, install, valve] = file.rows!;
      return {
        ...file,
        rows: [
          { id: "bab-1", description: "Pekerjaan Pipa", group: true, number: "I", level: 0 },
          { id: "k-1-1", description: "Pipa penyalur", group: true, number: "1.1", level: 1 },
          { ...pipe, number: "1.1.1", level: 2 },
          { ...valve, number: "1.1.2", level: 2 },
          { id: "bab-2", description: "Pekerjaan Pemasangan", group: true, number: "II", level: 0 },
          { ...install, number: "2.1", level: 1 },
          { id: "ket-2-1", description: "Termasuk uji tekan", group: true, level: 2 },
        ],
      };
    }),
  };
});

it("places each Komponen Item in its Bab and sums Material and Jasa per Bab", async () => {
  const s = createTestSession();
  let oe = s.getState().documents.find((d) => d.kind === "OE")!;
  let offer = s.getState().documents.find((d) => d.kind === "OFFER")!;
  // Kelompok Pekerjaan and Keterangan lines are not price items of the source.
  expect(oe.priceItems?.map((item) => item.id)).toEqual(["pipe", "valve", "install"]);
  oe = await s.selectGroup(oe.id, "Harga satuan material dan jasa", oe.revision);
  await s.confirmDocument(oe.id, oe.revision, true);
  offer = await s.selectGroup(offer.id, "Harga satuan material dan jasa", offer.revision);
  offer = await s.reviewPairs(
    offer.id,
    offer.pairs.map((pair) => ({ ...pair, matched: true })),
    offer.revision,
  );
  await s.confirmPairs(offer.id, offer.revision, true);

  const result = await s.evaluateDeviation("proc-terminal", oe.id, offer.id);

  expect(
    result.rows.map((row) => [
      row.number,
      row.level,
      row.group ?? false,
      row.description,
      row.classification,
    ]),
  ).toEqual([
    ["I", 0, true, "Pekerjaan Pipa", undefined],
    ["1.1", 1, true, "Pipa penyalur", undefined],
    ["1.1.1", 2, false, "Pipa baja 4 inci", "TIMPANG"],
    ["1.1.2", 2, false, "Katup gate 4 inci", "TIDAK_TIMPANG"],
    ["II", 0, true, "Pekerjaan Pemasangan", undefined],
    ["2.1", 1, false, "Pemasangan pipa", "TIDAK_TIMPANG"],
    [undefined, 2, true, "Termasuk uji tekan", undefined],
  ]);
  expect(result.summary).toEqual({
    sections: {
      I: {
        oe: { MATERIAL: "15400000", SERVICE: "0" },
        offer: { MATERIAL: "17720000", SERVICE: "0" },
      },
      II: {
        oe: { MATERIAL: "0", SERVICE: "6000000" },
        offer: { MATERIAL: "0", SERVICE: "6600000" },
      },
    },
    totals: {
      oe: { MATERIAL: "15400000", SERVICE: "6000000" },
      offer: { MATERIAL: "17720000", SERVICE: "6600000" },
    },
    combined: { oe: "21400000", offer: "24320000" },
  });
  // The existing report reads the result as Pertamina mode's: Bab, SUBTOTAL and range.
  const report = buildPriceDeviationReport(result);
  expect(report.range).toBe("I-II");
  expect(report.rows.map((row) => [row.kind, row.number ?? row.description])).toEqual([
    ["TITLE", "I"],
    ["TITLE", "1.1"],
    ["ITEM", "1.1.1"],
    ["ITEM", "1.1.2"],
    ["SUBTOTAL", "SUBTOTAL"],
    ["TITLE", "II"],
    ["ITEM", "2.1"],
    ["NOTE", "Termasuk uji tekan"],
    ["SUBTOTAL", "SUBTOTAL"],
  ]);
  expect(report.rows.filter((row) => row.kind === "SUBTOTAL").map((row) => row.totals)).toEqual([
    result.summary!.sections.I,
    result.summary!.sections.II,
  ]);
});
