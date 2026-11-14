import type { HEACalculator } from "./calculation";
import type { A5Values } from "../../documents/domain/models";
import type { ResultRow, Snapshot } from "../../evaluations/domain/models";
import type { Procurement } from "../../procurement/domain/models";
import {
  cellKey,
  cellValue,
  compareDecimals,
  editedForm,
  lockedCells,
  percentAmount,
  readRupiah,
  simulatedTkdn,
  subtractDecimals,
  whatIfForm,
} from "../domain/what-if";
import type { WhatIfCell, WhatIfEdit, WhatIfForm } from "../domain/what-if";

/** One Vendor's outcome, at the Titik Awal or in the simulation. */
export interface WhatIfResult {
  vendorId: string;
  vendorName: string;
  /** TKDN barang and jasa as ratios. */
  tkdn: { goods: string; services: string };
  /** Whether TKDN reaches the threshold, so Preferensi applies. */
  preference: { goods: boolean; services: boolean };
  /** Full precision. */
  hea: string;
  rank: number;
  /** Seri: another Vendor has the identical HEA. */
  tied: boolean;
}

export interface SimulatedResult extends WhatIfResult {
  /** HEA Simulasi − HEA Titik Awal, full precision. */
  heaChange: string;
  /** HEA − the lowest HEA of the simulation, full precision. */
  gapToFirst: string;
}

export interface WhatIfVendor {
  id: string;
  name: string;
  /** The Form A5 table with every edit applied. */
  form: WhatIfForm;
  /** The Form A5 table at the Titik Awal. */
  titikAwalForm: WhatIfForm;
  /** The cells the Evaluator typed, by cellKey. */
  typed: readonly string[];
  /** Figures whose parts are all zero, by cellKey: only their parts can change. */
  locked: readonly string[];
}

export interface WhatIfWorkspace {
  procurementId: string;
  /** The latest Hasil Evaluasi HEA, which the simulation starts from. */
  titikAwal: { id: string; createdAt: string; results: WhatIfResult[] };
  /** Preferensi barang and jasa of the Titik Awal, as ratios. */
  preferences: { goods: string; services: string };
  thresholds: { goods: string; services: string };
  /** In Titik Awal rank order. */
  vendors: WhatIfVendor[];
  /** Simulation results in rank order. */
  results: SimulatedResult[];
  /** One new value per typed cell, oldest first. */
  edits: readonly WhatIfEdit[];
}

/**
 * A new value for one cell of one Vendor's Form A5 table: a typed rupiah amount, or a percent
 * change of the cell's Titik Awal value, typed or set with the slider.
 */
export type WhatIfChange = { vendorId: string; cell: WhatIfCell } & (
  { text: string } | { percent: string }
);

export type EditOutcome = { workspace: WhatIfWorkspace } | { error: string };

export type OpenedWhatIf =
  | { status: "ready"; workspace: WhatIfWorkspace }
  /** No Hasil Evaluasi HEA yet, or the latest one cannot be read. */
  | { status: "none" }
  /** The latest Hasil Evaluasi HEA is a Peringkat Parsial. */
  | { status: "partial" };

