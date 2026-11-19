import { createLocalRuntime } from "../../infrastructure/local/runtime";
import { createBrowserPreferencesStorage } from "../../infrastructure/browser/workspace-preferences";
import { createMockSession } from "../../infrastructure/local/session/mock-session";
import { createBrowserSnapshotExporter } from "../../modules/evaluations/infrastructure/browser-exporter";
import { createApplication } from "./application";
// One runtime, allocated outside React so route remounts and StrictMode share it.
export async function loadApplication() {
  const runtime =
    import.meta.env.MODE === "pertamina" || import.meta.env.VITE_PERTAMINA_ENABLED === "true"
      ? await (await import("../../infrastructure/pertamina/runtime")).loadPertaminaRuntime()
      : createLocalRuntime(true, true);
  return createApplication(runtime, createBrowserSnapshotExporter());
}
export const preferencesStorage = createBrowserPreferencesStorage();
// Standard and Pertamina mode sign in against the same example Akun.
export const sessionPort = createMockSession();
