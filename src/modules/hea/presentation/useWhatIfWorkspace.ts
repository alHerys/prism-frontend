import { useMemo, useState } from "react";
import { useHEACommands, useHEAData } from "./binding";
import { useLeaveGuard } from "./useLeaveGuard";
import type { WhatIfCell, WhatIfEdit } from "../domain/what-if";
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
  const titikAwal = opened.status === "ready" ? opened.workspace : undefined;
  // Every edit of every Vendor, against the Titik Awal; the simulation is derived from them.
  const [edits, setEdits] = useState<readonly WhatIfEdit[]>([]);
  const workspace = useMemo(
    () => titikAwal && (edits.length ? whatIf.simulate(titikAwal, edits) : titikAwal),
    [whatIf, titikAwal, edits],
  );
  const [vendorId, setVendorId] = useState<string>();
  const [activeCell, setActiveCell] = useState<WhatIfCell>();
  // The Vendor ranked first at the Titik Awal until the Evaluator picks another.
  const vendor = workspace?.vendors.find((item) => item.id === vendorId) ?? workspace?.vendors[0];
  const blocker = useLeaveGuard(edits.length > 0);

  return {
    procurement: procurements.find((item) => item.id === procurementId),
    status: opened.status,
    workspace,
    entries,
    vendor,
    activeCell,
    blocker,
    selectVendor(id: string) {
      setVendorId(id);
      setActiveCell(undefined);
    },
    selectCell: setActiveCell,
    /** Applies a typed amount to the selected cell; returns why it was refused. */
    editCell(text: string): string | undefined {
      if (!workspace || !vendor || !activeCell || !text.trim()) return;
      const outcome = whatIf.edit(workspace, { vendorId: vendor.id, cell: activeCell, text });
      if ("error" in outcome) return outcome.error;
      setEdits(outcome.workspace.edits);
    },
    /** Applies a percent change of the selected cell's Titik Awal value; returns why it was refused. */
    editPercent(percent: string): string | undefined {
      if (!workspace || !vendor || !activeCell) return;
      const outcome = whatIf.edit(workspace, { vendorId: vendor.id, cell: activeCell, percent });
      if ("error" in outcome) return outcome.error;
      setEdits(outcome.workspace.edits);
    },
    resetCell() {
      if (workspace && vendor && activeCell)
        setEdits(whatIf.resetCell(workspace, vendor.id, activeCell).edits);
    },
    resetVendor() {
      if (workspace && vendor) setEdits(whatIf.resetVendor(workspace, vendor.id).edits);
      setActiveCell(undefined);
    },
    resetAll() {
      setEdits([]);
      setActiveCell(undefined);
    },
  };
}

export type WhatIfWorkspaceModel = ReturnType<typeof useWhatIfWorkspace>;