/** One row of the What-if list. */
export interface WhatIfEntry {
  procurement: Procurement;
  status: OpenedWhatIf["status"];
  /** Only for a Pengadaan whose What-if can be opened. */
  titikAwal?: { id: string; createdAt: string };
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" ? (value as Record<string, unknown>) : {};
const text = (value: unknown) => (typeof value === "string" ? value : undefined);

/** The reviewed Form A5 values each Vendor of the Hasil Evaluasi was evaluated with. */
function evaluatedValues(snapshot: Snapshot) {
  const documents = record(snapshot.inputs).documents;
  const forms = (Array.isArray(documents) ? documents : [])
    .map(record)
    .filter((document) => document.kind === "FORM_A5" && document.reviewed);
  const values = new Map<string, A5Values>();
  for (const row of snapshot.rows) {
    const form = forms.find((document) => document.vendorId === row.vendorId);
    if (!row.vendorId || !form) return undefined;
    values.set(row.vendorId, form.reviewed as A5Values);
  }
  return values;
}

function latestHEA(snapshots: readonly Snapshot[], procurementId: string) {
  return snapshots
    .filter((snapshot) => snapshot.procurementId === procurementId && snapshot.module === "HEA")
    .reduce<Snapshot | undefined>(
      (latest, snapshot) =>
        !latest || Date.parse(snapshot.createdAt) > Date.parse(latest.createdAt)
          ? snapshot
          : latest,
      undefined,
    );
}

export function createWhatIf(calculator: HEACalculator) {
  const { thresholds } = calculator;
  function result(
    row: ResultRow,
    rows: readonly ResultRow[],
    tkdn: WhatIfResult["tkdn"],
  ): WhatIfResult {
    return {
      vendorId: row.vendorId!,
      vendorName: row.vendorName ?? "",
      tkdn,
      preference: {
        goods: compareDecimals(tkdn.goods, thresholds.goods) >= 0,
        services: compareDecimals(tkdn.services, thresholds.services) >= 0,
      },
      hea: row.hea ?? "0",
      rank: row.rank ?? 0,
      tied: rows.filter((other) => other.rank === row.rank).length > 1,
    };
  }

  /** The workspace with these edits applied to the Titik Awal: tables, TKDN, HEA and ranks. */
  function simulate(workspace: WhatIfWorkspace, edits: readonly WhatIfEdit[]): WhatIfWorkspace {
    const vendors = workspace.vendors.map((vendor) => {
      const own = edits.filter((edit) => edit.vendorId === vendor.id);
      return {
        ...vendor,
        form: editedForm(vendor.titikAwalForm, own),
        typed: own.map((edit) => cellKey(edit.cell)),
        locked: lockedCells(vendor.titikAwalForm, own),
      };
    });
    const tkdn = new Map(
      vendors.map((vendor) => {
        const was = workspace.titikAwal.results.find((row) => row.vendorId === vendor.id)!.tkdn;
        const { titikAwalForm: before, form: now } = vendor;
        return [
          vendor.id,
          {
            goods: simulatedTkdn(was.goods, before.goodsTotal, now.goodsTotal),
            services: simulatedTkdn(was.services, before.servicesTotal, now.servicesTotal),
          },
        ];
      }),
    );
    const rows = calculator.simulate(
      vendors.map((vendor) => ({
        vendorId: vendor.id,
        vendorName: vendor.name,
        source: "",
        values: {
          hpb: vendor.form.goodsTotal.total,
          hpj: vendor.form.servicesTotal.total,
          knb: vendor.form.knb,
          tkdn_barang: tkdn.get(vendor.id)!.goods,
          tkdn_jasa: tkdn.get(vendor.id)!.services,
        },
      })),
      {
        preferensi_barang: workspace.preferences.goods,
        preferensi_jasa: workspace.preferences.services,
      },
    );
    return {
      ...workspace,
      vendors,
      edits: [...edits],
      results: rows.map((row) => {
        const before = workspace.titikAwal.results.find((other) => other.vendorId === row.vendorId);
        return {
          ...result(row, rows, tkdn.get(row.vendorId!)!),
          heaChange: subtractDecimals(row.hea ?? "0", before?.hea ?? "0"),
          gapToFirst: subtractDecimals(row.hea ?? "0", rows[0]?.hea ?? "0"),
        };
      }),
    };
  }

  /**
   * Stores a new rupiah amount for one cell, typed or as a percent of its Titik Awal value. A
   * refused amount changes nothing. A locked figure, or a cell the table does not have, cannot be
   * typed in.
   */
  function edit(workspace: WhatIfWorkspace, change: WhatIfChange): EditOutcome {
    const vendor = workspace.vendors.find((item) => item.id === change.vendorId);
    const key = cellKey(change.cell);
    const titikAwal = vendor && cellValue(vendor.titikAwalForm, change.cell);
    if (!vendor || titikAwal === undefined || vendor.locked.includes(key))
      throw new Error("Sel ini tidak dapat diubah.");
    const amount =
      "percent" in change ? percentAmount(titikAwal, change.percent) : readRupiah(change.text);
    if ("error" in amount) return amount;
    const others = workspace.edits.filter(
      (other) => other.vendorId !== change.vendorId || cellKey(other.cell) !== key,
    );
    return {
      workspace: simulate(workspace, [
        ...others,
        { vendorId: change.vendorId, cell: change.cell, value: amount.value },
      ]),
    };
  }

  /** Back to the Titik Awal: one cell, one Vendor, or the whole simulation. */
  const resetCell = (workspace: WhatIfWorkspace, vendorId: string, cell: WhatIfCell) =>
    simulate(
      workspace,
      workspace.edits.filter(
        (other) => other.vendorId !== vendorId || cellKey(other.cell) !== cellKey(cell),
      ),
    );
  const resetVendor = (workspace: WhatIfWorkspace, vendorId: string) =>
    simulate(
      workspace,
      workspace.edits.filter((other) => other.vendorId !== vendorId),
    );
  const resetAll = (workspace: WhatIfWorkspace) => simulate(workspace, []);

  function open(snapshots: readonly Snapshot[], procurementId: string): OpenedWhatIf {
    const titikAwal = latestHEA(snapshots, procurementId);
    if (!titikAwal) return { status: "none" };
    if (titikAwal.status === "PARTIAL") return { status: "partial" };
    const values = evaluatedValues(titikAwal);
    const preferences = record(record(titikAwal.inputs).procurement).preferences;
    const goods = text(record(preferences).preferensi_barang);
    const services = text(record(preferences).preferensi_jasa);
    if (!values || !goods || !services) return { status: "none" };

    const workspace: WhatIfWorkspace = {
      procurementId,
      titikAwal: {
        id: titikAwal.id,
        createdAt: titikAwal.createdAt,
        results: titikAwal.rows.map((row) => {
          const printed = values.get(row.vendorId!)!;
          return result(row, titikAwal.rows, {
            goods: printed.tkdn_barang,
            services: printed.tkdn_jasa,
          });
        }),
      },
      preferences: { goods, services },
      thresholds: { ...thresholds },
      vendors: titikAwal.rows.map((row) => {
        const form = whatIfForm(values.get(row.vendorId!)!);
        return {
          id: row.vendorId!,
          name: row.vendorName ?? "",
          form,
          titikAwalForm: form,
          typed: [],
          locked: [],
        };
      }),
      results: [],
      edits: [],
    };
    return { status: "ready", workspace: simulate(workspace, []) };
  }

  function entries(
    procurements: readonly Procurement[],
    snapshots: readonly Snapshot[],
  ): WhatIfEntry[] {
    return procurements.map((procurement) => {
      const latest = latestHEA(snapshots, procurement.id);
      if (!latest) return { procurement, status: "none" };
      if (latest.status === "PARTIAL") return { procurement, status: "partial" };
      return {
        procurement,
        status: "ready",
        titikAwal: { id: latest.id, createdAt: latest.createdAt },
      };
    });
  }

  return { open, entries, simulate, edit, resetCell, resetVendor, resetAll };
}

export type WhatIf = ReturnType<typeof createWhatIf>;
