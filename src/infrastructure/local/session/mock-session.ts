import type { SessionEndReason, SessionPort, SignInResult } from "../../../shared/kernel/session";
import { readCurrentSession, readSignIn, readSignOut } from "../../http/session";
import { SAMPLE_ACCOUNTS } from "../fixtures/synthetic/accounts";
import type { SampleAccount } from "../fixtures/synthetic/accounts";

export const SESSION_KEY = "prism.session.v1";
type TabStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const wait = (milliseconds: number) =>
  milliseconds > 0
    ? new Promise<void>((resolve) => setTimeout(resolve, milliseconds))
    : Promise.resolve();
const sameIdentity = (typed: string, known: string | null) =>
  known !== null && typed.trim().toLocaleLowerCase("id-ID") === known.toLocaleLowerCase("id-ID");

/**
 * Answers sign in the way the PRISM backend would, from the example Akun in the README. Answers
 * are contract JSON read by the same reader as a backend answer. The tab keeps only the signed in
 * Akun ID, in sessionStorage, so a reload stays signed in and a new tab must sign in again.
 */
export function createMockSession({
  delay = 600,
  slowDelay = 5000,
  shortSession = 60_000,
  retryAfterSeconds = 300,
  accounts = SAMPLE_ACCOUNTS,
  storage = () => window.sessionStorage,
}: {
  delay?: number;
  slowDelay?: number;
  /** How long the `sesi-singkat@` session lasts, and how long `dinonaktifkan@` stays active. */
  shortSession?: number;
  retryAfterSeconds?: number;
  accounts?: readonly SampleAccount[];
  storage?: () => TabStorage;
} = {}): SessionPort {
  const listeners = new Set<(reason: SessionEndReason) => void>();
  /** The Akun that may sign in again after its session ended. */
  let lastAccountId: string | null = null;
  let expiry: ReturnType<typeof setTimeout> | undefined;
  /** Akun the Admin PRISM deactivated while this adapter ran; they stay inactive until a reload. */
  const deactivated = new Set<string>();
  const isActive = (sample: SampleAccount) => sample.active && !deactivated.has(sample.account.id);
  const byId = (id: string | null) =>
    accounts.find((sample) => sample.account.id === id && isActive(sample));

  function stopExpiry() {
    clearTimeout(expiry);
    expiry = undefined;
  }
  function begin(sample: SampleAccount) {
    stopExpiry();
    lastAccountId = sample.account.id;
    storage().setItem(SESSION_KEY, sample.account.id);
    if (sample.trigger === "SHORT_SESSION" || sample.trigger === "DEACTIVATED_WHILE_WORKING") {
      const reason: SessionEndReason =
        sample.trigger === "SHORT_SESSION" ? "SESSION_EXPIRED" : "ACCOUNT_INACTIVE";
      expiry = setTimeout(() => {
        expiry = undefined;
        if (reason === "ACCOUNT_INACTIVE") deactivated.add(sample.account.id);
        storage().removeItem(SESSION_KEY);
        listeners.forEach((listener) => listener(reason));
      }, shortSession);
    }
  }

  /** The backend's answer to a sign in; throws as fetch does when the connection drops. */
  async function answerSignIn(identifier: string, password: string): Promise<unknown> {
    const sample = accounts.find(
      ({ account }) =>
        sameIdentity(identifier, account.email) || sameIdentity(identifier, account.username),
    );
    await wait(delay + (sample?.trigger === "SLOW" ? slowDelay : 0));
    if (sample?.trigger === "UNREACHABLE") throw new TypeError("Failed to fetch");
    if (sample?.trigger === "TOO_MANY_ATTEMPTS")
      return {
        status: "FAILED",
        error_code: "TOO_MANY_ATTEMPTS",
        retry_after_seconds: retryAfterSeconds,
      };
    if (!sample || sample.password !== password)
      return { status: "FAILED", error_code: "INVALID_CREDENTIALS" };
    if (!isActive(sample)) return { status: "FAILED", error_code: "ACCOUNT_INACTIVE" };
    begin(sample);
    return { status: "SIGNED_IN", account: sample.account };
  }

  async function signIn(identifier: string, password: string): Promise<SignInResult> {
    let answer: unknown;
    try {
      answer = await answerSignIn(identifier, password);
    } catch {
      return { status: "FAILED", error: "UNREACHABLE" };
    }
    return readSignIn(answer);
  }

  return {
    // The tab already holds the Akun ID, so the check answers at once instead of keeping a page blank.
    async current() {
      const sample = byId(storage().getItem(SESSION_KEY));
      if (!sample) {
        storage().removeItem(SESSION_KEY);
        return readCurrentSession({ status: "SIGNED_OUT" });
      }
      // A reload restarts the short session; the backend would keep its own clock.
      if (sample.account.id !== lastAccountId || !expiry) begin(sample);
      return readCurrentSession({ status: "SIGNED_IN", account: sample.account });
    },
    signIn: ({ identifier, password }) => signIn(identifier, password),
    async signInAgain(password) {
      const sample = byId(lastAccountId);
      if (!sample) throw new Error("Tidak ada Akun yang bisa masuk ulang.");
      return signIn(sample.account.email ?? sample.account.username ?? "", password);
    },
    async signOut() {
      await wait(delay);
      stopExpiry();
      lastAccountId = null;
      storage().removeItem(SESSION_KEY);
      readSignOut({ status: "SIGNED_OUT" });
    },
    onSessionEnd(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
