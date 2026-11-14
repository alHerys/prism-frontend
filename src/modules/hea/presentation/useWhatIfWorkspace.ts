import { useMemo, useState } from "react";
import { useHEACommands, useHEAData } from "./binding";
import { useLeaveGuard } from "./useLeaveGuard";
import type { AppliedTarget } from "../application/what-if";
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
  // Harga Target aims at peringkat 1 until the Evaluator picks another rank for this Vendor.
  const [rankPicked, setTargetRank] = useState(1);
  const targetRank = Math.min(rankPicked, workspace?.vendors.length ?? 1);
  const target = useMemo(
    () => workspace && vendor && whatIf.target(workspace, vendor.id, targetRank),
    [whatIf, workspace, vendor, targetRank],
  );
  // The last Terapkan, which Urungkan takes back while the simulation has not changed since. Any
  // other change ends it for good, even if a later change brings the same figures back. The
  // serial tells one Terapkan from the next, so the snackbar starts again.
  const [applied, setApplied] = useState<AppliedTarget & { serial: number }>();
  const undoable =
    workspace && applied && whatIf.canUndoTarget(workspace, applied) ? applied : undefined;
  if (applied && !undoable) setApplied(undefined);

  return {
    procurement: procurements.find((item) => item.id === procurementId),
    status: opened.status,
    workspace,
    entries,
    vendor,
    activeCell,
    blocker,
    selectVendor(id: string) {
      if (id !== vendor?.id) setTargetRank(1);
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
    targetRank,
    selectTargetRank: setTargetRank,
    target,
    /** The last Terapkan while Urungkan can still take it back. */
    applied: undoable,
    /** Terapkan: the selected Vendor's table moves to its Harga Target. Returns whether it did. */
    applyTarget() {
      const outcome = workspace && vendor && whatIf.applyTarget(workspace, vendor.id, targetRank);
      if (!outcome) return false;
      setApplied({ ...outcome.applied, serial: (applied?.serial ?? 0) + 1 });
      setEdits(outcome.workspace.edits);
      setActiveCell({ kind: "combined", column: "total" });
      return true;
    },
    /** Urungkan: the simulation as it was before the last Terapkan, on that Terapkan's Vendor. */
    undoTarget() {
      const before = workspace && undoable && whatIf.undoTarget(workspace, undoable);
      if (!before || !undoable) return false;
      if (undoable.vendorId !== vendor?.id) setTargetRank(1);
      setEdits(before.edits);
      setVendorId(undoable.vendorId);
      setApplied(undefined);
      setActiveCell(undefined);
      return true;
    },
  };
}

export type WhatIfWorkspaceModel = ReturnType<typeof useWhatIfWorkspace>;
