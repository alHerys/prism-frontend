// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { observeSession } from "./session-events";
import type { SessionEndReason, SessionPort } from "../../shared/kernel/session";

const account = {
  id: "akun-1",
  name: "Dewi Anggraini",
  email: "dewi@contoh.test",
  username: null,
  role: "MEMBER",
} as const;

function fakePort(signIn: "SIGNED_IN" | "FAILED" = "SIGNED_IN") {
  const listeners = new Set<(reason: SessionEndReason) => void>();
  const port: SessionPort = {
    current: async () => ({ status: "SIGNED_OUT" }),
    signIn: async () =>
      signIn === "SIGNED_IN"
        ? { status: "SIGNED_IN", account }
        : { status: "FAILED", error: "INVALID_CREDENTIALS" },
    signInAgain: async () => ({ status: "SIGNED_IN", account }),
    signOut: async () => undefined,
    onSessionEnd: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
  return { port, endFromPort: (reason: SessionEndReason) => listeners.forEach((l) => l(reason)) };
}

describe("session observer", () => {
  it("tells listeners when an Akun signs in or out, without changing the answers", async () => {
    const { port } = fakePort();
    const observed = observeSession(port);
    const signedIn = vi.fn(),
      signedOut = vi.fn();
    observed.onSignedIn(signedIn);
    observed.onSignedOut(signedOut);
    await expect(observed.port.current()).resolves.toEqual({ status: "SIGNED_OUT" });
    expect(signedOut).toHaveBeenCalledTimes(1);
    await expect(observed.port.signIn({ identifier: "x", password: "y" })).resolves.toEqual({
      status: "SIGNED_IN",
      account,
    });
    await observed.port.signInAgain("y");
    expect(signedIn).toHaveBeenCalledTimes(2);
    await observed.port.signOut();
    expect(signedOut).toHaveBeenCalledTimes(2);
  });

  it("does not report a failed sign in", async () => {
    const observed = observeSession(fakePort("FAILED").port);
    const signedIn = vi.fn();
    observed.onSignedIn(signedIn);
    await observed.port.signIn({ identifier: "x", password: "y" });
    expect(signedIn).not.toHaveBeenCalled();
  });

  it("passes a session end found by a request to the page's session listeners", () => {
    const { port, endFromPort } = fakePort();
    const observed = observeSession(port);
    const listener = vi.fn(),
      signedOut = vi.fn();
    const stop = observed.port.onSessionEnd(listener);
    observed.onSignedOut(signedOut);
    observed.end("SESSION_EXPIRED");
    expect(listener).toHaveBeenLastCalledWith("SESSION_EXPIRED");
    expect(signedOut).not.toHaveBeenCalled();
    observed.end("ACCOUNT_INACTIVE");
    expect(listener).toHaveBeenLastCalledWith("ACCOUNT_INACTIVE");
    expect(signedOut).toHaveBeenCalledTimes(1);
    endFromPort("ACCOUNT_INACTIVE");
    expect(listener).toHaveBeenCalledTimes(3);
    expect(signedOut).toHaveBeenCalledTimes(2);
    stop();
    observed.end("SESSION_EXPIRED");
    endFromPort("SESSION_EXPIRED");
    expect(listener).toHaveBeenCalledTimes(3);
  });
});
