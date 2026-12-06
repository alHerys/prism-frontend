// @vitest-environment node
import { expect, it, vi } from "vitest";
import { createApplication } from "./application";
import type { ApplicationDependencies } from "./contracts";
import { decimalHEACalculator } from "../../modules/hea/infrastructure/decimal-calculator";

it("composes only supplied ports and preserves query identity, errors and delay ordering", async () => {
  const failure = new Error("adapter unavailable");
  const reject = vi.fn(async () => {
    throw failure;
  });
  const read = {
    getSnapshot: () => ({
      procurements: [],
      vendors: [],
      documents: [],
      snapshots: [],
      events: [],
      historicalItems: [],
      referenceCount: 0,
      units: [],
      estimates: [],
      scenarios: [],
      workspaceDrafts: [],
    }),
    subscribe: vi.fn(() => () => {}),
  };
  const spreadsheet = {
    prepare: reject,
    publish: reject,
    release: vi.fn(),
    saveAndConfirm: reject,
  };
  const calls: string[] = [];
  const evaluateHEA = vi.fn(async () => {
    calls.push("evaluate");
    throw failure;
  });
  const dependencies: ApplicationDependencies = {
    procurement: { gateway: { createProcurement: reject, addVendor: reject }, queries: read },
    documents: {
      gateway: {
        uploadDocument: reject,
        reviewDocument: reject,
        confirmDocument: reject,
        removeVendorDocument: reject,
        removeOwnerEstimate: reject,
        discardUpload: reject,
      },
      queries: read,
    },
    hea: {
      gateway: { setPreferences: reject, confirmPreferences: reject, evaluateHEA },
      queries: read,
      calculator: decimalHEACalculator,
      scenarios: { save: reject, remove: reject },
      report: { pdf: reject },
    },
    priceDeviation: {
      gateway: {
        selectGroup: reject,
        reviewPairs: reject,
        confirmPairs: reject,
        evaluateDeviation: reject,
      },
      queries: read,
    },
    historicalPrices: {
      gateway: {
        setHistoricalMetadata: reject,
        confirmHistorical: reject,
        publishHistory: reject,
        setComparable: reject,
        estimate: reject,
        unitPriceAids: reject,
        finishWorkspaceDraft: reject,
        uploadHistorical: reject,
        createBankSnapshot: reject,
        saveWorkspaceDraft: reject,
        discardWorkspaceDraft: reject,
      },
      workbook: { write: reject, download: () => {} },
      queries: read,
    },
    evaluations: { gateway: { recordExport: reject }, queries: read },
    intake: {
      store: { getSnapshot: () => ({ batches: [] }), subscribe: read.subscribe, replace: vi.fn() },
      assets: {
        prepare: reject,
        file: () => {
          throw failure;
        },
        release: vi.fn(),
      },
      extraction: { extract: reject, cancel: vi.fn() },
      publication: { existing: () => [], publish: reject },
    },
    folders: {
      store: {
        getSnapshot: () => ({ checks: [], links: [] }),
        subscribe: read.subscribe,
        replace: vi.fn(),
      },
      drive: {
        list: reject,
        read: reject,
        cancel: vi.fn(),
        drop: vi.fn(),
        take: reject,
        source: vi.fn(),
      },
      batches: {
        getSnapshot: () => ({ batches: [] }),
        subscribe: read.subscribe,
        replace: vi.fn(),
      },
    },
    processing: { process: reject, availableSources: () => [] },
    ownerEstimate: spreadsheet,
    offerSpreadsheet: spreadsheet,
    reviewWorkflow: "SAVE_CONFIRMS",
    delay: async (ms) => {
      calls.push(`delay:${ms}`);
    },
  };
  const download = vi.fn(async () => {});
  const app = createApplication(dependencies, { download });
  expect(reject).not.toHaveBeenCalled();
  expect(download).not.toHaveBeenCalled();
  expect(read.subscribe).not.toHaveBeenCalled();
  expect(app.procurement.queries).toBe(read);
  expect(app.intake.queries).toBe(dependencies.intake.store);
  expect(app.folders.queries).toBe(dependencies.folders.store);
  expect(app.driveBatches.queries).toBe(dependencies.folders.batches);
  expect(app.driveBatches.commands.reviewWorkflow).toBe("SAVE_CONFIRMS");
  expect(app.documents.commands.reviewWorkflow).toBe("SAVE_CONFIRMS");
  expect(app.intake.commands.reviewWorkflow).toBe("SAVE_CONFIRMS");
  await expect(app.hea.commands.evaluateHEA("procurement", ["document"])).rejects.toBe(failure);
  expect(evaluateHEA).toHaveBeenCalledWith("procurement", ["document"]);
  expect(calls).toEqual(["delay:450", "evaluate"]);
});
