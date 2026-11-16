import { expect, it } from "vitest";
import { createTestSession } from "../testing/test-session";
import { buildPriceDeviationReport } from "../../../modules/evaluations/infrastructure/price-deviation-report";
import { PRICE_GROUP, syntheticPairs } from "../fixtures/synthetic/price-files";

const PROCUREMENT = "proc-dermaga";

it("places each Komponen Item in its Bab and sums Material and Jasa per Bab", async () => {
  const s = createTestSession(true, true);
  const { documents } = s.getState();
  let oe = documents.find((d) => d.procurementId === PROCUREMENT && d.kind === "OE")!;
  let offer = documents.find((d) => d.kind === "OFFER" && d.vendorId === "vendor-karang-bahari")!;
  // Bab, Kelompok Pekerjaan and Keterangan lines are not price items of the source.
  expect(oe.priceItems?.map((item) => item.id)).toEqual(
    syntheticPairs("bid-karang-bahari")!.map((pair) => pair.id),
  );
  oe = await s.selectGroup(oe.id, PRICE_GROUP, oe.revision);
  await s.confirmDocument(oe.id, oe.revision, true);
  offer = await s.selectGroup(offer.id, PRICE_GROUP, offer.revision);
  await s.confirmPairs(offer.id, offer.revision, true);

  const result = await s.evaluateDeviation(PROCUREMENT, oe.id, offer.id);

  expect(
    result.rows
      .slice(0, 9)
      .map((row) => [
        row.number,
        row.level,
        row.group ?? false,
        row.description,
        row.classification,
      ]),
  ).toEqual([
    ["I", 0, true, "PEKERJAAN PERSIAPAN", undefined],
    ["1.1", 1, true, "Administrasi dan Keselamatan Kerja", undefined],
    ["1.1.1", 2, false, "Penyusunan rencana mutu, rencana K3, dan metode kerja", "TIDAK_TIMPANG"],
    ["1.1.2", 2, false, "Survei kondisi awal dermaga dan dokumentasi kerusakan", "TIMPANG"],
    [
      undefined,
      3,
      true,
      "Hasil survei diserahkan sebagai laporan bergambar sebelum pekerjaan dimulai",
      undefined,
    ],
    [
      "1.1.3",
      2,
      false,
      "Rambu keselamatan, pelampung, dan jaring pengaman kerja di atas air",
      "TIDAK_TIMPANG",
    ],
    [
      "1.1.3",
      2,
      false,
      "Rambu keselamatan, pelampung, dan jaring pengaman kerja di atas air",
      "TIDAK_TIMPANG",
    ],
    ["1.1.4", 2, false, "Laporan kemajuan pekerjaan dan dokumentasi foto", "TIDAK_TIMPANG"],
    ["1.2", 1, true, "Mobilisasi dan Fasilitas Kerja", undefined],
  ]);
  expect(result.rows.filter((row) => row.group && row.level === 0).map((r) => r.number)).toEqual([
    "I",
    "II",
    "III",
    "IV",
  ]);
  // Expected values from scripts/price-deviation-oracle.py (Python Decimal, precision 50) on the
  // Komponen Item of the data module.
  const sides = (material: string, services: string) => ({
    MATERIAL: material,
    SERVICE: services,
  });
  expect(result.summary).toEqual({
    sections: {
      I: { oe: sides("31180500", "500849600"), offer: sides("32132000", "534548000") },
      II: { oe: sides("2088111000", "809784400"), offer: sides("1976378000", "770856000") },
      III: { oe: sides("521428600", "404147800"), offer: sides("517975000", "391301000") },
      IV: { oe: sides("0", "66653900"), offer: sides("0", "63264000") },
    },
    totals: {
      oe: sides("2640720100", "1781435700"),
      offer: sides("2526485000", "1759969000"),
    },
    combined: { oe: "4422155800", offer: "4286454000" },
  });
  // The existing report reads the result as Pertamina mode's: Bab, SUBTOTAL and range.
  const report = buildPriceDeviationReport(result);
  expect(report.range).toBe("I-IV");
  expect(report.rows.slice(0, 8).map((row) => [row.kind, row.number ?? row.description])).toEqual([
    ["TITLE", "I"],
    ["TITLE", "1.1"],
    ["ITEM", "1.1.1"],
    ["ITEM", "1.1.2"],
    ["NOTE", "Hasil survei diserahkan sebagai laporan bergambar sebelum pekerjaan dimulai"],
    ["ITEM", "1.1.3"],
    ["ITEM", "1.1.4"],
    ["TITLE", "1.2"],
  ]);
  const subtotals = report.rows.flatMap((row, index) =>
    row.kind === "SUBTOTAL" ? [[report.rows[index + 1]?.number, row.totals]] : [],
  );
  expect(subtotals).toEqual([
    ["II", result.summary!.sections.I],
    ["III", result.summary!.sections.II],
    ["IV", result.summary!.sections.III],
    [undefined, result.summary!.sections.IV],
  ]);
});
