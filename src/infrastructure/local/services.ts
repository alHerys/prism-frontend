import { createIntakeStore } from "./intake/intake-store";
import { createIntakeAssets } from "./intake/intake-assets";
import { createA5Publication } from "./intake/intake-publication";
import { createA5Intelligence } from "../http/a5-intelligence";
import { createFolderCheckStore } from "./documents/folder-check-store";
import { createDriveBatchStore } from "./documents/drive-batch-store";
import { createLocalDriveFolders } from "./documents/drive-folders";
import type { A5ExtractionPort } from "../../modules/documents/application/intake-ports";
import { toDocument, toLocalUpload } from "./documents/document-mapping";
import type { LocalStore } from "./state/store";
import { createProcurement, addVendor } from "./procurement/procurement";
import {
  uploadRegisteredDocument,
  reviewDocument,
  confirmDocument,
  removeOwnerEstimate,
  removeVendorDocument,
  discardUpload,
} from "./documents/documents";
import { setPreferences, confirmPreferences, evaluateHEA, refreshHEA } from "./evaluations/hea";
import {
  selectGroup,
  reviewPairs,
  confirmPairs,
  evaluateDeviation,
  evaluateConfirmedOe,
} from "./evaluations/price-deviation";
import {
  setHistoricalMetadata,
  publishHistory,
  setComparable,
  estimate,
  createBankSnapshot,
} from "./historical/historical";
import { createHistoricalUploads, inBank } from "./historical/historical-upload";
import { createLocalHistoricalDrive } from "./historical/historical-drive";
import type { HistoricalDrivePort } from "../../modules/historical-prices/application/ports";
import {
  discardWorkspaceDraft,
  finishWorkspaceDraft,
  saveWorkspaceDraft,
} from "./historical/oe-workspace";
import { bankReferences } from "./historical/bank-references";
import { sampleSimilarity } from "./fixtures/synthetic/similar-rankings";
import { recordExport } from "./evaluations/snapshots";
import { processLocalDocument } from "./documents/process-document";
import { availableDocuments } from "./documents/file-registry";
import { createOfferSpreadsheetAdapter } from "./documents/offer-spreadsheet";
import { createOwnerEstimateAdapter } from "./documents/owner-estimate";
import type { DocumentKind } from "../../modules/documents/domain/models";
import type { DocumentProcessing } from "../../modules/documents/application/ports";
import type { ProcurementGateway } from "../../modules/procurement/application/ports";
import type { DocumentsGateway } from "../../modules/documents/application/ports";
import type { HEAGateway } from "../../modules/hea/application/ports";
import type { PriceDeviationGateway } from "../../modules/price-deviation/application/ports";
import type { HistoricalPricesGateway } from "../../modules/historical-prices/application/ports";
import { unitPriceAid } from "../../modules/historical-prices/domain/oe-workspace-prices";
import type { EvaluationsGateway } from "../../modules/evaluations/application/ports";

import type { ReviewWorkflow } from "../../modules/documents/application/ports";

