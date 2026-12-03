import type { DocumentsGateway, DocumentProcessing, ReviewWorkflow } from "./ports";
import type { BinarySource } from "../../../shared/kernel/binary-source";
import type { A5Values, DocumentKind, DocumentRecord, UploadInput } from "../domain/models";
import type { PricePair } from "../../price-deviation/domain/models";
import type { OfferSpreadsheetPort } from "./offer-spreadsheet-ports";
import type { OwnerEstimatePort } from "./owner-estimate-ports";
export interface SaveReviewInput {
  document: DocumentRecord;
  values?: A5Values;
  group?: string;
  pairs: PricePair[];
}
export interface DocumentsUseCases {
  reviewWorkflow: ReviewWorkflow;
  /**
   * True where reading an OE or a Rincian Penawaran reports its steps and may go on while the
   * Evaluator works elsewhere (the server runtime).
   */
  readsSpreadsheetsWithSteps?: boolean;
  /** The largest Rincian Penawaran workbook taken, in bytes; 10 MiB when absent. */
  offerSpreadsheetMaxBytes?: number | undefined;
  prepareOfferSpreadsheet: OfferSpreadsheetPort["prepare"];
  publishOfferSpreadsheet: OfferSpreadsheetPort["publish"];
  releaseOfferSpreadsheet: OfferSpreadsheetPort["release"];
  saveAndConfirmOfferSpreadsheet: OfferSpreadsheetPort["saveAndConfirm"];
  prepareOwnerEstimate: OwnerEstimatePort["prepare"];
  /** Refused while the Pengadaan has an OE Workspace Draft. */
  publishOwnerEstimate: OwnerEstimatePort["publish"];
  /** The OE a finished OE Workspace Draft becomes; that Draft does not refuse it. */
  publishWorkspaceOwnerEstimate: OwnerEstimatePort["publish"];
  releaseOwnerEstimate: OwnerEstimatePort["release"];
  saveAndConfirmOwnerEstimate: OwnerEstimatePort["saveAndConfirm"];
  removeVendorDocument: DocumentsGateway["removeVendorDocument"];
  removeOwnerEstimate: DocumentsGateway["removeOwnerEstimate"];
  availableSources: DocumentProcessing["availableSources"];
  upload(
    input: {
      file: BinarySource;
      kind: DocumentKind;
      procurementId: string;
      vendorId?: string;
      replacement?: UploadInput["replacement"];
    },
    onProgress: (label: string) => void,
  ): Promise<DocumentRecord>;
  saveReview(input: SaveReviewInput): Promise<DocumentRecord>;
  confirmReview(document: DocumentRecord, acknowledged: boolean): Promise<DocumentRecord>;
  /** Keeps typed Form A5 figures without confirming them, for a draft. */
  saveDraft(document: DocumentRecord, values: A5Values): Promise<DocumentRecord>;
  /** Deletes an upload that was never confirmed. */
  discardUpload(document: DocumentRecord): Promise<void>;
  confirmDocument: DocumentsGateway["confirmDocument"];
}
