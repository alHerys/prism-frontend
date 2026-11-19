import { createModuleQueries } from "./state/module-queries";
import { decimalHEACalculator } from "../../modules/hea/infrastructure/decimal-calculator";
import {
  createSessionScenarios,
  withSavedScenarios,
} from "../../modules/hea/infrastructure/session-scenarios";
import type { A5ExtractionPort } from "../../modules/documents/application/intake-ports";
import { LocalStore } from "./state/store";
import { initializeSession } from "./fixtures/seed";
import { createLocalServices } from "./services";
import type { LocalServices } from "./services";

export function createLocalRuntime(
  seed = true,
  prepared = false,
  extraction?: A5ExtractionPort,
  configure?: (services: LocalServices, store: LocalStore) => LocalServices,
) {
  const store = new LocalStore();
  initializeSession(store, seed, prepared);
  const defaults = createLocalServices(store, extraction);
  const services = configure ? configure(defaults, store) : defaults;
  const {
    ownerEstimate,
    offerSpreadsheet,
    processing,
    intake,
    folders,
    procurementGateway,
    documentsGateway,
    heaGateway,
    priceDeviationGateway,
    historicalPricesGateway,
    evaluationsGateway,
  } = services;
  const queries = createModuleQueries({ getState: store.getState, subscribe: store.subscribe });
  const scenarios = createSessionScenarios();
  return {
    ownerEstimate,
    offerSpreadsheet,
    processing,
    intake,
    folders,
    reviewWorkflow: services.reviewWorkflow,
    delay: (milliseconds: number) =>
      new Promise<void>((resolve) => setTimeout(resolve, milliseconds)),
    procurement: {
      gateway: procurementGateway,
      queries: queries.procurement,
    },
    documents: {
      gateway: documentsGateway,
      queries: queries.documents,
    },
    hea: {
      gateway: heaGateway,
      queries: withSavedScenarios(queries.hea, scenarios),
      calculator: decimalHEACalculator,
      scenarios,
    },
    priceDeviation: {
      gateway: priceDeviationGateway,
      queries: queries.priceDeviation,
    },
    historicalPrices: {
      gateway: historicalPricesGateway,
      queries: queries.historicalPrices,
    },
    evaluations: {
      gateway: evaluationsGateway,
      queries: queries.evaluations,
    },
  };
}
