import { bankServerModule } from "./bank";
import { documentsServerModule } from "./documents";
import { driveServerModule } from "./drive";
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
  // Before documents: its Form A5 publication reads the PDFs the server kept from a folder.
  driveServerModule(),
  documentsServerModule(),
  heaServerModule,
  priceDeviationServerModule,
  // After documents: its write puts the OE Historis next to the documents of every Pengadaan.
  bankServerModule(),
];
