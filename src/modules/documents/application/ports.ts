import type { DocumentKind } from "../domain/models";
import type { A5Values } from "../domain/models";
import type { DocumentRecord } from "../domain/models";
import type { UploadInput } from "../domain/models";
import type { BinarySource } from "../../../shared/kernel/binary-source";
// Any upload the server reads (an OE Historis too) may be refused so; the same file may be read again.
export { SPREADSHEET_NOT_READ } from "./spreadsheet-ports";

export type ReviewWorkflow = "SEPARATE_CONFIRMATION" | "SAVE_CONFIRMS";

export interface DocumentsGateway {
  removeVendorDocument(
    procurementId: string,
    documentId: string,
    expectedRevision: number,
  ): Promise<void>;
  removeOwnerEstimate(
    procurementId: string,
    documentId: string,
    expectedRevision: number,
  ): Promise<void>;
  /** Deletes an upload never confirmed: its record and its original file. */
  discardUpload(procurementId: string, documentId: string, expectedRevision: number): Promise<void>;
  uploadDocument(input: UploadInput): Promise<DocumentRecord>;
  reviewDocument(id: string, values: A5Values, expectedRevision: number): Promise<DocumentRecord>;
  confirmDocument(
    id: string,
    expectedRevision: number,
    acknowledged?: boolean,
  ): Promise<DocumentRecord>;
}

export interface DocumentSource {
  id: string;
  name: string;
  path: string;
  kind: DocumentKind;
}
export interface DocumentProcessing {
  process(
    file: BinarySource,
    kind: DocumentKind,
    onProgress: (label: string) => void,
  ): Promise<DocumentSource>;
  availableSources(): DocumentSource[];
}
