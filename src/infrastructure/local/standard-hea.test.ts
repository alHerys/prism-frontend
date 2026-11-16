import { describe, expect, it } from "vitest";
import { SYNTHETIC_PROCUREMENTS } from "./fixtures/synthetic/data";
import { printedA5Values } from "./fixtures/synthetic/form-a5";
import { createLocalRuntime } from "./runtime";
import { createTestSession } from "./testing/test-session";

const PROCUREMENT = "proc-dermaga";
const preferences = { preferensi_barang: "0.15", preferensi_jasa: "0.075" };
const printed = Object.fromEntries(
  SYNTHETIC_PROCUREMENTS.find((p) => p.id === PROCUREMENT)!.vendors.map((v) => [
    v.id,
    printedA5Values(v.formA5),
  ]),
);

const openSession = () => createTestSession(true, true, createLocalRuntime(true, true));

const formA5 = (s: ReturnType<typeof openSession>) =>
  s
    .getState()
    .documents.filter(
      (d) => d.kind === "FORM_A5" && d.procurementId === PROCUREMENT && !d.removedAt,
    );

async function reviewedSession() {
  const s = openSession();
  for (const doc of formA5(s)) {
    const updated = await s.reviewDocument(doc.id, printed[doc.vendorId!], doc.revision);
    await s.confirmDocument(doc.id, updated.revision, true);
  }
  return s;
}

// Expected values from scripts/hea-oracle.py (Python Decimal, precision 50; trailing zeros dropped).
const HEA = {
  karang: "4177475925.8227694920040068804630002237783192423423",
  lumut: "4121217587.9198015661097479848443603459697102702025",
};
const HEA_CHANGED = {
  karang: "4122723496.2282592856472263292095788448457292675214",
  lumut: "4076327425.4232417602254745500180664946802905550244",
};

describe("standard-mode HEA is calculated from confirmed Form A5 and Preferensi", () => {
  it("keeps the Karang Bahari and Lumut Samudra results to the last digit", async () => {
    const s = await reviewedSession();
    await s.setPreferences(PROCUREMENT, preferences, 0);
    await s.confirmPreferences(PROCUREMENT, 1);
    const result = await s.evaluateHEA(
      PROCUREMENT,
      formA5(s).map((d) => d.id),
    );
    expect(result.rows.map((r) => [r.vendorName, r.rank, r.hea])).toEqual([
      ["CV Lumut Samudra Catindo", 1, HEA.lumut],
      ["PT Karang Bahari Wiratama", 2, HEA.karang],
    ]);
    expect(result.rows.map((r) => r.calculation)).toEqual([
      {
        total: "4172608000",
        tkdnCombined: "0.29660262742150712456094605580011350215500713223001",
        kpb: "0.0426",
        kpj: "0.0237",
        heGoods: "2425955304.0475733742566660272395933243813543065413",
        heServices: "1605262283.8722281918530819576047670215883559636612",
        heCombined: "4031217587.9198015661097479848443603459697102702025",
      },
      {
        total: "4286454000",
        tkdnCombined: "0.36720473099676329198913600845827343533839392654161",
        kpb: "0.0504",
        kpj: "0.0309",
        heGoods: "2405259900.9900990099009900990099009900990099009901",
        heServices: "1707216024.8326704821030167814530992336793093413522",
        heCombined: "4112475925.8227694920040068804630002237783192423423",
      },
    ]);
  });

  it("ranks two equal HEA values as Seri", async () => {
    const s = openSession();
    const tied = s
      .getState()
      .documents.filter((d) => d.kind === "FORM_A5" && d.procurementId === "proc-tangki-timbun");
    const result = await s.evaluateHEA("proc-tangki-timbun", tied.map((d) => d.id).reverse());
    // Expected values from scripts/hea-oracle.py with the seeded Preferensi of the Pengadaan.
    expect(result.rows.map((r) => [r.vendorName, r.rank, r.hea])).toEqual([
      ["PT Sungai Lebar Rekatama", 1, "5735000000"],
      ["PT Kayu Ara Teknindo", 1, "5735000000"],
      ["CV Bukit Lumpang Mandiri", 3, "6037894924.6611040939846270149456968319630372210301"],
    ]);
  });
  it("follows a Preferensi change instead of refusing values outside the fixture", async () => {
    const s = await reviewedSession();
    await s.setPreferences(PROCUREMENT, { preferensi_barang: "0.2", preferensi_jasa: "0.1" }, 0);
    await s.confirmPreferences(PROCUREMENT, 1);
    const result = await s.evaluateHEA(
      PROCUREMENT,
      formA5(s).map((d) => d.id),
    );
    expect(result.rows.map((r) => [r.vendorName, r.rank, r.hea])).toEqual([
      ["CV Lumut Samudra Catindo", 1, HEA_CHANGED.lumut],
      ["PT Karang Bahari Wiratama", 2, HEA_CHANGED.karang],
    ]);
  });
});

