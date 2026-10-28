// @vitest-environment node
import { expect, it, vi } from "vitest";
import { LocalStore } from "./store";

it("publishes nested successful changes once, exposing only a complete frozen view", () => {
  const store = new LocalStore();
  store.emit();
  const before = store.getState();
  const listener = vi.fn(() => {
    const view = store.getState();
    expect(view.vendors.map((vendor) => vendor.name)).toEqual(["First", "Second"]);
    expect(Object.isFrozen(view.vendors[0])).toBe(true);
  });
  store.subscribe(listener);
  store.transaction(() => {
    store.state.vendors.push({ id: store.id("vendor"), procurementId: "p", name: "First" });
    store.emit();
    store.transaction(() => {
      store.state.vendors.push({ id: store.id("vendor"), procurementId: "p", name: "Second" });
      store.emit();
    });
    expect(listener).not.toHaveBeenCalled();
    expect(store.getState()).toBe(before);
  });
  expect(listener).toHaveBeenCalledTimes(1);
});

it("can recover an inner rollback without consuming identities or publishing its changes", () => {
  const store = new LocalStore();
  store.emit();
  const listener = vi.fn();
  store.subscribe(listener);
  store.transaction(() => {
    store.state.vendors.push({ id: store.id("vendor"), procurementId: "p", name: "Kept" });
    store.emit();
    expect(() =>
      store.transaction(() => {
        store.state.vendors.push({
          id: store.id("vendor"),
          procurementId: "p",
          name: "Rolled back",
        });
        store.emit();
        throw new Error("rejected");
      }),
    ).toThrow("rejected");
    store.state.vendors.push({ id: store.id("vendor"), procurementId: "p", name: "Recovered" });
    store.emit();
  });
  expect(store.getState().vendors).toEqual([
    { id: "vendor-21", procurementId: "p", name: "Kept" },
    { id: "vendor-22", procurementId: "p", name: "Recovered" },
  ]);
  expect(listener).toHaveBeenCalledTimes(1);
});
