import type { UploadInput, DocumentRecord } from "../../../modules/documents/domain/models";
import type { LocalUploadInput, LocalDocumentRecord } from "../state/state";
// Preserve field order for legacy snapshot serialization while isolating adapter metadata.
export function toDocument(record: LocalDocumentRecord): DocumentRecord {
  return Object.fromEntries(
    Object.entries(record).map(([key, value]) => [key === "fixtureId" ? "sourceId" : key, value]),
  ) as unknown as DocumentRecord;
}
export function toLocalDocument(record: DocumentRecord): LocalDocumentRecord {
  return Object.fromEntries(
    Object.entries(record).map(([key, value]) => [key === "sourceId" ? "fixtureId" : key, value]),
  ) as unknown as LocalDocumentRecord;
}

export function toLocalUpload(input: UploadInput): LocalUploadInput {
  return Object.fromEntries(
    Object.entries(input).map(([key, value]) => [key === "sourceId" ? "fixtureId" : key, value]),
  ) as unknown as LocalUploadInput;
}
