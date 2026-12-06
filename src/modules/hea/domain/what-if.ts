import type { A5Values, CostComponent } from "../../documents/domain/models";

/** Rupiah amounts as decimal strings; Form A5 prints whole rupiah. */
export interface CostAmounts {
  /** Biaya Dalam Negeri. */
  domestic: string;
  /** Biaya Luar Negeri. */
  foreign: string;
  /** Biaya Total. */
  total: string;
}

/** One Komponen Biaya line, named as printed. */
export interface CostLine extends CostAmounts {
  name: string;
}

/**
 * The Form A5 table of one Vendor in What-if. Every total is added up from the lines, never
 * taken from the printed totals. A Vendor whose Titik Awal has no Komponen Biaya only has the
 * HPB and HPJ level.
 */
export interface WhatIfForm {
  withoutComponents: boolean;
  goods: CostLine[];
  services: CostLine[];
  /** Sub jumlah barang (HPB). */
  goodsTotal: CostAmounts;
  /** Sub jumlah jasa (HPJ). */
  servicesTotal: CostAmounts;
  /** Jumlah barang dan jasa. */
  combined: CostAmounts;
  /** Komponen Bukan Biaya. */
  knb: string;
  /** Jumlah Nilai Penawaran: jumlah barang dan jasa plus KNB. */
  offerTotal: string;
}

/** A decimal string as an exact integer over 10^digits. */
interface Exact {
  value: bigint;
  digits: number;
}
function exact(text: string): Exact {
  const trimmed = text.trim();
  const negative = trimmed.startsWith("-");
  const [whole, decimals = ""] = (negative ? trimmed.slice(1) : trimmed).split(".");
  const value = BigInt((whole || "0") + decimals);
  return { value: negative ? -value : value, digits: decimals.length };
}
function scaled(number: Exact, digits: number) {
  return number.value * 10n ** BigInt(digits - number.digits);
}
function text({ value, digits }: Exact) {
  const sign = value < 0n ? "-" : "";
  const plain = (value < 0n ? -value : value).toString().padStart(digits + 1, "0");
  const whole = plain.slice(0, plain.length - digits);
  const decimals = plain.slice(plain.length - digits).replace(/0+$/, "");
  return sign + whole + (decimals ? "." + decimals : "");
}
function add(a: string, b: string, sign: 1n | -1n = 1n) {
  const left = exact(a),
    right = exact(b);
  const digits = Math.max(left.digits, right.digits);
  return text({ value: scaled(left, digits) + sign * scaled(right, digits), digits });
}

/** a − b, exactly, as a decimal string that may be negative. */
export function subtractDecimals(a: string, b: string) {
  return add(a, b, -1n);
}

/** a + b, exactly. */
export function addDecimals(a: string, b: string) {
  return add(a, b);
}

/** Compares two decimal strings exactly: −1, 0 or 1. */
export function compareDecimals(a: string, b: string): number {
  const difference = exact(subtractDecimals(a, b)).value;
  return difference === 0n ? 0 : difference < 0n ? -1 : 1;
}

function amounts(domestic: string, foreign: string): CostAmounts {
  return {
    domestic: add(domestic, "0"),
    foreign: add(foreign, "0"),
    total: add(domestic, foreign),
  };
}

function line(component: CostComponent): CostLine {
  return { name: component.name, ...amounts(component.domestic, component.foreign) };
}

function sum(lines: readonly CostAmounts[]): CostAmounts {
  return amounts(
    lines.reduce((total, item) => add(total, item.domestic), "0"),
    lines.reduce((total, item) => add(total, item.foreign), "0"),
  );
}

/** amount × ratio in whole rupiah, half up. */
function share(amount: string, ratio: string) {
  const a = exact(amount),
    r = exact(ratio);
  const scale = 10n ** BigInt(a.digits + r.digits);
  return ((a.value * r.value * 2n + scale) / (scale * 2n)).toString();
}

/** Biaya Dalam Negeri = TKDN × HPB (or HPJ) and Biaya Luar Negeri is the rest (DEC-022). */
function fallback(total: string, tkdn: string): CostAmounts {
  const domestic = share(total, tkdn);
  return amounts(domestic, subtractDecimals(total, domestic));
}

