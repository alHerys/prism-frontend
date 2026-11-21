// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { observeSession } from "../../app/bootstrap/session-events";
import { trackSignedInAccount } from "../../app/bootstrap/signed-in-account";
import type { SessionEndReason } from "../../shared/kernel/session";
import { createServerSession } from "./session-port";

const member = {
  id: "0b6f8b3e-0000-4000-8000-000000000001",
  name: "Dewi Anggraini",
  email: "dewi@contoh.test",
  username: null,
  role: "MEMBER",
};
const admin = { ...member, id: "admin-1", email: null, username: "admin-uji", role: "ADMIN" };

type Answer = { status?: number; body: unknown } | Error;

/** Answers each request in turn, as the backend would, and keeps what was sent. */
function fakeServer(...answers: Answer[]) {
  const sent: { url: string; init: RequestInit; body: unknown }[] = [];
  const request = vi.fn(async (url: string, init: RequestInit) => {
    sent.push({ url, init, body: init.body ? JSON.parse(String(init.body)) : undefined });
    const answer = answers.shift();
    if (!answer) throw new Error("No answer left");
    if (answer instanceof Error) throw answer;
    return Response.json(answer.body, { status: answer.status ?? 200 });
  });
  return { sent, request };
}

/** The port as the app composes it. */
function compose(request: (url: string, init: RequestInit) => Promise<Response>) {
  const server = createServerSession({ request });
  const observed = observeSession(server.port);
  const tracked = trackSignedInAccount(observed.port);
  const ended: SessionEndReason[] = [];
  tracked.port.onSessionEnd((reason) => ended.push(reason));
  return { ...server, observed, tracked, port: tracked.port, ended };
}

const signedIn = (account: unknown = member) => ({ body: { status: "SIGNED_IN", account } });
const failed = (error_code: string, extra = {}) => ({
  body: { status: "FAILED", error_code, ...extra },
});
const ended = (error_code: string) => ({
  status: error_code === "SESSION_EXPIRED" ? 401 : 403,
  body: { error_code },
});

