import { useState } from "react";
import { actorOf } from "../../../shared/kernel/actor";
import { PdfPreviewDialog } from "../../../shared/ui/pdf-preview-dialog";
import { useSession } from "../../../shared/ui/session";
import { useWorkspacePreferences } from "../../../shared/ui/workspace-preferences";
import type { WhatIfWorkspace } from "../application/what-if";
import { whatIfReportFilename } from "../application/what-if-report";
import { useHEACommands } from "./binding";

/**
 * Ekspor PDF: previews the simulation as open, saved or not, printed now by the Akun signed in and
 * in the time zone of its Profil. Nothing is saved.
 */
export function WhatIfExportDialog({
  workspace,
  procurement,
  onClose,
}: {
  workspace: WhatIfWorkspace;
  procurement: { name: string; number: string };
  onClose: () => void;
}) {
  const { previewWhatIf } = useHEACommands();
  const { account } = useSession();
  const { timeZone } = useWorkspacePreferences().preferences.profile;
  const [printedAt] = useState(() => new Date().toISOString());
  return (
    <PdfPreviewDialog
      title="Pratinjau PDF What-if"
      frameTitle="PDF Hasil Simulasi What-if"
      render={() =>
        previewWhatIf({
          workspace,
          procurement,
          printedBy: account && actorOf(account),
          printedAt,
          timeZone,
        })
      }
      filename={whatIfReportFilename(procurement, printedAt, timeZone)}
      onClose={onClose}
    />
  );
}