function assemble(
  withoutComponents: boolean,
  goods: CostLine[],
  services: CostLine[],
  goodsTotal: CostAmounts,
  servicesTotal: CostAmounts,
  knb: string,
): WhatIfForm {
  const combined = sum([goodsTotal, servicesTotal]);
  return {
    withoutComponents,
    goods,
    services,
    goodsTotal,
    servicesTotal,
    combined,
    knb: add(knb, "0"),
    offerTotal: add(combined.total, knb),
  };
}

export function whatIfForm(values: A5Values): WhatIfForm {
  const table = values.komponen_biaya;
  if (!table)
    return assemble(
      true,
      [],
      [],
      fallback(values.hpb, values.tkdn_barang),
      fallback(values.hpj, values.tkdn_jasa),
      values.knb,
    );
  const goods = table.goods.map(line);
  const services = table.services.map(line);
  return assemble(false, goods, services, sum(goods), sum(services), values.knb);
}

export type CostSection = "goods" | "services";

/** The field of WhatIfForm holding a section's sub jumlah: HPB for barang, HPJ for jasa. */
export const sectionTotal = (section: CostSection) =>
  section === "goods" ? ("goodsTotal" as const) : ("servicesTotal" as const);
export type CostColumn = "domestic" | "foreign";
/** Biaya Dalam Negeri, Biaya Luar Negeri or Biaya Total. */
export type AmountColumn = CostColumn | "total";

/** A cell of the Form A5 table the Evaluator can type a new rupiah amount in. */
export type WhatIfCell =
  | { kind: "line"; section: CostSection; index: number; column: AmountColumn }
  /** Sub jumlah barang (HPB) or jasa (HPJ). */
  | { kind: "subtotal"; section: CostSection; column: AmountColumn }
  /** Jumlah barang dan jasa. */
  | { kind: "combined"; column: AmountColumn }
  | { kind: "knb" };

/** A new value for one cell, against the Titik Awal; the official figures never change. */
export interface CellEdit {
  vendorId: string;
  cell: WhatIfCell;
  /** Whole rupiah, never negative. */
  value: string;
}

/**
 * "Yang menyesuaikan" of a typed TKDN. total, Biaya Total tetap: part of the section's Biaya Luar
 * Negeri moves to its Biaya Dalam Negeri or back. foreign: only Biaya Luar Negeri changes, so a
 * higher TKDN lowers the price. domestic: only Biaya Dalam Negeri changes, so a higher TKDN raises
 * it.
 */
export type TkdnAdjust = "total" | "foreign" | "domestic";

/**
 * A typed TKDN barang or jasa (DEC-022, Pembaruan 6 Desember 2026): the section's Biaya Dalam
 * Negeri and Biaya Luar Negeri move so that TKDN simulasi is this value, up to whole rupiah.
 */
export interface TkdnEdit {
  vendorId: string;
  tkdn: {
    section: CostSection;
    /** The final TKDN as a ratio, from 0 to 1. */
    value: string;
    adjust: TkdnAdjust;
  };
}

/** One change of the simulation: a cell, or a TKDN. */
export type WhatIfEdit = CellEdit | TkdnEdit;

/** A stable name for a cell: "line:goods:0:domestic" or "knb". */
export function cellKey(cell: WhatIfCell) {
  if (cell.kind === "knb") return "knb";
  if (cell.kind === "subtotal") return `subtotal:${cell.section}:${cell.column}`;
  if (cell.kind === "combined") return `combined:${cell.column}`;
  return `line:${cell.section}:${cell.index}:${cell.column}`;
}

/** A stable name for the TKDN of a section: "tkdn:goods" or "tkdn:services". */
export const tkdnKey = (section: CostSection) => `tkdn:${section}`;

/** What an edit changes within one Vendor: its cellKey, or its tkdnKey. */
export function editKey(edit: WhatIfEdit) {
  return "cell" in edit ? cellKey(edit.cell) : tkdnKey(edit.tkdn.section);
}

/** TKDN barang and jasa of the Titik Awal as printed, as ratios. */
export interface PrintedTkdn {
  goods: string;
  services: string;
}

