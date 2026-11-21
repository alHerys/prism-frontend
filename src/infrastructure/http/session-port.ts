import type { Account, SessionPort, SignInResult } from "../../shared/kernel/session";
import { ServerError, createHttpClient } from "./client";
import type { HttpClient } from "./client";
import { readCurrentSession, readSignIn, readSignOut } from "./session";

/** Backend paths of data-contracts §20, under the client's `/api`. */
export const SESSION_PATHS = {
  signIn: "/sign-in",
  current: "/session",
  signOut: "/sign-out",
} as const;

/**
 * The session port against the PRISM backend. The session lives in a cookie page code cannot read;
 * this adapter keeps only the Akun the last answer named, in memory, to sign it in again after
 * `SESSION_EXPIRED`. It owns the HTTP client every server adapter shares, so a request that finds
 * the session ended reaches this port's `onSessionEnd` listeners.
 */
export function createServerSession({
  baseUrl = "/api",
  request,
}: {
  baseUrl?: string;
  request?: (input: string, init: RequestInit) => Promise<Response>;
} = {}): { port: SessionPort; client: HttpClient } {
  const listeners = new Set<(reason: "SESSION_EXPIRED" | "ACCOUNT_INACTIVE") => void>();
  let account: Account | null = null;
  const client = createHttpClient({
    baseUrl,
    request,
    onSessionEnd: (reason) => {
      if (reason === "ACCOUNT_INACTIVE") account = null;
      listeners.forEach((listener) => listener(reason));
    },
  });

  async function signIn(identifier: string, password: string): Promise<SignInResult> {
    let result: SignInResult;
    try {
      result = await client.request(SESSION_PATHS.signIn, {
        method: "POST",
        body: { identifier, password },
        read: readSignIn,
      });
    } catch (error) {
      if (error instanceof ServerError && error.code === "UNREACHABLE")
        return { status: "FAILED", error: "UNREACHABLE" };
      throw error;
    }
    if (result.status === "SIGNED_IN") account = result.account;
    else if (result.error === "ACCOUNT_INACTIVE") account = null;
    return result;
  }

  const port: SessionPort = {
    async current() {
      const state = await client.request(SESSION_PATHS.current, { read: readCurrentSession });
      account = state.status === "SIGNED_IN" ? state.account : null;
      return state;
    },
    signIn: ({ identifier, password }) => signIn(identifier, password),
    async signInAgain(password) {
      if (!account) throw new Error("Tidak ada Akun yang bisa masuk ulang.");
      return signIn(account.email ?? account.username ?? "", password);
    },
    async signOut() {
      account = null;
      await client.request(SESSION_PATHS.signOut, { method: "POST", read: readSignOut });
    },
    onSessionEnd(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
  return { port, client };
}
