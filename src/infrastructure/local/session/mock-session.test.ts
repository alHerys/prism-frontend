import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSession } from "./mock-session";
import type { SessionEndReason, SignInResult } from "../../../shared/kernel/session";

/** One tab's sessionStorage, shared by adapters made in the same tab. */
function tabStorage() {
  const items = new Map<string, string>();
  return {
    items,
    storage: {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => void items.set(key, value),
      removeItem: (key: string) => void items.delete(key),
    },
  };
}
const DEWI = {
  id: "akun-dewi",
  name: "Dewi Anggraini",
  email: "dewi@contoh.test",
  username: null,
  role: "MEMBER",
};
const create = (tab = tabStorage(), options = {}) =>
  createMockSession({ delay: 0, storage: () => tab.storage, ...options });

describe("mock sign in", () => {
  it("signs a member in with their email, ignoring letter case and surrounding spaces", async () => {
    const session = create();
    expect(
      await session.signIn({ identifier: "  Dewi@Contoh.TEST ", password: "Dewi-Prism-26" }),
    ).toEqual({ status: "SIGNED_IN", account: DEWI });
    expect(await session.current()).toEqual({ status: "SIGNED_IN", account: DEWI });
  });

  it("signs the Admin PRISM in with the username, in any letter case", async () => {
    const session = create();
    const result = await session.signIn({
      identifier: "admin prism pertamina",
      password: "&53ti-prism-admin",
    });
    expect(result).toEqual({
      status: "SIGNED_IN",
      account: {
        id: "akun-admin",
        name: "Admin PRISM Pertamina",
        email: null,
        username: "Admin PRISM Pertamina",
        role: "ADMIN",
      },
    });
  });

  it.each([
    ["a wrong password", "dewi@contoh.test", "salah"],
    ["an unknown email", "orang@contoh.test", "Dewi-Prism-26"],
    ["an empty identifier", "", "Dewi-Prism-26"],
    ["an inactive Akun with a wrong password", "nonaktif@contoh.test", "salah"],
  ])("answers %s with the same INVALID_CREDENTIALS", async (_case, identifier, password) => {
    const session = create();
    expect(await session.signIn({ identifier, password })).toEqual({
      status: "FAILED",
      error: "INVALID_CREDENTIALS",
    });
    expect(await session.current()).toEqual({ status: "SIGNED_OUT" });
  });

  it("tells an inactive Akun only when its password is right", async () => {
    const session = create();
    expect(
      await session.signIn({ identifier: "nonaktif@contoh.test", password: "Contoh-Prism-26" }),
    ).toEqual({ status: "FAILED", error: "ACCOUNT_INACTIVE" });
    expect(await session.current()).toEqual({ status: "SIGNED_OUT" });
  });

  it("answers too many attempts with the seconds to wait", async () => {
    const result = await create().signIn({
      identifier: "terkunci@contoh.test",
      password: "Contoh-Prism-26",
    });
    expect(result).toEqual({
      status: "FAILED",
      error: "TOO_MANY_ATTEMPTS",
      retryAfterSeconds: 300,
    });
  });

  it("answers a dropped connection as UNREACHABLE", async () => {
    const result = await create().signIn({
      identifier: "putus@contoh.test",
      password: "Contoh-Prism-26",
    });
    expect(result).toEqual({ status: "FAILED", error: "UNREACHABLE" });
  });
});

