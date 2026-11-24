/** Where Bank Data OE and its two tools live. */
export const bankRoutes = {
  home: "/bank",
  calculator: "/bank/kalkulator",
  workspace: "/bank/workspace",
} as const;

/** The OE Workspace of one Pengadaan. */
export const workspaceOf = (procurementId: string) =>
  `${bankRoutes.workspace}/${encodeURIComponent(procurementId)}`;
