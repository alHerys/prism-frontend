import { createDriveBatch } from "../domain/drive-batch";
import type { FolderCheck, FolderCheckState } from "../domain/folder";
import { folderPreview } from "../domain/folder-preview";
import type { FolderIntakeUseCases } from "./folder-commands";
import type { DriveBatchStore, DriveFolderPort, FolderCheckStore } from "./folder-ports";
import type { IntakeAssets } from "./intake-ports";

export interface FolderIntakeDependencies {
  store: FolderCheckStore;
  drive: DriveFolderPort;
  batches: DriveBatchStore;
  /** Keeps the PDF of each Form A5 taken, as an upload would. */
  assets: Pick<IntakeAssets, "prepare" | "release">;
}

export function createFolderIntakeUseCases({
  store,
  drive,
  batches,
  assets,
}: FolderIntakeDependencies): FolderIntakeUseCases {
  let sequence = 0;
  /** The request each Pengadaan waits for; answers to any other request are stale. */
  const running = new Map<string, string>();
  const find = (procurementId: string) =>
    store.getSnapshot().checks.find((check) => check.procurementId === procurementId);
  function put(state: FolderCheckState) {
    const others = store
      .getSnapshot()
      .checks.filter((check) => check.procurementId !== state.procurementId);
    store.replace({ checks: [...others, state] });
  }
  return {
    edit: (procurementId, link) => {
      if (find(procurementId)?.phase === "checking") return;
      put({ procurementId, link, phase: "idle" });
    },
    check: async (procurementId) => {
      const current = find(procurementId);
      if (!current?.link.trim() || current.phase === "checking") return;
      const { link } = current;
      const requestId = `folder-check-${++sequence}`;
      const waited = () => running.get(procurementId) === requestId;
      running.set(procurementId, requestId);
      put({ procurementId, link, phase: "checking" });
      let check: FolderCheck;
      try {
        check = await drive.check(
          { procurementId, link: link.trim(), sinceTakeId: null },
          requestId,
          (progress) => {
            if (waited()) put({ procurementId, link, phase: "checking", progress });
          },
        );
      } catch {
        // Nothing was taken, so the Evaluator can simply check again.
        check = { status: "FAILED", errorCode: "CHECK_INTERRUPTED" };
      }
      if (!waited()) return;
      running.delete(procurementId);
      if (check.status === "FAILED") {
        put({ procurementId, link, phase: "failed", error: check.errorCode });
        return;
      }
      const usedBy = check.usedBy.filter((user) => user.procurementId !== procurementId);
      put({
        procurementId,
        link,
        phase: usedBy.length ? "in-use" : "ready",
        check: { ...check, usedBy },
      });
    },
    cancel: (procurementId) => {
      const requestId = running.get(procurementId);
      const current = find(procurementId);
      if (!requestId || !current) return;
      running.delete(procurementId);
      drive.cancel(requestId);
      put({ procurementId, link: current.link, phase: "idle" });
    },
    keep: (procurementId) => {
      const current = find(procurementId);
      if (current?.phase === "in-use") put({ ...current, phase: "ready" });
    },
    discard: (procurementId) => {
      const current = find(procurementId);
      if (current?.phase === "in-use" || current?.phase === "ready")
        put({ procurementId, link: current.link, phase: "idle" });
    },
    take: async (procurementId, oeFileId) => {
      const current = find(procurementId);
      if (current?.phase !== "ready" || current.taking) return undefined;
      const { link, check } = current;
      const preview = folderPreview(check.files, oeFileId);
      if (!preview.taken.length) return undefined;
      const open = () => {
        const now = find(procurementId);
        return now?.phase === "ready" && now.check.checkId === check.checkId;
      };
      put({ procurementId, link, phase: "ready", check, taking: true });
      const formA5 = preview.taken.filter((file) => file.role === "FORM_A5");
      const prepared = await Promise.allSettled(
        formA5.map(async (file) => assets.prepare(await drive.source(file))),
      );
      const kept = prepared.flatMap((result) =>
        result.status === "fulfilled" ? [result.value] : [],
      );
      let batchId: string;
      try {
        if (kept.length < formA5.length) throw new Error("PDF Form A5 belum tersimpan.");
        ({ batchId } = await drive.take({
          checkId: check.checkId,
          oeFileId: preview.oe?.id ?? null,
        }));
      } catch {
        // All or nothing: the Pengadaan stays as it was and the preview offers "Coba lagi".
        for (const source of kept) assets.release(source.id);
        if (open()) put({ procurementId, link, phase: "ready", check, takeFailed: true });
        return undefined;
      }
      const batch = createDriveBatch({
        id: batchId,
        procurementId,
        folder: check.folder,
        preview,
        sources: Object.fromEntries(formA5.map((file, index) => [file.id, kept[index]])),
      });
      batches.replace({ batches: [...batches.getSnapshot().batches, batch] });
      if (open()) put({ procurementId, link, phase: "idle" });
      return batch.id;
    },
  };
}
