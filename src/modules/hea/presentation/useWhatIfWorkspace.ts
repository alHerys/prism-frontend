import { useMemo, useState } from "react";
import { useHEACommands, useHEAData } from "./binding";
import { useLeaveGuard } from "./useLeaveGuard";
import type { AppliedTarget } from "../application/what-if";
import { editKey, tkdnKey } from "../domain/what-if";
import type { CostSection, TkdnAdjust, WhatIfCell, WhatIfEdit } from "../domain/what-if";
import type { Procurement } from "../../procurement/domain/models";

export function useWhatIfWorkspace({
  procurementId,
  procurements,
  scenarioId,
  onScenario,
}: {
  procurementId: string;
  procurements: readonly Procurement[];
  /** The Skenario Tersimpan whose tab is open; none for the Simulasi tab. */
  scenarioId?: string;
  onScenario: (scenarioId?: string) => void;
}) {
  const { whatIf, saveScenario, removeScenario } = useHEACommands();
  const { snapshots, scenarios: saved } = useHEAData();
  const opened = useMemo(
    () => whatIf.open(snapshots, procurementId),
    [whatIf, snapshots, procurementId],
  );
  const entries = useMemo(
    () => whatIf.entries(procurements, snapshots),
    [whatIf, procurements, snapshots],
  );
  const scenarios = useMemo(
    () => whatIf.savedScenarios(saved, snapshots, procurementId),
    [whatIf, saved, snapshots, procurementId],
  );
  // A Skenario Tersimpan tab makes the whole page read-only and shows the figures as saved.
  const scenario = scenarios.find((item) => item.scenario.id === scenarioId);
  const titikAwal = opened.status === "ready" ? opened.workspace : undefined;
  // Every edit of every Vendor, against the Titik Awal; the simulation is derived from them.
  const [edits, setEdits] = useState<readonly WhatIfEdit[]>([]);
  // The edits last saved or continued from: anything else is a change not saved yet.
  const [savedEdits, setSavedEdits] = useState<readonly WhatIfEdit[]>([]);
  const workspace = useMemo(
    () => titikAwal && (edits.length ? whatIf.simulate(titikAwal, edits) : titikAwal),
    [whatIf, titikAwal, edits],
  );
  const view = scenario?.scenario.simulation ?? workspace;
  // A Skenario Tersimpan opens on the first Vendor it changed.
  const [vendorId, setVendorId] = useState(() => scenario?.scenario.simulation.edits[0]?.vendorId);
  const [activeCell, setActiveCell] = useState<WhatIfCell>();
  // The TKDN card whose entry is open in place of a cell's.
  const [activeTkdn, setActiveTkdn] = useState<CostSection>();
  const select = (cell?: WhatIfCell, tkdn?: CostSection) => {
    setActiveCell(cell);
    setActiveTkdn(tkdn);
  };
  // The Vendor ranked first at the Titik Awal until the Evaluator picks another.
  const vendor = view?.vendors.find((item) => item.id === vendorId) ?? view?.vendors[0];
  // "Yang menyesuaikan" picked per Vendor and section for the rest of the simulation, by
  // "<vendorId> <section>"; a typed TKDN carries its own.
  const [adjustsPicked, setAdjustsPicked] = useState<Readonly<Record<string, TkdnAdjust>>>({});
  const adjustOf = (vendorId: string, section: CostSection): TkdnAdjust => {
    const typed = edits.find(
      (edit) => edit.vendorId === vendorId && editKey(edit) === tkdnKey(section),
    );
    return typed && "tkdn" in typed
      ? typed.tkdn.adjust
      : (adjustsPicked[`${vendorId} ${section}`] ?? "total");
  };
  const pickAdjust = (vendorId: string, section: CostSection, adjust: TkdnAdjust) =>
    setAdjustsPicked((picked) => ({ ...picked, [`${vendorId} ${section}`]: adjust }));
  // Back at the Titik Awal nothing is lost by leaving, even after continuing a Skenario Tersimpan.
  const dirty = edits.length > 0 && !whatIf.sameEdits(edits, savedEdits);
  const blocker = useLeaveGuard(dirty);
  // A refused amount or percent in the edit panel: nothing can be saved until it is fixed or left.
  const [invalid, setInvalid] = useState(false);
  // Harga Target aims at peringkat 1 until the Evaluator picks another rank for this Vendor.
  const [rankPicked, setTargetRank] = useState(1);
  const targetRank = Math.min(rankPicked, view?.vendors.length ?? 1);
  const target = useMemo(() => {
    if (!view || !vendor) return undefined;
    if (scenario) return scenario.scenario.targets[vendor.id]?.[targetRank - 1];
    return whatIf.target(view, vendor.id, targetRank);
  }, [whatIf, view, vendor, scenario, targetRank]);
  // The last Terapkan, which Urungkan takes back while the simulation has not changed since. Any
  // other change ends it for good, even if a later change brings the same figures back. The
  // serial tells one Terapkan from the next, so the snackbar starts again.
  const [applied, setApplied] = useState<AppliedTarget & { serial: number }>();
  const undoable =
    workspace && applied && whatIf.canUndoTarget(workspace, applied) ? applied : undefined;
  if (applied && !undoable) setApplied(undefined);

  const selectVendor = (id: string | undefined) => {
    if (id && id !== vendor?.id) setTargetRank(1);
    if (id) setVendorId(id);
    select();
  };
  /** Opens the Simulasi tab, or a Skenario Tersimpan on the first Vendor it changed. */
  const showTab = (id?: string) => {
    const next = scenarios.find((item) => item.scenario.id === id);
    selectVendor(next?.scenario.simulation.edits[0]?.vendorId);
    onScenario(next?.scenario.id);
  };

  return {
    procurement: procurements.find((item) => item.id === procurementId),
    status: opened.status,
    /** What the page shows: the simulation, or the Skenario Tersimpan whose tab is open. */
    workspace: view,
    entries,
    scenarios,
    /** The Skenario Tersimpan whose tab is open: nothing can change. */
    scenario,
    vendor,
    activeCell: scenario ? undefined : activeCell,
    /** The TKDN section whose entry is open; none on a Skenario Tersimpan. */
    activeTkdn: scenario ? undefined : activeTkdn,
    blocker,
    /** The simulation has changes that are not in a Skenario Tersimpan it was saved as. */
    dirty,
    /** Simpan skenario: only for a changed simulation without a refused amount or percent. */
    canSave: !scenario && !!workspace?.edits.length && !invalid,
    setInvalid,
    selectVendor: (id: string) => selectVendor(id),
    showTab,
    selectCell: (cell: WhatIfCell) => select(cell),
    /**
     * Opens the TKDN entry of a section of the selected Vendor in place of a cell's, or closes it
     * when it is the one open.
     */
    selectTkdn(section: CostSection) {
      if (!scenario) select(undefined, activeTkdn === section ? undefined : section);
    },
    closeTkdn: () => setActiveTkdn(undefined),
    /** The figures of the open TKDN entry's section that its typed TKDN moved, by cellKey. */
    tkdnMoved:
      !scenario && workspace && vendor && activeTkdn
        ? whatIf.tkdnMoved(workspace, vendor.id, activeTkdn)
        : [],
    /** Applies a typed amount to the selected cell; returns why it was refused. */
    editCell(text: string): string | undefined {
      if (scenario || !workspace || !vendor || !activeCell || !text.trim()) return;
      const outcome = whatIf.edit(workspace, { vendorId: vendor.id, cell: activeCell, text });
      if ("error" in outcome) return outcome.error;
      setEdits(outcome.workspace.edits);
    },
    /** Applies a percent change of the selected cell's Titik Awal value; returns why it was refused. */
    editPercent(percent: string): string | undefined {
      if (scenario || !workspace || !vendor || !activeCell) return;
      const outcome = whatIf.edit(workspace, { vendorId: vendor.id, cell: activeCell, percent });
      if ("error" in outcome) return outcome.error;
      setEdits(outcome.workspace.edits);
    },
    /** "Yang menyesuaikan" of the open TKDN entry. */
    tkdnAdjust: vendor && activeTkdn ? adjustOf(vendor.id, activeTkdn) : "total",
    /**
     * The options of the open TKDN entry for TKDN `text`, or the one typed before, each with why it
     * cannot reach it.
     */
    tkdnOptions(text?: string) {
      if (scenario || !workspace || !vendor || !activeTkdn) return [];
      return whatIf.tkdnOptions(workspace, vendor.id, activeTkdn, text);
    },
    /** Applies a typed TKDN to the open section; returns why it was refused. */
    editTkdn(text: string): string | undefined {
      if (scenario || !workspace || !vendor || !activeTkdn || !text.trim()) return;
      const outcome = whatIf.editTkdn(workspace, {
        vendorId: vendor.id,
        section: activeTkdn,
        text,
        adjust: adjustOf(vendor.id, activeTkdn),
      });
      if ("error" in outcome) return outcome.error;
      setEdits(outcome.workspace.edits);
    },
    /**
     * Picks what adjusts for the open section and applies it to TKDN `text`, or to the one typed
     * before. An option that cannot reach that TKDN changes nothing. Returns why it was refused.
     */
    chooseTkdnAdjust(adjust: TkdnAdjust, text?: string): string | undefined {
      if (scenario || !workspace || !vendor || !activeTkdn) return;
      const change = {
        vendorId: vendor.id,
        section: activeTkdn,
        text: text?.trim() ? text : undefined,
      };
      const option = whatIf
        .tkdnOptions(workspace, change.vendorId, change.section, change.text)
        .find((item) => item.adjust === adjust);
      if (option?.reason) return option.reason;
      pickAdjust(vendor.id, activeTkdn, adjust);
      // Text that is not a TKDN keeps its message; the option still counts for the next one.
      const outcome = whatIf.editTkdn(workspace, { ...change, adjust });
      if ("error" in outcome) return outcome.error;
      setEdits(outcome.workspace.edits);
    },
    resetCell() {
      if (!scenario && workspace && vendor && activeCell)
        setEdits(whatIf.resetCell(workspace, vendor.id, activeCell).edits);
    },
    /** Back to the TKDN before it was typed; what adjusts stays picked. */
    resetTkdn() {
      if (scenario || !workspace || !vendor || !activeTkdn) return;
      pickAdjust(vendor.id, activeTkdn, adjustOf(vendor.id, activeTkdn));
      setEdits(whatIf.resetTkdn(workspace, vendor.id, activeTkdn).edits);
    },
    resetVendor() {
      if (!scenario && workspace && vendor)
        setEdits(whatIf.resetVendor(workspace, vendor.id).edits);
      select();
    },
    resetAll() {
      setEdits([]);
      select();
    },
    /** Saves the simulation as a new Skenario Tersimpan; the Evaluator stays on the simulation. */
    async save(input: { name: string; note: string }) {
      if (!workspace) return;
      await saveScenario(workspace, input);
      setSavedEdits(workspace.edits);
    },
    /** Lanjutkan dari sini: the open Skenario Tersimpan becomes the simulation, on its Simulasi tab. */
    continueScenario() {
      const next = titikAwal && scenario && whatIf.continueFrom(titikAwal, scenario.scenario);
      if (!next) return;
      setEdits(next.edits);
      setSavedEdits(next.edits);
      setApplied(undefined);
      showTab(undefined);
    },
    /** Deletes a Skenario Tersimpan; deleting the open one goes back to the simulation. */
    async remove(id: string) {
      if (id === scenario?.scenario.id) showTab(undefined);
      await removeScenario(id);
    },
    targetRank,
    selectTargetRank: setTargetRank,
    target,
    /** The last Terapkan while Urungkan can still take it back. */
    applied: undoable,
    /** Terapkan: the selected Vendor's table moves to its Harga Target. Returns whether it did. */
    applyTarget() {
      const outcome =
        !scenario && workspace && vendor && whatIf.applyTarget(workspace, vendor.id, targetRank);
      if (!outcome) return false;
      setApplied({ ...outcome.applied, serial: (applied?.serial ?? 0) + 1 });
      setEdits(outcome.workspace.edits);
      select({ kind: "combined", column: "total" });
      return true;
    },
    /** Urungkan: the simulation as it was before the last Terapkan, on that Terapkan's Vendor. */
    undoTarget() {
      const before = !scenario && workspace && undoable && whatIf.undoTarget(workspace, undoable);
      if (!before || !undoable) return false;
      if (undoable.vendorId !== vendor?.id) setTargetRank(1);
      setEdits(before.edits);
      setVendorId(undoable.vendorId);
      setApplied(undefined);
      select();
      return true;
    },
  };
}

export type WhatIfWorkspaceModel = ReturnType<typeof useWhatIfWorkspace>;
