import { useEffect, useMemo, useRef } from "react";
import { useNavigate } from "react-router";
import { driveBatchProgress } from "../domain/drive-batch";
import { procurementDocuments, unfinishedDriveBatch } from "../application/queries";
import {
  useDocumentsData,
  useDriveBatchData,
  useFolderIntakeCommands,
  useFolderIntakeData,
} from "./binding";
import { FolderLinkCardView } from "./folder/FolderLinkCardView";
import { FolderReadDialog } from "./folder/FolderReadDialog";
import type { FolderReadView } from "./folder/FolderReadDialog";
import { FolderSummary } from "./folder/FolderSummary";
import type { FolderCheckState } from "../domain/folder";
import "./folder/folder-link.css";

const reviewPath = (procurementId: string, batchId: string) =>
  `/pengadaan/${encodeURIComponent(procurementId)}/impor-drive/${encodeURIComponent(batchId)}`;

/** "Link Google Drive" on Detail Pengadaan: the link field and, once checked, what the folder holds. */
export function FolderLinkCard({ procurementId }: { procurementId: string }) {
  const commands = useFolderIntakeCommands();
  const navigate = useNavigate();
  const mounted = useRef(true);
  const data = useFolderIntakeData();
  const state: FolderCheckState = data.checks.find(
    (check) => check.procurementId === procurementId,
  ) ?? { procurementId, link: "", phase: "idle" };
  // The linked folder shows until "Ganti link"; "Periksa lagi" runs on it.
  const saved = data.links.find((link) => link.procurementId === procurementId);
  const linked = saved && (state.phase === "idle" || state.sinceTakeId) ? saved : undefined;
  const unfinished = unfinishedDriveBatch(useDriveBatchData(), procurementId);
  const documentsData = useDocumentsData();
  // What the Pengadaan already has counts as present in the "Periksa lagi" preview.
  const documents = useMemo(
    () => procurementDocuments(documentsData, procurementId),
    [documentsData, procurementId],
  );
  // Leaving the page stops the check and drops its result, like closing the preview.
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      commands.cancel(procurementId);
      commands.discard(procurementId);
    };
  }, [commands, procurementId]);
  const view: FolderReadView | undefined =
    state.phase === "choosing"
      ? { phase: "choosing", listing: state.listing }
      : state.phase === "reading"
        ? state
        : state.phase === "ready" && state.summary
          ? { phase: "summary", check: state.check }
          : undefined;
  const folderName =
    state.phase === "choosing" || state.phase === "reading"
      ? state.listing.folder.name
      : state.phase === "ready"
        ? state.check.folder.name
        : "";
  async function take(oeFileId: string | null) {
    const batchId = await commands.take(procurementId, oeFileId, documents.oe);
    if (batchId && mounted.current) navigate(reviewPath(procurementId, batchId));
  }
  return (
    <div className="folder-link-stack">
      <FolderLinkCardView
        state={state}
        linked={
          linked && {
            name: linked.folder.name,
            url: linked.folder.url,
            takenAt: linked.lastTake.at,
            files: linked.taken.length,
          }
        }
        resume={
          unfinished && {
            folder: unfinished.folder.name,
            ...driveBatchProgress(unfinished),
          }
        }
        onResume={() => unfinished && navigate(reviewPath(procurementId, unfinished.id))}
        onEdit={(link) => commands.edit(procurementId, link)}
        onCheck={() => void commands.check(procurementId)}
        onRecheck={() => void commands.recheck(procurementId)}
        onCancel={() => commands.cancel(procurementId)}
        onChangeLink={() => commands.changeLink(procurementId)}
        onKeep={() => commands.keep(procurementId)}
        onDiscard={() => commands.discard(procurementId)}
      />
      {view && (
        <FolderReadDialog
          // One pop-up per check; the choice starts over with each listing.
          key={view.phase === "summary" ? view.check.checkId : view.listing.checkId}
          folder={folderName}
          view={view}
          onRead={(fileIds) => void commands.read(procurementId, fileIds)}
          onRetry={(fileIds) => void commands.retry(procurementId, fileIds)}
          onShow={() => commands.showResult(procurementId)}
          onCancel={() => commands.cancel(procurementId)}
        />
      )}
      {state.phase === "ready" && !state.summary && (
        <FolderSummary
          key={state.check.checkId}
          check={state.check}
          recheck={
            state.sinceTakeId && saved ? { alreadyTaken: saved.taken.length, documents } : undefined
          }
          procurementHasOE={documents.oe}
          taking={Boolean(state.taking)}
          takeFailed={Boolean(state.takeFailed)}
          onTake={(oeFileId) => void take(oeFileId)}
          onClose={() => commands.discard(procurementId)}
          onRetry={() =>
            void (state.sinceTakeId
              ? commands.recheck(procurementId)
              : commands.check(procurementId))
          }
        />
      )}
    </div>
  );
}
