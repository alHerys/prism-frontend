import { procurementServerModule } from "./procurement";
import type { ServerModule } from "./server-module";

/** Modules whose records live on the server; each connected module adds one entry here. */
export const SERVER_MODULES: readonly ServerModule[] = [procurementServerModule];
