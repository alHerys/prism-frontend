import {
  checkedTree,
  oeStatusOf,
  type OeNode,
  type OeStatus,
} from "../../../modules/historical-prices/domain/oe-workspace";
import { DomainError, copy } from "../../../shared/kernel/validation";
import type { LocalStore } from "../state/store";

function openable(store: LocalStore, procurementId: string) {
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
  const status = openable(store, procurementId);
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
  openable(store, procurementId);
  store.transaction(() => {
    store.state.workspaceDrafts = store.state.workspaceDrafts.filter(
      (d) => d.procurementId !== procurementId,
    );
    store.emit();
  });
}
