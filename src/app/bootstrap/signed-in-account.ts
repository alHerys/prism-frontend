import type { Account, SessionPort } from "../../shared/kernel/session";
import type { SignedInAccount } from "../../shared/kernel/actor";

/**
 * Wraps the session port without changing it, remembering the Akun its answers name, so the runtime
 * can record who does each action. The Akun stays known while a "Sesi berakhir" dialog asks for the
 * password again, and is forgotten on Keluar.
 */
export function trackSignedInAccount(port: SessionPort): {
  port: SessionPort;
  signedInAccount: SignedInAccount;
} {
  let account: Account | null = null;
  return {
    signedInAccount: () => account,
    port: {
      current: async () => {
        account = null;
        const state = await port.current();
        if (state.status === "SIGNED_IN") account = state.account;
        return state;
      },
      signIn: async (request) => {
        const result = await port.signIn(request);
        if (result.status === "SIGNED_IN") account = result.account;
        return result;
      },
      signInAgain: async (password) => {
        const result = await port.signInAgain(password);
        if (result.status === "SIGNED_IN") account = result.account;
        return result;
      },
      signOut: async () => {
        account = null;
        await port.signOut();
      },
      onSessionEnd: (listener) => port.onSessionEnd(listener),
    },
  };
}
