import type { ReadStore } from "../../../shared/kernel/read-store";
import {
  driveBatchProgress,
  driveBatchTabs,
  driveItemStatus,
  finishedStatus,
} from "../domain/drive-batch";
import type { DriveBatchData } from "../domain/drive-batch";
import type { DocumentRecord } from "../domain/models";
import type { Procurement } from "../../procurement/domain/models";
import type { Vendor } from "../../procurement/domain/models";

export interface DocumentsData {
  readonly documents: readonly DocumentRecord[];
  readonly procurements: readonly Procurement[];
  readonly vendors: readonly Vendor[];
}
export type DocumentsQueries = ReadStore<DocumentsData>;

export function currentOwnerEstimate(documents: readonly DocumentRecord[], procurementId: string) {
  return documents.find(
    (document) =>
      document.procurementId === procurementId &&
      document.kind === "OE" &&
      !document.supersededBy &&
      !document.removedAt,
  );
}

/** A document taken from a Folder Pengadaan and not finished yet; it counts as a Draft. */
export interface DriveDraft {
  procurementId: string;
  batchId: string;
  itemId: string;
  name: string;
  kind: "FORM_A5" | "OE" | "OFFER";
  /** Form A5 and Rincian Penawaran: the Vendor, named as its tab. */
  vendorName?: string;
}

export function driveDrafts(data: DriveBatchData): DriveDraft[] {
  return data.batches.flatMap((batch) =>
    driveBatchTabs(batch).flatMap((tab) =>
      tab.items
        .filter((item) => !finishedStatus(driveItemStatus(batch, item)))
        .map((item) => ({
          procurementId: batch.procurementId,
          batchId: batch.id,
          itemId: item.id,
          name: item.file.name,
          kind: item.kind,
          ...(item.kind === "OE" ? {} : { vendorName: tab.label }),
        })),
    ),
  );
}

/** The latest review batch of a Pengadaan that still has work, for "Lanjutkan review". */
export function unfinishedDriveBatch(data: DriveBatchData, procurementId: string) {
  return [...data.batches].reverse().find((batch) => {
    const { done, total } = driveBatchProgress(batch);
    return batch.procurementId === procurementId && done < total;
  });
}
