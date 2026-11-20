/** One person's Akun, as the backend returns it (data-contracts §20.1). */
export interface Account {
  id: string;
  name: string;
  /** Members sign in with their email. */
  email: string | null;
  /** The Admin PRISM signs in with a username. */
  username: string | null;
  role: AccountRole;
}
export const ACCOUNT_ROLES = ["MEMBER", "ADMIN"] as const;
export type AccountRole = (typeof ACCOUNT_ROLES)[number];

/** Why the backend refused a sign in (§20.2). */
export const SIGN_IN_ERRORS = [
  "INVALID_CREDENTIALS",
  "ACCOUNT_INACTIVE",
  "TOO_MANY_ATTEMPTS",
] as const;
/** `UNREACHABLE` is the client's own code for a request that never got an answer (§20.4). */
export type SignInError = (typeof SIGN_IN_ERRORS)[number] | "UNREACHABLE";

export type SignInResult =
  | { status: "SIGNED_IN"; account: Account }
  | { status: "FAILED"; error: SignInError; retryAfterSeconds?: number };

export type SessionState = { status: "SIGNED_IN"; account: Account } | { status: "SIGNED_OUT" };

/** Why a session ended while the Evaluator was working (§20.4). */
export const SESSION_END_REASONS = ["SESSION_EXPIRED", "ACCOUNT_INACTIVE"] as const;
export type SessionEndReason = (typeof SESSION_END_REASONS)[number];

/** Signing in and out of PRISM. The browser never holds a password or token. */
export interface SessionPort {
  /** The Akun of this tab's session, read when the app opens or reloads. */
  current(): Promise<SessionState>;
  signIn(request: { identifier: string; password: string }): Promise<SignInResult>;
  /** Signs in again as the Akun whose session ended; only the password is asked. */
  signInAgain(password: string): Promise<SignInResult>;
  signOut(): Promise<void>;
  /** Tells the listener when the session ends; returns the unsubscribe. */
  onSessionEnd(listener: (reason: SessionEndReason) => void): () => void;
}
