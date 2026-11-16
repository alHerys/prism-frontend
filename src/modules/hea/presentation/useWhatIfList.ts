import { useState } from "react";
import { useSearchParams } from "react-router";
import { useHEACommands, useHEAData } from "./binding";
import type { Procurement } from "../../procurement/domain/models";
import type { ScenarioListing, WhatIfEntry } from "../application/what-if";

export type WhatIfSort = "titikAwal" | "name";
/** Cards (default) or table rows; kept in the URL as `?tampilan=tabel`. */
export type WhatIfView = "gallery" | "table";

/** A Pengadaan with its Skenario Tersimpan: all of them counted, those matching the search shown. */
export interface WhatIfRow extends WhatIfEntry {
  count: number;
  matches: ScenarioListing[];
}

const VIEW_PARAM = "tampilan";
const TABLE_VIEW = "tabel";

const byName = (a: WhatIfRow, b: WhatIfRow) =>
  a.procurement.name.localeCompare(b.procurement.name, "id");
/** Newest Titik Awal first; a Pengadaan that cannot be opened goes last. */
const byTitikAwal = (a: WhatIfRow, b: WhatIfRow) =>
  (b.titikAwal ? Date.parse(b.titikAwal.createdAt) : 0) -
    (a.titikAwal ? Date.parse(a.titikAwal.createdAt) : 0) || byName(a, b);

export function useWhatIfList(procurements: readonly Procurement[]) {
  const { whatIf } = useHEACommands();
  const { snapshots, scenarios: saved } = useHEAData();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<WhatIfSort>("titikAwal");
  const view: WhatIfView = params.get(VIEW_PARAM) === TABLE_VIEW ? "table" : "gallery";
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
  return {
    total: procurements.length,
    /** What the search looks for; empty when not searching. */
    query: search.trim(),
    search,
    setSearch,
    sort,
    setSort,
    view,
    setView: (value: WhatIfView) =>
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          if (value === "table") next.set(VIEW_PARAM, TABLE_VIEW);
          else next.delete(VIEW_PARAM);
          return next;
        },
        { replace: true },
      ),
    filtered,
    /** Pengadaan whose What-if opens now. */
    ready: filtered.filter((row) => row.status === "ready"),
    /** Pengadaan without a complete Hasil Evaluasi HEA yet. */
    blocked: filtered.filter((row) => row.status !== "ready"),
    /** Skenario Tersimpan matching the search. */
    matched: filtered.reduce((sum, row) => sum + row.matches.length, 0),
  };
}

export type WhatIfListModel = ReturnType<typeof useWhatIfList>;
