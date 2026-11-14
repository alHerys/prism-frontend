import { useState } from "react";
import { useHEACommands, useHEAData } from "./binding";
import type { Procurement } from "../../procurement/domain/models";
import type { ScenarioListing, WhatIfEntry } from "../application/what-if";

export type WhatIfSort = "titikAwal" | "name";

/** A Pengadaan with its Skenario Tersimpan: all of them counted, those matching the search shown. */
export interface WhatIfRow extends WhatIfEntry {
  count: number;
  matches: ScenarioListing[];
}

const byName = (a: WhatIfRow, b: WhatIfRow) =>
  a.procurement.name.localeCompare(b.procurement.name, "id");
/** Newest Titik Awal first; a Pengadaan that cannot be opened goes last. */
const byTitikAwal = (a: WhatIfRow, b: WhatIfRow) =>
  (b.titikAwal ? Date.parse(b.titikAwal.createdAt) : 0) -
    (a.titikAwal ? Date.parse(a.titikAwal.createdAt) : 0) || byName(a, b);

export function useWhatIfList(procurements: readonly Procurement[]) {
  const { whatIf } = useHEACommands();
  const { snapshots, scenarios: saved } = useHEAData();
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<WhatIfSort>("titikAwal");
  const [page, setPage] = useState(1);
  const [size, setSize] = useState("10");
  const needle = search.trim().toLocaleLowerCase("id-ID");
  const found = (...texts: string[]) =>
    texts.some((text) => text.toLocaleLowerCase("id-ID").includes(needle));
  // A search also finds Skenario Tersimpan by name and note, shown under their Pengadaan.
  const filtered = whatIf
    .entries(procurements, snapshots)
    .map((entry): WhatIfRow => {
      const scenarios = whatIf.savedScenarios(saved, snapshots, entry.procurement.id);
      return {
        ...entry,
        count: scenarios.length,
        matches: needle
          ? scenarios.filter(({ scenario }) => found(scenario.name, scenario.note))
          : [],
      };
    })
    .filter((row) => found(row.procurement.name, row.procurement.number) || row.matches.length > 0)
    .sort(sort === "name" ? byName : byTitikAwal);
  const count = Number(size);
  const pages = Math.max(1, Math.ceil(filtered.length / count));
  const current = Math.min(page, pages);
  return {
    total: procurements.length,
    /** What the search looks for; empty when not searching. */
    query: search.trim(),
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
    /** Skenario Tersimpan matching the search, over every page. */
    matched: filtered.reduce((sum, row) => sum + row.matches.length, 0),
    shown: filtered.slice((current - 1) * count, current * count),
  };
}

export type WhatIfListModel = ReturnType<typeof useWhatIfList>;
