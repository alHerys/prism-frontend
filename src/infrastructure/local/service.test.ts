import { describe, expect, it } from "vitest";
import { printedA5Values, syntheticFormsA5 } from "./fixtures/synthetic/form-a5";
import { PRICE_GROUP } from "./fixtures/synthetic/price-files";
import { createTestSession } from "./testing/test-session";
const PROCUREMENT = "proc-dermaga";
const PREFERENCES = { preferensi_barang: "0.08", preferensi_jasa: "0.15" };
const printed = (fixtureId: string) =>
  printedA5Values(syntheticFormsA5().find(({ form }) => form.fixtureId === fixtureId)!.form);
const session = () => createTestSession(true, true);
type Session = ReturnType<typeof session>;
const formsA5 = (s: Session) =>
  s.getState().documents.filter((d) => d.procurementId === PROCUREMENT && d.kind === "FORM_A5");
const formA5 = (s: Session, fixtureId: string) =>
  formsA5(s).find((d) => d.fixtureId === fixtureId)!;
async function confirmedHEA() {
  const service = session();
  for (const doc of formsA5(service)) {
    const updated = await service.reviewDocument(doc.id, printed(doc.fixtureId), doc.revision);
    await service.confirmDocument(doc.id, updated.revision, true);
  }
  await service.setPreferences(PROCUREMENT, PREFERENCES, 0);
  await service.confirmPreferences(PROCUREMENT, 1);
  return service;
}
function priceSources(s: Session) {
  const documents = s.getState().documents.filter((d) => d.procurementId === PROCUREMENT);
  return {
    oe: documents.find((d) => d.kind === "OE")!,
    offer: documents.find((d) => d.kind === "OFFER" && d.vendorId === "vendor-karang-bahari")!,
  };
}
const sides = (material: string, service: string) => ({ MATERIAL: material, SERVICE: service });
describe("review and evaluation boundaries", () => {
  it("exposes immutable state and preserves no-op confirmation", async () => {
    const s = await confirmedHEA();
    const d = formA5(s, "a5-karang-bahari");
    expect(Object.isFrozen(s.getState())).toBe(true);
    expect(Object.isFrozen(d)).toBe(true);
    await s.reviewDocument(
      d.id,
      { ...printed("a5-karang-bahari"), tkdn_barang: "0.3360" },
      d.revision,
    );
    expect(s.getState().documents.find((x) => x.id === d.id)?.status).toBe("CONFIRMED");
    await s.setPreferences(PROCUREMENT, PREFERENCES, 1);
    expect(s.getState().procurements.find((p) => p.id === PROCUREMENT)?.preferenceConfirmed).toBe(
      true,
    );
  });
  it("keeps preferences empty until explicitly entered and confirmed", async () => {
    const s = session();
    expect(
      s.getState().procurements.find((p) => p.id === PROCUREMENT)?.preferences,
    ).toBeUndefined();
    await expect(s.evaluateHEA(PROCUREMENT, [])).rejects.toMatchObject({
      code: "PREFERENCES_REQUIRED",
    });
  });
  it("requires warning acknowledgement and rejects stale revisions", async () => {
    const s = session();
    const d = await s.uploadRegisteredDocument({
      procurementId: "proc-proteksi-kebakaran",
      vendorId: "vendor-arunika-pelita",
      kind: "FORM_A5",
      fixtureId: "a5-arunika-pelita",
      name: "arunika.pdf",
    });
    expect(d.warnings).not.toEqual([]);
    await expect(s.confirmDocument(d.id, 1)).rejects.toMatchObject({
      code: "WARNING_REQUIRED",
    });
    await s.reviewDocument(d.id, { ...d.reviewed!, knb: "1" }, 1);
    await expect(s.confirmDocument(d.id, 1, true)).rejects.toMatchObject({
      code: "STALE_REVISION",
    });
  });
  it("invalidates confirmation on corrections and recalculates without altering earlier snapshots", async () => {
    const s = await confirmedHEA();
    const docs = formsA5(s);
    const snap = await s.evaluateHEA(
      PROCUREMENT,
      docs.map((d) => d.id),
    );
    expect(snap.status).toBe("COMPLETE");
    // Expected values from scripts/hea-oracle.py (Python Decimal, precision 50).
    expect(snap.rows[0].hea).toBe("4132051175.8973229617028924115809264158009235814388");
    const corrected = await s.reviewDocument(
      docs[0].id,
      { ...printed(docs[0].fixtureId), knb: "1" },
      docs[0].revision,
    );
    expect(s.getState().documents.find((d) => d.id === docs[0].id)?.status).toBe("REVIEW_REQUIRED");
    await s.confirmDocument(docs[0].id, corrected.revision, true);
    const recalculated = await s.evaluateHEA(
      PROCUREMENT,
      docs.map((d) => d.id),
    );
    expect(recalculated.rows.map((r) => [r.vendorName, r.hea])).toEqual([
      ["PT Karang Bahari Wiratama", "4117884206.0599823990506076307212110223289520356227"],
      ["CV Lumut Samudra Catindo", "4132051175.8973229617028924115809264158009235814388"],
    ]);
    expect(s.getState().snapshots[0]).toEqual(recalculated);
    expect(s.getState().snapshots[1]).toEqual(snap);
  });
  it("supports explicit partial selection and refuses duplicate vendor documents", async () => {
    const s = await confirmedHEA();
    const d = formA5(s, "a5-karang-bahari");
    const result = await s.evaluateHEA(PROCUREMENT, [d.id]);
    expect(result.status).toBe("PARTIAL");
    expect(result.excluded).toEqual(["CV Lumut Samudra Catindo"]);
    const duplicate = await s.uploadRegisteredDocument({
      procurementId: PROCUREMENT,
      vendorId: d.vendorId,
      fixtureId: "a5-karang-bahari",
      kind: "FORM_A5",
      name: "same.pdf",
    });
    await s.confirmDocument(duplicate.id, 1, true);
    await expect(s.evaluateHEA(PROCUREMENT, [d.id, duplicate.id])).rejects.toMatchObject({
      code: "DUPLICATE",
    });
  });
  it("unknown fixture and incorrect ownership do not create data/events", async () => {
    const s = session();
    const before = s.getState();
    await expect(
      s.uploadRegisteredDocument({
        procurementId: PROCUREMENT,
        kind: "FORM_A5",
        fixtureId: "unknown",
        name: "test.pdf",
      }),
    ).rejects.toMatchObject({ code: "UNSUPPORTED" });
    await expect(
      s.uploadRegisteredDocument({
        procurementId: "proc-tank",
        vendorId: "vendor-karang-bahari",
        kind: "FORM_A5",
        fixtureId: "a5-karang-bahari",
        name: "test.pdf",
      }),
    ).rejects.toMatchObject({ code: "VENDOR_REQUIRED" });
    expect(s.getState()).toBe(before);
  });
});
describe("price deviation", () => {
  it("keeps OE and offer source price rows immutable through review corrections", async () => {
    const s = session();
    const { oe, offer } = priceSources(s);
    expect(oe.priceItems?.[0]).toMatchObject({
      oe: "15137500",
      description: "Penyusunan rencana mutu, rencana K3, dan metode kerja",
      source: "Rincian OE · H12",
    });
    expect(Object.isFrozen(oe.priceItems?.[0])).toBe(true);
    const original = structuredClone(offer.priceItems);
    await s.reviewPairs(
      offer.id,
      offer.pairs.map((pair) => ({
        ...pair,
        oe: "1",
        offer: "2",
        description: "Koreksi uraian",
      })),
      offer.revision,
    );
    expect(s.getState().documents.find((doc) => doc.id === offer.id)?.priceItems).toEqual(original);
    expect(s.getState().documents.find((doc) => doc.id === oe.id)?.priceItems).toEqual(
      oe.priceItems,
    );
  });
  it("snapshots exact percentage against selected OE and rejects modified item identity", async () => {
    const s = session();
    let { oe, offer } = priceSources(s);
    oe = await s.selectGroup(oe.id, PRICE_GROUP, oe.revision);
    await s.confirmDocument(oe.id, oe.revision, true);
    offer = await s.selectGroup(offer.id, PRICE_GROUP, offer.revision);
    // 125%, 110% and 80% of the OE Harga Satuan.
    const prices: Record<string, string> = {
      "2.1.1-J": "1443250",
      "2.1.2-J": "3003880",
      "2.2.1-M": "325680",
    };
    offer = await s.reviewPairs(
      offer.id,
      offer.pairs.map((pair) => ({ ...pair, offer: prices[pair.id] ?? pair.offer })),
      offer.revision,
    );
    await s.confirmPairs(offer.id, offer.revision, true);
    const result = await s.evaluateDeviation(PROCUREMENT, oe.id, offer.id);
    const rows = [
      ["2.1.1", "SERVICE"],
      ["2.1.2", "SERVICE"],
      ["2.2.1", "MATERIAL"],
    ].map(([number, category]) =>
      result.rows.find((r) => !r.group && r.number === number && r.category === category)!,
    );
    expect(rows.map((row) => row.percentageAgainstOE)).toEqual(["1.25", "1.10", "0.80"]);
    expect(rows[0].source).toContain(oe.name);
    expect(rows[0].source).toContain(offer.name);
    // Volume belongs to the OE line; it is only needed by the Excel report.
    expect(rows.map((row) => row.volume)).toEqual(["38", "12", "320"]);
    expect(rows.map((row) => [row.oeTotal, row.offerTotal])).toEqual([
      ["43874800", "54843500"],
      ["32769600", "36046560"],
      ["130272000", "104217600"],
    ]);
    // Expected values from scripts/price-deviation-oracle.py (Python Decimal, precision 50).
    expect(result.summary).toEqual({
      sections: {
        I: { oe: sides("31180500", "500849600"), offer: sides("32132000", "534548000") },
        II: { oe: sides("2088111000", "809784400"), offer: sides("1963795600", "790808060") },
        III: { oe: sides("521428600", "404147800"), offer: sides("517975000", "391301000") },
        IV: { oe: sides("0", "66653900"), offer: sides("0", "63264000") },
      },
      totals: {
        oe: sides("2640720100", "1781435700"),
        offer: sides("2513902600", "1779921060"),
      },
      combined: { oe: "4422155800", offer: "4293823660" },
    });
    offer = s.getState().documents.find((d) => d.id === offer.id)!;
    offer = await s.reviewPairs(
      offer.id,
      offer.pairs.map((pair) => ({ ...pair, description: "Item berbeda" })),
      offer.revision,
    );
    await s.confirmPairs(offer.id, offer.revision, true);
    await expect(s.evaluateDeviation(PROCUREMENT, oe.id, offer.id)).rejects.toMatchObject({
      code: "UNAVAILABLE",
    });
    expect(s.getState().snapshots[0]).toEqual(result);
  });
  it("requires source groups, separates unresolved rows, and evaluates corrected prices", async () => {
    const s = session();
    let { oe, offer } = priceSources(s);
    await expect(s.confirmPairs(offer.id, offer.revision)).rejects.toMatchObject({
      code: "GROUP_REQUIRED",
    });
    oe = await s.selectGroup(oe.id, PRICE_GROUP, oe.revision);
    await s.confirmDocument(oe.id, oe.revision, true);
    offer = await s.selectGroup(offer.id, PRICE_GROUP, offer.revision);
    const unresolved = offer.pairs.find((pair) => pair.id === "1.1.3-M")!;
    offer = await s.reviewPairs(
      offer.id,
      offer.pairs.map((pair) => (pair.id === unresolved.id ? { ...pair, matched: false } : pair)),
      offer.revision,
    );
    await s.confirmPairs(offer.id, offer.revision, true);
    const result = await s.evaluateDeviation(PROCUREMENT, oe.id, offer.id);
    const items = (rows: typeof result.rows) => rows.filter((row) => !row.group);
    expect(result.status).toBe("PARTIAL");
    expect(result.excluded).toEqual([unresolved.description]);
    expect(items(result.rows)).toHaveLength(offer.pairs.length - 1);
    expect(
      items(result.rows).filter((r) => r.number === "1.1.3" && r.category === "MATERIAL"),
    ).toEqual([]);
    // Expected count from scripts/price-deviation-oracle.py.
    const timpang = (category: string) =>
      items(result.rows).filter((r) => r.category === category && r.classification === "TIMPANG")
        .length;
    expect([timpang("MATERIAL"), timpang("SERVICE")]).toEqual([0, 3]);
    offer = s.getState().documents.find((d) => d.id === offer.id)!;
    offer = await s.reviewPairs(
      offer.id,
      offer.pairs.map((p) => ({ ...p, offer: p.oe })),
      offer.revision,
    );
    await s.confirmPairs(offer.id, offer.revision, true);
    const corrected = await s.evaluateDeviation(PROCUREMENT, oe.id, offer.id);
    expect(corrected.excluded).toEqual([unresolved.description]);
    expect(
      new Set(items(corrected.rows).map((r) => [r.percentageAgainstOE, r.classification].join())),
    ).toEqual(new Set(["1.00,TIDAK_TIMPANG"]));
    expect(s.getState().snapshots[1]).toEqual(result);
  });
});
describe("historical references", () => {
  it("requires metadata and confirmation before publication", async () => {
    const s = createTestSession();
    const doc = await s.uploadRegisteredDocument({
      procurementId: "proc-tank",
      kind: "HISTORICAL_OE",
      fixtureId: "history-2024",
      name: "history.xlsx",
    });
    await expect(s.publishHistory(doc.id, 1)).rejects.toMatchObject({
      code: "CONFIRMATION_REQUIRED",
    });
    const updated = await s.setHistoricalMetadata(
      doc.id,
      { functionName: "Asset Operation Kalimantan", period: "2024" },
      1,
    );
    await s.confirmDocument(doc.id, updated.revision);
    await s.publishHistory(doc.id, updated.revision);
    await expect(s.publishHistory(doc.id, updated.revision)).rejects.toMatchObject({
      code: "DUPLICATE",
    });
  });
  it("exposes historical source rows and prepared statistics through service only", async () => {
    const s = createTestSession();
    const doc = await s.uploadRegisteredDocument({
      procurementId: "proc-tank",
      kind: "HISTORICAL_OE",
      fixtureId: "history-2025",
      name: "renamed.xlsx",
    });
    expect(doc.period).toBe("2025");
    expect(doc.historicalItems?.[0]).toMatchObject({
      documentName: "renamed.xlsx",
      period: "2025",
      description: "Pengecatan tangki",
      unit: "m²",
      price: "90000",
      source: "Harga · E5",
    });
    const ids = s.getState().historicalItems.map((item) => item.id);
    expect(s.getPreparedStatistics(ids)).toBeUndefined();
    for (const id of ids) await s.setComparable(id, true);
    const stats = s.getPreparedStatistics(ids.slice().reverse());
    expect(stats?.observations.map((o) => o.period)).toEqual(["2024", "2025", "2026"]);
    expect(stats?.chart.points.map((p) => p.price)).toEqual(["85000", "90000", "95000"]);
    await s.setComparable(ids[0], false);
    expect(s.getPreparedStatistics(ids)).toBeUndefined();
  });
  it("exports prepared statistics only for complete matching references", async () => {
    const s = createTestSession();
    const ids = s.getState().historicalItems.map((i) => i.id);
    for (const id of ids) await s.setComparable(id, true);
    const complete = await s.createBankSnapshot(ids);
    expect(complete.inputs).toMatchObject({
      statistics: { min: "85000", median: "90000", max: "95000" },
    });
    const partial = await s.createBankSnapshot([ids[0]]);
    expect(partial.inputs).not.toHaveProperty("statistics");
  });
  it("estimates from all matching-unit references even when caller selection is incomplete", async () => {
    const s = createTestSession();
    const before = structuredClone(s.getState().historicalItems);
    const input = { description: "Kebutuhan baru", unit: "m²", quantity: "17", referenceIds: [] };
    const result = await s.estimate(input);
    expect(result).toMatchObject({ total: "1530000", referenceIds: before.map((item) => item.id) });
    expect(s.getState().historicalItems).toEqual(before);
    await expect(s.estimate({ ...input, unit: "unit" })).rejects.toMatchObject({
      code: "INSUFFICIENT_DATA",
    });
    expect(s.getState().estimates).toHaveLength(1);
  });
});
