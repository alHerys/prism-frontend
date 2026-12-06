// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { createHttpClient } from "./client";
import {
  createServerPriceExportGateway,
  mergeServerPriceDeviation,
  readPriceEvaluation,
} from "./price-deviation";
import { vendorPriceResult } from "../../modules/price-deviation/application/vendor-result";
import type { Snapshot } from "../../modules/evaluations/domain/models";
import type { PriceDeviationData } from "../../modules/price-deviation/application/queries";
import type { LocalStore } from "../local/state/store";
import { emptyLocalState } from "../local/state/state";

const OE_HASH = "a".repeat(64);
const OFFER_HASH = "b".repeat(64);

/** A result as the server sends it; the figures are invented. */
function evaluation(overrides: Record<string, unknown> = {}) {
  return {
    id: "pd-1",
    procurement_id: "p-1",
    vendor_id: "v-1",
    vendor_name: "PT Satu",
    status: "PARTIAL",
    classified: 2,
    timpang: 1,
    unevaluated: 2,
    created_at: "2026-11-22T08:00:00+00:00",
    created_by: { account_id: "acc-dewi", name: "Dewi Evaluator" },
    snapshot: {
      procurement: { id: "p-1", name: "Gudang", number: "PRC-1" },
      vendor: { vendor_id: "v-1", name: "PT Satu" },
      oe: {
        document_id: "oe-1",
        vendor_id: null,
        original_filename: "OE.xlsx",
        sha256: OE_HASH,
        revision: 2,
      },
      offer: {
        document_id: "bid-1",
        vendor_id: "v-1",
        original_filename: "Penawaran.xlsx",
        sha256: OFFER_HASH,
        revision: 3,
      },
      policy: "Harga penawaran > 110% OE diklasifikasikan timpang.",
      pairing: "NUMBER_DESCRIPTION_PARENT_V1",
      status: "PARTIAL",
      rows: [
        { description: "SIPIL", group: true, level: 0, number: "I" },
        {
          description: "Galian",
          category: "MATERIAL",
          unit: "m3",
          oe: "100",
          offer: "120",
          source: "OE.xlsx · baris 11 / Penawaran.xlsx · baris 11",
          percentageAgainstOE: "1.20",
          deviation: "0.20",
          classification: "TIMPANG",
          level: 1,
          number: "1.1",
          volume: "2",
          oeTotal: "200",
          offerTotal: "240",
        },
        {
          description: "Galian",
          category: "SERVICE",
          unit: "m3",
          oe: "50",
          offer: "40",
          source: "OE.xlsx · baris 11 / Penawaran.xlsx · baris 11",
          percentageAgainstOE: "0.80",
          deviation: "-0.20",
          classification: "TIDAK_TIMPANG",
          level: 1,
          number: "1.1",
        },
      ],
      summary: {
        sections: {
          I: { oe: { MATERIAL: "200", SERVICE: "0" }, offer: { MATERIAL: "240", SERVICE: "0" } },
        },
        totals: { oe: { MATERIAL: "200", SERVICE: "0" }, offer: { MATERIAL: "240", SERVICE: "0" } },
        combined: { oe: "200", offer: "240" },
      },
      unevaluated: [
        {
          number: "1.2",
          description: "Urugan",
          category: null,
          side: "OE",
          reason: "ONLY_IN_OE",
        },
        {
          number: "1.3",
          description: "Bekisting",
          category: "MATERIAL",
          side: "OE",
          reason: "OFFER_PRICE_MISSING",
        },
      ],
    },
    ...overrides,
  };
}

