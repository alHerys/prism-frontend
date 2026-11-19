import type { IntakeConflict, IntakeItem } from "../domain/intake";
import type { A5Values } from "../domain/models";
import type { ReviewWorkflow } from "./ports";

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
}
