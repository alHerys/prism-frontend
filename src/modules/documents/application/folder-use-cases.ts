import type { FolderCheck, FolderCheckState } from "../domain/folder";
import type { FolderIntakeUseCases } from "./folder-commands";
import type { DriveFolderPort, FolderCheckStore } from "./folder-ports";

export interface FolderIntakeDependencies {
  store: FolderCheckStore;
  drive: DriveFolderPort;
}

export function createFolderIntakeUseCases({
  store,
  drive,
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
  };
}
