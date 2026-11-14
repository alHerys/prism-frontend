import type { HEACalculator } from "./calculation";
import type { A5Values } from "../../documents/domain/models";
import type { ResultRow, Snapshot } from "../../evaluations/domain/models";
import type { Procurement } from "../../procurement/domain/models";
import { compareDecimals, subtractDecimals, whatIfForm } from "../domain/what-if";
import type { WhatIfForm } from "../domain/what-if";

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
  form: WhatIfForm;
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
}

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
  function result(row: ResultRow, rows: readonly ResultRow[], values: A5Values): WhatIfResult {
    return {
      vendorId: row.vendorId!,
      vendorName: row.vendorName ?? "",
      tkdn: { goods: values.tkdn_barang, services: values.tkdn_jasa },
      preference: {
        goods: compareDecimals(values.tkdn_barang, thresholds.goods) >= 0,
        services: compareDecimals(values.tkdn_jasa, thresholds.services) >= 0,
      },
      hea: row.hea ?? "0",
      rank: row.rank ?? 0,
      tied: rows.filter((other) => other.rank === row.rank).length > 1,
    };
  }

  function open(snapshots: readonly Snapshot[], procurementId: string): OpenedWhatIf {
    const titikAwal = latestHEA(snapshots, procurementId);
    if (!titikAwal) return { status: "none" };
    if (titikAwal.status === "PARTIAL") return { status: "partial" };
    const values = evaluatedValues(titikAwal);
    const preferences = record(record(titikAwal.inputs).procurement).preferences;
    const goods = text(record(preferences).preferensi_barang);
    const services = text(record(preferences).preferensi_jasa);
    if (!values || !goods || !services) return { status: "none" };

    const vendors = titikAwal.rows.map((row) => ({
      id: row.vendorId!,
      name: row.vendorName ?? "",
      form: whatIfForm(values.get(row.vendorId!)!),
    }));
    const simulated = calculator.evaluate(
      vendors.map((vendor) => {
        const printed = values.get(vendor.id)!;
        return {
          vendorId: vendor.id,
          vendorName: vendor.name,
          source: "",
          values: {
            hpb: vendor.form.goodsTotal.total,
            hpj: vendor.form.servicesTotal.total,
            knb: vendor.form.knb,
            tkdn_barang: printed.tkdn_barang,
            tkdn_jasa: printed.tkdn_jasa,
          },
        };
      }),
      { preferensi_barang: goods, preferensi_jasa: services },
    );
    return {
      status: "ready",
      workspace: {
        procurementId,
        titikAwal: {
          id: titikAwal.id,
          createdAt: titikAwal.createdAt,
          results: titikAwal.rows.map((row) =>
            result(row, titikAwal.rows, values.get(row.vendorId!)!),
          ),
        },
        preferences: { goods, services },
        thresholds: { ...thresholds },
        vendors,
        results: simulated.map((row) => {
          const before = titikAwal.rows.find((other) => other.vendorId === row.vendorId);
          return {
            ...result(row, simulated, values.get(row.vendorId!)!),
            heaChange: subtractDecimals(row.hea ?? "0", before?.hea ?? "0"),
            gapToFirst: subtractDecimals(row.hea ?? "0", simulated[0]?.hea ?? "0"),
          };
        }),
      },
    };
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

  return { open, entries };
}

export type WhatIf = ReturnType<typeof createWhatIf>;
