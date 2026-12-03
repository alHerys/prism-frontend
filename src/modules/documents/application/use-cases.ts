import type { DocumentsUseCases, SaveReviewInput } from "./commands";
import type { DocumentsGateway, DocumentProcessing, ReviewWorkflow } from "./ports";
import type { PriceDeviationGateway } from "../../price-deviation/application/ports";
import type { BinarySource } from "../../../shared/kernel/binary-source";
import type { A5Values, DocumentKind, DocumentRecord, UploadInput } from "../domain/models";
import type { OfferSpreadsheetPort } from "./offer-spreadsheet-ports";
import type { OwnerEstimatePort } from "./owner-estimate-ports";
import { refuseOeDuringWorkspaceDraft } from "./owner-estimate-draft";
import type { OeWorkspaceDraftCheck } from "./owner-estimate-draft";
export interface DocumentsDependencies {
  gateway: DocumentsGateway;
  processing: DocumentProcessing;
  prices: Pick<PriceDeviationGateway, "selectGroup" | "reviewPairs" | "confirmPairs">;
  ownerEstimate?: OwnerEstimatePort;
  offerSpreadsheet?: OfferSpreadsheetPort;
  reviewWorkflow?: ReviewWorkflow;
  /** Closes the OE upload of a Pengadaan while it has an OE Workspace Draft. */
  oeWorkspaceDraft?: OeWorkspaceDraftCheck;
}
export function createDocumentsUseCases({
  gateway,
  processing,
  prices,
  ownerEstimate,
  offerSpreadsheet,
  reviewWorkflow = "SEPARATE_CONFIRMATION",
  oeWorkspaceDraft,
}: DocumentsDependencies): DocumentsUseCases {
  const oe = () => {
    if (!ownerEstimate) throw new Error("Pembacaan OE belum tersedia.");
    return ownerEstimate;
  };
  const offer = () => {
    if (!offerSpreadsheet) throw new Error("Pembacaan penawaran belum tersedia.");
    return offerSpreadsheet;
  };
  return {
    reviewWorkflow,
    readsSpreadsheetsWithSteps: Boolean(
      ownerEstimate?.reportsSteps && offerSpreadsheet?.reportsSteps,
    ),
    offerSpreadsheetMaxBytes: offerSpreadsheet?.maxBytes,
    prepareOfferSpreadsheet: (...args: Parameters<OfferSpreadsheetPort["prepare"]>) =>
      offer().prepare(...args),
    publishOfferSpreadsheet: (...args: Parameters<OfferSpreadsheetPort["publish"]>) =>
      offer().publish(...args),
    releaseOfferSpreadsheet: (id: string) => offer().release(id),
    saveAndConfirmOfferSpreadsheet: (...args: Parameters<OfferSpreadsheetPort["saveAndConfirm"]>) =>
      offer().saveAndConfirm(...args),
    prepareOwnerEstimate: (...args: Parameters<OwnerEstimatePort["prepare"]>) =>
      oe().prepare(...args),
    publishOwnerEstimate: async (...args: Parameters<OwnerEstimatePort["publish"]>) => {
      refuseOeDuringWorkspaceDraft(oeWorkspaceDraft, args[0].procurementId);
      return oe().publish(...args);
    },
    publishWorkspaceOwnerEstimate: (...args: Parameters<OwnerEstimatePort["publish"]>) =>
      oe().publish(...args),
    releaseOwnerEstimate: (id: string) => oe().release(id),
    saveAndConfirmOwnerEstimate: (...args: Parameters<OwnerEstimatePort["saveAndConfirm"]>) =>
      oe().saveAndConfirm(...args),
    removeVendorDocument: (...args: Parameters<DocumentsGateway["removeVendorDocument"]>) =>
      gateway.removeVendorDocument(...args),
    removeOwnerEstimate: (...args: Parameters<DocumentsGateway["removeOwnerEstimate"]>) =>
      gateway.removeOwnerEstimate(...args),
    availableSources: () => processing.availableSources(),
    upload: async (
      input: {
        file: BinarySource;
        kind: DocumentKind;
        procurementId: string;
        vendorId?: string;
        replacement?: UploadInput["replacement"];
      },
      onProgress: (label: string) => void,
    ) => {
      const source = await processing.process(input.file, input.kind, onProgress);
      return gateway.uploadDocument({
        procurementId: input.procurementId,
        kind: input.kind,
        ...(Object.hasOwn(input, "vendorId") ? { vendorId: input.vendorId } : {}),
        sourceId: source.id,
        name: input.file.name,
        ...(input.replacement ? { replacement: input.replacement } : {}),
      });
    },
    saveReview: async ({ document, values, group, pairs }: SaveReviewInput) => {
      if (values) {
        const saved = await gateway.reviewDocument(document.id, values, document.revision);
        return saved.status === "CONFIRMED"
          ? saved
          : gateway.confirmDocument(saved.id, saved.revision, true);
      }
      let current = document;
      if (group && group !== current.selectedGroup)
        current = await prices.selectGroup(current.id, group, current.revision);
      if (current.kind === "OFFER") return prices.reviewPairs(current.id, pairs, current.revision);
      return current;
    },
    confirmReview: (document: DocumentRecord, acknowledged: boolean) =>
      document.kind === "OFFER"
        ? prices.confirmPairs(document.id, document.revision, acknowledged)
        : gateway.confirmDocument(document.id, document.revision, acknowledged),
    saveDraft: (document: DocumentRecord, values: A5Values) =>
      gateway.reviewDocument(document.id, values, document.revision),
    discardUpload: (document: DocumentRecord) =>
      gateway.discardUpload(document.procurementId, document.id, document.revision),
    confirmDocument: (...args: Parameters<DocumentsGateway["confirmDocument"]>) =>
      gateway.confirmDocument(...args),
  };
}
