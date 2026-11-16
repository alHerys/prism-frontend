import type { ProcurementForm, ProcurementListModel } from "./view-models";
import { procurementCategory } from "../domain/models";
import { useCallback, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { useProcurementCommands, useProcurementData } from "./binding";
import { errorMessage } from "../../../shared/kernel/error-message";
import { useToast } from "../../../shared/ui/toast-provider";
import { procurementListItems, procurementOverview } from "./procurement-overview";
import type { ProcurementSort } from "./procurement-overview";
import { useArrowSelection } from "./useArrowSelection";

const emptyForm: ProcurementForm = {
  name: "",
  number: "",
  functionName: "",
  goods: false,
  services: false,
};

export function useProcurementList(): ProcurementListModel {
  const service = useProcurementCommands();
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
  const items = useMemo(() => procurementListItems(state, search, sort), [state, search, sort]);
  const ids = useMemo(() => items.map((item) => item.id), [items]);
  const wanted = params.get("pilih");
  const selectedId = wanted && ids.includes(wanted) ? wanted : (ids[0] ?? null);
  const select = useCallback((id: string) => setParam("pilih", id), [setParam]);
  useArrowSelection(ids, selectedId, select);
  const preview = useMemo(
    () => (selectedId ? procurementOverview(state, selectedId) : undefined),
    [state, selectedId],
  );

  const [open, setOpenState] = useState(params.get("baru") === "1");
  const setOpen = (value: boolean) => {
    setOpenState(value);
    if (!value) setParam("baru", null);
  };
  const [form, setForm] = useState<ProcurementForm>(emptyForm);
  const [busy, setBusy] = useState(false);
  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const { goods, services, ...rest } = form;
      const p = await service.createProcurement({
        ...rest,
        category: procurementCategory({ goods, services }),
      });
      navigate(`/pengadaan/${p.id}`);
      toast("Pengadaan berhasil dibuat. Mulai dengan menambahkan vendor.", false, "procurement");
    } catch (e) {
      toast(errorMessage(e), true);
    } finally {
      setBusy(false);
    }
  }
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
    form,
    setForm,
    busy,
    create,
  };
}
