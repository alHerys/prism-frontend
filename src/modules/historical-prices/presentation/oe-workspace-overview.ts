import type { Procurement } from "../../procurement/domain/models";
import type { HistoricalPricesData } from "../application/queries";
import { oeStatusOf, type OeStatus } from "../domain/oe-workspace";

export const oeStatusLabel: Record<OeStatus, string> = {
  none: "Belum ada",
  draft: "Draft",
  done: "Selesai",
  uploaded: "Diunggah",
};

export const oeStatusTone: Record<OeStatus, "neutral" | "warning" | "success" | "info"> = {
  none: "neutral",
  draft: "warning",
  done: "success",
  uploaded: "info",
};

export interface WorkspaceChoice {
  procurement: Procurement;
  status: OeStatus;
}

/** Every Pengadaan with the status of its OE, newest first as the Pengadaan list keeps them. */
export function workspaceChoices(
  state: Pick<HistoricalPricesData, "procurements" | "workspaceDrafts" | "documents">,
): WorkspaceChoice[] {
  return state.procurements.map((procurement) => ({
    procurement,
    status: oeStatusOf(procurement.id, state.workspaceDrafts, state.documents),
  }));
}

/** Search by name or number, ignoring case. */
export function searchChoices(choices: readonly WorkspaceChoice[], query: string) {
  const q = query.trim().toLocaleLowerCase("id-ID");
  if (!q) return choices;
  return choices.filter(({ procurement }) =>
    [procurement.name, procurement.number].some((text) =>
      text.toLocaleLowerCase("id-ID").includes(q),
    ),
  );
}

/** OE Workspace counts for the Bank Data OE card. */
export function workspaceCounts(choices: readonly WorkspaceChoice[]) {
  return {
    draft: choices.filter((c) => c.status === "draft").length,
    done: choices.filter((c) => c.status === "done").length,
  };
}