export function createLocalServices(store: LocalStore, extraction?: A5ExtractionPort) {
  const assets = createIntakeAssets();
  // Harga Timpang follows a confirmed OE that is not an example file, as the server would.
  const ownerEstimate = createOwnerEstimateAdapter(store, {
    saved: (documentId) => evaluateConfirmedOe(store, documentId),
  });
  const offerSpreadsheet = createOfferSpreadsheetAdapter(store);
  const historicalUploads = createHistoricalUploads(store);
  /** Drive folders of OE Historis exist only here, in the mock runtime. */
  const historicalDrive = createLocalHistoricalDrive({
    inBank: (hash) => inBank(store, hash),
    keep: async (files) => (await historicalUploads.uploadMany(files)).map(toDocument),
  });
  const recalculateHEA = (procurementId: string) => {
    refreshHEA(store, procurementId);
  };
  const intake = {
    store: createIntakeStore(),
    assets,
    publication: createA5Publication(store, recalculateHEA),
    extraction: extraction ?? createA5Intelligence(import.meta.env.VITE_DOCUMENT_API_URL || "/api"),
  };
  const folders = {
    store: createFolderCheckStore(),
    drive: createLocalDriveFolders(),
    batches: createDriveBatchStore(),
  };
  const processing: DocumentProcessing = {
    process: async (file, kind, onProgress) => ({
      ...(await processLocalDocument(file, kind, onProgress)),
      kind,
    }),
    availableSources: () => [
      ...availableDocuments().map((source) => ({ ...source, kind: source.kind as DocumentKind })),
      ...assets.sources().map((source) => ({ ...source, kind: "FORM_A5" as const })),
      ...ownerEstimate.sources(),
      ...offerSpreadsheet.sources(),
      ...historicalUploads.sources(),
    ],
  };
  const procurementGateway: ProcurementGateway = {
    createProcurement: (...args: Parameters<ProcurementGateway["createProcurement"]>) =>
      createProcurement(store, ...args),
    addVendor: (...args: Parameters<ProcurementGateway["addVendor"]>) =>
      addVendor(store, ...args, recalculateHEA),
  };
  const documentsGateway: DocumentsGateway = {
    removeOwnerEstimate: (...args) => removeOwnerEstimate(store, ...args),
    removeVendorDocument: (...args) =>
      removeVendorDocument(store, ...args, () => recalculateHEA(args[0])),
    discardUpload: (...args) =>
      discardUpload(store, ...args, (d) => {
        if (d.kind === "FORM_A5") recalculateHEA(args[0]);
      }),
    uploadDocument: async (input) =>
      toDocument(await uploadRegisteredDocument(store, toLocalUpload(input))),
    reviewDocument: async (...args: Parameters<DocumentsGateway["reviewDocument"]>) =>
      toDocument(await reviewDocument(store, ...args)),
    confirmDocument: async (id, expectedRevision, acknowledged) =>
      toDocument(
        await confirmDocument(store, id, expectedRevision, acknowledged, (d) => {
          if (d.kind === "FORM_A5") recalculateHEA(d.procurementId);
        }),
      ),
  };
  const heaGateway: HEAGateway = {
    setPreferences: (...args: Parameters<HEAGateway["setPreferences"]>) =>
      setPreferences(store, ...args),
    confirmPreferences: (...args: Parameters<HEAGateway["confirmPreferences"]>) =>
      confirmPreferences(store, ...args),
    evaluateHEA: (...args: Parameters<HEAGateway["evaluateHEA"]>) => evaluateHEA(store, ...args),
  };
  const priceDeviationGateway: PriceDeviationGateway = {
    selectGroup: async (...args: Parameters<PriceDeviationGateway["selectGroup"]>) =>
      toDocument(await selectGroup(store, ...args)),
    reviewPairs: async (...args: Parameters<PriceDeviationGateway["reviewPairs"]>) =>
      toDocument(await reviewPairs(store, ...args)),
    confirmPairs: async (...args: Parameters<PriceDeviationGateway["confirmPairs"]>) =>
      toDocument(await confirmPairs(store, ...args)),
    evaluateDeviation: (...args: Parameters<PriceDeviationGateway["evaluateDeviation"]>) =>
      evaluateDeviation(store, ...args),
  };
  const historicalPricesGateway: HistoricalPricesGateway = {
    uploadHistorical: async (...args: Parameters<HistoricalPricesGateway["uploadHistorical"]>) =>
      toDocument(await historicalUploads.upload(...args)),
    setHistoricalMetadata: async (
      ...args: Parameters<HistoricalPricesGateway["setHistoricalMetadata"]>
    ) => toDocument(await setHistoricalMetadata(store, ...args)),
    confirmHistorical: async (id, expectedRevision, acknowledged) =>
      toDocument(await confirmDocument(store, id, expectedRevision, acknowledged)),
    publishHistory: async (...args: Parameters<HistoricalPricesGateway["publishHistory"]>) =>
      toDocument(await publishHistory(store, ...args)),
    setComparable: (...args: Parameters<HistoricalPricesGateway["setComparable"]>) =>
      setComparable(store, ...args),
    // Acuan Mirip only for the sample words of the synthetic Bank Data OE, here and in OE Workspace.
    estimate: (input) => estimate(store, input, sampleSimilarity),
    createBankSnapshot: (...args: Parameters<HistoricalPricesGateway["createBankSnapshot"]>) =>
      createBankSnapshot(store, ...args),
    unitPriceAids: async (requests) =>
      requests.map((request) =>
        unitPriceAid(
          bankReferences(store.state),
          request,
          sampleSimilarity(request.description, request.unit),
        ),
      ),
    saveWorkspaceDraft: async (procurementId, tree) =>
      saveWorkspaceDraft(store, procurementId, tree),
    discardWorkspaceDraft: async (procurementId) => discardWorkspaceDraft(store, procurementId),
    finishWorkspaceDraft: async (procurementId, oe, documentId) =>
      finishWorkspaceDraft(store, procurementId, oe, documentId),
  };
  const evaluationsGateway: EvaluationsGateway = {
    recordExport: (...args: Parameters<EvaluationsGateway["recordExport"]>) =>
      recordExport(store, ...args),
  };
  return {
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
    historicalDrive: historicalDrive as HistoricalDrivePort | undefined,
    evaluationsGateway,
    reviewWorkflow: "SEPARATE_CONFIRMATION" as ReviewWorkflow,
  };
}
export type LocalServices = ReturnType<typeof createLocalServices>;
