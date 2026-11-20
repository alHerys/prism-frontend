import type { Account, SessionPort, SignInResult } from "../../shared/kernel/session";
import type { SignedInAccount } from "../../shared/kernel/actor";

/**
 * Wraps the session port without changing it, remembering the Akun its answers name, so the runtime
 * can record who does each action. The Akun stays known while a "Sesi berakhir" dialog asks for the
 * password again, and is forgotten on Keluar or when it becomes Nonaktif.
 */
export function trackSignedInAccount(port: SessionPort): {
  port: SessionPort;
  signedInAccount: SignedInAccount;
} {
  let account: Account | null = null;
  const remember = (result: SignInResult) => {
    if (result.status === "SIGNED_IN") account = result.account;
    else if (result.error === "ACCOUNT_INACTIVE") account = null;
    return result;
  };
  port.onSessionEnd((reason) => {
    if (reason === "ACCOUNT_INACTIVE") account = null;
  });
  return {
    signedInAccount: () => account,
    port: {
      current: async () => {
        account = null;
        const state = await port.current();
        if (state.status === "SIGNED_IN") account = state.account;
        return state;
      },
      signIn: async (request) => remember(await port.signIn(request)),
      signInAgain: async (password) => remember(await port.signInAgain(password)),
      signOut: async () => {
        account = null;
        await port.signOut();
      },
      onSessionEnd: (listener) => port.onSessionEnd(listener),
    },
  };
}
