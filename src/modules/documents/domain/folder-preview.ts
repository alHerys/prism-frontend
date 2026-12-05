import { vendorNameKey } from "../../../shared/kernel/vendor-name";
import { folderFileFailed } from "./folder";
import type { FolderFile, FolderFileProblem } from "./folder";

/** One Vendor card: the Form A5 and Rincian Penawaran found for that Vendor name. */
export interface FolderPreviewVendor {
  name: string;
  formA5: FolderFile | null;
  offer: FolderFile | null;
  /** Only after "Periksa lagi": the documents the Pengadaan already has for this Vendor. */
  inProcurement?: { formA5: boolean; offer: boolean };
}

/**
 * The documents a Pengadaan already has. "Periksa lagi" lists only new or changed files, so these
 * count as present: nothing the Pengadaan has is reported missing.
 */
export interface ProcurementDocuments {
  oe: boolean;
  /** Vendor names, compared without letter case, with the documents each has. */
  vendors: readonly { name: string; formA5: boolean; offer: boolean }[];
}

/** A file "Tidak dipakai", with the reason the preview shows. */
export interface UnusedFolderFile {
  file: FolderFile;
  reason: FolderFileProblem;
}

/** The checked folder arranged like a Pengadaan that already has its documents. */
export interface FolderPreview {
  /** Every usable OE; more than one asks the Evaluator to choose. */
  oeOptions: FolderFile[];
  /** The chosen OE; the others are not taken. */
  oe: FolderFile | null;
  vendors: FolderPreviewVendor[];
  /** Form A5 and Rincian Penawaran without a Vendor name; shown, never taken. */
  unknownVendor: FolderFile[];
  unused: UnusedFolderFile[];
  /** Files that could not be read: shown with Coba lagi, never taken, read again by Periksa lagi. */
  failed: FolderFile[];
  /** What "Ambil N berkas" takes. */
  taken: FolderFile[];
  /** Documents the shown Pengadaan would still lack. */
  missing: number;
  /** Only after "Periksa lagi": the Pengadaan already has an OE. */
  oeInProcurement?: boolean;
  /** The folder has an OE, but the Pengadaan already has one: the folder's is shown, not taken. */
  oeKept: boolean;
}

/**
 * Arranges a checked folder for the preview. `oeFileId` is the OE the Evaluator chose when the
 * folder holds more than one; without a valid choice the first OE is used. After "Periksa lagi",
 * `inProcurement` holds what the Pengadaan already has. A Pengadaan that has an OE keeps it
 * (DEC-025): the folder's OE is not taken, and "Ganti OE" stays the way to replace it.
 */
export function folderPreview(
  files: readonly FolderFile[],
  oeFileId: string | null = null,
  inProcurement?: ProcurementDocuments,
  procurementHasOE = inProcurement?.oe ?? false,
): FolderPreview {
  const oeOptions: FolderFile[] = [];
  const vendors = new Map<string, FolderPreviewVendor>();
  const unknownVendor: FolderFile[] = [];
  const unused: UnusedFolderFile[] = [];
  const failed: FolderFile[] = [];
  for (const entry of files) {
    if (folderFileFailed(entry)) failed.push(entry);
    else if (entry.problem) unused.push({ file: entry, reason: entry.problem });
    else if (entry.role === "OTHER") unused.push({ file: entry, reason: "NOT_INPUT" });
    else if (entry.role === "OE") oeOptions.push(entry);
    else {
      const name = entry.vendorName?.trim();
      if (!name) {
        unknownVendor.push(entry);
        continue;
      }
      const key = vendorNameKey(name);
      const vendor = vendors.get(key) ?? { name, formA5: null, offer: null };
      vendors.set(key, vendor);
      const slot = entry.role === "FORM_A5" ? "formA5" : "offer";
      // A Vendor card holds one file per document; a second one is a twin.
      if (vendor[slot]) unused.push({ file: entry, reason: "DUPLICATE" });
      else vendor[slot] = entry;
    }
  }
  const oe = oeOptions.find((entry) => entry.id === oeFileId) ?? oeOptions[0] ?? null;
  const oeKept = procurementHasOE && oe !== null;
  if (inProcurement) {
    const owned = new Map(
      inProcurement.vendors.map((vendor) => [vendorNameKey(vendor.name), vendor]),
    );
    for (const [key, vendor] of vendors) {
      const has = owned.get(key);
      vendor.inProcurement = { formA5: Boolean(has?.formA5), offer: Boolean(has?.offer) };
    }
  }
  const cards = [...vendors.values()];
  const taken = [
    oeKept ? null : oe,
    ...cards.flatMap((vendor) => [vendor.formA5, vendor.offer]),
  ].filter((entry): entry is FolderFile => entry !== null && !entry.alreadyPresent);
  const missing =
    (oe || procurementHasOE ? 0 : 1) +
    cards.reduce(
      (sum, vendor) =>
        sum +
        (vendor.formA5 || vendor.inProcurement?.formA5 ? 0 : 1) +
        (vendor.offer || vendor.inProcurement?.offer ? 0 : 1),
      0,
    );
  const preview = {
    oeOptions,
    oe,
    vendors: cards,
    unknownVendor,
    unused,
    failed,
    taken,
    missing,
    oeKept,
  };
  return inProcurement ? { ...preview, oeInProcurement: inProcurement.oe } : preview;
}
