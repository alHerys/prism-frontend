import type { Actor } from "../../../shared/kernel/actor";
import type { HEACalculator } from "./calculation";
import type { A5Values } from "../../documents/domain/models";
import type { ResultRow, Snapshot } from "../../evaluations/domain/models";
import type { Procurement } from "../../procurement/domain/models";
import {
  addDecimals,
  cellKey,
  cellValue,
  compareDecimals,
  divideDecimals,
  editKey,
  editedForm,
  lockedCells,
  percentAmount,
  readRupiah,
  readTkdn,
  refusedTkdn,
  scaleToRupiah,
  simulatedTkdn,
  subtractDecimals,
  tkdnKey,
  unreachedTkdn,
  whatIfForm,
} from "../domain/what-if";
import type {
  AmountColumn,
  CostAmounts,
  CostSection,
  TkdnAdjust,
  TkdnEdit,
  WhatIfCell,
  WhatIfEdit,
  WhatIfForm,
} from "../domain/what-if";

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
  /** What the Evaluator typed, by editKey: cells and TKDN. */
  typed: readonly string[];
  /** Figures whose parts are all zero, by cellKey: only their parts can change. */
  locked: readonly string[];
  /**
   * Typed TKDN the edits before them can no longer reach, by tkdnKey: kept in `typed` so they can
   * be reset, but they change nothing.
   */
  unreached: readonly string[];
}

export interface WhatIfWorkspace {
  procurementId: string;
  /** The latest Hasil Evaluasi HEA, which the simulation starts from, and who calculated it. */
  titikAwal: { id: string; createdAt: string; actor: Actor | null; results: WhatIfResult[] };
  /** Preferensi barang and jasa of the Titik Awal, as ratios. */
  preferences: { goods: string; services: string };
  thresholds: { goods: string; services: string };
  /** In Titik Awal rank order. */
  vendors: WhatIfVendor[];
  /** Simulation results in rank order. */
  results: SimulatedResult[];
  /** One new value per typed cell or TKDN, oldest first. */
  edits: readonly WhatIfEdit[];
}

/**
 * A new value for one cell of one Vendor's Form A5 table: a typed rupiah amount, or a percent
 * change of the cell's Titik Awal value, typed or set with the slider.
 */
export type WhatIfChange = { vendorId: string; cell: WhatIfCell } & (
  { text: string } | { percent: string }
);

/** A typed TKDN barang or jasa of one Vendor, and what adjusts to reach it. */
export interface TkdnChange {
  vendorId: string;
  section: CostSection;
  /** "95", "95,5" or "95,00%"; without it, the TKDN of the section typed before. */
  text?: string;
  adjust: TkdnAdjust;
}

/** "Yang menyesuaikan" in the order the TKDN entry shows it; Biaya Total tetap first. */
export const tkdnAdjusts: readonly TkdnAdjust[] = ["total", "foreign", "domestic"];

/** One "Yang menyesuaikan" option for a TKDN, and why it cannot reach it. */
export interface TkdnOption {
  adjust: TkdnAdjust;
  reason?: string;
}

/** The key tkdnMoved gives Jumlah Nilai Penawaran, a figure without a cell of its own. */
export const offerTotalKey = "offerTotal";

/** Every figure of a table that can move, in table order: its key and its value. */
function figures(form: WhatIfForm): [string, string][] {
  const columns: AmountColumn[] = ["domestic", "foreign", "total"];
  const row = (cell: (column: AmountColumn) => WhatIfCell, values: CostAmounts) =>
    columns.map((column): [string, string] => [cellKey(cell(column)), values[column]]);
  return [
    ...(["goods", "services"] as const).flatMap((section) => [
      ...form[section].flatMap((line, index) =>
        row((column) => ({ kind: "line", section, index, column }), line),
      ),
      ...row(
        (column) => ({ kind: "subtotal", section, column }),
        form[section === "goods" ? "goodsTotal" : "servicesTotal"],
      ),
    ]),
    ...row((column) => ({ kind: "combined", column }), form.combined),
    [cellKey({ kind: "knb" }), form.knb],
    [offerTotalKey, form.offerTotal],
  ];
}

export type EditOutcome = { workspace: WhatIfWorkspace } | { error: string };

/**
 * Harga Target of one Vendor to one rank (DEC-022): the same change on every Biaya Dalam Negeri and
 * Biaya Luar Negeri, TKDN and KNB fixed, that puts the Vendor at that rank.
 */
