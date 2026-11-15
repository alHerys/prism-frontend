import { describe, expect, it } from "vitest";
import { createTestSession } from "../testing/test-session";
import { createLocalRuntime } from "../runtime";
import { vendorPriceResult } from "../../../modules/price-deviation/application/vendor-result";
import { SYNTHETIC_PROCUREMENTS } from "../fixtures/synthetic/data";
import { PRICE_GROUP } from "../fixtures/synthetic/price-files";

const PROCUREMENT = "proc-dermaga";
const jetty = SYNTHETIC_PROCUREMENTS.find((p) => p.id === PROCUREMENT)!;
type Session = ReturnType<typeof createTestSession>;

const documentOf = (s: Session, kind: "OE" | "OFFER", vendorId?: string) =>
  s
    .getState()
    .documents.find(
      (d) => d.procurementId === PROCUREMENT && d.kind === kind && d.vendorId === vendorId,
    )!;

async function confirmedOE(s: Session) {
  let oe = documentOf(s, "OE");
  oe = await s.selectGroup(oe.id, PRICE_GROUP, oe.revision);
  return s.confirmDocument(oe.id, oe.revision, true);
}

/**
 * Confirms a Vendor's offer whose Pasangan Item carry the Evaluator's offer prices, keyed by pair
 * id. With `only`, every other pair is left unmatched.
 */
async function confirmedOffer(
  s: Session,
  vendorId: string,
  prices: Record<string, string>,
  only = false,
) {
  let offer = documentOf(s, "OFFER", vendorId);
  offer = await s.selectGroup(offer.id, PRICE_GROUP, offer.revision);
  offer = await s.reviewPairs(
    offer.id,
    offer.pairs.map((pair) => ({
      ...pair,
      matched: !only || pair.id in prices,
      offer: prices[pair.id] ?? pair.offer,
    })),
    offer.revision,
  );
  return s.confirmPairs(offer.id, offer.revision, true);
}

describe("Harga Timpang in standard mode", () => {
  it("classifies each Komponen Item from its confirmed pair, Material and Jasa apart", async () => {
    const s = createTestSession(true, true);
    const oe = await confirmedOE(s);
    // Besi tulangan (Material, OE 15.900) exactly 110%; its Jasa (OE 4.000) one rupiah above;
    // Anoda korban (Material, OE 3.281.400) a valid Rp0 offer.
    const offer = await confirmedOffer(s, "vendor-karang-bahari", {
      "2.2.4-M": "17490",
      "2.2.4-J": "4401",
      "2.3.5-M": "0",
    });

    const result = await s.evaluateDeviation(PROCUREMENT, oe.id, offer.id);

    const row = (number: string, category: string) =>
      result.rows.find((r) => !r.group && r.number === number && r.category === category)!;
    expect(
      [row("2.2.4", "MATERIAL"), row("2.2.4", "SERVICE"), row("2.3.5", "MATERIAL")].map((r) => [
        r.description,
        r.percentageAgainstOE,
        r.classification,
        r.oeTotal,
        r.offerTotal,
      ]),
    ).toEqual([
      ["Besi tulangan ulir BJTS 420", "1.10", "TIDAK_TIMPANG", "73140000", "80454000"],
      ["Besi tulangan ulir BJTS 420", "1.10025", "TIMPANG", "18400000", "20244600"],
      ["Anoda korban aluminium untuk tiang pancang", "0.00", "TIDAK_TIMPANG", "210009600", "0"],
    ]);
    const timpang = (category: string) =>
      result.rows.filter((r) => r.category === category && r.classification === "TIMPANG").length;
    expect([timpang("MATERIAL"), timpang("SERVICE")]).toEqual([0, 4]);
    // Expected values from scripts/price-deviation-oracle.py (Python Decimal, precision 50) on the
    // Komponen Item of the data module with the three offer prices above.
    const sides = (material: string, services: string) => ({
      MATERIAL: material,
      SERVICE: services,
    });
    expect(result.summary).toEqual({
      sections: {
        I: { oe: sides("31180500", "500849600"), offer: sides("32132000", "534548000") },
        II: { oe: sides("2088111000", "809784400"), offer: sides("1794304000", "772700600") },
        III: { oe: sides("521428600", "404147800"), offer: sides("517975000", "391301000") },
        IV: { oe: sides("0", "66653900"), offer: sides("0", "63264000") },
      },
      totals: {
        oe: sides("2640720100", "1781435700"),
        offer: sides("2344411000", "1761813600"),
      },
      combined: { oe: "4422155800", offer: "4106224600" },
    });
    expect(result.status).toBe("COMPLETE");
  });

  it("keeps a result for each Penawaran compared with the same OE", async () => {
    const runtime = createLocalRuntime(true, true);
    const s = createTestSession(true, true, runtime);
    const oe = await confirmedOE(s);
    const karang = await confirmedOffer(
      s,
      "vendor-karang-bahari",
      { "2.2.4-M": "19875", "2.2.4-J": "4400" },
      true,
    );
    const lumut = await confirmedOffer(
      s,
      "vendor-lumut-samudra",
      { "2.2.4-M": "15105", "2.2.4-J": "4800" },
      true,
    );

    await s.evaluateDeviation(PROCUREMENT, oe.id, karang.id);
    await s.evaluateDeviation(PROCUREMENT, oe.id, lumut.id);

    const classes = (vendorId: string) => {
      const result = vendorPriceResult(
        runtime.priceDeviation.queries.getSnapshot(),
        PROCUREMENT,
        vendorId,
      );
      if (result.kind !== "ready") throw new Error(`no result for ${vendorId}`);
      return [
        result.snapshot.vendorName,
        result.snapshot.rows
          .filter((row) => !row.group)
          .map((row) => [row.percentageAgainstOE, row.classification]),
      ];
    };
    const name = (vendorId: string) => jetty.vendors.find((v) => v.id === vendorId)!.name;
    expect(classes("vendor-karang-bahari")).toEqual([
      name("vendor-karang-bahari"),
      [
        ["1.25", "TIMPANG"],
        ["1.10", "TIDAK_TIMPANG"],
      ],
    ]);
    expect(classes("vendor-lumut-samudra")).toEqual([
      name("vendor-lumut-samudra"),
      [
        ["0.95", "TIDAK_TIMPANG"],
        ["1.20", "TIMPANG"],
      ],
    ]);
  });
});
