import type { Account } from "./session";

/**
 * The Akun that did something, as recorded on the record (data-contracts §20.5). The name is
 * copied when the action happens, so it stays readable after the Akun becomes Nonaktif.
 */
export interface Actor {
  accountId: string;
  name: string;
}

/** Reads the Akun signed in now, or `null` when nobody is. */
export type SignedInAccount = () => Account | null;

export const actorOf = (account: Account): Actor => ({
  accountId: account.id,
  name: account.name,
});
