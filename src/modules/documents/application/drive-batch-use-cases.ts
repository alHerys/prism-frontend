import { copy } from "../../../shared/kernel/validation";
import { reconciledA5Values } from "../domain/cost-components";
import { asIntakeBatch } from "../domain/drive-batch";
import type { DriveA5Item, DriveBatch } from "../domain/drive-batch";
import { intakeConflicts, validateIntakeDraft } from "../domain/intake";
import { a5Keys } from "../domain/models";
import type { DriveBatchUseCases } from "./drive-batch-commands";
import type { DriveBatchStore } from "./folder-ports";
import type { A5ExtractionPort, A5PublicationPort, IntakeAssets } from "./intake-ports";
import type { ReviewWorkflow } from "./ports";

export interface DriveBatchDependencies {
  store: DriveBatchStore;
  assets: Pick<IntakeAssets, "file">;
  extraction: A5ExtractionPort;
  /** The publication of the Form A5 upload batch, so Vendor and conflict rules stay the same. */
  publication: A5PublicationPort;
  reviewWorkflow?: ReviewWorkflow;
}

export function createDriveBatchUseCases({
  store,
  assets,
  extraction,
  publication,
  reviewWorkflow = "SEPARATE_CONFIRMATION",
}: DriveBatchDependencies): DriveBatchUseCases {
  const find = (batchId: string) => store.getSnapshot().batches.find((b) => b.id === batchId);
  function formA5(batchId: string, itemId: string): DriveA5Item {
    const item = find(batchId)?.items.find((entry) => entry.id === itemId);
    if (item?.kind !== "FORM_A5") throw new Error("Form A5 tidak ditemukan.");
    return item;
  }
  function change(batchId: string, itemId: string, patch: Partial<DriveA5Item>) {
    const data = copy(store.getSnapshot());
    const item = data.batches.find((b) => b.id === batchId)?.items.find((i) => i.id === itemId);
    if (item?.kind !== "FORM_A5") return;
    Object.assign(item, patch);
    store.replace(data);
  }
  const readingId = (batchId: string, itemId: string) => `${batchId}:${itemId}`;
  const conflicts = (batch: DriveBatch) =>
    intakeConflicts(asIntakeBatch(batch), publication.existing(batch.procurementId));
  return {
    reviewWorkflow,
    conflicts: (batchId) => {
      const batch = find(batchId);
      return batch ? conflicts(batch) : [];
    },
    edit: (batchId, itemId, patch) => {
      const current = formA5(batchId, itemId);
      if (current.phase !== "ready" || current.publishing) return;
      change(batchId, itemId, {
        ...patch,
        error: undefined,
        ...(patch.vendorName !== undefined ? { target: undefined } : {}),
        ...(patch.vendorName !== undefined || patch.values ? { acknowledged: false } : {}),
      });
    },
    retry: async (batchId, itemId) => {
      const current = formA5(batchId, itemId);
      if (!current.unread || current.reading || current.phase !== "ready" || current.publishing)
        return;
      change(batchId, itemId, { reading: true, error: undefined });
      try {
        const candidate = await extraction.extract(
          assets.file(current.source.id),
          readingId(batchId, itemId),
        );
        if (candidate.sha256 !== current.source.sha256)
          throw new Error("Berkas dan hasil ekstraksi tidak cocok. Coba lagi.");
        const latest = formA5(batchId, itemId);
        if (!latest.reading) return;
        // Figures the Evaluator already typed are corrections and stay.
        const values = { ...latest.values };
        for (const key of a5Keys) if (!values[key].trim()) values[key] = candidate.values[key];
        if (!values.komponen_biaya && candidate.values.komponen_biaya)
          values.komponen_biaya = candidate.values.komponen_biaya;
        change(batchId, itemId, {
          candidate,
          values,
          vendorName: latest.vendorName.trim() ? latest.vendorName : candidate.vendorName,
          percentInputs: undefined,
          acknowledged: false,
          unread: false,
          reading: false,
        });
      } catch (error) {
        if (find(batchId) && formA5(batchId, itemId).reading)
          change(batchId, itemId, {
            reading: false,
            error: error instanceof Error ? error.message : "Form A5 belum terbaca.",
          });
      }
    },
    skip: (batchId, itemId) => {
      const current = formA5(batchId, itemId);
      if (current.phase !== "ready" || current.publishing) return;
      if (current.reading) extraction.cancel(readingId(batchId, itemId));
      change(batchId, itemId, { phase: "skipped", reading: false, error: undefined });
    },
    resolve: (batchId, key, selected) => {
      const batch = find(batchId);
      const conflict = batch && conflicts(batch).find((c) => c.key === key);
      if (
        !conflict ||
        !selected ||
        (!conflict.items.some((i) => i.id === selected) && selected !== conflict.existing?.id)
      )
        throw new Error("Pilihan konflik tidak valid.");
      for (const entry of conflict.items) {
        if (entry.id !== selected) change(batchId, entry.id, { phase: "skipped" });
        else
          change(batchId, entry.id, {
            target: conflict.existing ? copy(conflict.existing) : undefined,
            error: undefined,
          });
      }
    },
    save: async (batchId, itemId) => {
      const batch = find(batchId);
      const entry = formA5(batchId, itemId);
      if (!batch || entry.phase !== "ready" || entry.publishing || entry.reading)
        throw new Error("Form A5 belum siap disimpan.");
      if (conflicts(batch).some((c) => c.items.some((i) => i.id === itemId)))
        throw new Error("Pilih Form A5 yang digunakan sebelum menyimpan.");
      const draft = reviewWorkflow === "SAVE_CONFIRMS" ? { ...entry, acknowledged: true } : entry;
      validateIntakeDraft(draft);
      const reviewed = { ...draft, values: reconciledA5Values(draft.values) };
      change(batchId, itemId, { publishing: true, error: undefined });
      try {
        const { documentId } = await publication.publish(batch.procurementId, copy(reviewed));
        change(batchId, itemId, { phase: "confirmed", documentId, publishing: false });
      } catch (error) {
        change(batchId, itemId, {
          publishing: false,
          error: error instanceof Error ? error.message : "Form A5 belum tersimpan.",
        });
        throw error;
      }
    },
  };
}
