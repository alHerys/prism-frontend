import type { ReadStore } from "../../../shared/kernel/read-store";
import {
  driveBatchProgress,
  driveBatchTabs,
  driveItemStatus,
  finishedStatus,
} from "../domain/drive-batch";
import type { DriveBatchData } from "../domain/drive-batch";
import type { ProcurementDocuments } from "../domain/folder-preview";
import type { DocumentRecord } from "../domain/models";
import { readPrintedRecap } from "../domain/printed-recap";
import type { PrintedRecap } from "../domain/printed-recap";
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

export type { PrintedRecap } from "../domain/printed-recap";

/**
 * The recap figures an OE or Rincian Penawaran prints, read from its confirmed table only; a
 * document not confirmed yet gives none.
 */
export function confirmedRecap(document: DocumentRecord | undefined): PrintedRecap {
  if (document?.status !== "CONFIRMED") return {};
  const table =
    document.kind === "OE"
      ? document.ownerEstimate
      : document.kind === "OFFER" && document.offerSpreadsheet?.status === "CONFIRMED"
        ? document.offerSpreadsheet
        : undefined;
  return table ? readPrintedRecap(table.reviewed ?? table.candidate) : {};
}

/**
 * The OE and the current Form A5 and Rincian Penawaran of each Vendor of a Pengadaan, for the
 * preview of "Periksa lagi".
 */
export function procurementDocuments(
  data: DocumentsData,
  procurementId: string,
): ProcurementDocuments {
  const current = data.documents.filter(
    (document) =>
      document.procurementId === procurementId && !document.supersededBy && !document.removedAt,
  );
  const has = (vendorId: string, kind: DocumentRecord["kind"]) =>
    current.some((document) => document.vendorId === vendorId && document.kind === kind);
  return {
    oe: Boolean(currentOwnerEstimate(data.documents, procurementId)),
    vendors: data.vendors
      .filter((vendor) => vendor.procurementId === procurementId)
      .map((vendor) => ({
        name: vendor.name,
        formA5: has(vendor.id, "FORM_A5"),
        offer: has(vendor.id, "OFFER"),
      })),
  };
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
  /** Its file could not be read. */
  failed: boolean;
}

export function driveDrafts(data: DriveBatchData): DriveDraft[] {
  return data.batches.flatMap((batch) =>
    driveBatchTabs(batch).flatMap((tab) =>
      tab.items.flatMap((item) => {
        const status = driveItemStatus(batch, item);
        if (finishedStatus(status)) return [];
        return [
          {
            procurementId: batch.procurementId,
            batchId: batch.id,
            itemId: item.id,
            name: item.file.name,
            kind: item.kind,
            ...(item.kind === "OE" ? {} : { vendorName: tab.label }),
            failed: status === "gagal",
          },
        ];
      }),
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
