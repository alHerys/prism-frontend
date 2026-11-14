import { useMemo, useState } from "react";
import { useHEACommands, useHEAData } from "./binding";
import type { Procurement } from "../../procurement/domain/models";

export function useWhatIfWorkspace({
  procurementId,
  procurements,
}: {
  procurementId: string;
  procurements: readonly Procurement[];
}) {
  const { whatIf } = useHEACommands();
  const { snapshots } = useHEAData();
  const opened = useMemo(
    () => whatIf.open(snapshots, procurementId),
    [whatIf, snapshots, procurementId],
  );
  const entries = useMemo(
    () => whatIf.entries(procurements, snapshots),
    [whatIf, procurements, snapshots],
  );
  const workspace = opened.status === "ready" ? opened.workspace : undefined;
  const [vendorId, setVendorId] = useState<string>();
  // The Vendor ranked first at the Titik Awal until the Evaluator picks another.
  const vendor = workspace?.vendors.find((item) => item.id === vendorId) ?? workspace?.vendors[0];
  return {
    procurement: procurements.find((item) => item.id === procurementId),
    status: opened.status,
    workspace,
    entries,
    vendor,
    setVendorId,
  };
}

export type WhatIfWorkspaceModel = ReturnType<typeof useWhatIfWorkspace>;