describe("server session port", () => {
  it("signs in with the typed identifier and password and keeps no token", async () => {
    const backend = fakeServer({
      body: { status: "SIGNED_IN", account: { ...member, password_hash: "x" }, token: "t" },
    });
    const { port, tracked } = compose(backend.request);
    const result = await port.signIn({ identifier: " Dewi@Contoh.Test ", password: "rahasia" });
    expect(result).toEqual({ status: "SIGNED_IN", account: member });
    expect(backend.sent[0].url).toBe("/api/sign-in");
    expect(backend.sent[0].init.method).toBe("POST");
    expect(backend.sent[0].init.credentials).toBe("include");
    expect(backend.sent[0].body).toEqual({ identifier: " Dewi@Contoh.Test ", password: "rahasia" });
    expect(tracked.signedInAccount()).toEqual(member);
  });

  it("reads each refusal of a sign in", async () => {
    const backend = fakeServer(
      failed("INVALID_CREDENTIALS"),
      failed("ACCOUNT_INACTIVE"),
      failed("TOO_MANY_ATTEMPTS", { retry_after_seconds: 840 }),
    );
    const { port, ended: endings } = compose(backend.request);
    const attempt = () => port.signIn({ identifier: "dewi@contoh.test", password: "salah" });
    expect(await attempt()).toEqual({ status: "FAILED", error: "INVALID_CREDENTIALS" });
    expect(await attempt()).toEqual({ status: "FAILED", error: "ACCOUNT_INACTIVE" });
    expect(await attempt()).toEqual({
      status: "FAILED",
      error: "TOO_MANY_ATTEMPTS",
      retryAfterSeconds: 840,
    });
    // A refused sign in is not a session that ended.
    expect(endings).toEqual([]);
  });

  it("answers UNREACHABLE when the server cannot be reached", async () => {
    const { port } = compose(fakeServer(new TypeError("Failed to fetch")).request);
    expect(await port.signIn({ identifier: "dewi@contoh.test", password: "x" })).toEqual({
      status: "FAILED",
      error: "UNREACHABLE",
    });
  });

  it("rejects an answer outside the contract", async () => {
    const { port } = compose(fakeServer({ body: { status: "SIGNED_IN" } }).request);
    await expect(port.signIn({ identifier: "a", password: "b" })).rejects.toMatchObject({
      code: "INVALID_RESPONSE",
    });
  });

  it("reads the current session after a reload", async () => {
    const backend = fakeServer(signedIn(), { body: { status: "SIGNED_OUT" } });
    const { port, observed, tracked } = compose(backend.request);
    const loads = vi.fn();
    observed.onSignedIn(loads);
    expect(await port.current()).toEqual({ status: "SIGNED_IN", account: member });
    expect(backend.sent[0].url).toBe("/api/session");
    expect(backend.sent[0].init.method).toBe("GET");
    expect(loads).toHaveBeenCalledOnce();
    expect(tracked.signedInAccount()).toEqual(member);
    expect(await port.current()).toEqual({ status: "SIGNED_OUT" });
    expect(tracked.signedInAccount()).toBeNull();
  });

  it("signs out", async () => {
    const backend = fakeServer(signedIn(), { body: { status: "SIGNED_OUT" } });
    const { port, observed, tracked } = compose(backend.request);
    const clears = vi.fn();
    observed.onSignedOut(clears);
    await port.signIn({ identifier: "dewi@contoh.test", password: "rahasia" });
    await port.signOut();
    expect(backend.sent[1].url).toBe("/api/sign-out");
    expect(backend.sent[1].init.method).toBe("POST");
    expect(clears).toHaveBeenCalledOnce();
    expect(tracked.signedInAccount()).toBeNull();
    await expect(port.signInAgain("rahasia")).rejects.toThrow();
  });

  it("asks for the password again when a request finds the session expired", async () => {
    const backend = fakeServer(
      signedIn(),
      ended("SESSION_EXPIRED"),
      failed("INVALID_CREDENTIALS"),
      signedIn(),
      { body: { items: [] } },
    );
    const { port, client, ended: endings, tracked } = compose(backend.request);
    await port.signIn({ identifier: "dewi@contoh.test", password: "rahasia" });
    await expect(client.request("/procurements", { read: (value) => value })).rejects.toMatchObject(
      { code: "SESSION_EXPIRED", status: 401 },
    );
    expect(endings).toEqual(["SESSION_EXPIRED"]);
    // The Akun stays known while the dialog asks for its password.
    expect(tracked.signedInAccount()).toEqual(member);
    expect(await port.signInAgain("keliru")).toEqual({
      status: "FAILED",
      error: "INVALID_CREDENTIALS",
    });
    expect(await port.signInAgain("rahasia")).toEqual({ status: "SIGNED_IN", account: member });
    expect(backend.sent[2].body).toEqual({ identifier: "dewi@contoh.test", password: "keliru" });
    expect(await client.request("/procurements", { read: (value) => value })).toEqual({
      items: [],
    });
  });

  it("signs the Admin PRISM in again with the username", async () => {
    const backend = fakeServer(signedIn(admin), ended("SESSION_EXPIRED"), signedIn(admin));
    const { port, client } = compose(backend.request);
    await port.signIn({ identifier: "admin-uji", password: "rahasia" });
    await client.request("/procurements", { read: (value) => value }).catch(() => undefined);
    await port.signInAgain("rahasia");
    expect(backend.sent[2].body).toEqual({ identifier: "admin-uji", password: "rahasia" });
  });

  it("forgets the Akun when it becomes inactive while working", async () => {
    const backend = fakeServer(signedIn(), ended("ACCOUNT_INACTIVE"));
    const { port, client, observed, ended: endings, tracked } = compose(backend.request);
    const clears = vi.fn();
    observed.onSignedOut(clears);
    await port.signIn({ identifier: "dewi@contoh.test", password: "rahasia" });
    await expect(client.request("/procurements", { read: (value) => value })).rejects.toMatchObject(
      { code: "ACCOUNT_INACTIVE", status: 403 },
    );
    expect(endings).toEqual(["ACCOUNT_INACTIVE"]);
    expect(clears).toHaveBeenCalledOnce();
    expect(tracked.signedInAccount()).toBeNull();
    await expect(port.signInAgain("rahasia")).rejects.toThrow();
  });
});
