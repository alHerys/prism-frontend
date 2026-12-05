import type { IntakeConflict, IntakeItem } from "../domain/intake";
import type { A5Values } from "../domain/models";
import type { ReviewWorkflow } from "./ports";

/**
 * Where a Rincian Penawaran is saved: to the Vendor of its Form A5 in the batch, to the Vendor of
 * the same name the Pengadaan has, or to a new Vendor of that name.
 */
export type OfferVendor =
  | { kind: "FORM_A5"; name: string }
  | { kind: "EXISTING"; name: string }
  | { kind: "NEW"; name: string };

/** Review of the files taken from a Folder Pengadaan. */
export interface DriveBatchUseCases {
  reviewWorkflow: ReviewWorkflow;
  /** Form A5 that need "Pilih Form A5 yang digunakan" before they can be saved. */
  conflicts(batchId: string): IntakeConflict[];
  edit(
    batchId: string,
    itemId: string,
    patch: {
      vendorName?: string;
      values?: A5Values;
      percentInputs?: IntakeItem["percentInputs"];
      acknowledged?: boolean;
    },
  ): void;
  /** "Coba lagi": reads a Form A5 the backend could not read; typed figures stay. */
  retry(batchId: string, itemId: string): Promise<void>;
  /** "Lewati dokumen". */
  skip(batchId: string, itemId: string): void;
  resolve(batchId: string, key: string, selected: string): void;
  /** "Simpan": confirms the Form A5 and creates or matches its Vendor. */
  save(batchId: string, itemId: string): Promise<void>;
  offerVendor(batchId: string, itemId: string): OfferVendor | undefined;
  /** "Nama Vendor" of a Rincian Penawaran saved to a new Vendor. */
  nameVendor(batchId: string, itemId: string, name: string): void;
  /** Reads the tables of an OE or Rincian Penawaran when its panel opens, or again after a failure. */
  open(batchId: string, itemId: string): Promise<void>;
  /**
   * Reads the tables of every OE and Rincian Penawaran still to review, one at a time, so a panel
   * opened later shows them at once. One that could not be read waits for Coba lagi.
   */
  readAll(batchId: string): Promise<void>;
  /** Picks the table of an OE or Rincian Penawaran that is shown and saved. */
  chooseSheet(batchId: string, itemId: string, sheetId: string): void;
  /** "Konfirmasi" of an OE or Rincian Penawaran, in any order; a new Vendor is made if needed. */
  confirm(batchId: string, itemId: string): Promise<void>;
  /** "Simpan semua": confirms what needs no look of its own; answers how many stay drafts. */
  confirmRest(batchId: string): Promise<number>;
  /** "Buang semua": skips every document not yet confirmed. */
  discardRest(batchId: string): void;
}