/** The value of a cell, or undefined when the table has no such cell. */
export function cellValue(form: WhatIfForm, cell: WhatIfCell): string | undefined {
  if (cell.kind === "knb") return form.knb;
  if (cell.kind === "combined") return form.combined[cell.column];
  if (cell.kind === "subtotal") return form[sectionTotal(cell.section)][cell.column];
  return form[cell.section][cell.index]?.[cell.column];
}

/** Typed TKDN as a ratio: "95", "95,5" or "95,00%" → "0.955". Only 0–100% is taken. */
export function readTkdn(typed: string): { value: string } | { error: string } {
  const body = typed
    .trim()
    .replace(/%$/, "")
    .trim()
    .replace(/^\u2212/, "-")
    .replace(",", ".");
  if (!/^[+-]?\d+(\.\d+)?$/.test(body)) return { error: "Masukkan persen" };
  const percent = exact(body.replace(/^\+/, ""));
  if (percent.value < 0n || percent.value > 100n * 10n ** BigInt(percent.digits))
    return { error: "TKDN 0–100%" };
  return { value: text({ value: percent.value, digits: percent.digits + 2 }) };
}

/** Typed text as whole rupiah: "Rp1.250.000" → "1250000". Negative amounts are refused. */
export function readRupiah(text: string): { value: string } | { error: string } {
  const body = text.trim().replace(/^rp\s*/i, "");
  if (/^[-\u2212]/.test(body)) return { error: "Tidak boleh negatif" };
  const digits = body.replace(/[.\s]/g, "");
  if (!/^\d+$/.test(digits)) return { error: "Masukkan angka rupiah" };
  return { value: BigInt(digits).toString() };
}

/**
 * A percent change of the cell's Titik Awal value as whole rupiah: "-7,5" of 1.000.001 → "925001".
 * Rounded to the nearest rupiah, an exact half up (DEC-022).
 */
export function percentAmount(
  titikAwal: string,
  text: string,
): { value: string } | { error: string } {
  // "-7,5", "−7.5", "+5" or "7,5%".
  const body = text
    .trim()
    .replace(/^\u2212/, "-")
    .replace(/%$/, "")
    .trim()
    .replace(",", ".");
  if (!/^[+-]?\d+(\.\d+)?$/.test(body)) return { error: "Persen tidak valid" };
  const base = exact(titikAwal),
    change = exact(body.replace(/^\+/, ""));
  // base × (100 + change) ÷ 100, both scaled to whole numbers. Below −100% the amount is negative.
  const kept = 100n * 10n ** BigInt(change.digits) + change.value;
  if (kept < 0n) return { error: "Tidak boleh negatif" };
  const numerator = base.value * kept;
  const denominator = 100n * 10n ** BigInt(base.digits + change.digits);
  return { value: ((numerator * 2n + denominator) / (denominator * 2n)).toString() };
}

/** The amounts typed directly: Biaya Dalam Negeri and Biaya Luar Negeri of each line, and KNB. */
interface Leaves {
  /** Without Komponen Biaya, each section holds one line: its HPB or HPJ. */
  withoutComponents: boolean;
  goods: { domestic: string; foreign: string }[];
  services: { domestic: string; foreign: string }[];
  knb: string;
}

/** How many lines each section has, and whether the table has Komponen Biaya at all. */
interface Shape {
  withoutComponents: boolean;
  goods: readonly unknown[];
  services: readonly unknown[];
}

/** The cells a figure is added up from, or none when it is typed directly. */
function parts(shape: Shape, cell: WhatIfCell): WhatIfCell[] | undefined {
  if (cell.kind === "knb") return undefined;
  // HPB and HPJ make up the jumlah barang dan jasa, column by column and in Biaya Total.
  if (cell.kind === "combined")
    return (["goods", "services"] as const).map((section) => ({
      kind: "subtotal",
      section,
      column: cell.column,
    }));
  if (cell.column === "total")
    return (["domestic", "foreign"] as const).map((column) => ({ ...cell, column }));
  if (cell.kind === "subtotal" && !shape.withoutComponents)
    return shape[cell.section].map((_, index) => ({ ...cell, kind: "line", index }));
  return undefined;
}

