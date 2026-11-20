import { ACCOUNT_ROLES, SIGN_IN_ERRORS } from "../../shared/kernel/session";
import type { Account, SessionState, SignInResult } from "../../shared/kernel/session";

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Invalid response");
  return value as Record<string, unknown>;
}
function oneOf<T extends string>(values: readonly T[], value: unknown): T {
  if (!values.includes(value as T)) throw new Error("Invalid value");
  return value as T;
}
function text(value: unknown, max = 320) {
  if (typeof value !== "string" || !value.trim() || value.length > max)
    throw new Error("Invalid text");
  return value;
}
const optionalText = (value: unknown) => (value === null ? null : text(value));

/** Only the contract fields are kept, so nothing else the backend sends reaches the page. */
function readAccount(value: unknown): Account {
  const raw = object(value);
  const email = optionalText(raw.email);
  const username = optionalText(raw.username);
  if (email === null && username === null) throw new Error("Akun has no sign in identity");
  return {
    id: text(raw.id),
    name: text(raw.name),
    email,
    username,
    role: oneOf(ACCOUNT_ROLES, raw.role),
  };
}

/** Reads a sign in answer (data-contracts §20.2). */
export function readSignIn(value: unknown): SignInResult {
  const raw = object(value);
  if (raw.status === "SIGNED_IN") return { status: "SIGNED_IN", account: readAccount(raw.account) };
  if (raw.status !== "FAILED") throw new Error("Invalid sign in status");
  const error = oneOf(SIGN_IN_ERRORS, raw.error_code);
  if (error !== "TOO_MANY_ATTEMPTS") return { status: "FAILED", error };
  const wait = raw.retry_after_seconds;
  if (typeof wait !== "number" || !Number.isInteger(wait) || wait <= 0)
    throw new Error("Invalid wait");
  return { status: "FAILED", error, retryAfterSeconds: wait };
}

/** Reads the current session answer (§20.3). */
export function readCurrentSession(value: unknown): SessionState {
  const raw = object(value);
  if (raw.status === "SIGNED_OUT") return { status: "SIGNED_OUT" };
  if (raw.status === "SIGNED_IN") return { status: "SIGNED_IN", account: readAccount(raw.account) };
  throw new Error("Invalid session status");
}

/** Reads a sign out answer (§20.4). */
export function readSignOut(value: unknown): void {
  if (object(value).status !== "SIGNED_OUT") throw new Error("Invalid sign out status");
}