export type HargaTarget =
  /** The Vendor already holds that rank alone. */
  | { status: "held" }
  /**
   * knb: KNB alone reaches the reference HEA. tied: the Vendors around that rank are Seri, so
   * nothing fits between them. zero: every cost is zero, so no percentage can move them.
   * rounding: no whole-rupiah jumlah within Rp200 of the target puts the Vendor there alone.
   */
  | { status: "unreachable"; reason: "knb" | "tied" | "zero" | "rounding" }
  | Reachable;

interface Reachable {
  status: "reachable";
  /** Down to move up the ranking, up to move down. */
  costs: "down" | "up";
  /** 1 − keep: the change of every cost as a ratio, positive when they go down. */
  change: string;
  /** Biaya Total jumlah barang dan jasa that Terapkan types, whole rupiah. */
  total: string;
  /** Jumlah Nilai Penawaran now and at the Harga Target. */
  offerTotal: { now: string; target: string };
  /** Jumlah Nilai Penawaran at the Harga Target ÷ now − 1. */
  offerChange: string;
}

export type OpenedWhatIf =
  | { status: "ready"; workspace: WhatIfWorkspace }
  /** No Hasil Evaluasi HEA yet, or the latest one cannot be read. */
  | { status: "none" }
  /** The latest Hasil Evaluasi HEA is a Peringkat Parsial. */
  | { status: "partial" };

/** A Terapkan that Urungkan can take back while the simulation has not changed since. */
export interface AppliedTarget {
  vendorId: string;
  rank: number;
  /** The edits before and right after Terapkan. */
  before: readonly WhatIfEdit[];
  after: readonly WhatIfEdit[];
}

/**
 * Skenario Tersimpan (DEC-022): a fixed record of one simulation. Its content never changes once
 * saved, even after a newer Hasil Evaluasi HEA.
 */
export interface SavedScenario {
  id: string;
  procurementId: string;
  name: string;
  /** Empty when no Catatan was given. */
  note: string;
  savedAt: string;
  /** Who saved it; `null` only where no Akun was signed in, such as a test runtime. */
  actor: Actor | null;
  /**
   * The simulation as saved: the identity and results of its Titik Awal, Preferensi and ambang,
   * the Form A5 tables, each cell edit and the simulated results.
   */
  simulation: WhatIfWorkspace;
  /** Harga Target of each Vendor to each rank when saved: targets[vendorId][rank − 1]. */
  targets: Readonly<Record<string, readonly HargaTarget[]>>;
}

/**
 * What a Skenario Tersimpan holds before the store gives it an id, the time it was saved and the
 * Akun that saved it.
 */
export type SavedScenarioDraft = Omit<SavedScenario, "id" | "savedAt" | "actor">;

/** A Skenario Tersimpan as the What-if page and list show it. */
export interface ScenarioListing {
  scenario: SavedScenario;
  /** Made from an older Hasil Evaluasi than the latest one: read-only, cannot be continued. */
  old: boolean;
  /** The Vendors at Peringkat 1 of the saved simulation: more than one when Seri. */
  leaders: string[];
}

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

/**
 * The Titik Awal What-if starts from: the latest Hasil Evaluasi HEA of the Pengadaan, when it is
 * complete and holds the reviewed Form A5 values and preferences it was evaluated with. The list,
 * the Leaderboard and the simulation all ask this, so they agree on what can be opened.
 */