/** Where an amount typed directly is kept: a Komponen Biaya, or HPB or HPJ without them. */
function leaf(leaves: Leaves, cell: WhatIfCell) {
  if (cell.kind === "knb" || cell.kind === "combined" || cell.column === "total")
    throw new Error("Angka ini dijumlahkan dari penyusunnya.");
  return { line: leaves[cell.section][cell.kind === "line" ? cell.index : 0], column: cell.column };
}

function read(leaves: Leaves, cell: WhatIfCell): string {
  const below = parts(leaves, cell);
  if (below) return below.reduce((total, part) => add(total, read(leaves, part)), "0");
  if (cell.kind === "knb") return leaves.knb;
  const { line, column } = leaf(leaves, cell);
  return line[column];
}

/**
 * Whole rupiah shares of `target` in proportion to `values`. A zero value gets nothing; what the
 * rounding down leaves goes to the largest value, the first one when two are equal.
 */
function split(values: readonly string[], target: string): string[] {
  const digits = Math.max(...[target, ...values].map((value) => exact(value).digits));
  const scaledValues = values.map((value) => scaled(exact(value), digits));
  const whole = scaled(exact(target), digits);
  const sum = scaledValues.reduce((total, value) => total + value, 0n);
  const shares = scaledValues.map((value) =>
    ((value * whole) / (sum * 10n ** BigInt(digits))).toString(),
  );
  const largest = scaledValues.reduce(
    (best, value, index) => (value > scaledValues[best] ? index : best),
    0,
  );
  const rest = shares.reduce((left, share) => subtractDecimals(left, share), target);
  shares[largest] = add(shares[largest], rest);
  return shares;
}

/**
 * Gives a cell a new value. A figure with parts splits its change over them in proportion to their
 * current values, down to the Komponen Biaya (DEC-022); one whose parts are all zero stays as it is.
 */
function write(leaves: Leaves, cell: WhatIfCell, value: string) {
  const below = parts(leaves, cell);
  if (below) {
    const values = below.map((part) => read(leaves, part));
    if (values.every((part) => exact(part).value === 0n)) return;
    split(values, value).forEach((share, index) => write(leaves, below[index], share));
  } else if (cell.kind === "knb") leaves.knb = value;
  else {
    const { line, column } = leaf(leaves, cell);
    line[column] = value;
  }
}

/** An exact fraction; the denominator is above zero. */
interface Fraction {
  numerator: bigint;
  denominator: bigint;
}

/**
 * The Biaya Dalam Negeri ÷ Biaya Total a typed TKDN needs, the inverse of simulatedTkdn:
 * r = Titik Awal ratio + (typed TKDN − printed TKDN). Printed TKDN has two decimals of a percent,
 * so an r within 0,00005 of 0 or 1 is exactly that.
 */
function neededRatio(titikAwal: CostAmounts, printed: string, typed: string): Fraction {
  const before = ratio(titikAwal) ?? { numerator: 0n, denominator: 1n };
  const shift = exact(subtractDecimals(typed, printed));
  const scale = 10n ** BigInt(shift.digits);
  const denominator = before.denominator * scale;
  const numerator = before.numerator * scale + shift.value * before.denominator;
  const near = (value: bigint) => (value < 0n ? -value : value) * 20000n < denominator;
  if (near(numerator)) return { numerator: 0n, denominator };
  if (near(numerator - denominator)) return { numerator: denominator, denominator };
  return { numerator, denominator };
}

/** a × numerator ÷ denominator in whole rupiah, half up; a is whole rupiah, the rest positive. */
function rupiahOf(a: string, numerator: bigint, denominator: bigint) {
  const amount = exact(a);
  const top = amount.value * numerator;
  const bottom = denominator * 10n ** BigInt(amount.digits);
  return ((top * 2n + bottom) / (bottom * 2n)).toString();
}

