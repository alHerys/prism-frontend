import { createApplication } from "../app/bootstrap/application";
import type { ApplicationDependencies } from "../app/bootstrap/contracts";
import type { SnapshotExporter } from "../modules/evaluations/application/ports";
import { createBrowserSnapshotExporter } from "../modules/evaluations/infrastructure/browser-exporter";
export function createTestApplication(
  dependencies: ApplicationDependencies,
  exporter: SnapshotExporter = createBrowserSnapshotExporter(),
) {
  return createApplication(dependencies, exporter);
}
