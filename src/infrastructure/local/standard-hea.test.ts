import { describe, expect, it } from "vitest";
import { A5_FIXTURES } from "./fixtures/prepared";
import { createTestSession } from "./testing/test-session";

const preferences = { preferensi_barang: "0.15", preferensi_jasa: "0.075" };

async function reviewedSession() {
  const s = createTestSession();
  for (const doc of s.getState().documents.filter((d) => d.kind === "FORM_A5")) {
    const updated = await s.reviewDocument(doc.id, A5_FIXTURES[doc.fixtureId], doc.revision);
    await s.confirmDocument(doc.id, updated.revision, true);
  }
  return s;
}

const formA5 = (s: ReturnType<typeof createTestSession>) =>
  s.getState().documents.filter((d) => d.kind === "FORM_A5");

describe("standard-mode HEA is calculated from confirmed Form A5 and Preferensi", () => {
  it("keeps the earlier Nusa and Borneo results to the last digit", async () => {
    const s = await reviewedSession();
    await s.setPreferences("proc-terminal", preferences, 0);
    await s.confirmPreferences("proc-terminal", 1);
    const result = await s.evaluateHEA(
      "proc-terminal",
      formA5(s).map((d) => d.id),
    );
    // The results the fixture used to carry, checked offline with Python Decimal (precision 50).
    expect(result.rows.map((r) => [r.vendorName, r.rank, r.hea])).toEqual([
      ["PT Nusa Teknik Mandiri", 1, "1261794759.4224293029478248835170918485030216358352"],
      ["PT Borneo Teknik Nusantara", 2, "1297256720.3920346712743959436875053111633572217659"],
    ]);
    expect(result.rows.map((r) => r.calculation)).toEqual([
      {
        total: "1300000000",
        tkdnCombined: "0.37692307692307692307692307692307692307692307692308",
        kpb: "0.06",
        kpj: "0.0225",
        heGoods: "943396226.41509433962264150943396226415094339622642",
        heServices: "293398533.0073349633251833740831295843520782396088",
        heCombined: "1236794759.4224293029478248835170918485030216358352",
      },
      {
        total: "1360000000",
        tkdnCombined: "0.46470588235294117647058823529411764705882352941176",
        kpb: "0.075",
        kpj: "0.02625",
        heGoods: "967441860.46511627906976744186046511627906976744186",
        heServices: "311814859.926918392204628501827040194884287454324",
        heCombined: "1279256720.3920346712743959436875053111633572217659",
      },
    ]);
  });

  it("ranks two equal HEA values as Seri", async () => {
    const s = await reviewedSession();
    const nusa = formA5(s).find((d) => d.fixtureId === "a5-nusa")!;
    const { hpb, hpj, knb, tkdn_barang, tkdn_jasa } = A5_FIXTURES["a5-borneo"];
    const values = { hpb, hpj, knb, tkdn_barang, tkdn_jasa };
    const updated = await s.reviewDocument(nusa.id, values, nusa.revision);
    await s.confirmDocument(nusa.id, updated.revision, true);
    await s.setPreferences("proc-terminal", preferences, 0);
    await s.confirmPreferences("proc-terminal", 1);
    const result = await s.evaluateHEA(
      "proc-terminal",
      formA5(s).map((d) => d.id),
    );
    expect(result.rows.map((r) => [r.rank, r.hea])).toEqual([
      [1, "1297256720.3920346712743959436875053111633572217659"],
      [1, "1297256720.3920346712743959436875053111633572217659"],
    ]);
  });
  it("follows a Preferensi change instead of refusing values outside the fixture", async () => {
    const s = await reviewedSession();
    await s.setPreferences(
      "proc-terminal",
      { preferensi_barang: "0.2", preferensi_jasa: "0.1" },
      0,
    );
    await s.confirmPreferences("proc-terminal", 1);
    const result = await s.evaluateHEA(
      "proc-terminal",
      formA5(s).map((d) => d.id),
    );
    // Expected values from scripts/hea-oracle.py (Python Decimal, precision 50).
    expect(result.rows.map((r) => [r.vendorName, r.rank, r.hea])).toEqual([
      ["PT Nusa Teknik Mandiri", 1, "1242188061.8482560230133045667026249550521395181589"],
      ["PT Borneo Teknik Nusantara", 2, "1272633289.4158981115502854633289415898111550285463"],
    ]);
  });
});

