// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createWhatIf } from "../../modules/hea/application/what-if";
import type { Account } from "../../shared/kernel/session";
import { createLocalRuntime } from "./runtime";

const dewi: Account = {
  id: "akun-dewi",
  name: "Dewi Anggraini",
  email: "dewi@contoh.test",
  username: null,
  role: "MEMBER",
};
const bayu: Account = { ...dewi, id: "akun-bayu", name: "Bayu Pratama", email: "bayu@contoh.test" };

type Runtime = ReturnType<typeof createLocalRuntime>;
const state = (runtime: Runtime) => runtime.procurement.queries.getSnapshot();

/** A Pengadaan of the example data that already has a Hasil Evaluasi HEA and Harga Timpang. */
function evaluatedProcurement(runtime: Runtime) {
  const { snapshots, documents } = state(runtime);
  const id = snapshots.find(
    (s) =>
      s.module === "HEA" &&
      snapshots.some((p) => p.module === "PRICE_DEVIATION" && p.procurementId === s.procurementId),
  )!.procurementId;
  const mine = documents.filter((d) => d.procurementId === id);
  return {
    id,
    formsA5: mine.filter((d) => d.kind === "FORM_A5").map((d) => d.id),
    oe: mine.find((d) => d.kind === "OE")!.id,
    offer: mine.find((d) => d.kind === "OFFER")!.id,
  };
}

describe("Pelaku Hasil Evaluasi dan Skenario Tersimpan", () => {
  it("records who calculated HEA and Harga Timpang, with the name the Akun had then", async () => {
    let signedIn: Account | null = dewi;
    const runtime = createLocalRuntime(true, true, undefined, undefined, () => signedIn);
    const procurement = evaluatedProcurement(runtime);

    // New Preferensi, so HEA gives a new Hasil Evaluasi instead of the example one.
    const changed = await runtime.hea.gateway.setPreferences(
      procurement.id,
      { preferensi_barang: "0.07", preferensi_jasa: "0.14" },
      1,
    );
    await runtime.hea.gateway.confirmPreferences(procurement.id, changed.preferenceRevision);
    const hea = await runtime.hea.gateway.evaluateHEA(procurement.id, procurement.formsA5);
    signedIn = bayu;
    const price = await runtime.priceDeviation.gateway.evaluateDeviation(
      procurement.id,
      procurement.oe,
      procurement.offer,
    );
    signedIn = { ...bayu, name: "Bayu Pratama Putra" };

    expect(hea.actor).toEqual({ accountId: "akun-dewi", name: "Dewi Anggraini" });
    expect(price.actor).toEqual({ accountId: "akun-bayu", name: "Bayu Pratama" });
    const saved = state(runtime).snapshots;
    expect(saved.find((s) => s.id === hea.id)?.actor?.name).toBe("Dewi Anggraini");
    expect(saved.find((s) => s.id === price.id)?.actor?.name).toBe("Bayu Pratama");
  });

  it("records who saved each Skenario Tersimpan", async () => {
    let signedIn: Account | null = dewi;
    const runtime = createLocalRuntime(true, true, undefined, undefined, () => signedIn);
    const { id } = evaluatedProcurement(runtime);
    const whatIf = createWhatIf(runtime.hea.calculator);
    const opened = whatIf.open(state(runtime).snapshots, id);
    if (opened.status !== "ready") throw new Error("What-if belum bisa dibuka.");

    const first = await runtime.hea.scenarios.save(
      whatIf.scenarioDraft(opened.workspace, { name: "Satu", note: "" }),
    );
    signedIn = bayu;
    const second = await runtime.hea.scenarios.save(
      whatIf.scenarioDraft(opened.workspace, { name: "Dua", note: "" }),
    );

    expect(first.actor).toEqual({ accountId: "akun-dewi", name: "Dewi Anggraini" });
    expect(second.actor).toEqual({ accountId: "akun-bayu", name: "Bayu Pratama" });
    expect(runtime.hea.queries.getSnapshot().scenarios.map((s) => s.actor?.name)).toEqual([
      "Bayu Pratama",
      "Dewi Anggraini",
    ]);
  });

  it("gives each example Hasil Evaluasi the example Akun of its Aktivitas, whoever is signed in", () => {
    const results = (runtime: Runtime) =>
      state(runtime).snapshots.map(({ id, module, actor }) => ({ id, module, actor }));
    const opened = results(createLocalRuntime(true, true));

    expect(results(createLocalRuntime(true, true, undefined, undefined, () => bayu))).toEqual(
      opened,
    );
    expect(opened.some((s) => s.module === "HEA")).toBe(true);
    expect(opened.some((s) => s.module === "PRICE_DEVIATION")).toBe(true);
    const { events } = state(createLocalRuntime(true, true));
    for (const result of opened) {
      const evaluated = events.find((e) => e.type === "EVALUATED" && e.snapshotId === result.id);
      expect(result.actor).not.toBeNull();
      expect(result.actor).toEqual(evaluated?.actor);
    }
  });
});
