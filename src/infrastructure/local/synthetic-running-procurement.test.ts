import { describe, expect, it } from "vitest";
import { createTestApplication } from "../../testing/application";
import { createLocalRuntime } from "./runtime";
import { createTestSession } from "./testing/test-session";
import { registry } from "./fixtures/registry";
import { SYNTHETIC_PROCUREMENTS } from "./fixtures/synthetic/data";
import { PRICE_GROUP } from "./fixtures/synthetic/price-files";

const PROCUREMENT = "proc-dermaga";
const jetty = SYNTHETIC_PROCUREMENTS.find((p) => p.id === PROCUREMENT)!;
// The Evaluator's own input in these tests; the seed has none.
const PREFERENCES = { preferensi_barang: "0.08", preferensi_jasa: "0.15" };

function openSession() {
  const runtime = createLocalRuntime(true, true);
  const session = createTestSession(true, true, runtime);
  const whatIf = createTestApplication(runtime).hea.commands.whatIf;
  const state = () => session.getState();
  const documents = () =>
    state().documents.filter((d) => d.procurementId === PROCUREMENT && !d.supersededBy);
  const formA5 = (vendorId: string) =>
    documents().find((d) => d.kind === "FORM_A5" && d.vendorId === vendorId)!;
  const offer = (vendorId: string) =>
    documents().find((d) => d.kind === "OFFER" && d.vendorId === vendorId)!;
  const oe = () => documents().find((d) => d.kind === "OE")!;
  const results = (module: string) =>
    state().snapshots.filter((s) => s.procurementId === PROCUREMENT && s.module === module);
  const whatIfStatus = () =>
    whatIf
      .entries(state().procurements, state().snapshots)
      .find((e) => e.procurement.id === PROCUREMENT)!.status;
  const confirmPreferences = async () => {
    const procurement = await session.setPreferences(PROCUREMENT, PREFERENCES, 0);
    return session.confirmPreferences(PROCUREMENT, procurement.preferenceRevision);
  };
  const heaRows = () => results("HEA")[0].rows.map((r) => [r.vendorName, r.rank, r.hea]);
  return {
    session,
    whatIf,
    state,
    documents,
    formA5,
    offer,
    oe,
    results,
    whatIfStatus,
    confirmPreferences,
    heaRows,
  };
}

// Expected values from scripts/hea-oracle.py (Python Decimal, precision 50; trailing zeros dropped)
// with the Preferensi above.
const HEA_CORRECTED = [
  ["CV Lumut Samudra Catindo", 1, "4132051175.8973229617028924115809264158009235814388"],
  ["PT Karang Bahari Wiratama", 2, "4182884205.0599823990506076307212110223289520356227"],
];
const HEA_AS_READ = [
  ["PT Karang Bahari Wiratama", 1, "4182884205.0599823990506076307212110223289520356227"],
  ["CV Lumut Samudra Catindo", 2, "4206418897.684605757196495619524405506883604505632"],
];
// Expected values from scripts/price-deviation-oracle.py (Python Decimal, precision 50) on the
// Komponen Item of the data module: [Material, Jasa] per Bab.
const OE_SECTIONS = {
  I: ["31180500", "500849600"],
  II: ["2088111000", "809784400"],
  III: ["521428600", "404147800"],
  IV: ["0", "66653900"],
};
const OFFER_SECTIONS: Record<string, { timpang: [number, number]; offer: typeof OE_SECTIONS }> = {
  "vendor-karang-bahari": {
    timpang: [0, 3],
    offer: {
      I: ["32132000", "534548000"],
      II: ["1976378000", "770856000"],
      III: ["517975000", "391301000"],
      IV: ["0", "63264000"],
    },
  },
  "vendor-lumut-samudra": {
    timpang: [2, 3],
    offer: {
      I: ["28167000", "478563000"],
      II: ["1973398000", "718920000"],
      III: ["527736000", "379477000"],
      IV: ["0", "66347000"],
    },
  },
};
const sides = ([material, services]: string[]) => ({ MATERIAL: material, SERVICE: services });

