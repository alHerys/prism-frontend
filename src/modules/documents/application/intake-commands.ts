import type { BinarySource } from "../../../shared/kernel/binary-source";
import type { IntakeConflict, IntakeItem } from "../domain/intake";
import type { A5Values } from "../domain/models";
import type { ReviewWorkflow } from "./ports";
export interface A5IntakeUseCases {
  reviewWorkflow: ReviewWorkflow;
  start(procurementId: string, files: readonly BinarySource[]): Promise<string>;
  hashConflicts(id: string): IntakeConflict[];
  conflicts(id: string): IntakeConflict[];
  edit(
    id: string,
    itemId: string,
    patch: {
      vendorName?: string;
      values?: A5Values;
      percentInputs?: IntakeItem["percentInputs"];
      acknowledged?: boolean;
    },
  ): void;
  retry(id: string, itemId: string): void;
  skip(id: string, itemId: string): void;
  resolve(id: string, key: string, selected: string): void;
  confirm(id: string, itemId: string): Promise<void>;
  /** "Simpan semua": confirms what needs no look of its own; answers how many are left. */
  confirmRest(id: string): Promise<number>;
  discard(id: string): void;
}
