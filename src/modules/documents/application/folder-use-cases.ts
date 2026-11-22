import { createDriveBatch } from "../domain/drive-batch";
import type { FolderCheck, FolderCheckState, FolderLink } from "../domain/folder";
import { folderPreview } from "../domain/folder-preview";
import type { FolderIntakeUseCases } from "./folder-commands";
import type { DriveBatchStore, DriveFolderPort, FolderCheckStore } from "./folder-ports";
import { unfinishedDriveBatch } from "./queries";
import type { IntakeAssets } from "./intake-ports";

export interface FolderIntakeDependencies {
  store: FolderCheckStore;
  drive: DriveFolderPort;
  batches: DriveBatchStore;
  /** Keeps the PDF of each Form A5 taken, as an upload would. */
  assets: Pick<IntakeAssets, "prepare" | "release">;
  /** The time of a pengambilan. */
  now?: () => Date;
}

export function createFolderIntakeUseCases({
  store,
  drive,
  batches,
  assets,
  now = () => new Date(),
}: FolderIntakeDependencies): FolderIntakeUseCases {
  let sequence = 0;
  /** The request each Pengadaan waits for; answers to any other request are stale. */
  const running = new Map<string, string>();
  const find = (procurementId: string) =>
    store.getSnapshot().checks.find((check) => check.procurementId === procurementId);
  const linkOf = (procurementId: string) =>
    store.getSnapshot().links.find((entry) => entry.procurementId === procurementId);
  /**
   * Replaces the card state of one Pengadaan; without a state the card shows the linked folder.
   * A given link replaces the linked folder, and `null` forgets it.
   */
  function save(
    procurementId: string,
    state: FolderCheckState | undefined,
    link?: FolderLink | null,
  ) {
    const data = store.getSnapshot();
    const others = data.checks.filter((check) => check.procurementId !== procurementId);
    const otherLinks = data.links.filter((entry) => entry.procurementId !== procurementId);
    store.replace({
      checks: state ? [...others, state] : others,
      links: link === undefined ? data.links : link ? [...otherLinks, link] : otherLinks,
    });
  }
  const put = (state: FolderCheckState) => save(state.procurementId, state);
  /** Ends a check without a result: back to the link, or to the linked folder after Periksa lagi. */
  const settle = ({ procurementId, link, sinceTakeId }: FolderCheckState) =>
    save(procurementId, sinceTakeId ? undefined : { procurementId, link, phase: "idle" });
  /** What every phase of the card keeps: the link, and whether it is a "Periksa lagi". */
  const baseOf = (procurementId: string, link: string, sinceTakeId?: string) => ({
    procurementId,
    link,
    ...(sinceTakeId ? { sinceTakeId } : {}),
  });
  async function run(procurementId: string, link: string, sinceTakeId: string | undefined) {
    // One Drive review batch at a time: its documents are finished before any folder is checked.
    // The card offers "Lanjutkan review" instead, so this only guards the rule.
    if (unfinishedDriveBatch(batches.getSnapshot(), procurementId)) return;
    const requestId = `folder-check-${++sequence}`;
    const waited = () => running.get(procurementId) === requestId;
    const base = baseOf(procurementId, link, sinceTakeId);
    running.set(procurementId, requestId);
    put({ ...base, phase: "checking" });
    let check: FolderCheck;
    try {
      check = await drive.check(
        { procurementId, link: link.trim(), sinceTakeId: sinceTakeId ?? null },
        requestId,
        (progress) => {
          if (waited()) put({ ...base, phase: "checking", progress });
        },
      );
    } catch {
      // Nothing was taken, so the Evaluator can simply check again.
      check = { status: "FAILED", errorCode: "CHECK_INTERRUPTED" };
    }
    if (!waited()) return;
    running.delete(procurementId);
    if (check.status === "FAILED") {
      put({ ...base, phase: "failed", error: check.errorCode });
      return;
    }
    const usedBy = check.usedBy.filter((user) => user.procurementId !== procurementId);
    // The Evaluator already chose this folder, so "Periksa lagi" does not warn again.
    const warn = usedBy.length > 0 && !sinceTakeId;
    put({ ...base, phase: warn ? "in-use" : "ready", check: { ...check, usedBy } });
  }
  return {
    edit: (procurementId, link) => {
      if (find(procurementId)?.phase === "checking") return;
      put({ procurementId, link, phase: "idle" });
    },
    check: async (procurementId) => {
      const current = find(procurementId);
      if (!current?.link.trim() || current.phase === "checking") return;
      // "Coba lagi" after a failed "Periksa lagi" checks since the same pengambilan.
      await run(procurementId, current.link, current.sinceTakeId);
    },
    recheck: async (procurementId) => {
      const linked = linkOf(procurementId);
      if (!linked || find(procurementId)?.phase === "checking") return;
      await run(procurementId, linked.link, linked.lastTake.id);
    },
    cancel: (procurementId) => {
      const requestId = running.get(procurementId);
      const current = find(procurementId);
      if (!requestId || !current) return;
      running.delete(procurementId);
      drive.cancel(requestId);
      settle(current);
    },
    changeLink: (procurementId) => {
      const current = find(procurementId);
      if (current?.phase === "checking" || (current?.phase === "ready" && current.taking)) return;
      save(procurementId, { procurementId, link: "", phase: "idle" }, null);
      // The page has already forgotten it; a refusal shows the link again on the next load.
      void drive.forget?.(procurementId).catch(() => undefined);
    },
    keep: (procurementId) => {
      const current = find(procurementId);
      if (current?.phase === "in-use") put({ ...current, phase: "ready" });
    },
    discard: (procurementId) => {
      const current = find(procurementId);
      if (current?.phase === "in-use" || current?.phase === "ready") settle(current);
    },
    take: async (procurementId, oeFileId) => {
      const current = find(procurementId);
      if (current?.phase !== "ready" || current.taking) return undefined;
      const { link, check } = current;
      const base = baseOf(procurementId, link, current.sinceTakeId);
      const preview = folderPreview(check.files, oeFileId);
      if (!preview.taken.length) return undefined;
      const open = () => {
        const latest = find(procurementId);
        return latest?.phase === "ready" && latest.check.checkId === check.checkId;
      };
      put({ ...base, phase: "ready", check, taking: true });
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
        if (open()) put({ ...base, phase: "ready", check, takeFailed: true });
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
      const linked = linkOf(procurementId);
      const before = linked?.folder.id === check.folder.id ? linked.taken : [];
      const saved: FolderLink = {
        procurementId,
        link: link.trim(),
        folder: check.folder,
        lastTake: { id: batch.id, at: now().toISOString() },
        taken: [...new Set([...before, ...preview.taken.map((file) => file.id)])],
      };
      // The card returns to the linked folder unless another check started meanwhile.
      const after = find(procurementId);
      save(procurementId, !after || after.phase === "idle" || open() ? undefined : after, saved);
      return batch.id;
    },
  };
}
