import { useEffect, useRef } from "react";
import { useNavigate } from "react-router";
import { driveBatchProgress } from "../domain/drive-batch";
import { unfinishedDriveBatch } from "../application/queries";
import { useDriveBatchData, useFolderIntakeCommands, useFolderIntakeData } from "./binding";
import { FolderLinkCardView } from "./folder/FolderLinkCardView";
import { FolderPreviewDialog } from "./folder/FolderPreviewDialog";
import type { FolderCheckState } from "../domain/folder";
import "./folder/folder-link.css";

const reviewPath = (procurementId: string, batchId: string) =>
  `/pengadaan/${encodeURIComponent(procurementId)}/impor-drive/${encodeURIComponent(batchId)}`;

/** "Link Google Drive" on Detail Pengadaan, then "atau" before the manual uploads. */
export function FolderLinkCard({ procurementId }: { procurementId: string }) {
  const commands = useFolderIntakeCommands();
  const navigate = useNavigate();
  const mounted = useRef(true);
  const state: FolderCheckState = useFolderIntakeData().checks.find(
    (check) => check.procurementId === procurementId,
  ) ?? { procurementId, link: "", phase: "idle" };
  const unfinished = unfinishedDriveBatch(useDriveBatchData(), procurementId);
  // Leaving the page stops the check and drops its result, like closing the preview.
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      commands.cancel(procurementId);
      commands.discard(procurementId);
    };
  }, [commands, procurementId]);
  async function take(oeFileId: string | null) {
    const batchId = await commands.take(procurementId, oeFileId);
    if (batchId && mounted.current) navigate(reviewPath(procurementId, batchId));
  }
  return (
    <>
      <FolderLinkCardView
        state={state}
        resume={
          unfinished && {
            folder: unfinished.folder.name,
            ...driveBatchProgress(unfinished),
          }
        }
        onResume={() => unfinished && navigate(reviewPath(procurementId, unfinished.id))}
        onEdit={(link) => commands.edit(procurementId, link)}
        onCheck={() => void commands.check(procurementId)}
        onCancel={() => commands.cancel(procurementId)}
        onKeep={() => commands.keep(procurementId)}
        onDiscard={() => commands.discard(procurementId)}
      />
      {state.phase === "ready" && (
        <FolderPreviewDialog
          key={state.check.checkId}
          check={state.check}
          taking={Boolean(state.taking)}
          takeFailed={Boolean(state.takeFailed)}
          onTake={(oeFileId) => void take(oeFileId)}
          onClose={() => commands.discard(procurementId)}
        />
      )}
      <div className="folder-link-or" role="separator">
        <span>atau</span>
      </div>
    </>
  );
}
