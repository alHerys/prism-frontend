import { normalize } from "../../../shared/kernel/validation";
import type { SpreadsheetSheet } from "./spreadsheet";

/**
 * The figures an OE or Rincian Penawaran prints in the recap chain below its table, as exact
 * decimal strings. A figure the sheet does not print, or that cannot be read, is absent.
 */
export interface PrintedRecap {
  /** `TOTAL SUB JUMLAH`, or the total right above K&R. */
  primeCost?: string;
  /** `TOTAL + KEUNTUNGAN & RESIKO`. */
  totalWithMargin?: string;
  /** `PEMBULATAN`. */
  rounded?: string;
}

const object = (value: unknown): Record<string, unknown> | undefined =>
  value && typeof value === "object" ? (value as Record<string, unknown>) : undefined;

/** Upper case, single spaces, no `*` or `:`, no dot at the end, `K & R` read as `K&R`. */
function label(value: unknown) {
  if (typeof value !== "string") return "";
  return value
    .toUpperCase()
    .replace(/[*:]/g, " ")
    .replace(/\s*&\s*/g, "&")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\s*\.+$/, "");
}

/** A readable, non-negative amount as printed; anything else is absent. */
function amount(value: unknown): string | undefined {
  const cell = object(value);
  if (cell?.state !== "VALUE" || typeof cell.value !== "string") return undefined;
  const text = cell.value.trim();
  return /^\d+(?:\.\d+)?$/.test(text) ? text : undefined;
}

/** Exact sum of decimal strings, no float on the way. */
function add(values: string[]) {
  const places = Math.max(...values.map((v) => v.split(".")[1]?.length ?? 0));
  const scaled = values.reduce((sum, v) => {
    const [whole, fraction = ""] = v.split(".");
    return sum + BigInt(whole + fraction.padEnd(places, "0"));
  }, 0n);
  const digits = scaled.toString().padStart(places + 1, "0");
  return normalize(places ? `${digits.slice(0, -places)}.${digits.slice(-places)}` : digits);
}

/** The merged Jumlah of a line; without one, its Material and Jasa added. Zero is absent. */
function figure(row: Record<string, unknown>) {
  const combined = amount(row.combined);
  const parts = [amount(row.material), amount(row.services)].filter((v) => v !== undefined);
  const value = combined !== undefined ? normalize(combined) : parts.length ? add(parts) : "";
  return /[1-9]/.test(value) ? value : undefined;
}

/** One figure for a role; lines that print different figures leave it empty. */
function single(rows: Record<string, unknown>[]) {
  const values = new Set(rows.map(figure).filter((v) => v !== undefined));
  return values.size === 1 ? [...values][0] : undefined;
}

const MARGIN = /^(KEUNTUNGAN|K&R)\b/;
const ROUNDED = /^PEMBULATAN\b/;

/** Never throws: a table of any shape gives the figures it holds and leaves the rest empty. */
export function readPrintedRecap(sheet: SpreadsheetSheet): PrintedRecap {
  try {
    const rows = object(sheet)?.rows;
    const lines = (Array.isArray(rows) ? rows : [])
      .map(object)
      .filter((row) => row !== undefined)
      .map((row) => ({ row, label: label(row.description) }))
      .filter((line) => line.label);
    const rowsWhere = (test: (text: string, index: number) => boolean) =>
      lines.filter((line, i) => test(line.label, i)).map((line) => line.row);
    const exact = rowsWhere((text) => text === "TOTAL SUB JUMLAH");
    // The total right above a K&R line, when no line reads TOTAL SUB JUMLAH.
    const aboveMargin = lines.flatMap((line, i) =>
      i > 0 && MARGIN.test(line.label) && /^(TOTAL|JUMLAH)\b/.test(lines[i - 1].label)
        ? [lines[i - 1].row]
        : [],
    );
    const recap: PrintedRecap = {
      primeCost: single(exact.length ? exact : aboveMargin),
      totalWithMargin: single(
        rowsWhere(
          (text) => !ROUNDED.test(text) && /\bTOTAL\b/.test(text) && /KEUNTUNGAN|K&R/.test(text),
        ),
      ),
      rounded: single(rowsWhere((text) => ROUNDED.test(text))),
    };
    return Object.fromEntries(
      Object.entries(recap).filter(([, value]) => value !== undefined),
    ) as PrintedRecap;
  } catch {
    return {};
  }
}
