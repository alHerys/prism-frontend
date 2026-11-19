// @vitest-environment node
import { describe, expect, it } from "vitest";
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

const newProcurement = (name: string) => ({
  name,
  number: `T-${name}`,
  functionName: "Asset Operation Kalimantan",
  category: "Jasa" as const,
});

describe("Pelaku Aktivitas", () => {
  it("records the signed-in Akun on each Aktivitas and keeps the name it had then", async () => {
    let signedIn: Account | null = dewi;
    const runtime = createLocalRuntime(false, false, undefined, undefined, () => signedIn);
    const first = await runtime.procurement.gateway.createProcurement(newProcurement("Satu"));
    signedIn = bayu;
    await runtime.procurement.gateway.addVendor(first.id, "PT Lumut Samudra");
    signedIn = { ...bayu, name: "Bayu Pratama Putra" };
    await runtime.procurement.gateway.createProcurement(newProcurement("Dua"));

    expect(
      runtime.evaluations.queries
        .getSnapshot()
        .events.map(({ summary, actor }) => ({ summary, actor })),
    ).toEqual([
      {
        summary: "Pengadaan Dua dibuat",
        actor: { accountId: "akun-bayu", name: "Bayu Pratama Putra" },
      },
      {
        summary: "Vendor PT Lumut Samudra ditambahkan",
        actor: { accountId: "akun-bayu", name: "Bayu Pratama" },
      },
      {
        summary: "Pengadaan Satu dibuat",
        actor: { accountId: "akun-dewi", name: "Dewi Anggraini" },
      },
    ]);
  });

  it("shares the example Aktivitas among the example Akun the same way each time the app opens", () => {
    const actors = (runtime: ReturnType<typeof createLocalRuntime>) =>
      runtime.evaluations.queries.getSnapshot().events.map((event) => event.actor);
    const opened = actors(createLocalRuntime(true, true));
    const openedWhileBayuIsSignedIn = actors(
      createLocalRuntime(true, true, undefined, undefined, () => bayu),
    );

    expect(opened.length).toBeGreaterThan(3);
    expect(openedWhileBayuIsSignedIn).toEqual(opened);
    expect(new Set(opened.map((actor) => actor?.name))).toEqual(
      new Set(["Dewi Anggraini", "Bayu Pratama", "Sari Kusuma"]),
    );
    expect(opened.find((actor) => actor?.name === "Dewi Anggraini")?.accountId).toBe("akun-dewi");
  });
});
