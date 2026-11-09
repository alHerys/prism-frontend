import type { DocumentsGateway, DocumentProcessing, ReviewWorkflow } from "./ports";
import type { BinarySource } from "../../../shared/kernel/binary-source";
import type { A5Values, DocumentKind, DocumentRecord, UploadInput } from "../domain/models";
import type { ReviewExitState } from "../domain/review";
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
  prepareOfferSpreadsheet: OfferSpreadsheetPort["prepare"];
  publishOfferSpreadsheet: OfferSpreadsheetPort["publish"];
  releaseOfferSpreadsheet: OfferSpreadsheetPort["release"];
  saveAndConfirmOfferSpreadsheet: OfferSpreadsheetPort["saveAndConfirm"];
  prepareOwnerEstimate: OwnerEstimatePort["prepare"];
  publishOwnerEstimate: OwnerEstimatePort["publish"];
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
  confirmOnExit(document: DocumentRecord): Promise<ReviewExitState>;
  confirmDocument: DocumentsGateway["confirmDocument"];
}
