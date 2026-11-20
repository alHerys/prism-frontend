import { createLocalRuntime } from "../../infrastructure/local/runtime";
import { createBrowserPreferencesStorage } from "../../infrastructure/browser/workspace-preferences";
import { createMockSession } from "../../infrastructure/local/session/mock-session";
import { createBrowserSnapshotExporter } from "../../modules/evaluations/infrastructure/browser-exporter";
import { createApplication } from "./application";
import { trackSignedInAccount } from "./signed-in-account";
// Standard and Pertamina mode sign in against the same example Akun.
const session = trackSignedInAccount(createMockSession());
export const sessionPort = session.port;
// One runtime, allocated outside React so route remounts and StrictMode share it.
export async function loadApplication() {
  const runtime =
    import.meta.env.MODE === "pertamina" || import.meta.env.VITE_PERTAMINA_ENABLED === "true"
      ? await (
          await import("../../infrastructure/pertamina/runtime")
        ).loadPertaminaRuntime(session.signedInAccount)
      : createLocalRuntime(true, true, undefined, undefined, session.signedInAccount);
  return createApplication(runtime, createBrowserSnapshotExporter());
}
export const preferencesStorage = createBrowserPreferencesStorage();