describe("Harga Timpang results from the server", () => {
  it("reads a result as the pages read a Harga Timpang snapshot", () => {
    const snapshot = readPriceEvaluation(evaluation());
    expect(snapshot).toMatchObject({
      id: "pd-1",
      module: "PRICE_DEVIATION",
      vendorId: "v-1",
      vendorName: "PT Satu",
      status: "PARTIAL",
      actor: { accountId: "acc-dewi", name: "Dewi Evaluator" },
      summary: { combined: { oe: "200", offer: "240" } },
      inputs: {
        oe: { id: "oe-1", kind: "OE", sha256: OE_HASH, procurementId: "p-1" },
        offer: { id: "bid-1", kind: "OFFER", vendorId: "v-1", sha256: OFFER_HASH },
      },
    });
    expect(snapshot.rows[0]).toEqual({ description: "SIPIL", group: true, level: 0, number: "I" });
    expect(snapshot.rows[2]).toMatchObject({ deviation: "-0.20", classification: "TIDAK_TIMPANG" });
    expect(snapshot.excluded).toEqual([
      "1.2 Urugan (tidak ada di Rincian Penawaran)",
      "1.3 Bekisting (Material, harga penawaran kosong)",
    ]);
  });

  it.each([
    ["an unknown classification", { classification: "MAYBE" }],
    ["a figure that is not decimal text", { oe: "1e3" }],
  ])("refuses %s", (_, change) => {
    const raw = evaluation();
    Object.assign(raw.snapshot.rows[1], change);
    expect(() => readPriceEvaluation(raw)).toThrow();
  });

  it("shows the result on the tab only for the vendor's current confirmed sources", () => {
    const state = emptyLocalState();
    state.vendors = [{ id: "v-1", procurementId: "p-1", name: "PT Satu" } as never];
    const doc = (id: string, kind: "OE" | "OFFER", sha256: string) =>
      ({
        id,
        procurementId: "p-1",
        kind,
        sha256,
        name: id,
        status: "CONFIRMED",
        uploadedAt: "2026-11-22T07:00:00+00:00",
        ...(kind === "OFFER" ? { vendorId: "v-1" } : {}),
      }) as never;
    state.documents = [doc("oe-1", "OE", OE_HASH), doc("bid-1", "OFFER", OFFER_HASH)];
    state.snapshots = [
      { id: "hea-1", module: "HEA", createdAt: "2026-11-22T09:00:00Z" } as Snapshot,
    ];
    mergeServerPriceDeviation(state, [readPriceEvaluation(evaluation())]);
    expect(state.snapshots.map((s) => s.id)).toEqual(["hea-1", "pd-1"]);
    const result = vendorPriceResult(state as unknown as PriceDeviationData, "p-1", "v-1");
    expect(result.kind === "ready" && result.snapshot.id).toBe("pd-1");
    // Another Rincian Penawaran for the vendor: the old result no longer applies.
    state.documents = [doc("oe-1", "OE", OE_HASH), doc("bid-2", "OFFER", OFFER_HASH)];
    expect(vendorPriceResult(state as unknown as PriceDeviationData, "p-1", "v-1")).toMatchObject({
      reason: "no-result",
    });
  });

  it("notes a report made from a server result on the server", async () => {
    const request = vi.fn(async () => new Response(null, { status: 204 }));
    const client = createHttpClient({ request });
    const state = emptyLocalState();
    state.snapshots = [readPriceEvaluation(evaluation())];
    const reload = vi.fn(async () => {});
    const base = { recordExport: vi.fn(async () => {}) };
    const gateway = createServerPriceExportGateway(
      client,
      { state } as unknown as LocalStore,
      reload,
      base,
    );
    await gateway.recordExport("pd-1");
    expect(request).toHaveBeenCalledWith(
      "/api/procurements/p-1/price-deviation/evaluations/pd-1/exports",
      expect.objectContaining({ method: "POST" }),
    );
    expect(reload).toHaveBeenCalled();
    // Another result goes on to the next gateway with its kind, such as a Berita Acara of HEA.
    await gateway.recordExport("other", "BERITA_ACARA");
    expect(base.recordExport).toHaveBeenCalledWith("other", "BERITA_ACARA");
  });
});
