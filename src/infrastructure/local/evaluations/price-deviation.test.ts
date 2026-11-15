import { describe, expect, it } from "vitest";
import { createTestSession } from "../testing/test-session";
import { createLocalRuntime } from "../runtime";
import { vendorPriceResult } from "../../../modules/price-deviation/application/vendor-result";

const group = "Harga satuan material dan jasa";
type Session = ReturnType<typeof createTestSession>;

async function confirmedOE(s: Session) {
  let oe = s.getState().documents.find((d) => d.kind === "OE")!;
  oe = await s.selectGroup(oe.id, group, oe.revision);
  return s.confirmDocument(oe.id, oe.revision, true);
}

/** Confirms an offer whose Pasangan Item carry the Evaluator's offer prices, keyed by pair id. */
async function confirmedOffer(s: Session, offerId: string, prices: Record<string, string>) {
  let offer = s.getState().documents.find((d) => d.id === offerId)!;
  offer = await s.selectGroup(offer.id, group, offer.revision);
  offer = await s.reviewPairs(
    offer.id,
    offer.pairs.map((pair) => ({
      ...pair,
      matched: pair.id in prices,
      offer: prices[pair.id] ?? pair.offer,
    })),
    offer.revision,
  );
  return s.confirmPairs(offer.id, offer.revision, true);
}

describe("Harga Timpang in standard mode", () => {
  it("classifies each Komponen Item from its confirmed pair, Material and Jasa apart", async () => {
    const s = createTestSession();
    const oe = await confirmedOE(s);
    const nusa = s.getState().documents.find((d) => d.kind === "OFFER")!;
    // Pipa (Material, OE 100.000) exactly 110%; Pemasangan (Jasa, OE 50.000) one rupiah above;
    // Katup (Material, OE 850.000) a valid Rp0 offer.
    await confirmedOffer(s, nusa.id, { pipe: "110000", install: "55001", valve: "0" });

    const result = await s.evaluateDeviation("proc-terminal", oe.id, nusa.id);

    expect(
      result.rows.map((row) => [
        row.description,
        row.category,
        row.percentageAgainstOE,
        row.classification,
      ]),
    ).toEqual([
      ["Pipa baja 4 inci", "MATERIAL", "1.10", "TIDAK_TIMPANG"],
      ["Pemasangan pipa", "SERVICE", "1.10002", "TIMPANG"],
      ["Katup gate 4 inci", "MATERIAL", "0.00", "TIDAK_TIMPANG"],
    ]);
    expect(result.rows.map((row) => [row.oeTotal, row.offerTotal])).toEqual([
      ["12000000", "13200000"],
      ["6000000", "6600120"],
      ["3400000", "0"],
    ]);
    expect(result.summary).toEqual({
      sections: {},
      totals: {
        oe: { MATERIAL: "15400000", SERVICE: "6000000" },
        offer: { MATERIAL: "13200000", SERVICE: "6600120" },
      },
      combined: { oe: "21400000", offer: "19800120" },
    });
    expect(result.status).toBe("COMPLETE");
  });

  it("keeps a result for each Penawaran compared with the same OE", async () => {
    const runtime = createLocalRuntime();
    const s = createTestSession(true, false, runtime);
    const oe = await confirmedOE(s);
    const nusa = s.getState().documents.find((d) => d.kind === "OFFER")!;
    const borneo = await s.uploadRegisteredDocument({
      procurementId: "proc-terminal",
      vendorId: "vendor-borneo",
      kind: "OFFER",
      fixtureId: "bid-borneo",
      name: "Penawaran-Borneo.xlsx",
    });
    await confirmedOffer(s, nusa.id, { pipe: "125000", install: "55000" });
    await confirmedOffer(s, borneo.id, { pipe: "95000", install: "60000" });

    await s.evaluateDeviation("proc-terminal", oe.id, nusa.id);
    await s.evaluateDeviation("proc-terminal", oe.id, borneo.id);

    const classes = (vendorId: string) => {
      const result = vendorPriceResult(
        runtime.priceDeviation.queries.getSnapshot(),
        "proc-terminal",
        vendorId,
      );
      if (result.kind !== "ready") throw new Error(`no result for ${vendorId}`);
      return [
        result.snapshot.vendorName,
        result.snapshot.rows.map((row) => [row.percentageAgainstOE, row.classification]),
      ];
    };
    expect(classes("vendor-nusa")).toEqual([
      "PT Nusa Teknik Mandiri",
      [
        ["1.25", "TIMPANG"],
        ["1.10", "TIDAK_TIMPANG"],
      ],
    ]);
    expect(classes("vendor-borneo")).toEqual([
      "PT Borneo Teknik Nusantara",
      [
        ["0.95", "TIDAK_TIMPANG"],
        ["1.20", "TIMPANG"],
      ],
    ]);
  });
});
