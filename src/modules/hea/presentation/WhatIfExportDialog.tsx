import { useState } from "react";
import { actorOf } from "../../../shared/kernel/actor";
import { PdfPreviewDialog } from "../../../shared/ui/pdf-preview-dialog";
import { useSession } from "../../../shared/ui/session";
import { useWorkspacePreferences } from "../../../shared/ui/workspace-preferences";
import type { ScenarioListing, WhatIfWorkspace } from "../application/what-if";
import type { WhatIfReportInput } from "../application/what-if-report";
import { whatIfReportFilename } from "../application/what-if-report";
import { useHEACommands } from "./binding";

/**
 * Ekspor PDF: previews the simulation or the Skenario Tersimpan open, with the Harga Target shown,
 * printed now by the Akun signed in and in the time zone of its Profil. Nothing is saved.
 */
export function WhatIfExportDialog({
  workspace,
  procurement,
  scenario,
  target,
  onClose,
}: {
  workspace: WhatIfWorkspace;
  procurement: { name: string; number: string };
  scenario?: ScenarioListing;
  target?: WhatIfReportInput["target"];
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
          scenario,
          target,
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
