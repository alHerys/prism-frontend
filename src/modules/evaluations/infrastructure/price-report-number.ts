/**
 * Excel representation only. Excel stores numbers as 64-bit doubles, exactly like the
 * reference workbook, so any plain decimal becomes a real number that the sheet's number
 * format can display. Only text that is not a finite number stays text.
 */
export function priceReportNumber(value: string | undefined): number | string | null {
  if (value === undefined || value === "") return null;
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)) return value;
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || (numeric !== 0 && Math.abs(numeric) < 2.2250738585072014e-308))
    return value;
  return numeric;
}
