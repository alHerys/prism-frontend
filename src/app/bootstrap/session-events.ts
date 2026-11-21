import type { SessionEndReason, SessionPort, SignInResult } from "../../shared/kernel/session";

/**
 * Wraps the session port without changing its answers. It tells listeners when an Akun signs in or
 * out, and lets a request that found the session ended (`end`) reach the page the same way the
 * session port's own session end does.
 */
export function observeSession(port: SessionPort) {
  const ended = new Set<(reason: SessionEndReason) => void>();
  const signedIn = new Set<() => void>();
  const signedOut = new Set<() => void>();
  const notify = (listeners: Set<() => void>) => listeners.forEach((listener) => listener());
  const listen = (listeners: Set<() => void>, listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  };
  const afterSignIn = (result: SignInResult) => {
    if (result.status === "SIGNED_IN") notify(signedIn);
    return result;
  };
  port.onSessionEnd((reason) => {
    if (reason === "ACCOUNT_INACTIVE") notify(signedOut);
  });
  return {
    port: {
      current: async () => {
        const state = await port.current();
        notify(state.status === "SIGNED_IN" ? signedIn : signedOut);
        return state;
      },
      signIn: async (request) => afterSignIn(await port.signIn(request)),
      signInAgain: async (password) => afterSignIn(await port.signInAgain(password)),
      signOut: async () => {
        try {
          await port.signOut();
        } finally {
          notify(signedOut);
        }
      },
      onSessionEnd: (listener) => {
        const stop = port.onSessionEnd(listener);
        ended.add(listener);
        return () => {
          stop();
          ended.delete(listener);
        };
      },
    } satisfies SessionPort,
    end(reason: SessionEndReason) {
      if (reason === "ACCOUNT_INACTIVE") notify(signedOut);
      ended.forEach((listener) => listener(reason));
    },
    onSignedIn: (listener: () => void) => listen(signedIn, listener),
    onSignedOut: (listener: () => void) => listen(signedOut, listener),
  };
}