describe("Pengadaan Perbaikan Dermaga dan Pengecatan, still running", () => {
  it("has two Form A5, an OE and a Penawaran per Vendor uploaded but not reviewed", () => {
    const { state, documents, results, whatIf, whatIfStatus } = openSession();
    const procurement = state().procurements.find((p) => p.id === PROCUREMENT)!;
    expect(procurement).toMatchObject({
      name: "Perbaikan Dermaga dan Pengecatan",
      number: "PRC-2026-033",
      preferenceRevision: 0,
      preferenceConfirmed: false,
    });
    expect(procurement.preferences).toBeUndefined();
    expect(state().vendors.filter((v) => v.procurementId === PROCUREMENT)).toEqual([
      { id: "vendor-karang-bahari", procurementId: PROCUREMENT, name: "PT Karang Bahari Wiratama" },
      { id: "vendor-lumut-samudra", procurementId: PROCUREMENT, name: "CV Lumut Samudra Catindo" },
    ]);
    expect(documents().map((d) => [d.kind, d.vendorId ?? null, d.name, d.status])).toEqual([
      ["FORM_A5", "vendor-karang-bahari", "Form-A5-Karang-Bahari-Wiratama.pdf", "REVIEW_REQUIRED"],
      ["FORM_A5", "vendor-lumut-samudra", "Form-A5-Lumut-Samudra-Catindo.pdf", "REVIEW_REQUIRED"],
      ["OE", null, "OE-Perbaikan-Dermaga.xlsx", "REVIEW_REQUIRED"],
      ["OFFER", "vendor-karang-bahari", "Penawaran-Karang-Bahari-Wiratama.xlsx", "REVIEW_REQUIRED"],
      ["OFFER", "vendor-lumut-samudra", "Penawaran-Lumut-Samudra-Catindo.xlsx", "REVIEW_REQUIRED"],
    ]);
    // No Kelompok Harga chosen and no Pasangan Item confirmed yet.
    for (const d of documents().filter((d) => d.kind !== "FORM_A5")) {
      expect(d.groups).toEqual([PRICE_GROUP, "Ringkasan total"]);
      expect(d.selectedGroup).toBeUndefined();
      expect(d.pairs.some((p) => p.confirmed)).toBe(false);
    }
    // Every source file can be opened from review.
    for (const d of documents()) {
      const file = registry.find((f) => f.id === d.fixtureId)!;
      expect(file).toMatchObject({ kind: d.kind, path: `/files/${d.name}` });
    }
    expect(state().snapshots.filter((s) => s.procurementId === PROCUREMENT)).toEqual([]);
    expect(results("HEA")).toEqual([]);
    expect(
      state()
        .events.filter((e) => e.procurementId === PROCUREMENT)
        .map((e) => [e.module, e.type])
        // Newest first.
        .reverse(),
    ).toEqual([
      ["PROCUREMENT", "CREATED"],
      ["HEA", "UPLOADED"],
      ["HEA", "UPLOADED"],
      ["PRICE_DEVIATION", "UPLOADED"],
      ["PRICE_DEVIATION", "UPLOADED"],
      ["PRICE_DEVIATION", "UPLOADED"],
    ]);
    // What-if cannot be opened before HEA is calculated.
    expect(whatIfStatus()).toBe("none");
    expect(whatIf.open(state().snapshots, PROCUREMENT).status).toBe("none");
  });

  it("reads TKDN Jasa of one Form A5 wrong, against the figure its source prints", () => {
    const { formA5 } = openSession();
    const lumut = formA5("vendor-lumut-samudra");
    expect(lumut.candidate!.tkdn_jasa).toBe("0.216");
    expect(lumut.reviewed!.tkdn_jasa).toBe("0.216");
    expect(lumut.sources.find((s) => s.field === "tkdn_jasa")!.quote).toBe(
      "Sub Jumlah II (Jasa): % TKDN 31,60%",
    );
    expect(lumut.warnings).toEqual([]);
    // The other Form A5 is read as printed.
    expect(formA5("vendor-karang-bahari").candidate).toMatchObject({
      tkdn_barang: "0.336",
      tkdn_jasa: "0.412",
    });
  });

  it("goes from review and correction through Preferensi to HEA, What-if and Harga Timpang", async () => {
    const {
      session,
      whatIf,
      state,
      formA5,
      offer,
      oe,
      results,
      whatIfStatus,
      confirmPreferences,
      heaRows,
    } = openSession();

    // Review: the Evaluator corrects TKDN Jasa to the printed 31,6% and confirms both Form A5.
    const misread = formA5("vendor-lumut-samudra");
    const corrected = await session.reviewDocument(
      misread.id,
      { ...misread.reviewed!, tkdn_jasa: "0.316" },
      misread.revision,
    );
    expect(corrected).toMatchObject({ status: "REVIEW_REQUIRED", revision: 2 });
    expect(corrected.candidate!.tkdn_jasa).toBe("0.216");
    expect(corrected.reviewed!.tkdn_jasa).toBe("0.316");
    await session.confirmDocument(corrected.id, corrected.revision);
    const karang = formA5("vendor-karang-bahari");
    await session.confirmDocument(karang.id, karang.revision);
    expect([formA5("vendor-karang-bahari").status, formA5("vendor-lumut-samudra").status]).toEqual([
      "CONFIRMED",
      "CONFIRMED",
    ]);
    // Confirmed Form A5 without Preferensi give no HEA yet.
    expect(results("HEA")).toEqual([]);
    expect(whatIfStatus()).toBe("none");

    // Preferensi: confirming it calculates HEA and Peringkat Vendor.
    await confirmPreferences();
    expect(results("HEA")).toHaveLength(1);
    expect(results("HEA")[0].status).toBe("COMPLETE");
    expect(heaRows()).toEqual(HEA_CORRECTED);
    const lumut = results("HEA")[0].rows.find((r) => r.vendorId === "vendor-lumut-samudra")!;
    // TKDN Jasa 31,6% is above the 30% threshold: Preferensi Jasa 31,6% × 15%.
    expect(lumut.calculation!.kpj).toBe("0.0474");

    // What-if opens from the new Hasil Evaluasi with no change at the Titik Awal.
    expect(whatIfStatus()).toBe("ready");
    const opened = whatIf.open(state().snapshots, PROCUREMENT);
    if (opened.status !== "ready") throw new Error(opened.status);
    expect(opened.workspace.results.map((r) => [r.vendorId, r.rank, r.heaChange])).toEqual([
      ["vendor-lumut-samudra", 1, "0"],
      ["vendor-karang-bahari", 2, "0"],
    ]);

    // Harga Timpang: the OE and each Penawaran need the Kelompok Harga of Harga Satuan.
    let ownerEstimate = oe();
    ownerEstimate = await session.selectGroup(
      ownerEstimate.id,
      PRICE_GROUP,
      ownerEstimate.revision,
    );
    ownerEstimate = await session.confirmDocument(ownerEstimate.id, ownerEstimate.revision);
    expect(ownerEstimate.status).toBe("CONFIRMED");
    for (const vendor of jetty.vendors) {
      let document = offer(vendor.id);
      // Ringkasan total carries no Harga Satuan to pair.
      document = await session.selectGroup(document.id, "Ringkasan total", document.revision);
      await expect(session.confirmPairs(document.id, document.revision)).rejects.toMatchObject({
        code: "GROUP_REQUIRED",
      });
      document = await session.selectGroup(document.id, PRICE_GROUP, document.revision);
      expect(document.pairs).toHaveLength(66);
      expect(document.pairs.every((p) => p.matched && !p.confirmed)).toBe(true);
      document = await session.confirmPairs(document.id, document.revision);
      expect(document.status).toBe("CONFIRMED");
      await session.evaluateDeviation(PROCUREMENT, ownerEstimate.id, document.id);
    }
    const deviations = results("PRICE_DEVIATION");
    expect(deviations).toHaveLength(2);
    for (const [vendorId, expected] of Object.entries(OFFER_SECTIONS)) {
      const result = deviations.find((s) => s.vendorId === vendorId)!;
      expect(result.status).toBe("COMPLETE");
      expect(result.summary!.sections).toEqual(
        Object.fromEntries(
          Object.entries(OE_SECTIONS).map(([bab, values]) => [
            bab,
            { oe: sides(values), offer: sides(expected.offer[bab as keyof typeof OE_SECTIONS]) },
          ]),
        ),
      );
      const timpang = (category: string) =>
        result.rows.filter((r) => r.category === category && r.classification === "TIMPANG").length;
      expect([timpang("MATERIAL"), timpang("SERVICE")]).toEqual(expected.timpang);
      expect(result.rows.filter((r) => r.group && r.level === 0).map((r) => r.number)).toEqual([
        "I",
        "II",
        "III",
        "IV",
      ]);
    }
  });

  it("ranks the other Vendor first when the misread TKDN is confirmed as read", async () => {
    const { session, documents, confirmPreferences, heaRows } = openSession();
    for (const d of documents().filter((d) => d.kind === "FORM_A5"))
      await session.confirmDocument(d.id, d.revision);
    await confirmPreferences();
    // TKDN Jasa 21,6% is below the 30% threshold, so no Preferensi Jasa.
    expect(heaRows()).toEqual(HEA_AS_READ);
  });
});
