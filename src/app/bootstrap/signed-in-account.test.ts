import { describe, expect, it } from "vitest";
import { createMockSession } from "../../infrastructure/local/session/mock-session";
import type { SessionEndReason, SessionPort } from "../../shared/kernel/session";
import { trackSignedInAccount } from "./signed-in-account";

function tab() {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  };
}

/** The mock sign in, with a way to play the backend ending the session. */
function session() {
  const listeners = new Set<(reason: SessionEndReason) => void>();
  const mock = createMockSession({ delay: 0, storage: tab });
  const port: SessionPort = {
    ...mock,
    onSessionEnd(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
  return { port, end: (reason: SessionEndReason) => listeners.forEach((l) => l(reason)) };
}

describe("the Akun the runtime records", () => {
  it("follows signing in, an expired session and Keluar", async () => {
    const { port, end } = session();
    const tracked = trackSignedInAccount(port);
    expect(tracked.signedInAccount()).toBeNull();
    await tracked.port.signIn({ identifier: "dewi@contoh.test", password: "Dewi-Prism-26" });
    expect(tracked.signedInAccount()).toMatchObject({ id: "akun-dewi" });
    // "Sesi berakhir" keeps the Akun: the page under it still belongs to it.
    end("SESSION_EXPIRED");
    expect(tracked.signedInAccount()).toMatchObject({ id: "akun-dewi" });
    await tracked.port.signOut();
    expect(tracked.signedInAccount()).toBeNull();
  });

  it("forgets an Akun that becomes Nonaktif", async () => {
    const { port, end } = session();
    const tracked = trackSignedInAccount(port);
    await tracked.port.signIn({ identifier: "bayu@contoh.test", password: "Bayu-Prism-26" });
    end("ACCOUNT_INACTIVE");
    expect(tracked.signedInAccount()).toBeNull();

    const again = trackSignedInAccount({
      ...port,
      signInAgain: async () => ({ status: "FAILED", error: "ACCOUNT_INACTIVE" }),
    });
    await again.port.signIn({ identifier: "bayu@contoh.test", password: "Bayu-Prism-26" });
    await again.port.signInAgain("Bayu-Prism-26");
    expect(again.signedInAccount()).toBeNull();
  });
});
