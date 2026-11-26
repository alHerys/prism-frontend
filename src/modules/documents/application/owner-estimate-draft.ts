import { DomainError } from "../../../shared/kernel/validation";

/**
 * Whether a Pengadaan has an OE Workspace Draft. While it has one, its OE is not uploaded, from a
 * file or from Drive, so the Pengadaan never gets two OE.
 */
export type OeWorkspaceDraftCheck = (procurementId: string) => boolean;

export function refuseOeDuringWorkspaceDraft(
  drafting: OeWorkspaceDraftCheck | undefined,
  procurementId: string,
) {
  if (drafting?.(procurementId))
    throw new DomainError("OE_WORKSPACE_DRAFT", "OE sedang disusun di OE Workspace.");
}
