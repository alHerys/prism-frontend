import { useEffect, useRef } from "react";

/** Marks a list row in the view; its value is the row id. */
const rowAttribute = "data-procurement-row";
/** Marks the list search in the view; ↑/↓ work there and on the rows, nowhere else. */
const searchAttribute = "data-procurement-search";

/**
 * ↑/↓ move the selection while focus is on a row or in the list search, and keep the
 * selected row in view. Elsewhere the keys keep scrolling. Focus follows only when a row had it.
 */
export function useArrowSelection(
  ids: readonly string[],
  selected: string | null,
  select: (id: string) => void,
) {
  const latest = useRef({ ids, selected, select });
  useEffect(() => {
    latest.current = { ids, selected, select };
  });
  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (!target?.closest(`[${rowAttribute}], [${searchAttribute}] input`)) return;
      const { ids, selected, select } = latest.current;
      if (!ids.length) return;
      event.preventDefault();
      const at = selected ? ids.indexOf(selected) : -1;
      const step = event.key === "ArrowDown" ? 1 : -1;
      const next = ids[Math.max(0, Math.min(ids.length - 1, at + step))];
      latest.current.selected = next;
      select(next);
      const rowHadFocus = !!target?.closest(`[${rowAttribute}]`);
      requestAnimationFrame(() => {
        const row = document.querySelector<HTMLElement>(`[${rowAttribute}="${CSS.escape(next)}"]`);
        row?.scrollIntoView?.({ block: "nearest" });
        if (rowHadFocus) row?.focus();
      });
    }
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, []);
}
