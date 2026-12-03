import type { DocumentRecord } from "../../domain/models";
import { useDocumentsCommands } from "../binding";
import { useSpreadsheetImport } from "./useSpreadsheetImport";
export function useOwnerEstimateImport(procurementId: string, current?: DocumentRecord) {
  const commands = useDocumentsCommands();
  return useSpreadsheetImport({
    slot: { kind: "OE", procurementId },
    steps: commands.readsSpreadsheetsWithSteps,
    prepare: commands.prepareOwnerEstimate,
    release: commands.releaseOwnerEstimate,
    publish: (pendingId, sheetId) =>
      commands.publishOwnerEstimate({
        pendingId,
        sheetId,
        procurementId,
        replacement: current ? { id: current.id, revision: current.revision } : undefined,
      }),
    successMessage: "Tabel OE selesai dibaca. Periksa datanya sebelum keluar.",
  });
}
