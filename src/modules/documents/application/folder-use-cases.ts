import { createDriveBatch } from "../domain/drive-batch";
import { folderFileFailed } from "../domain/folder";
import type {
  FolderCheck,
  FolderCheckState,
  FolderLink,
  FolderListAnswer,
  FolderListing,
  ReadyFolderCheck,
} from "../domain/folder";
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
  /** A check under way: listing, waiting for the choice, or reading. */
  const busy = (state: FolderCheckState | undefined) =>
    state?.phase === "checking" || state?.phase === "choosing" || state?.phase === "reading";
  /** What every phase of the card keeps: the link, and whether it is a "Periksa lagi". */
  const baseOf = (procurementId: string, link: string, sinceTakeId?: string) => ({
    procurementId,
    link,
    ...(sinceTakeId ? { sinceTakeId } : {}),
  });
  /** Lists the folder; the Evaluator then chooses the files to read. */
  async function run(procurementId: string, link: string, sinceTakeId: string | undefined) {
    // One Drive review batch at a time: its documents are finished before any folder is checked.
    // The card offers "Lanjutkan review" instead, so this only guards the rule.
    if (unfinishedDriveBatch(batches.getSnapshot(), procurementId)) return;
    const requestId = `folder-check-${++sequence}`;
    const waited = () => running.get(procurementId) === requestId;
    const base = baseOf(procurementId, link, sinceTakeId);
    running.set(procurementId, requestId);
    put({ ...base, phase: "checking" });
    let answer: FolderListAnswer;
    try {
      answer = await drive.list(
        { procurementId, link: link.trim(), sinceTakeId: sinceTakeId ?? null },
        requestId,
      );
    } catch {
      // Nothing was taken, so the Evaluator can simply check again.
      answer = { status: "FAILED", errorCode: "CHECK_INTERRUPTED" };
    }
    if (!waited()) return;
    running.delete(procurementId);
    if (answer.status === "FAILED") {
      put({ ...base, phase: "failed", error: answer.errorCode });
      return;
    }
    const usedBy = answer.usedBy.filter((user) => user.procurementId !== procurementId);
    const listing: FolderListing = { ...answer, usedBy };
    // The Evaluator already chose this folder, so "Periksa lagi" does not warn again.
    const warn = usedBy.length > 0 && !sinceTakeId;
    put({ ...base, phase: warn ? "in-use" : "choosing", listing });
  }
  /** Reads the chosen files of a listed check, then opens the summary. */
  async function readFiles(
    current: FolderCheckState,
    listing: FolderListing,
    fileIds: string[],
    retrying?: ReadyFolderCheck,
  ) {
    const { procurementId } = current;
    const requestId = `folder-check-${++sequence}`;
    const waited = () => running.get(procurementId) === requestId;
    const base = baseOf(procurementId, current.link, current.sinceTakeId);
    running.set(procurementId, requestId);
    const startedAt = now().getTime();
    const reading = { listing, fileIds, startedAt, ...(retrying ? { retrying } : {}) };
    put({ ...base, phase: "reading", ...reading });
    let check: FolderCheck;
    try {
      check = await drive.read(
        { procurementId, checkId: listing.checkId, fileIds },
        requestId,
        (progress) => {
          if (waited()) put({ ...base, phase: "reading", ...reading, progress });
        },
      );
    } catch {
      check = { status: "FAILED", errorCode: "CHECK_INTERRUPTED" };
    }
    if (!waited()) return;
    running.delete(procurementId);
    if (check.status === "FAILED" && !retrying) {
      put({ ...base, phase: "failed", error: check.errorCode });
      return;
    }
    // A Coba lagi that fails leaves the summary as it was.
    const answered = check.status === "READY" ? check : retrying!;
    put({
      ...base,
      phase: "ready",
      check: { ...answered, usedBy: listing.usedBy },
      listing,
      summary: true,
    });
  }
  return {
    edit: (procurementId, link) => {
      if (busy(find(procurementId))) return;
      put({ procurementId, link, phase: "idle" });
    },
    check: async (procurementId) => {
      const current = find(procurementId);
      if (!current?.link.trim() || busy(current)) return;
      // "Coba lagi" after a failed "Periksa lagi" checks since the same pengambilan.
      await run(procurementId, current.link, current.sinceTakeId);
    },
    recheck: async (procurementId) => {
      const linked = linkOf(procurementId);
      if (!linked || busy(find(procurementId))) return;
      await run(procurementId, linked.link, linked.lastTake.id);
    },
    read: async (procurementId, fileIds) => {
      const current = find(procurementId);
      if (current?.phase !== "choosing" || !fileIds.length) return;
      const readable = new Set(
        current.listing.items.filter((item) => item.readable).map((item) => item.id),
      );
      const chosen = current.listing.items
        .map((item) => item.id)
        .filter((id) => readable.has(id) && fileIds.includes(id));
      if (!chosen.length) return;
      await readFiles(current, current.listing, chosen);
    },
    retry: async (procurementId, fileIds) => {
      const current = find(procurementId);
      if (current?.phase !== "ready" || !current.summary || !current.listing) return;
      // Only files that could not be read are read again.
      const failed = current.check.files
        .filter((file) => folderFileFailed(file) && fileIds.includes(file.id))
        .map((file) => file.id);
      if (!failed.length) return;
      await readFiles(current, current.listing, failed, current.check);
    },
    showResult: (procurementId) => {
      const current = find(procurementId);
      if (current?.phase === "ready" && current.summary) put({ ...current, summary: false });
    },
    cancel: (procurementId) => {
      const current = find(procurementId);
      if (current?.phase === "choosing") {
        // A listed folder waits on the server for the choice; Batal drops it there too.
        drive.drop(procurementId, current.listing.checkId);
        settle(current);
        return;
      }
      const requestId = running.get(procurementId);
      if (!requestId || !current) return;
      running.delete(procurementId);
      drive.cancel(requestId);
      if (current.phase === "reading" && current.retrying) {
        // Batal on Coba lagi stops that reading only: the summary stays.
        const { procurementId: id, link, sinceTakeId, listing, retrying } = current;
        put({
          ...baseOf(id, link, sinceTakeId),
          phase: "ready",
          check: retrying,
          listing,
          summary: true,
        });
        return;
      }
      settle(current);
    },
    changeLink: (procurementId) => {
      const current = find(procurementId);
      if (busy(current) || (current?.phase === "ready" && current.taking)) return;
      save(procurementId, { procurementId, link: "", phase: "idle" }, null);
      // The page has already forgotten it; a refusal shows the link again on the next load.
      void drive.forget?.(procurementId).catch(() => undefined);
    },
    keep: (procurementId) => {
      const current = find(procurementId);
      if (current?.phase === "in-use") put({ ...current, phase: "choosing" });
    },
    discard: (procurementId) => {
      const current = find(procurementId);
      if (current?.phase === "in-use") {
        drive.drop(procurementId, current.listing.checkId);
        settle(current);
      } else if (current?.phase === "ready") settle(current);
    },
    take: async (procurementId, oeFileId, procurementHasOE = false) => {
      const current = find(procurementId);
      if (current?.phase !== "ready" || current.taking) return undefined;
      const { link, check } = current;
      const base = baseOf(procurementId, link, current.sinceTakeId);
      const preview = folderPreview(check.files, oeFileId, undefined, procurementHasOE);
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
          oeFileId: preview.oeKept ? null : (preview.oe?.id ?? null),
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
