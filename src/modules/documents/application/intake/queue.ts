import { copy } from "../../../../shared/kernel/validation";
import { intakeHashConflicts } from "../../domain/intake";
import type { IntakeBatch, IntakeItem } from "../../domain/intake";
import type { IntakeStore, IntakeAssets, A5ExtractionPort } from "../intake-ports";
interface QueueDependencies {
  store: Pick<IntakeStore, "getSnapshot">;
  assets: Pick<IntakeAssets, "file">;
  extraction: Pick<A5ExtractionPort, "extract">;
  find(id: string): IntakeBatch | undefined;
  change(id: string, itemId: string, patch: Partial<IntakeItem>): void;
}
export function createIntakeQueue({ store, assets, extraction, find, change }: QueueDependencies) {
  let active = 0;
  const running = new Set<string>();
  function pump() {
    for (const batch of store.getSnapshot().batches) {
      for (const entry of batch.items) {
        if (active >= 2) return;
        if (
          entry.phase !== "queued" ||
          running.has(entry.id) ||
          intakeHashConflicts(batch).some((c) => c.items.some((i) => i.id === entry.id))
        )
          continue;
        running.add(entry.id);
        active++;
        change(batch.id, entry.id, { phase: "reading", error: undefined });
        void extraction
          .extract(assets.file(entry.source.id), entry.id)
          .then((candidate) => {
            if (find(batch.id)?.items.find((i) => i.id === entry.id)?.phase !== "reading") return;
            if (candidate.sha256 !== entry.source.sha256)
              throw new Error("Berkas dan hasil ekstraksi tidak cocok. Coba lagi.");
            change(batch.id, entry.id, {
              candidate,
              vendorName: candidate.vendorName,
              values: copy(candidate.values),
              phase: "ready",
              acknowledged: false,
            });
          })
          .catch((error) => {
            if (find(batch.id)?.items.find((i) => i.id === entry.id)?.phase === "reading")
              change(batch.id, entry.id, {
                phase: "failed",
                error: error instanceof Error ? error.message : "Ekstraksi gagal. Coba lagi.",
              });
          })
          .finally(() => {
            active--;
            running.delete(entry.id);
            pump();
          });
      }
    }
  }

  return { pump, isRunning: (id: string) => running.has(id) };
}
