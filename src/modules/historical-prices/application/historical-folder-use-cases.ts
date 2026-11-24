import { DomainError } from "../../../shared/kernel/validation";
import type { HistoricalFolderCheck, HistoricalFolderState } from "../domain/historical-folder";
import { historicalFolderPreview } from "../domain/historical-folder";
import type { HistoricalFolderUseCases } from "./commands";
import type { HistoricalDrivePort } from "./ports";

const IDLE: HistoricalFolderState = { link: "", phase: "idle" };
const NOT_SAVED = "Berkas belum tersimpan.";

export function createHistoricalFolderUseCases(
  drive: HistoricalDrivePort,
): HistoricalFolderUseCases {
  let state = IDLE;
  let sequence = 0;
  /** The check the dialog waits for; answers to any other request are stale. */
  let running: string | undefined;
  const listeners = new Set<() => void>();
  const put = (next: HistoricalFolderState) => {
    state = next;
    for (const listener of listeners) listener();
  };
  async function check() {
    const { link } = state;
    if (!link.trim() || state.phase === "checking") return;
    if (state.phase === "ready" && state.taking) return;
    const requestId = `historical-folder-${++sequence}`;
    running = requestId;
    put({ link, phase: "checking" });
    let answer: HistoricalFolderCheck;
    try {
      answer = await drive.check(link.trim(), requestId, (progress) => {
        if (running === requestId) put({ link, phase: "checking", progress });
      });
    } catch {
      // Nothing was taken, so the Evaluator can simply check again.
      answer = { status: "FAILED", errorCode: "CHECK_INTERRUPTED" };
    }
    if (running !== requestId) return;
    running = undefined;
    put(
      answer.status === "FAILED"
        ? { link, phase: "failed", error: answer.errorCode }
        : { link, phase: "ready", check: answer },
    );
  }
  return {
    getSnapshot: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    edit: (link) => {
      if (state.phase === "checking" || (state.phase === "ready" && state.taking)) return;
      put({ link, phase: "idle" });
    },
    check,
    cancel: () => {
      if (!running || state.phase !== "checking") return;
      drive.cancel(running);
      running = undefined;
      put({ link: state.link, phase: "idle" });
    },
    reset: () => {
      if (state.phase === "ready" && state.taking) return;
      if (running) drive.cancel(running);
      running = undefined;
      put(IDLE);
    },
    take: async () => {
      if (state.phase !== "ready" || state.taking) return undefined;
      const { link, check: checked } = state;
      const { taken } = historicalFolderPreview(checked.files);
      if (!taken.length) return undefined;
      put({ link, phase: "ready", check: checked, taking: true });
      try {
        const records = await drive.take(checked.checkId);
        // The link is not kept: the next folder starts from an empty field.
        put(IDLE);
        return records;
      } catch (error) {
        // All or nothing: Bank Data OE stays as it was.
        if (error instanceof DomainError && error.code === "DUPLICATE") {
          // An OE entered Bank Data OE after the check; the folder is read again, so the preview
          // marks it "Sudah ada" instead of retrying a pengambilan that cannot succeed.
          put({ link, phase: "idle" });
          await check();
          return undefined;
        }
        const reason = error instanceof DomainError ? error.message : NOT_SAVED;
        put({ link, phase: "ready", check: checked, takeFailed: reason });
        return undefined;
      }
    },
  };
}