/** A fraction as a percent with two decimals, half away from zero: "99,00%" or "−1,00%". */
function fractionPercent({ numerator, denominator }: Fraction) {
  const negative = numerator < 0n;
  const hundredths =
    ((negative ? -numerator : numerator) * 20000n + denominator) / (denominator * 2n);
  const digits = hundredths.toString().padStart(3, "0");
  const sign = negative && hundredths > 0n ? "\u2212" : "";
  return `${sign}${digits.slice(0, -2)},${digits.slice(-2)}%`;
}

/**
 * A ratio as a percent with two decimals, half away from zero: "0.4" → "40,00%", "-0.01" →
 * "−1,00%". The one percent text of What-if, for its refusals and for the screen and PDF.
 */
export function percentText(ratio: string) {
  const { value, digits } = exact(ratio);
  return fractionPercent({ numerator: value, denominator: 10n ** BigInt(digits) });
}

/**
 * The section's Biaya Dalam Negeri and Biaya Luar Negeri at ratio r = Dalam Negeri ÷ Total
 * (DEC-022, Pembaruan 6 Desember 2026), or why the option cannot reach it:
 * total: Dalam Negeri = r × Biaya Total, Luar Negeri the rest;
 * foreign: Dalam Negeri stays, Luar Negeri = Dalam Negeri × (1 − r) ÷ r, so r must be above 0;
 * domestic: Luar Negeri stays, Dalam Negeri = r × Luar Negeri ÷ (1 − r), so r must be below 1.
 * `lowest` is the TKDN at r = 0, for the reason: the TKDN at r = 1 is one more.
 */
function nextAmounts(
  now: Record<CostColumn, string>,
  r: Fraction,
  adjust: TkdnAdjust,
  lowest: Fraction,
): Record<CostColumn, string> | string {
  const { numerator: n, denominator: d } = r;
  if (adjust === "foreign") {
    if (compareDecimals(now.domestic, "0") === 0) return "Biaya Dalam Negeri Rp0";
    if (n === 0n) return `Harus di atas ${fractionPercent(lowest)}`;
    return { domestic: now.domestic, foreign: rupiahOf(now.domestic, d - n, n) };
  }
  if (adjust === "domestic") {
    if (compareDecimals(now.foreign, "0") === 0) return "Biaya Luar Negeri Rp0";
    if (n === d)
      return `Harus di bawah ${fractionPercent({
        numerator: lowest.numerator + lowest.denominator,
        denominator: lowest.denominator,
      })}`;
    return { domestic: rupiahOf(now.foreign, n, d - n), foreign: now.foreign };
  }
  const domestic = rupiahOf(add(now.domestic, now.foreign), n, d);
  return { domestic, foreign: subtractDecimals(add(now.domestic, now.foreign), domestic) };
}

/** The TKDN at ratio 0: printed TKDN − the Titik Awal ratio. */
function lowestTkdn(titikAwal: CostAmounts, printed: string): Fraction {
  const before = ratio(titikAwal) ?? { numerator: 0n, denominator: 1n };
  const tkdn = exact(printed);
  const scale = 10n ** BigInt(tkdn.digits);
  return {
    numerator: tkdn.value * before.denominator - before.numerator * scale,
    denominator: before.denominator * scale,
  };
}

/** Biaya Dalam Negeri and Biaya Luar Negeri as the Form A5 table names them. */
export const costNames: Record<CostColumn, string> = {
  domestic: "Biaya Dalam Negeri",
  foreign: "Biaya Luar Negeri",
};

/**
 * Applies a typed TKDN to the section as the edits before it left it, or tells why it cannot:
 * the section's Biaya Total is zero, the TKDN is out of reach of its figures, or an amount has to
 * move while all its Komponen Biaya are zero. A refused TKDN changes nothing.
 */
