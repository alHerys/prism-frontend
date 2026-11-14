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

export function whatIfForm(values: A5Values): WhatIfForm {
  const table = values.komponen_biaya;
  const goods = table ? table.goods.map(line) : [];
  const services = table ? table.services.map(line) : [];
  const goodsTotal = table ? sum(goods) : fallback(values.hpb, values.tkdn_barang);
  const servicesTotal = table ? sum(services) : fallback(values.hpj, values.tkdn_jasa);
  const combined = sum([goodsTotal, servicesTotal]);
  return {
    withoutComponents: !table,
    goods,
    services,
    goodsTotal,
    servicesTotal,
    combined,
    knb: add(values.knb, "0"),
    offerTotal: add(combined.total, values.knb),
  };
}
