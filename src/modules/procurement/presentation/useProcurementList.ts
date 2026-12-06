import type { ProcurementListGroup, ProcurementListModel } from "./view-models";
import type { Procurement } from "../domain/models";
import { useCallback, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { useProcurementData } from "./binding";
import { useToast } from "../../../shared/ui/toast-provider";
import {
  PROCUREMENT_SORTS,
  procurementGroups,
  procurementListItems,
  procurementOverview,
} from "./procurement-overview";
import type { ProcurementSort } from "./procurement-overview";
import type { WorkStageExtras } from "../application/stage";
import { useArrowSelection } from "./useArrowSelection";

const NO_EXTRAS: WorkStageExtras = {};

/** `?urut=` names a sort; anything else is Terbaru. */
function readSort(value: string | null): ProcurementSort {
  return PROCUREMENT_SORTS.find((sort) => sort === value) ?? "terbaru";
}

export function useProcurementList(extras = NO_EXTRAS): ProcurementListModel {
  const state = useProcurementData();
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  // The field reads local state: waiting for the URL round trip drops fast keystrokes.
  const [search, setSearchState] = useState(() => params.get("cari") ?? "");
  const sort = readSort(params.get("urut"));
  /** Changes one URL parameter and keeps the others, without a new history entry. */
  const setParam = useCallback(
    (key: string, value: string | null) =>
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          if (value) next.set(key, value);
          else next.delete(key);
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );
  const items = useMemo(() => procurementListItems(state, search, sort), [state, search, sort]);
  // Folds live only on this page: not in the URL, not stored.
  const [folded, setFolded] = useState<ReadonlySet<string>>(() => new Set());
  const groups = useMemo<ProcurementListGroup[] | undefined>(
    () =>
      sort === "fungsi"
        ? procurementGroups(items).map((group) => ({
            ...group,
            expanded: !folded.has(group.functionName),
          }))
        : undefined,
    [items, sort, folded],
  );
  const toggleGroup = useCallback(
    (functionName: string) =>
      setFolded((current) => {
        const next = new Set(current);
        if (!next.delete(functionName)) next.add(functionName);
        return next;
      }),
    [],
  );
  // The rows in the order shown; ↑/↓ pass over the rows of a folded group.
  const arrowRows = useMemo(
    () =>
      groups
        ? groups.flatMap((group) =>
            group.items.map((item) => ({ id: item.id, shown: group.expanded })),
          )
        : items.map((item) => ({ id: item.id, shown: true })),
    [groups, items],
  );
  const wanted = params.get("pilih");
  // A chosen Pengadaan stays chosen while its group is folded.
  const selectedId =
    wanted && items.some((item) => item.id === wanted) ? wanted : (items[0]?.id ?? null);
  const tabStopId = arrowRows.some((row) => row.id === selectedId && row.shown)
    ? selectedId
    : (arrowRows.find((row) => row.shown)?.id ?? null);
  const select = useCallback((id: string) => setParam("pilih", id), [setParam]);
  useArrowSelection(arrowRows, selectedId, select);
  const preview = useMemo(
    () => (selectedId ? procurementOverview(state, selectedId, extras) : undefined),
    [state, selectedId, extras],
  );

  const [open, setOpenState] = useState(params.get("baru") === "1");
  const setOpen = (value: boolean) => {
    setOpenState(value);
    if (!value) setParam("baru", null);
  };
  const created = (p: Procurement) => {
    navigate(`/pengadaan/${p.id}`);
    toast("Pengadaan berhasil dibuat. Mulai dengan menambahkan vendor.", false, "procurement");
  };
  return {
    items,
    groups,
    toggleGroup,
    total: state.procurements.length,
    search,
    setSearch: (value) => {
      setSearchState(value);
      setParam("cari", value);
    },
    sort,
    setSort: (value) => setParam("urut", value === "terbaru" ? null : value),
    selectedId,
    tabStopId,
    select,
    openProcurement: (id) => navigate(`/pengadaan/${id}`),
    preview,
    open,
    setOpen,
    created,
  };
}