function applyTkdn(
  leaves: Leaves,
  titikAwal: WhatIfForm,
  printed: PrintedTkdn,
  { section, value, adjust }: TkdnEdit["tkdn"],
): string | undefined {
  const cell = (column: CostColumn): WhatIfCell => ({ kind: "subtotal", section, column });
  const now = { domestic: read(leaves, cell("domestic")), foreign: read(leaves, cell("foreign")) };
  if (compareDecimals(add(now.domestic, now.foreign), "0") === 0) return "Biaya Total Rp0";
  const start = titikAwal[sectionTotal(section)];
  const r = neededRatio(start, printed[section], value);
  if (r.numerator < 0n || r.numerator > r.denominator) return "TKDN tidak tercapai";
  const next = nextAmounts(now, r, adjust, lowestTkdn(start, printed[section]));
  if (typeof next === "string") return next;
  const moved = (["domestic", "foreign"] as const).filter(
    (column) => compareDecimals(next[column], now[column]) !== 0,
  );
  for (const column of moved)
    if (parts(leaves, cell(column))?.every((part) => exact(read(leaves, part)).value === 0n))
      return `Semua ${costNames[column]} Rp0`;
  for (const column of moved) write(leaves, cell(column), next[column]);
  return undefined;
}

/**
 * The amounts typed directly once every edit is applied in order, and the typed TKDN the edits
 * before them could not reach, by tkdnKey.
 */
function applyEdits(form: WhatIfForm, edits: readonly WhatIfEdit[], printed: PrintedTkdn) {
  const pair = ({ domestic, foreign }: CostAmounts) => ({ domestic, foreign });
  const leaves: Leaves = {
    withoutComponents: form.withoutComponents,
    goods: form.withoutComponents ? [pair(form.goodsTotal)] : form.goods.map(pair),
    services: form.withoutComponents ? [pair(form.servicesTotal)] : form.services.map(pair),
    knb: form.knb,
  };
  const unreached: string[] = [];
  for (const edit of edits)
    if ("tkdn" in edit) {
      if (applyTkdn(leaves, form, printed, edit.tkdn)) unreached.push(tkdnKey(edit.tkdn.section));
    } else if (cellValue(form, edit.cell) !== undefined) write(leaves, edit.cell, edit.value);
  return { leaves, unreached };
}

const editedLeaves = (form: WhatIfForm, edits: readonly WhatIfEdit[], printed: PrintedTkdn) =>
  applyEdits(form, edits, printed).leaves;

/**
 * The typed TKDN, by tkdnKey, that editedForm skips because the edits before them can no longer
 * reach them: they stay among the edits but change nothing.
 */
export function unreachedTkdn(
  form: WhatIfForm,
  edits: readonly WhatIfEdit[],
  printed: PrintedTkdn,
): string[] {
  return applyEdits(form, edits, printed).unreached;
}

/**
 * Why a typed TKDN cannot follow these edits of the Titik Awal table, or undefined when it can.
 */
export function refusedTkdn(
  form: WhatIfForm,
  edits: readonly WhatIfEdit[],
  printed: PrintedTkdn,
  edit: TkdnEdit,
) {
  return applyTkdn(editedLeaves(form, edits, printed), form, printed, edit.tkdn);
}

/**
 * The Titik Awal table with every edit applied in order, each to the figures as the edits before
 * it left them. Every figure above an edited one is added up again, so it moves by the same
 * amount. A typed TKDN needs the printed TKDN of the Titik Awal. An edit of a cell the table does
 * not have is ignored, and so is a typed TKDN the table before it cannot reach.
 */
export function editedForm(
  form: WhatIfForm,
  edits: readonly WhatIfEdit[],
  printed: PrintedTkdn,
): WhatIfForm {
  const leaves = editedLeaves(form, edits, printed);
  const lines = (section: CostSection) =>
    form[section].map((item, index) => ({
      name: item.name,
      ...amounts(leaves[section][index].domestic, leaves[section][index].foreign),
    }));
  if (form.withoutComponents)
    return assemble(
      true,
      [],
      [],
      amounts(leaves.goods[0].domestic, leaves.goods[0].foreign),
      amounts(leaves.services[0].domestic, leaves.services[0].foreign),
      leaves.knb,
    );
  const goods = lines("goods");
  const services = lines("services");
  return assemble(false, goods, services, sum(goods), sum(services), leaves.knb);
}

/** Every figure added up from parts: Biaya Total of each line, then HPB, HPJ and the jumlah. */
function summedCells(form: WhatIfForm): WhatIfCell[] {
  const columns = ["domestic", "foreign", "total"] as const;
  return [
    ...(["goods", "services"] as const).flatMap((section): WhatIfCell[] => [
      ...form[section].map((_, index) => ({
        kind: "line" as const,
        section,
        index,
        column: "total" as const,
      })),
      ...columns.map((column) => ({ kind: "subtotal" as const, section, column })),
    ]),
    ...columns.map((column) => ({ kind: "combined" as const, column })),
  ].filter((cell) => parts(form, cell));
}

