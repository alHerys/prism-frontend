import { useEffect, useRef } from "react";

/** Marks a list row in the view; its value is the row id. */
const rowAttribute = "data-procurement-row";
/** Marks a Per Fungsi group head in the view. */
const groupAttribute = "data-procurement-group";
/** Marks the list search in the view; ↑/↓ work there, on the rows and group heads, nowhere else. */
const searchAttribute = "data-procurement-search";

/** A list row in the order shown; a row in a folded group is not shown. */
export interface ArrowRow {
  id: string;
  shown: boolean;
}

/**
 * ↑/↓ move the selection to the next shown row while focus is on a row, a group head or in the
 * list search, and keep the selected row in view. Elsewhere the keys keep scrolling. Focus
 * follows unless it was in the search. A selected row that is not shown still moves on from its
 * own place.
 */
export function useArrowSelection(
  rows: readonly ArrowRow[],
  selected: string | null,
  select: (id: string) => void,
) {
  const latest = useRef({ rows, selected, select });
  useEffect(() => {
    latest.current = { rows, selected, select };
  });
  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      const inList = `[${rowAttribute}], [${groupAttribute}]`;
      if (!target?.closest(`${inList}, [${searchAttribute}] input`)) return;
      const { rows, selected, select } = latest.current;
      if (!rows.some((row) => row.shown)) return;
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      let at = rows.findIndex((row) => row.id === selected);
      do at += step;
      while (rows[at] && !rows[at].shown);
      const next = rows[at]?.id;
      if (!next) return;
      latest.current.selected = next;
      select(next);
      const listHadFocus = !!target.closest(inList);
      requestAnimationFrame(() => {
        const row = document.querySelector<HTMLElement>(`[${rowAttribute}="${CSS.escape(next)}"]`);
        row?.scrollIntoView?.({ block: "nearest" });
        if (listHadFocus) row?.focus();
      });
    }
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, []);
}