function startingPoint(snapshots: readonly Snapshot[], procurementId: string) {
  const titikAwal = latestHEA(snapshots, procurementId);
  if (!titikAwal) return { status: "none" } as const;
  if (titikAwal.status === "PARTIAL") return { status: "partial" } as const;
  const values = evaluatedValues(titikAwal);
  const preferences = record(record(titikAwal.inputs).procurement).preferences;
  const goods = text(record(preferences).preferensi_barang);
  const services = text(record(preferences).preferensi_jasa);
  if (!values || !goods || !services) return { status: "none" } as const;
  return { status: "ready", titikAwal, values, goods, services } as const;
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

  const preferencesOf = (workspace: WhatIfWorkspace) => ({
    preferensi_barang: workspace.preferences.goods,
    preferensi_jasa: workspace.preferences.services,
  });
  const inputOf = (vendor: WhatIfVendor, tkdn: WhatIfResult["tkdn"]) => ({
    vendorId: vendor.id,
    vendorName: vendor.name,
    source: "",
    values: {
      hpb: vendor.form.goodsTotal.total,
      hpj: vendor.form.servicesTotal.total,
      knb: vendor.form.knb,
      tkdn_barang: tkdn.goods,
      tkdn_jasa: tkdn.services,
    },
  });

  /** TKDN barang and jasa of the Vendor at the Titik Awal, as printed on its Form A5. */
  const printedTkdn = (workspace: WhatIfWorkspace, vendorId: string) =>
    workspace.titikAwal.results.find((row) => row.vendorId === vendorId)!.tkdn;

  /** The Vendor's Titik Awal table with these edits of its own. */
  const formOf = (workspace: WhatIfWorkspace, vendor: WhatIfVendor, own: readonly WhatIfEdit[]) =>
    editedForm(vendor.titikAwalForm, own, printedTkdn(workspace, vendor.id));

  /** TKDN simulasi of a Vendor with its table as it is in `vendor.form` (DEC-022). */
  function tkdnOf(workspace: WhatIfWorkspace, vendor: WhatIfVendor): WhatIfResult["tkdn"] {
    const was = printedTkdn(workspace, vendor.id);
    const { titikAwalForm: before, form: now } = vendor;
    return {
      goods: simulatedTkdn(was.goods, before.goodsTotal, now.goodsTotal),
      services: simulatedTkdn(was.services, before.servicesTotal, now.servicesTotal),
    };
  }

  /** The workspace with these edits applied to the Titik Awal: tables, TKDN, HEA and ranks. */
  function simulate(workspace: WhatIfWorkspace, edits: readonly WhatIfEdit[]): WhatIfWorkspace {
    const vendors = workspace.vendors.map((vendor) => {
      const own = edits.filter((edit) => edit.vendorId === vendor.id);
      return {
        ...vendor,
        form: formOf(workspace, vendor, own),
        typed: own.map(editKey),
        locked: lockedCells(vendor.titikAwalForm, own, printedTkdn(workspace, vendor.id)),
        unreached: unreachedTkdn(vendor.titikAwalForm, own, printedTkdn(workspace, vendor.id)),
      };
    });
    const tkdn = new Map(vendors.map((vendor) => [vendor.id, tkdnOf(workspace, vendor)]));
    const rows = calculator.simulate(
      vendors.map((vendor) => inputOf(vendor, tkdn.get(vendor.id)!)),
      preferencesOf(workspace),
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
      (other) => other.vendorId !== change.vendorId || editKey(other) !== key,
    );
    return {
      workspace: simulate(workspace, [
        ...others,
        { vendorId: change.vendorId, cell: change.cell, value: amount.value },
      ]),
    };
  }

  /**
   * The edits without the Vendor's typed TKDN of a section, and why a TKDN for it with this
   * "Yang menyesuaikan" is refused, against the table those edits leave.
   */
  function tkdnFit(
    workspace: WhatIfWorkspace,
    vendorId: string,
    section: CostSection,
    text: string | undefined,
  ) {
    const vendor = workspace.vendors.find((item) => item.id === vendorId);
    if (!vendor) throw new Error("Vendor tidak ditemukan.");
    const others = without(workspace, vendorId, tkdnKey(section));
    const own = others.filter((other) => other.vendorId === vendorId);
    const refused = (edit: TkdnEdit) =>
      refusedTkdn(vendor.titikAwalForm, own, printedTkdn(workspace, vendorId), edit);
    const before = workspace.edits.find(
      (edit): edit is TkdnEdit => edit.vendorId === vendorId && editKey(edit) === tkdnKey(section),
    );
    const typed = text === undefined ? before && { value: before.tkdn.value } : readTkdn(text);
    return { others, refused, typed };
  }

  /**
   * Stores a typed TKDN for one section of one Vendor (DEC-022, Pembaruan 6 Desember 2026). It
   * replaces an earlier TKDN of that section, whatever adjusted to it, and applies to the table the
   * other edits leave. Without text, the TKDN typed before takes the new "Yang menyesuaikan";
   * with none, nothing changes. A refused TKDN changes nothing.
   */
  function editTkdn(workspace: WhatIfWorkspace, change: TkdnChange): EditOutcome {
    const { others, refused, typed } = tkdnFit(
      workspace,
      change.vendorId,
      change.section,
      change.text,
    );
    if (!typed) return { workspace };
    if ("error" in typed) return typed;
    const edit: TkdnEdit = {
      vendorId: change.vendorId,
      tkdn: { section: change.section, value: typed.value, adjust: change.adjust },
    };
    const reason = refused(edit);
    if (reason) return { error: reason };
    return { workspace: simulate(workspace, [...others, edit]) };
  }

  /**
   * "Yang menyesuaikan" for a TKDN of one section: each option, with why it cannot reach that TKDN
   * from the table without the section's typed TKDN. The TKDN is `text`, or the one typed before
   * when there is no text; with neither, or text that is not a TKDN, every option is open.
   */
  function tkdnOptions(
    workspace: WhatIfWorkspace,
    vendorId: string,
    section: CostSection,
    text?: string,
  ): TkdnOption[] {
    const { refused, typed } = tkdnFit(workspace, vendorId, section, text);
    return tkdnAdjusts.map((adjust) => {
      const reason =
        typed && "value" in typed
          ? refused({ vendorId, tkdn: { section, value: typed.value, adjust } })
          : undefined;
      return reason ? { adjust, reason } : { adjust };
    });
  }

  /**
   * The figures of the Vendor's table that its typed TKDN of a section moved, in table order: those
   * that differ from the table without that TKDN, by cellKey, and offerTotalKey for Jumlah Nilai
   * Penawaran. Empty when no TKDN of that section was typed.
   */
  function tkdnMoved(workspace: WhatIfWorkspace, vendorId: string, section: CostSection) {
    const vendor = workspace.vendors.find((item) => item.id === vendorId);
    if (!vendor) throw new Error("Vendor tidak ditemukan.");
    const own = without(workspace, vendorId, tkdnKey(section)).filter(
      (edit) => edit.vendorId === vendorId,
    );
    const before = new Map(figures(formOf(workspace, vendor, own)));
    return figures(vendor.form)
      .filter(([key, value]) => {
        const was = before.get(key);
        return was === undefined || compareDecimals(was, value) !== 0;
      })
      .map(([key]) => key);
  }

  /**
   * Where the Harga Target to a rank aims. Moving up, the reference is the Vendor now holding that
   * rank among the others: the Vendor goes just under it. Moving down, it is the Vendor just above:
   * the Vendor goes just over it. room = HEA acuan − KNB.
   */
  function aim(
    workspace: WhatIfWorkspace,
    vendorId: string,
    rank: number,
  ): Exclude<HargaTarget, Reachable> | { status: "aimed"; up: boolean; room: string } {
    const row = workspace.results.find((item) => item.vendorId === vendorId);
    const vendor = workspace.vendors.find((item) => item.id === vendorId);
    const others = workspace.results.filter((item) => item.vendorId !== vendorId);
    if (!row || !vendor || rank < 1 || rank > others.length + 1)
      throw new Error("Peringkat tujuan tidak valid.");
    if (row.rank === rank && !row.tied) return { status: "held" };
    const up = rank <= row.rank;
    const above = others[rank - 2],
      below = others[rank - 1];
    if (above && below && compareDecimals(above.hea, below.hea) === 0)
      return { status: "unreachable", reason: "tied" };
    const room = subtractDecimals((up ? below : above).hea, vendor.form.knb);
    if (compareDecimals(room, "0") <= 0) return { status: "unreachable", reason: "knb" };
    return { status: "aimed", up, room };
  }

  /**
   * The Vendor's HPB ÷ (1 + KP barang) + HPJ ÷ (1 + KP jasa) at full precision: HEA without KNB.
   * The same change on every cost changes it by that share, since TKDN stays.
   */
  function withoutKnb(workspace: WhatIfWorkspace, vendor: WhatIfVendor) {
    const [own] = calculator.simulate(
      [inputOf(vendor, tkdnOf(workspace, vendor))],
      preferencesOf(workspace),
    );
    return own.calculation!.heCombined;
  }

  const jumlah: WhatIfCell = { kind: "combined", column: "total" };
  /** The edits without the Vendor's typed jumlah barang dan jasa, which Terapkan replaces. */
  const withoutJumlah = (edits: readonly WhatIfEdit[], vendorId: string) =>
    edits.filter((edit) => edit.vendorId !== vendorId || editKey(edit) !== cellKey(jumlah));

  /** Whether the Vendor with these edits of its own holds the rank alone; the others stay put. */
  function holds(
    workspace: WhatIfWorkspace,
    vendor: WhatIfVendor,
    own: readonly WhatIfEdit[],
    rank: number,
  ) {
    const moved = { ...vendor, form: formOf(workspace, vendor, own) };
    const [row] = calculator.simulate(
      [inputOf(moved, tkdnOf(workspace, moved))],
      preferencesOf(workspace),
    );
    const others = workspace.results.filter((item) => item.vendorId !== vendor.id);
    const order = others.map((item) => compareDecimals(item.hea, row.hea!));
    return (
      order.filter((sign) => sign < 0).length === rank - 1 && order.every((sign) => sign !== 0)
    );
  }

  /**
   * The jumlah barang dan jasa Terapkan types: (HPB + HPJ) × keep, rounded down when moving up and
   * up when moving down, then moved by Rp1 until the Vendor holds the rank without Seri, since
   * rounding in the split can shift TKDN, even across a threshold. The new jumlah replaces an
   * earlier one of the Vendor, so it is aimed from the table the other edits leave, at the same
   * reference HEA. Undefined when no amount within Rp200 holds the rank.
   */
  function settle(
    workspace: WhatIfWorkspace,
    vendor: WhatIfVendor,
    rank: number,
    { up, room }: { up: boolean; room: string },
  ) {
    const own = withoutJumlah(workspace.edits, vendor.id).filter(
      (edit) => edit.vendorId === vendor.id,
    );
    const base = { ...vendor, form: formOf(workspace, vendor, own) };
    const scaled = withoutKnb(workspace, base);
    if (compareDecimals(scaled, "0") === 0) return undefined;
    let value = scaleToRupiah(base.form.combined.total, room, scaled, up ? "down" : "up");
    for (let tries = 0; tries < 200 && compareDecimals(value, "0") >= 0; tries++) {
      if (holds(workspace, vendor, [...own, { vendorId: vendor.id, cell: jumlah, value }], rank))
        return value;
      value = addDecimals(value, up ? "-1" : "1");
    }
    return undefined;
  }

  /**
   * Harga Target to a rank, from the Vendor's simulated figures (DEC-022):
   * keep = (HEA acuan − KNB) ÷ (HPB ÷ (1 + KP barang) + HPJ ÷ (1 + KP jasa)), perubahan = 1 − keep.
   * The amounts shown are the ones Terapkan types.
   */
  function target(workspace: WhatIfWorkspace, vendorId: string, rank: number): HargaTarget {
    const aimed = aim(workspace, vendorId, rank);
    if (aimed.status !== "aimed") return aimed;
    const vendor = workspace.vendors.find((item) => item.id === vendorId)!;
    const scaled = withoutKnb(workspace, vendor);
    if (compareDecimals(scaled, "0") === 0) return { status: "unreachable", reason: "zero" };
    const total = settle(workspace, vendor, rank, aimed);
    if (total === undefined) return { status: "unreachable", reason: "rounding" };
    const { form } = vendor;
    return {
      status: "reachable",
      costs: aimed.up ? "down" : "up",
      change: divideDecimals(subtractDecimals(scaled, aimed.room), scaled),
      total,
      offerTotal: { now: form.offerTotal, target: addDecimals(total, form.knb) },
      offerChange: divideDecimals(subtractDecimals(total, form.combined.total), form.offerTotal),
    };
  }

  /**
   * Terapkan: types the Harga Target into the Vendor's Biaya Total jumlah barang dan jasa, split
   * over the table like any typed amount. Nothing happens when the target is held or unreachable.
   */
  function applyTarget(
    workspace: WhatIfWorkspace,
    vendorId: string,
    rank: number,
  ): { workspace: WhatIfWorkspace; applied: AppliedTarget } | undefined {
    const found = target(workspace, vendorId, rank);
    if (found.status !== "reachable") return undefined;
    const next = simulate(workspace, [
      ...withoutJumlah(workspace.edits, vendorId),
      { vendorId, cell: jumlah, value: found.total },
    ]);
    return {
      workspace: next,
      applied: { vendorId, rank, before: workspace.edits, after: next.edits },
    };
  }

  /** The new value of an edit: rupiah of a cell, or a TKDN with what adjusts to it. */
  const valueOf = (edit: WhatIfEdit) =>
    "cell" in edit ? edit.value : `${edit.tkdn.value} ${edit.tkdn.adjust}`;
  const sameEdits = (a: readonly WhatIfEdit[], b: readonly WhatIfEdit[]) =>
    a.length === b.length &&
    a.every(
      (edit, index) =>
        edit.vendorId === b[index].vendorId &&
        editKey(edit) === editKey(b[index]) &&
        valueOf(edit) === valueOf(b[index]),
    );

  /** Urungkan is available while the simulation is still as Terapkan left it. */
  const canUndoTarget = (workspace: WhatIfWorkspace, applied: AppliedTarget) =>
    sameEdits(workspace.edits, applied.after);

  /** Urungkan: the simulation exactly as before Terapkan, or nothing once it has changed since. */
  const undoTarget = (workspace: WhatIfWorkspace, applied: AppliedTarget) =>
    canUndoTarget(workspace, applied) ? simulate(workspace, applied.before) : undefined;

  /** The edits without one edit of the Vendor, by editKey. */
  const without = (workspace: WhatIfWorkspace, vendorId: string, key: string) =>
    workspace.edits.filter((other) => other.vendorId !== vendorId || editKey(other) !== key);
  /** Back to the Titik Awal: one cell, one typed TKDN, one Vendor, or the whole simulation. */
  const resetCell = (workspace: WhatIfWorkspace, vendorId: string, cell: WhatIfCell) =>
    simulate(workspace, without(workspace, vendorId, cellKey(cell)));
  const resetTkdn = (workspace: WhatIfWorkspace, vendorId: string, section: CostSection) =>
    simulate(workspace, without(workspace, vendorId, tkdnKey(section)));
  const resetVendor = (workspace: WhatIfWorkspace, vendorId: string) =>
    simulate(
      workspace,
      workspace.edits.filter((other) => other.vendorId !== vendorId),
    );
  const resetAll = (workspace: WhatIfWorkspace) => simulate(workspace, []);

  function open(snapshots: readonly Snapshot[], procurementId: string): OpenedWhatIf {
    const start = startingPoint(snapshots, procurementId);
    if (start.status !== "ready") return start;
    const { titikAwal, values, goods, services } = start;

    const workspace: WhatIfWorkspace = {
      procurementId,
      titikAwal: {
        id: titikAwal.id,
        createdAt: titikAwal.createdAt,
        actor: titikAwal.actor,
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
          unreached: [],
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
      const start = startingPoint(snapshots, procurement.id);
      if (start.status !== "ready") return { procurement, status: start.status };
      const { id, createdAt } = start.titikAwal;
      return { procurement, status: "ready", titikAwal: { id, createdAt } };
    });
  }

  /**
   * What "Simpan skenario" keeps of the simulation: everything shown, plus the Harga Target of each
   * Vendor to each rank. The name is required; name and note are trimmed.
   */
  function scenarioDraft(
    workspace: WhatIfWorkspace,
    input: { name: string; note: string },
  ): SavedScenarioDraft {
    const name = input.name.trim();
    if (!name) throw new Error("Nama skenario wajib diisi.");
    return {
      procurementId: workspace.procurementId,
      name,
      note: input.note.trim(),
      simulation: workspace,
      targets: Object.fromEntries(
        workspace.vendors.map((vendor) => [
          vendor.id,
          workspace.vendors.map((_, index) => target(workspace, vendor.id, index + 1)),
        ]),
      ),
    };
  }

  /** The Skenario Tersimpan of one Pengadaan, newest first. */
  function savedScenarios(
    saved: readonly SavedScenario[],
    snapshots: readonly Snapshot[],
    procurementId: string,
  ): ScenarioListing[] {
    const latest = latestHEA(snapshots, procurementId);
    return saved
      .filter((scenario) => scenario.procurementId === procurementId)
      .sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt))
      .map((scenario) => ({
        scenario,
        old: scenario.simulation.titikAwal.id !== latest?.id,
        leaders: scenario.simulation.results
          .filter((row) => row.rank === 1)
          .map((row) => row.vendorName),
      }));
  }

  /**
   * Lanjutkan dari sini: the saved edits as a new simulation from the Titik Awal now open. Nothing
   * when the Skenario Tersimpan was made from another Hasil Evaluasi, so old figures never replace
   * a newer Form A5.
   */
  function continueFrom(workspace: WhatIfWorkspace, scenario: SavedScenario) {
    const { simulation } = scenario;
    if (
      simulation.procurementId !== workspace.procurementId ||
      simulation.titikAwal.id !== workspace.titikAwal.id
    )
      return undefined;
    return simulate(workspace, simulation.edits);
  }

  return {
    open,
    entries,
    scenarioDraft,
    savedScenarios,
    continueFrom,
    sameEdits,
    simulate,
    edit,
    editTkdn,
    tkdnOptions,
    tkdnMoved,
    resetCell,
    resetTkdn,
    resetVendor,
    resetAll,
    target,
    applyTarget,
    canUndoTarget,
    undoTarget,
  };
}

export type WhatIf = ReturnType<typeof createWhatIf>;
