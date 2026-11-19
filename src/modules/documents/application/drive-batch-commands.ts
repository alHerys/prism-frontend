import type { IntakeConflict, IntakeItem } from "../domain/intake";
import type { A5Values } from "../domain/models";
import type { ReviewWorkflow } from "./ports";

/**
 * Where a Rincian Penawaran is saved: to the Vendor its Form A5 in the batch makes, to the Vendor
 * of the same name the Pengadaan has, or to a new Vendor of that name.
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
  /** Picks the table of an OE or Rincian Penawaran that is shown and saved. */
  chooseSheet(batchId: string, itemId: string, sheetId: string): void;
  /**
   * Leaving an OE or Rincian Penawaran whose tables were shown confirms it, as leaving its review
   * screen does. A Rincian Penawaran waiting for its Form A5 is saved once that Form A5 is saved.
   */
  leave(batchId: string, itemId: string): Promise<void>;
}
