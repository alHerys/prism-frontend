import { createLocalRuntime } from "../local/runtime-factory";
import type { LocalStore } from "../local/state/store";
import { emptyLocalState } from "../local/state/state";
import { createHttpClient, loadFailureMessage } from "./client";
import type { HttpClient } from "./client";
import { SERVER_MODULES } from "./modules";
import type { ServerModule } from "./server-module";
import type { SignedInAccount } from "../../shared/kernel/actor";
import type { SessionEndReason } from "../../shared/kernel/session";

/** Reads the connected modules from the server into the store, one reload after another. */
export function createServerReload(
  store: LocalStore,
  client: HttpClient,
  loads: readonly NonNullable<ServerModule["load"]>[],
) {
  let last: Promise<void> = Promise.resolve();
  /** Raised by `clear`, so a reload already on its way does not bring records back. */
  let generation = 0;
  async function run(requested: number) {
    if (!loads.length || requested !== generation) return;
    let writes: Awaited<ReturnType<(typeof loads)[number]>>[];
    try {
      writes = await Promise.all(loads.map((load) => load(client)));
    } catch (error) {
      // A reload the Akun left by signing out has nothing left to report.
      if (requested !== generation) return;
      throw error;
    }
    if (requested !== generation) return;
    store.transaction(() => {
      writes.forEach((write) => write(store.state));
      store.emit();
    });
  }
  return {
    reload() {
      const requested = generation;
      const next = last.catch(() => undefined).then(() => run(requested));
      last = next;
      return next;
    },
    /** Empties the store, as when the Akun signs out. */
    clear() {
      generation++;
      store.transaction(() => {
        store.state = emptyLocalState();
        store.emit();
      });
    },
  };
}

/**
 * The runtime connected to the PRISM backend. It is the local runtime with an empty store, no
 * synthetic records, no wait before a calculation, and the services of each connected module
 * swapped for HTTP adapters.
 * `onLoadProblem` hears every reload that fails, also the one after a saved command, with the
 * words the page shows; an ended session has its own dialog and is not reported.
 */
export function createServerRuntime({
  client,
  onSessionEnd,
  onLoadProblem,
  modules = SERVER_MODULES,
  signedInAccount,
}: {
  client?: HttpClient;
  onSessionEnd?: (reason: SessionEndReason) => void;
  onLoadProblem?: (message: string) => void;
  modules?: readonly ServerModule[];
  signedInAccount?: SignedInAccount;
} = {}) {
  const http = client ?? createHttpClient({ baseUrl: "/api", onSessionEnd });
  let server!: ReturnType<typeof createServerReload>;
  const reload = () =>
    server.reload().catch((error: unknown) => {
      const message = loadFailureMessage(error);
      if (message) onLoadProblem?.(message);
      throw error;
    });
  const runtime = createLocalRuntime(
    false,
    false,
    undefined,
    (services, store) => {
      store.state = emptyLocalState();
      server = createServerReload(
        store,
        http,
        modules.flatMap((module) => (module.load ? [module.load] : [])),
      );
      const context = { client: http, store, reload };
      return modules.reduce(
        (current, module) => (module.connect ? module.connect(current, context) : current),
        services,
      );
    },
    signedInAccount,
  );
  // The mock runtime waits so its loading states show; a server request takes its own time.
  const noWait: typeof runtime.delay = () => Promise.resolve();
  return { runtime: { ...runtime, delay: noWait }, reload, clear: server.clear };
}
