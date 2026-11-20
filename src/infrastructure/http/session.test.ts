// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readCurrentSession, readSignIn, readSignOut } from "./session";

const account = {
  id: "akun-1",
  name: "Dewi Anggraini",
  email: "dewi@contoh.test",
  username: null,
  role: "MEMBER",
};

describe("session answer reader", () => {
  it("reads a signed in answer into an Akun with only the contract fields", () => {
    expect(
      readSignIn({ status: "SIGNED_IN", account: { ...account, password_hash: "x" }, extra: 1 }),
    ).toEqual({ status: "SIGNED_IN", account });
    expect(readCurrentSession({ status: "SIGNED_IN", account })).toEqual({
      status: "SIGNED_IN",
      account,
    });
  });

  it("reads each refusal, with the wait only for too many attempts", () => {
    expect(readSignIn({ status: "FAILED", error_code: "INVALID_CREDENTIALS" })).toEqual({
      status: "FAILED",
      error: "INVALID_CREDENTIALS",
    });
    expect(readSignIn({ status: "FAILED", error_code: "ACCOUNT_INACTIVE" })).toEqual({
      status: "FAILED",
      error: "ACCOUNT_INACTIVE",
    });
    expect(
      readSignIn({ status: "FAILED", error_code: "TOO_MANY_ATTEMPTS", retry_after_seconds: 90 }),
    ).toEqual({ status: "FAILED", error: "TOO_MANY_ATTEMPTS", retryAfterSeconds: 90 });
  });

  it("reads signed out answers", () => {
    expect(readCurrentSession({ status: "SIGNED_OUT" })).toEqual({ status: "SIGNED_OUT" });
    expect(() => readSignOut({ status: "SIGNED_OUT" })).not.toThrow();
  });

  it.each([
    ["no answer", null],
    ["an unknown status", { status: "OK", account }],
    [
      "an Akun without email or username",
      { status: "SIGNED_IN", account: { ...account, email: null } },
    ],
    ["an unknown role", { status: "SIGNED_IN", account: { ...account, role: "OWNER" } }],
    ["an empty name", { status: "SIGNED_IN", account: { ...account, name: " " } }],
    ["a code only the client uses", { status: "FAILED", error_code: "UNREACHABLE" }],
    ["too many attempts without a wait", { status: "FAILED", error_code: "TOO_MANY_ATTEMPTS" }],
    [
      "a negative wait",
      { status: "FAILED", error_code: "TOO_MANY_ATTEMPTS", retry_after_seconds: -1 },
    ],
  ])("refuses %s", (_case, answer) => {
    expect(() => readSignIn(answer)).toThrow();
  });

  it("refuses a sign out answer that did not sign out", () => {
    expect(() => readSignOut({ status: "SIGNED_IN", account })).toThrow();
  });
});
