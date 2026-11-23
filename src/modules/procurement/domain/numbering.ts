/** Western Indonesia Time, where the number's year is counted. */
const WIB_OFFSET_HOURS = 7;

/** The calendar year in WIB, whatever zone the machine is in. */
export function numberingYear(now: Date): number {
  return new Date(now.getTime() + WIB_OFFSET_HOURS * 3_600_000).getUTCFullYear();
}

/**
 * PRC-<year>-<running number>, one more than the highest of that year. The running number has
 * three digits and grows to four after 999. Numbers typed in another format are never counted.
 * The server numbers every Pengadaan the same way.
 */
export function nextProcurementNumber(existing: readonly string[], now: Date): string {
  const year = numberingYear(now);
  const pattern = new RegExp(`^PRC-${year}-(\\d+)$`);
  let highest = 0;
  for (const number of existing) {
    const found = pattern.exec(number);
    if (found) highest = Math.max(highest, Number(found[1]));
  }
  return `PRC-${year}-${String(highest + 1).padStart(3, "0")}`;
}
