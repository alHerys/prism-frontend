export const procurementStageLabels = {
  ringkasan: "Identitas & vendor",
  hea: "Evaluasi",
} as const;

export type ProcurementStage = keyof typeof procurementStageLabels;

/** The stage a procurement opens on: its evaluation once an HEA result has been saved. */
export function currentProcurementStage(
  procurementId: string | undefined,
  snapshots: readonly { procurementId: string; module: string }[],
): ProcurementStage {
  return snapshots.some((s) => s.procurementId === procurementId && s.module === "HEA")
    ? "hea"
    : "ringkasan";
}
