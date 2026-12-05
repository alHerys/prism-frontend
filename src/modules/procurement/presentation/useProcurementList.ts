import type { ProcurementListModel } from "./view-models";
import type { Procurement } from "../domain/models";
import { useCallback, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { useProcurementData } from "./binding";
import { useToast } from "../../../shared/ui/toast-provider";
import { procurementListItems, procurementOverview } from "./procurement-overview";
import type { ProcurementSort } from "./procurement-overview";
import type { WorkStageExtras } from "../application/stage";
import { useArrowSelection } from "./useArrowSelection";

const NO_EXTRAS: WorkStageExtras = {};

export function useProcurementList(extras = NO_EXTRAS): ProcurementListModel {
  const state = useProcurementData();
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  // The field reads local state: waiting for the URL round trip drops fast keystrokes.
  const [search, setSearchState] = useState(() => params.get("cari") ?? "");
  const sort: ProcurementSort = params.get("urut") === "nama" ? "nama" : "terbaru";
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
  const items = useMemo(
    () => procurementListItems(state, search, sort, extras),
    [state, search, sort, extras],
  );
  const ids = useMemo(() => items.map((item) => item.id), [items]);
  const wanted = params.get("pilih");
  const selectedId = wanted && ids.includes(wanted) ? wanted : (ids[0] ?? null);
  const select = useCallback((id: string) => setParam("pilih", id), [setParam]);
  useArrowSelection(ids, selectedId, select);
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
    total: state.procurements.length,
    search,
    setSearch: (value) => {
      setSearchState(value);
      setParam("cari", value);
    },
    sort,
    setSort: (value) => setParam("urut", value === "nama" ? "nama" : null),
    selectedId,
    select,
    openProcurement: (id) => navigate(`/pengadaan/${id}`),
    preview,
    open,
    setOpen,
    created,
  };
}
