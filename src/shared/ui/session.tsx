import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import type {
  Account,
  SessionEndReason,
  SessionPort,
  SignInError,
  SignInResult,
} from "../kernel/session";

export interface SessionValue {
  /** `checking` until the session of this tab is known. */
  status: "checking" | "signed-in" | "signed-out";
  account: Account | null;
  /**
   * Set when the session ended while working; cleared by signing in again or out. With
   * `ACCOUNT_INACTIVE` the tab is already signed out.
   */
  ended: SessionEndReason | null;
  signIn(identifier: string, password: string): Promise<SignInResult>;
  signInAgain(password: string): Promise<SignInResult>;
  /** Always ends signed out here, even when the answer does not arrive. */
  signOut(): Promise<void>;
}
type SessionStatus = Pick<SessionValue, "status" | "account" | "ended">;

const Context = createContext<SessionValue | null>(null);
export function useSession() {
  const value = useContext(Context);
  if (!value) throw new Error("useSession must be used inside SessionProvider.");
  return value;
}

/** What the Evaluator reads when signing in fails; the sign in dialogs share it. */
export function signInErrorMessage(error: SignInError, retryAfterSeconds = 60) {
  switch (error) {
    case "INVALID_CREDENTIALS":
      return "Email atau password salah.";
    case "TOO_MANY_ATTEMPTS":
      return `Terlalu banyak percobaan. Coba lagi dalam ${Math.max(1, Math.ceil(retryAfterSeconds / 60))} menit.`;
    case "ACCOUNT_INACTIVE":
      return "Akun ini sudah nonaktif. Hubungi Admin PRISM.";
    case "UNREACHABLE":
      return "PRISM tidak bisa dihubungi. Periksa koneksi, lalu coba lagi.";
  }
}

export function SessionProvider({ port, children }: { port: SessionPort; children: ReactNode }) {
  const [state, setState] = useState<SessionStatus>({
    status: "checking",
    account: null,
    ended: null,
  });
  useEffect(() => {
    let active = true;
    port.current().then(
      (session) => {
        if (!active) return;
        setState((current) =>
          // An Akun deactivated while the check was on its way stays signed out.
          current.ended === "ACCOUNT_INACTIVE"
            ? current
            : session.status === "SIGNED_IN"
              ? { status: "signed-in", account: session.account, ended: null }
              : { status: "signed-out", account: null, ended: null },
        );
      },
      () =>
        active &&
        setState((current) =>
          current.ended === "ACCOUNT_INACTIVE"
            ? current
            : { status: "signed-out", account: null, ended: null },
        ),
    );
    // An expired session keeps the Akun so the page can ask for its password again; an inactive
    // Akun cannot come back, so the tab is signed out.
    const unsubscribe = port.onSessionEnd((reason) =>
      setState((current) =>
        reason === "ACCOUNT_INACTIVE"
          ? { status: "signed-out", account: null, ended: reason }
          : { ...current, ended: reason },
      ),
    );
    return () => {
      active = false;
      unsubscribe();
    };
  }, [port]);

  const value = useMemo<SessionValue>(() => {
    function signedIn(result: SignInResult) {
      if (result.status === "SIGNED_IN")
        setState({ status: "signed-in", account: result.account, ended: null });
      return result;
    }
    /** An Akun found Nonaktif while signing in again goes to Masuk, as when it ends a session. */
    function signedInAgain(result: SignInResult) {
      if (result.status === "FAILED" && result.error === "ACCOUNT_INACTIVE")
        setState({ status: "signed-out", account: null, ended: "ACCOUNT_INACTIVE" });
      return signedIn(result);
    }
    return {
      ...state,
      signIn: (identifier, password) => port.signIn({ identifier, password }).then(signedIn),
      signInAgain: (password) => port.signInAgain(password).then(signedInAgain),
      async signOut() {
        try {
          await port.signOut();
        } catch {
          // Nothing of the session stays in this tab, so the Evaluator is out either way.
        } finally {
          setState({ status: "signed-out", account: null, ended: null });
        }
      },
    };
  }, [port, state]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
