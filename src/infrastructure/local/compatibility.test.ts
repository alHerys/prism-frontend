import { createHash } from "node:crypto";
import { expect, it, vi } from "vitest";
import { createTestSession } from "./testing/test-session";

it("preserves all seeded values, IDs, event order and prepared snapshots", () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date("2026-10-02T02:00:00Z"));
    const states = [
      createTestSession(false).getState(),
      createTestSession().getState(),
      createTestSession(true, true).getState(),
    ];
    // The views count the confirmed OE Pengadaan of the example data in Bank Data OE, and the eight
    // OE Historis 2022–2026 are seeded too; with three OE Historis the hash was 830ecdd7…. Each
    // Referensi Historis carries its Volume and Kelompok; without them the hash was 7c725f28….
    expect(createHash("sha256").update(JSON.stringify(states)).digest("hex")).toBe(
      "d680f7e1a756aea222379704141b6a316df9de57e9977d5ced11d97a1d86d569",
    );
  } finally {
    vi.useRealTimers();
  }
});
it("notifies only its subscribers, keeps stable views between mutations and stops after unsubscribe", async () => {
  const service = createTestSession(false);
  const other = createTestSession(false);
  const listener = vi.fn();
  const isolatedListener = vi.fn();
  const stop = service.subscribe(listener);
  other.subscribe(isolatedListener);
  const before = service.getState();
  expect(service.getState()).toBe(before);
  await service.createProcurement({
    name: "Synthetic",
    functionName: "Asset Operation Kalimantan",
    category: "Jasa",
  });
  expect(service.getState()).not.toBe(before);
  expect(before.procurements).toEqual([]);
  expect(listener).toHaveBeenCalledTimes(1);
  expect(isolatedListener).not.toHaveBeenCalled();
  stop();
  await service.addVendor(service.getState().procurements[0].id, "Vendor");
  expect(listener).toHaveBeenCalledTimes(1);
});
it("rejects an invalid command without changing views, events or the next allocated identity", async () => {
  const service = createTestSession(false);
  const control = createTestSession(false);
  const listener = vi.fn();
  service.subscribe(listener);
  const before = service.getState();
  await expect(service.addVendor("absent", "Vendor")).rejects.toMatchObject({ code: "NOT_FOUND" });
  expect(service.getState()).toBe(before);
  expect(listener).not.toHaveBeenCalled();
  const input = {
    name: "Regression",
    number: "TEST-2",
    functionName: "Asset Operation Kalimantan",
    category: "Jasa" as const,
  };
  expect((await service.createProcurement(input)).id).toBe(
    (await control.createProcurement(input)).id,
  );
});
