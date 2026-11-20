import { localDay } from "../../shared/formatting/display";

export interface DayCount {
  /** Calendar day as `YYYY-MM-DD` in the workspace time zone. */
  day: string;
  count: number;
}

const addDay = (day: string, step: number) => {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + step);
  return date.toISOString().slice(0, 10);
};

/**
 * Activity per day over `length` days ending on `end`, quiet days counted as zero. Days follow
 * `timeZone`, the zone of the Profil, like the times shown beside them.
 */
export function lastDays(
  dates: readonly string[],
  end: string,
  length = 14,
  timeZone?: string,
): DayCount[] {
  const counts = new Map<string, number>();
  for (const date of dates) {
    const day = localDay(date, timeZone);
    counts.set(day, (counts.get(day) ?? 0) + 1);
  }
  return Array.from({ length }, (_, index) => {
    const day = addDay(end, index - length + 1);
    return { day, count: counts.get(day) ?? 0 };
  });
}

/** How often each key occurs, most frequent first; ties keep their first appearance. */
export function countBy<T>(items: readonly T[], key: (item: T) => string) {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(key(item), (counts.get(key(item)) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]);
}

export const shortDay = (day: string) =>
  new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short" }).format(
    new Date(`${day}T12:00:00`),
  );