/**
 * The figures that cannot take a new value, by cellKey: all their parts are zero in the table a new
 * value would apply to, that is with every other edit of the Vendor (DEC-022). Their parts can
 * still be typed in, and a figure the Evaluator set to zero can be typed again.
 */
export function lockedCells(
  titikAwal: WhatIfForm,
  edits: readonly WhatIfEdit[],
  printed: PrintedTkdn,
): string[] {
  const now = editedForm(titikAwal, edits, printed);
  return summedCells(now)
    .filter((cell) => {
      const key = cellKey(cell);
      const others = edits.filter((edit) => editKey(edit) !== key);
      const before = others.length < edits.length ? editedForm(titikAwal, others, printed) : now;
      return parts(before, cell)!.every((part) => exact(cellValue(before, part)!).value === 0n);
    })
    .map(cellKey);
}

/** Biaya Dalam Negeri ÷ Biaya Total as an exact fraction; a zero Biaya Total has none. */
function ratio({ domestic, total }: CostAmounts) {
  const d = exact(domestic),
    t = exact(total);
  if (t.value === 0n) return undefined;
  return {
    numerator: d.value * 10n ** BigInt(t.digits),
    denominator: t.value * 10n ** BigInt(d.digits),
  };
}

/** numerator ÷ denominator with 50 decimals, half to even. */
function quotient(numerator: bigint, denominator: bigint) {
  const digits = 50;
  const scaled = numerator * 10n ** BigInt(digits);
  let value = scaled / denominator;
  const twice = 2n * (scaled % denominator < 0n ? -(scaled % denominator) : scaled % denominator);
  if (twice > denominator || (twice === denominator && value % 2n !== 0n))
    value += scaled < 0n ? -1n : 1n;
  return text({ value, digits });
}

/** a ÷ b, exactly, with 50 decimals, half to even. b must not be zero. */
export function divideDecimals(a: string, b: string) {
  const left = exact(a),
    right = exact(b);
  const numerator = left.value * 10n ** BigInt(right.digits);
  const denominator = right.value * 10n ** BigInt(left.digits);
  return denominator < 0n ? quotient(-numerator, -denominator) : quotient(numerator, denominator);
}

/** amount × numerator ÷ denominator in whole rupiah, rounded down or up. All three are positive. */
export function scaleToRupiah(
  amount: string,
  numerator: string,
  denominator: string,
  rounding: "down" | "up",
) {
  const [a, n, d] = [amount, numerator, denominator].map(exact);
  const top = a.value * n.value * 10n ** BigInt(d.digits);
  const bottom = d.value * 10n ** BigInt(a.digits + n.digits);
  const whole = top / bottom;
  return (rounding === "up" && whole * bottom < top ? whole + 1n : whole).toString();
}

/**
 * TKDN simulasi = TKDN Titik Awal + (Biaya Dalam Negeri ÷ Biaya Total now − Biaya Dalam Negeri ÷
 * Biaya Total at the Titik Awal), for barang or jasa (DEC-022). Without an edit it is the Titik
 * Awal TKDN exactly. A zero Biaya Total gives no ratio: a zero Titik Awal counts as 0, and a zero
 * Biaya Total now leaves TKDN at the Titik Awal.
 */
export function simulatedTkdn(titikAwalTkdn: string, titikAwal: CostAmounts, now: CostAmounts) {
  const zero = { numerator: 0n, denominator: 1n };
  const before = ratio(titikAwal) ?? zero;
  const after = ratio(now) ?? before;
  const shift = after.numerator * before.denominator - before.numerator * after.denominator;
  if (shift === 0n) return titikAwalTkdn;
  const printed = exact(titikAwalTkdn);
  const scale = 10n ** BigInt(printed.digits);
  const denominator = after.denominator * before.denominator;
  return quotient(printed.value * denominator + shift * scale, denominator * scale);
}
