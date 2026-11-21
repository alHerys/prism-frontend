import type { LocalServices } from "../local/services";
import type { LocalStore } from "../local/state/store";
import type { LocalState } from "../local/state/state";
import type { HttpClient } from "./client";

export interface ServerModuleContext {
  client: HttpClient;
  store: LocalStore;
  /** Reads every connected module from the server again and publishes the result once. */
  reload: () => Promise<void>;
}

/**
 * One module connected to the backend. Modules not listed in `SERVER_MODULES` keep running in the
 * browser as they do in the mock runtime, without being saved.
 */
export interface ServerModule {
  /** Fetches this module's records; the returned write puts them into the browser store. */
  load?(client: HttpClient): Promise<(state: LocalState) => void>;
  /** Swaps this module's local services for HTTP adapters. */
  connect?(services: LocalServices, context: ServerModuleContext): LocalServices;
}

/**
 * Wraps a gateway so each command that succeeds is followed by a reload from the server, which
 * stays the owner of the records. A failed reload leaves the command's success standing; the next
 * reload brings the store up to date.
 */
export function withReload<T extends object>(gateway: T, reload: () => Promise<void>): T {
  return Object.fromEntries(
    Object.entries(gateway).map(([name, member]) => [
      name,
      typeof member === "function"
        ? (...args: unknown[]) => {
            const result: unknown = member.apply(gateway, args);
            if (!(result instanceof Promise)) return result;
            return result.then(async (value) => {
              await reload().catch(() => undefined);
              return value;
            });
          }
        : member,
    ]),
  ) as T;
}
