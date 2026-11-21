import { createLocalRuntime } from "../../infrastructure/local/runtime";
import { createBrowserPreferencesStorage } from "../../infrastructure/browser/workspace-preferences";
import { createMockSession } from "../../infrastructure/local/session/mock-session";
import { createBrowserSnapshotExporter } from "../../modules/evaluations/infrastructure/browser-exporter";
import { createApplication } from "./application";
import { observeSession } from "./session-events";
import { trackSignedInAccount } from "./signed-in-account";
/** Set at build time; `server` connects PRISM to the backend instead of the mock runtime. */
const connected = import.meta.env.VITE_PRISM_RUNTIME === "server";
// Standard and Pertamina mode sign in against the same example Akun.
const observed = observeSession(createMockSession());
const session = trackSignedInAccount(observed.port);
export const sessionPort = session.port;
async function loadServerRuntime() {
  const { createServerRuntime } = await import("../../infrastructure/http/runtime");
  const server = createServerRuntime({
    onSessionEnd: observed.end,
    signedInAccount: session.signedInAccount,
  });
  observed.onSignedIn(() => void server.reload().catch(() => undefined));
  observed.onSignedOut(server.clear);
  return server.runtime;
}
// One runtime, allocated outside React so route remounts and StrictMode share it.
export async function loadApplication() {
  const runtime = connected
    ? await loadServerRuntime()
    : import.meta.env.MODE === "pertamina" || import.meta.env.VITE_PERTAMINA_ENABLED === "true"
      ? await (
          await import("../../infrastructure/pertamina/runtime")
        ).loadPertaminaRuntime(session.signedInAccount)
      : createLocalRuntime(true, true, undefined, undefined, session.signedInAccount);
  return createApplication(runtime, createBrowserSnapshotExporter());
}
export const preferencesStorage = createBrowserPreferencesStorage();