const heaResults = (s: ReturnType<typeof openSession>) =>
  s.getState().snapshots.filter((r) => r.module === "HEA" && r.procurementId === PROCUREMENT);
const latestHEA = (s: ReturnType<typeof openSession>) => heaResults(s)[0];

describe("standard-mode HEA is recalculated like Pertamina mode", () => {
  it("recalculates when Preferensi are confirmed and when they change", async () => {
    const s = await reviewedSession();
    await s.setPreferences(PROCUREMENT, preferences, 0);
    expect(latestHEA(s)).toBeUndefined();
    await s.confirmPreferences(PROCUREMENT, 1);
    expect(latestHEA(s)?.rows.map((r) => r.hea)).toEqual([HEA.lumut, HEA.karang]);
    await s.setPreferences(PROCUREMENT, { preferensi_barang: "0.2", preferensi_jasa: "0.1" }, 1);
    await s.confirmPreferences(PROCUREMENT, 2);
    expect(latestHEA(s)?.rows.map((r) => r.hea)).toEqual([HEA_CHANGED.lumut, HEA_CHANGED.karang]);
  });
  it("recalculates when a Form A5 is confirmed and when Vendors are added or removed", async () => {
    const s = await reviewedSession();
    await s.setPreferences(PROCUREMENT, preferences, 0);
    await s.confirmPreferences(PROCUREMENT, 1);
    const lumut = formA5(s).find((d) => d.vendorId === "vendor-lumut-samudra")!;
    const corrected = await s.reviewDocument(
      lumut.id,
      { ...lumut.reviewed!, knb: "150000000" },
      lumut.revision,
    );
    const order = () => latestHEA(s)?.rows.map((r) => [r.vendorName, r.rank]);
    // A correction waits for confirmation before it counts.
    expect(order()).toEqual([
      ["CV Lumut Samudra Catindo", 1],
      ["PT Karang Bahari Wiratama", 2],
    ]);
    await s.confirmDocument(lumut.id, corrected.revision, true);
    expect(order()).toEqual([
      ["PT Karang Bahari Wiratama", 1],
      ["CV Lumut Samudra Catindo", 2],
    ]);

    await s.addVendor(PROCUREMENT, "PT Kapuas Daya Konstruksi");
    expect(latestHEA(s)).toMatchObject({
      status: "PARTIAL",
      excluded: ["PT Kapuas Daya Konstruksi"],
    });

    await s.removeVendorDocument(PROCUREMENT, lumut.id, corrected.revision);
    expect(latestHEA(s)).toMatchObject({
      status: "PARTIAL",
      excluded: ["CV Lumut Samudra Catindo", "PT Kapuas Daya Konstruksi"],
    });
    expect(latestHEA(s)?.rows.map((r) => r.vendorName)).toEqual(["PT Karang Bahari Wiratama"]);
  });
  it("records one result per change and none when the inputs are the same", async () => {
    const s = await reviewedSession();
    await s.setPreferences(PROCUREMENT, preferences, 0);
    let publications = 0;
    s.subscribe(() => publications++);
    await s.confirmPreferences(PROCUREMENT, 1);
    expect(publications).toBe(1);
    const first = latestHEA(s)!;
    const again = await s.evaluateHEA(
      PROCUREMENT,
      formA5(s)
        .map((d) => d.id)
        .reverse(),
    );
    expect(again).toEqual(first);
    expect(heaResults(s)).toHaveLength(1);
  });
});
