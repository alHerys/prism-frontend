import { useState } from "react";
import { useHEACommands, useHEAData } from "./binding";
import type { Procurement } from "../../procurement/domain/models";
import type { WhatIfEntry } from "../application/what-if";

export type WhatIfSort = "titikAwal" | "name";

const byName = (a: WhatIfEntry, b: WhatIfEntry) =>
  a.procurement.name.localeCompare(b.procurement.name, "id");
/** Newest Titik Awal first; a Pengadaan that cannot be opened goes last. */
const byTitikAwal = (a: WhatIfEntry, b: WhatIfEntry) =>
  (b.titikAwal ? Date.parse(b.titikAwal.createdAt) : 0) -
    (a.titikAwal ? Date.parse(a.titikAwal.createdAt) : 0) || byName(a, b);

export function useWhatIfList(procurements: readonly Procurement[]) {
  const { whatIf } = useHEACommands();
  const { snapshots } = useHEAData();
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<WhatIfSort>("titikAwal");
  const [page, setPage] = useState(1);
  const [size, setSize] = useState("10");
  const needle = search.trim().toLocaleLowerCase("id-ID");
  const filtered = whatIf
    .entries(procurements, snapshots)
    .filter(({ procurement }) =>
      `${procurement.name} ${procurement.number}`.toLocaleLowerCase("id-ID").includes(needle),
    )
    .sort(sort === "name" ? byName : byTitikAwal);
  const count = Number(size);
  const pages = Math.max(1, Math.ceil(filtered.length / count));
  const current = Math.min(page, pages);
  return {
    total: procurements.length,
    search,
    setSearch: (value: string) => {
      setSearch(value);
      setPage(1);
    },
    sort,
    setSort: (value: WhatIfSort) => {
      setSort(value);
      setPage(1);
    },
    size,
    setSize: (value: string) => {
      setSize(value);
      setPage(1);
    },
    current,
    pages,
    setPage,
    filtered,
    shown: filtered.slice((current - 1) * count, current * count),
  };
}

export type WhatIfListModel = ReturnType<typeof useWhatIfList>;
