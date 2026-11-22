import { documentsServerModule } from "./documents";
import { heaServerModule } from "./hea";
import { priceDeviationServerModule } from "./price-deviation";
import { procurementServerModule } from "./procurement";
import type { ServerModule } from "./server-module";

/**
 * Modules whose records live on the server; each connected module adds one entry here. Their
 * records are written in this order, so a module comes after the ones it builds on.
 */
export const SERVER_MODULES: readonly ServerModule[] = [
  procurementServerModule,
  documentsServerModule(),
  heaServerModule,
  priceDeviationServerModule,
];