describe("mock answer timing", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  async function settledAfter(pending: Promise<SignInResult>, milliseconds: number) {
    let result: SignInResult | undefined;
    void pending.then((value) => (result = value));
    await vi.advanceTimersByTimeAsync(milliseconds);
    return result;
  }

  it("answers after about 600 ms by default", async () => {
    const session = createMockSession({ storage: () => tabStorage().storage });
    const pending = session.signIn({ identifier: "dewi@contoh.test", password: "Dewi-Prism-26" });
    expect(await settledAfter(pending, 599)).toBeUndefined();
    expect(await settledAfter(pending, 1)).toMatchObject({ status: "SIGNED_IN" });
  });

  it("answers the slow Akun much later than the others", async () => {
    const session = createMockSession({
      delay: 0,
      slowDelay: 5000,
      storage: () => tabStorage().storage,
    });
    const pending = session.signIn({
      identifier: "lambat@contoh.test",
      password: "Contoh-Prism-26",
    });
    expect(await settledAfter(pending, 4999)).toBeUndefined();
    expect(await settledAfter(pending, 1)).toMatchObject({
      status: "SIGNED_IN",
      account: { id: "akun-lambat" },
    });
  });

  it("ends the short session after one minute and lets the same Akun sign in again", async () => {
    const tab = tabStorage();
    const session = create(tab);
    const ended: SessionEndReason[] = [];
    session.onSessionEnd((reason) => ended.push(reason));
    await session.signIn({ identifier: "sesi-singkat@contoh.test", password: "Contoh-Prism-26" });
    await vi.advanceTimersByTimeAsync(59_999);
    expect(ended).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(ended).toEqual(["SESSION_EXPIRED"]);
    expect(await session.current()).toEqual({ status: "SIGNED_OUT" });

    expect(await session.signInAgain("salah")).toEqual({
      status: "FAILED",
      error: "INVALID_CREDENTIALS",
    });
    expect(await session.signInAgain("Contoh-Prism-26")).toMatchObject({
      status: "SIGNED_IN",
      account: { id: "akun-sesi-singkat" },
    });
    expect(await session.current()).toMatchObject({ status: "SIGNED_IN" });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(ended).toEqual(["SESSION_EXPIRED", "SESSION_EXPIRED"]);
  });

  it("deactivates the Akun one minute after it signs in, and keeps it inactive", async () => {
    const tab = tabStorage();
    const session = create(tab);
    const ended: SessionEndReason[] = [];
    session.onSessionEnd((reason) => ended.push(reason));
    const sample = { identifier: "dinonaktifkan@contoh.test", password: "Contoh-Prism-26" };
    expect(await session.signIn(sample)).toMatchObject({
      status: "SIGNED_IN",
      account: { id: "akun-dinonaktifkan" },
    });
    await vi.advanceTimersByTimeAsync(59_999);
    expect(ended).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(ended).toEqual(["ACCOUNT_INACTIVE"]);
    expect(await session.current()).toEqual({ status: "SIGNED_OUT" });
    expect(tab.items.size).toBe(0);

    expect(await session.signIn(sample)).toEqual({ status: "FAILED", error: "ACCOUNT_INACTIVE" });
    expect(await session.signIn({ ...sample, password: "salah" })).toEqual({
      status: "FAILED",
      error: "INVALID_CREDENTIALS",
    });
  });

  it("stops telling a listener that unsubscribed, and a signed out session never ends", async () => {
    const session = create();
    const listener = vi.fn();
    const unsubscribe = session.onSessionEnd(listener);
    await session.signIn({ identifier: "sesi-singkat@contoh.test", password: "Contoh-Prism-26" });
    await session.signOut();
    await vi.advanceTimersByTimeAsync(120_000);
    await session.signIn({ identifier: "sesi-singkat@contoh.test", password: "Contoh-Prism-26" });
    unsubscribe();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(listener).not.toHaveBeenCalled();
  });
});

describe("mock session in the tab", () => {
  it("keeps only the Akun ID in sessionStorage, never the password", async () => {
    const tab = tabStorage();
    await create(tab).signIn({ identifier: "dewi@contoh.test", password: "Dewi-Prism-26" });
    expect([...tab.items.values()]).toEqual(["akun-dewi"]);
    expect(JSON.stringify([...tab.items])).not.toContain("Dewi-Prism-26");
  });

  it("stays signed in when the adapter is made again from the same tab", async () => {
    const tab = tabStorage();
    await create(tab).signIn({ identifier: "bayu@contoh.test", password: "Bayu-Prism-26" });
    expect(await create(tab).current()).toMatchObject({
      status: "SIGNED_IN",
      account: { id: "akun-bayu", name: "Bayu Pratama" },
    });
    expect(await create().current()).toEqual({ status: "SIGNED_OUT" });
  });

  it("signs out of the tab", async () => {
    const tab = tabStorage();
    const session = create(tab);
    await session.signIn({ identifier: "dewi@contoh.test", password: "Dewi-Prism-26" });
    await session.signOut();
    expect(await session.current()).toEqual({ status: "SIGNED_OUT" });
    expect(await create(tab).current()).toEqual({ status: "SIGNED_OUT" });
    expect(tab.items.size).toBe(0);
  });

  it("forgets a stored ID that names no active Akun", async () => {
    const tab = tabStorage();
    tab.items.set("prism.session.v1", "akun-nonaktif");
    expect(await create(tab).current()).toEqual({ status: "SIGNED_OUT" });
    expect(tab.items.size).toBe(0);
  });

  it("touches no browser storage until it is used", () => {
    const storage = vi.fn(() => tabStorage().storage);
    createMockSession({ storage });
    expect(storage).not.toHaveBeenCalled();
  });
});
