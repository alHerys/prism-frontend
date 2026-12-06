import { createModuleQueries } from "./state/module-queries";
import { decimalHEACalculator } from "../../modules/hea/infrastructure/decimal-calculator";
import { createWhatIfReportWriter } from "../../modules/hea/infrastructure/what-if-report-writer";
import {
  createSessionScenarios,
  withSavedScenarios,
} from "../../modules/hea/infrastructure/session-scenarios";
import type { A5ExtractionPort } from "../../modules/documents/application/intake-ports";
import { LocalStore } from "./state/store";
import { initializeSession } from "./fixtures/seed";
import { attributeExampleActivities, attributeExampleResults } from "./fixtures/synthetic/accounts";
import { createLocalServices } from "./services";
import { createOeWorkbook } from "../owner-estimate/workbook";
import type { LocalServices } from "./services";
import type { SignedInAccount } from "../../shared/kernel/actor";

export function createLocalRuntime(
  seed = true,
  prepared = false,
  extraction?: A5ExtractionPort,
  configure?: (services: LocalServices, store: LocalStore) => LocalServices,
  /** Each Aktivitas records the Akun this returns at the time of the action. */
  signedInAccount?: SignedInAccount,
) {
  const store = new LocalStore(signedInAccount);
  initializeSession(store, seed, prepared);
  const defaults = createLocalServices(store, extraction);
  const services = configure ? configure(defaults, store) : defaults;
  attributeExampleActivities(store.state.events);
  attributeExampleResults(store.state.snapshots, store.state.events);
  store.updateView();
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
  const scenarios = createSessionScenarios({ actor: store.actor });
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
      report: createWhatIfReportWriter(),
    },
    priceDeviation: {
      gateway: priceDeviationGateway,
      queries: queries.priceDeviation,
    },
    historicalPrices: {
      gateway: historicalPricesGateway,
      queries: queries.historicalPrices,
      drive: services.historicalDrive,
      workbook: createOeWorkbook(),
    },
    evaluations: {
      gateway: evaluationsGateway,
      queries: queries.evaluations,
    },
  };
}