const latestHEA = (s: ReturnType<typeof createTestSession>) =>
  s.getState().snapshots.find((r) => r.module === "HEA" && r.procurementId === "proc-terminal");

describe("standard-mode HEA is recalculated like Pertamina mode", () => {
  it("recalculates when Preferensi are confirmed and when they change", async () => {
    const s = await reviewedSession();
    await s.setPreferences("proc-terminal", preferences, 0);
    expect(latestHEA(s)).toBeUndefined();
    await s.confirmPreferences("proc-terminal", 1);
    expect(latestHEA(s)?.rows.map((r) => r.hea)).toEqual([
      "1261794759.4224293029478248835170918485030216358352",
      "1297256720.3920346712743959436875053111633572217659",
    ]);
    await s.setPreferences(
      "proc-terminal",
      { preferensi_barang: "0.2", preferensi_jasa: "0.1" },
      1,
    );
    await s.confirmPreferences("proc-terminal", 2);
    expect(latestHEA(s)?.rows.map((r) => r.hea)).toEqual([
      "1242188061.8482560230133045667026249550521395181589",
      "1272633289.4158981115502854633289415898111550285463",
    ]);
  });
  it("recalculates when a Form A5 is confirmed and when Vendors are added or removed", async () => {
    const s = await reviewedSession();
    await s.setPreferences("proc-terminal", preferences, 0);
    await s.confirmPreferences("proc-terminal", 1);
    const nusa = formA5(s).find((d) => d.fixtureId === "a5-nusa")!;
    const { hpb, hpj, knb, tkdn_barang, tkdn_jasa } = A5_FIXTURES["a5-borneo"];
    const corrected = await s.reviewDocument(
      nusa.id,
      { hpb, hpj, knb, tkdn_barang, tkdn_jasa },
      nusa.revision,
    );
    // A correction waits for confirmation before it counts.
    expect(latestHEA(s)?.rows.map((r) => r.rank)).toEqual([1, 2]);
    await s.confirmDocument(nusa.id, corrected.revision, true);
    expect(latestHEA(s)?.rows.map((r) => r.rank)).toEqual([1, 1]);

    await s.addVendor("proc-terminal", "PT Kapuas Daya Konstruksi");
    expect(latestHEA(s)).toMatchObject({
      status: "PARTIAL",
      excluded: ["PT Kapuas Daya Konstruksi"],
    });

    await s.removeVendorDocument("proc-terminal", nusa.id, corrected.revision);
    expect(latestHEA(s)).toMatchObject({
      status: "PARTIAL",
      excluded: ["PT Nusa Teknik Mandiri", "PT Kapuas Daya Konstruksi"],
    });
    expect(latestHEA(s)?.rows.map((r) => r.vendorName)).toEqual(["PT Borneo Teknik Nusantara"]);
  });
  it("records one result per change and none when the inputs are the same", async () => {
    const s = await reviewedSession();
    await s.setPreferences("proc-terminal", preferences, 0);
    let publications = 0;
    s.subscribe(() => publications++);
    await s.confirmPreferences("proc-terminal", 1);
    expect(publications).toBe(1);
    const first = latestHEA(s)!;
    const again = await s.evaluateHEA(
      "proc-terminal",
      formA5(s)
        .map((d) => d.id)
        .reverse(),
    );
    expect(again).toEqual(first);
    expect(s.getState().snapshots.filter((r) => r.module === "HEA")).toHaveLength(1);
  });
});
