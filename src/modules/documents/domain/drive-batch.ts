import type { DriveFolder, FolderFile } from "./folder";
import type { FolderPreview } from "./folder-preview";
import { emptyA5 } from "./intake";
import type { IntakeBatch, IntakeItem, IntakeSource } from "./intake";

/** A Form A5 from the folder, reviewed and saved like a Form A5 of the upload batch. */
export interface DriveA5Item extends IntakeItem {
  kind: "FORM_A5";
  file: FolderFile;
  /** The Vendor tab, named as on the preview card. */
  vendor: string;
  /** The backend could not read it, so the Evaluator types its figures from the PDF. */
  unread: boolean;
  /** "Coba lagi" is reading it again. */
  reading?: boolean;
}

/** An OE or a Rincian Penawaran from the folder. */
export interface DriveSheetItem {
  kind: "OE" | "OFFER";
  id: string;
  file: FolderFile;
  /** Rincian Penawaran only: the Vendor tab, named as on the preview card. */
  vendor?: string;
  phase: "ready" | "confirmed";
}

export type DriveBatchItem = DriveA5Item | DriveSheetItem;

/** The files of one pengambilan, reviewed on one page. */
export interface DriveBatch {
  id: string;
  procurementId: string;
  folder: DriveFolder;
  items: DriveBatchItem[];
}

export interface DriveBatchData {
  batches: DriveBatch[];
}

function formA5Item(file: FolderFile, vendor: string, source: IntakeSource): DriveA5Item {
  const read = file.formA5;
  return {
    kind: "FORM_A5",
    id: file.id,
    file,
    vendor,
    source,
    phase: "ready",
    // A Form A5 the backend could not read keeps an empty candidate: nothing was extracted.
    candidate: {
      ...(read ?? { vendorName: "", values: emptyA5(), sources: [], warnings: [] }),
      sha256: source.sha256,
    },
    vendorName: file.vendorName ?? vendor,
    values: read?.values ?? emptyA5(),
    acknowledged: false,
    unread: !read,
  };
}

/**
 * The review batch of one pengambilan: the files the preview takes, in preview order. `sources`
 * holds the stored PDF of every Form A5 taken, by Drive file ID.
 */
export function createDriveBatch({
  id,
  procurementId,
  folder,
  preview,
  sources,
}: {
  id: string;
  procurementId: string;
  folder: DriveFolder;
  preview: FolderPreview;
  sources: Readonly<Record<string, IntakeSource>>;
}): DriveBatch {
  const taken = new Set(preview.taken.map((file) => file.id));
  const items: DriveBatchItem[] = [];
  if (preview.oe && taken.has(preview.oe.id))
    items.push({ kind: "OE", id: preview.oe.id, file: preview.oe, phase: "ready" });
  for (const vendor of preview.vendors) {
    if (vendor.formA5 && taken.has(vendor.formA5.id)) {
      const source = sources[vendor.formA5.id];
      if (!source) throw new Error("PDF Form A5 belum tersimpan.");
      items.push(formA5Item(vendor.formA5, vendor.name, source));
    }
    if (vendor.offer && taken.has(vendor.offer.id))
      items.push({
        kind: "OFFER",
        id: vendor.offer.id,
        file: vendor.offer,
        vendor: vendor.name,
        phase: "ready",
      });
  }
  return { id, procurementId, folder, items };
}

/** The Form A5 of a batch as an upload batch, so the conflict rules apply unchanged. */
export function asIntakeBatch(batch: DriveBatch): IntakeBatch {
  return {
    id: batch.id,
    procurementId: batch.procurementId,
    items: batch.items.filter((item): item is DriveA5Item => item.kind === "FORM_A5"),
    rejected: [],
  };
}

/** What a document of the batch still needs. */
export type DriveItemStatus = "periksa" | "terkonfirmasi" | "menunggu-a5" | "gagal" | "dilewati";

/**
 * A Rincian Penawaran follows the Form A5 of its Vendor in the batch: it waits until that Form A5 is
 * saved and is skipped with it.
 */
export function driveItemStatus(batch: DriveBatch, item: DriveBatchItem): DriveItemStatus {
  if (item.phase === "confirmed") return "terkonfirmasi";
  if (item.kind === "FORM_A5") {
    if (item.phase === "skipped") return "dilewati";
    return item.unread ? "gagal" : "periksa";
  }
  if (item.kind === "OFFER") {
    const formA5 = batch.items.find(
      (entry) => entry.kind === "FORM_A5" && entry.vendor === item.vendor,
    );
    if (formA5?.phase === "skipped") return "dilewati";
    if (formA5 && formA5.phase !== "confirmed") return "menunggu-a5";
  }
  return "periksa";
}

export const finishedStatus = (status: DriveItemStatus) =>
  status === "terkonfirmasi" || status === "dilewati";

/** One tab of the review page: the OE, or the documents of one Vendor. */
export interface DriveBatchTab {
  key: string;
  label: string;
  items: DriveBatchItem[];
}

/** The OE tab first, then one tab per Vendor in preview order, named as its Form A5 now says. */
export function driveBatchTabs(batch: DriveBatch): DriveBatchTab[] {
  const tabs: DriveBatchTab[] = [];
  const oe = batch.items.filter((item) => item.kind === "OE");
  if (oe.length) tabs.push({ key: "oe", label: "OE", items: oe });
  for (const item of batch.items) {
    if (!item.vendor) continue;
    const key = `vendor:${item.vendor}`;
    let tab = tabs.find((entry) => entry.key === key);
    if (!tab) tabs.push((tab = { key, label: item.vendor, items: [] }));
    tab.items.push(item);
    if (item.kind === "FORM_A5" && item.vendorName.trim()) tab.label = item.vendorName.trim();
  }
  return tabs;
}

/** "N dari M selesai" for some documents of the batch, by default all of them. */
export function driveBatchProgress(
  batch: DriveBatch,
  items: readonly DriveBatchItem[] = batch.items,
) {
  return {
    done: items.filter((item) => finishedStatus(driveItemStatus(batch, item))).length,
    total: items.length,
  };
}

/** The first of these documents that still has work, else the first one. */
export function firstToReview(batch: DriveBatch, items: readonly DriveBatchItem[] = batch.items) {
  return items.find((item) => !finishedStatus(driveItemStatus(batch, item))) ?? items[0];
}
