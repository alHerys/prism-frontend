import { useEffect } from "react";
import { useFolderIntakeCommands, useFolderIntakeData } from "./binding";
import { FolderLinkCardView } from "./folder/FolderLinkCardView";
import { FolderPreviewDialog } from "./folder/FolderPreviewDialog";
import type { FolderCheckState } from "../domain/folder";
import "./folder/folder-link.css";

/** "Link Google Drive" on Detail Pengadaan, then "atau" before the manual uploads. */
export function FolderLinkCard({ procurementId }: { procurementId: string }) {
  const commands = useFolderIntakeCommands();
  const state: FolderCheckState = useFolderIntakeData().checks.find(
    (check) => check.procurementId === procurementId,
  ) ?? { procurementId, link: "", phase: "idle" };
  // Leaving the page stops the check and drops its result, like closing the preview.
  useEffect(
    () => () => {
      commands.cancel(procurementId);
      commands.discard(procurementId);
    },
    [commands, procurementId],
  );
  return (
    <>
      <FolderLinkCardView
        state={state}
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
          onClose={() => commands.discard(procurementId)}
        />
      )}
      <div className="folder-link-or" role="separator">
        <span>atau</span>
      </div>
    </>
  );
}
