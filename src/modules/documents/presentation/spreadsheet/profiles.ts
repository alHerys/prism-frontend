import type { CSSProperties } from "react";
import type {
  SpreadsheetAmount,
  SpreadsheetField,
  SpreadsheetRow,
  SpreadsheetSheet,
} from "../../domain/spreadsheet";
import { exactMoney } from "../../../../shared/formatting/display";

export interface SpreadsheetProfile {
  title: string;
  className?: string;
  formatAmount: (value: string, format?: SpreadsheetAmount["format"]) => string;
  tableStyle: (sheet?: SpreadsheetSheet) => CSSProperties | undefined;
  /** Fill of the header cells; the stylesheet supplies the default. */
  headerStyle: (sheet?: SpreadsheetSheet) => CSSProperties | undefined;
  cellStyle: (row: SpreadsheetRow, field: SpreadsheetField | "number") => CSSProperties | undefined;
  rowStyle: (row: SpreadsheetRow) => CSSProperties | undefined;
}

/** Display rounding only; the canonical decimal stored in the draft is untouched. */
export function accountingAmount(
  value: string,
  format: SpreadsheetAmount["format"] = { decimalPlaces: 0, zeroAsDash: true },
): string {
  const [whole, fraction = ""] = value.split(".");
  if (/^0+$/.test(whole + fraction) && format.zeroAsDash) return "-";
  const places = format.decimalPlaces;
  let scaled = BigInt(whole + fraction.padEnd(places, "0").slice(0, places));
  if ((fraction[places] ?? "0") >= "5") scaled++;
  const digits = scaled.toString().padStart(places + 1, "0");
  const integer = places ? digits.slice(0, -places) : digits;
  return (
    integer.replace(/\B(?=(\d{3})+(?!\d))/g, ".") + (places ? "," + digits.slice(-places) : "")
  );
}

export const oeProfile: SpreadsheetProfile = {
  title: "Owner Estimate",
  formatAmount: exactMoney,
  tableStyle: () => undefined,
  headerStyle: () => undefined,
  rowStyle: () => undefined,
  cellStyle: () => undefined,
};
export const offerProfile: SpreadsheetProfile = {
  title: "Penawaran Harga",
  className: "offer-review",
  formatAmount: accountingAmount,
  tableStyle: () => ({ "--oe-header-text-transform": "uppercase" }) as CSSProperties,
  // The fills below come from the uploaded workbook, so they are applied directly rather than
  // through the stylesheet.
  headerStyle: (sheet) => ({ backgroundColor: sheet?.headerBackground ?? "#99dff3" }),
  cellStyle: (row, field) => {
    const appearance =
      field === "description"
        ? row.appearance
        : field === "number"
          ? row.numberAppearance
          : row[field]?.appearance;
    return {
      backgroundColor: appearance?.background ?? row.appearance?.background ?? "white",
      ...(appearance
        ? {
            fontWeight: appearance.bold ? 700 : 400,
            textDecoration: appearance.underline ? "underline" : "none",
          }
        : {}),
    } as CSSProperties;
  },
  rowStyle: (row) =>
    ({
      backgroundColor: row.appearance?.background ?? "white",
      "--oe-row-border-style": row.appearance?.borderBottom,
    }) as CSSProperties,
};
