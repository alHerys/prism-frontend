import { createLocalRuntime } from "../../infrastructure/local/runtime";
import { createBrowserPreferencesStorage } from "../../infrastructure/browser/workspace-preferences";
import { createServerSession } from "../../infrastructure/http/session-port";
import { createMockSession } from "../../infrastructure/local/session/mock-session";
import { createBrowserSnapshotExporter } from "../../modules/evaluations/infrastructure/browser-exporter";
import { createApplication } from "./application";
import { createLoadProblems } from "./load-problems";
import { observeSession } from "./session-events";
import { trackSignedInAccount } from "./signed-in-account";
/** Set at build time; `server` connects PRISM to the backend instead of the mock runtime. */
const connected = import.meta.env.VITE_PRISM_RUNTIME === "server";
// The backend session shares its HTTP client with every server adapter. Standard and Pertamina
// mode sign in against the same example Akun.
const server = connected ? createServerSession() : null;
const observed = observeSession(server ? server.port : createMockSession());
const session = trackSignedInAccount(observed.port);
export const sessionPort = session.port;
/** The server runtime's failed reads after Masuk; the page shows them as an error toast. */
export const loadProblems = createLoadProblems();
async function loadServerRuntime(client: ReturnType<typeof createServerSession>["client"]) {
  const { createServerRuntime } = await import("../../infrastructure/http/runtime");
  const runtime = createServerRuntime({
    client,
    signedInAccount: session.signedInAccount,
    // Every failed read, also the one after a saved command, so the page never shows old data
    // without saying so.
    onLoadProblem: loadProblems.report,
  });
  observed.onSignedIn(() => void runtime.reload().catch(() => undefined));
  observed.onSignedOut(runtime.clear);
  return runtime.runtime;
}
// One runtime, allocated outside React so route remounts and StrictMode share it.
export async function loadApplication() {
  const runtime = server
    ? await loadServerRuntime(server.client)
    : import.meta.env.MODE === "pertamina" || import.meta.env.VITE_PERTAMINA_ENABLED === "true"
      ? await (
          await import("../../infrastructure/pertamina/runtime")
        ).loadPertaminaRuntime(session.signedInAccount)
      : createLocalRuntime(true, true, undefined, undefined, session.signedInAccount);
  return createApplication(runtime, createBrowserSnapshotExporter());
}
export const preferencesStorage = createBrowserPreferencesStorage();
