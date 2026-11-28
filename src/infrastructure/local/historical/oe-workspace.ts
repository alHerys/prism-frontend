import {
  checkedTree,
  oeStatusOf,
  type OeNode,
  type OeStatus,
} from "../../../modules/historical-prices/domain/oe-workspace";
import {
  finishedOe,
  type FinishedOe,
} from "../../../modules/historical-prices/domain/oe-workspace-prices";
import { DomainError, copy } from "../../../shared/kernel/validation";
import type { LocalStore } from "../state/store";

/** The OE status of a Pengadaan whose Workspace may still change; refused once uploaded or Selesai. */
export function openableWorkspace(store: LocalStore, procurementId: string) {
  store.proc(procurementId);
  const status = oeStatusOf(procurementId, store.state.workspaceDrafts, store.state.documents);
  if (status === "uploaded")
    throw new DomainError("OE_UPLOADED", "OE Pengadaan ini sudah diunggah.");
  if (status === "done") throw new DomainError("OE_DONE", "OE ini sudah selesai.");
  return status;
}

/** Keeps the OE Workspace tree; an empty tree starts no Draft. */
export function saveWorkspaceDraft(
  store: LocalStore,
  procurementId: string,
  tree: readonly OeNode[],
): OeStatus {
  const status = openableWorkspace(store, procurementId);
  const kept = checkedTree(tree);
  if (status === "none" && !kept.length) return "none";
  return store.transaction(() => {
    const draft = {
      procurementId,
      status: "draft" as const,
      tree: copy(kept),
      savedAt: new Date().toISOString(),
    };
    const index = store.state.workspaceDrafts.findIndex((d) => d.procurementId === procurementId);
    if (index >= 0) store.state.workspaceDrafts[index] = draft;
    else store.state.workspaceDrafts.unshift(draft);
    store.emit();
    return "draft";
  });
}

export function discardWorkspaceDraft(store: LocalStore, procurementId: string) {
  openableWorkspace(store, procurementId);
  store.transaction(() => {
    store.state.workspaceDrafts = store.state.workspaceDrafts.filter(
      (d) => d.procurementId !== procurementId,
    );
    store.emit();
  });
}

/**
 * Makes the Draft Selesai once `documentId` is the current, confirmed OE of the Pengadaan, keeping
 * the tree and the harga it was finished with.
 */
export function finishWorkspaceDraft(
  store: LocalStore,
  procurementId: string,
  oe: FinishedOe,
  documentId: string,
): OeStatus {
  store.proc(procurementId);
  const { tree, prices } = finishedOe(oe.tree, oe.prices);
  return store.transaction(() => {
    const index = store.state.workspaceDrafts.findIndex((d) => d.procurementId === procurementId);
    const draft = store.state.workspaceDrafts[index];
    if (draft?.status === "done") throw new DomainError("OE_DONE", "OE ini sudah selesai.");
    if (!draft) throw new DomainError("NOT_FOUND", "Draft OE tidak ditemukan.");
    const current = store.state.documents.find(
      (d) =>
        d.procurementId === procurementId && d.kind === "OE" && !d.removedAt && !d.supersededBy,
    );
    if (current?.id !== documentId || current.status !== "CONFIRMED")
      throw new DomainError("CONFIRMATION_REQUIRED", "OE Pengadaan belum terkonfirmasi.");
    store.state.workspaceDrafts[index] = {
      procurementId,
      status: "done",
      tree: copy(tree),
      savedAt: new Date().toISOString(),
      documentId,
      prices: copy(prices),
    };
    store.event({
      procurementId,
      module: "BANK",
      type: "COMPLETED",
      summary: `OE ${current.name} diselesaikan di OE Workspace`,
    });
    store.emit();
    return "done";
  });
}
