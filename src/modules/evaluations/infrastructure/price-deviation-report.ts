import { requirePriceSnapshot } from "../../price-deviation/application/queries";
import type { PriceAmounts, ResultRow, Snapshot } from "../domain/models";

export type PriceCategory = "MATERIAL" | "SERVICE";
export interface PriceReportComponent {
  category: PriceCategory;
  oe?: string;
  offer?: string;
  ratio?: string;
  classification?: string;
  /** Jumlah Harga exactly as the saved result carries it. */
  oeTotal?: string;
  offerTotal?: string;
}
export type PriceReportTotals = PriceAmounts;
export interface PriceDeviationReportRow {
  /** TITLE and NOTE are lines without Komponen Item; SUBTOTAL closes one Bab. */
  kind: "TITLE" | "ITEM" | "NOTE" | "SUBTOTAL";
  number?: string;
  level?: number;
  description?: string;
  unit?: string;
  volume?: string;
  components: PriceReportComponent[];
  totals?: PriceReportTotals;
}
export interface PriceDeviationReport {
  vendor: { id: string; name: string };
  rows: PriceDeviationReportRow[];
  totals: PriceReportTotals;
  /** False when the saved result carries no amounts, so none are shown. */
  priced: boolean;
  /** Material + Jasa for each side, as in the reference's "TOTAL SUB JUMLAH" row. */
  combined: { oe: string; offer: string };
  /** First–last Bab numbering ("I-IV"), absent when the result has no Bab. */
  range?: string;
}

const classifications = new Map([
  ["TIMPANG", "Harga Timpang"],
  ["TIDAK_TIMPANG", "Harga Tidak Timpang"],
]);

function component(row: ResultRow): PriceReportComponent | undefined {
  if (row.category !== "MATERIAL" && row.category !== "SERVICE") return undefined;
  return {
    category: row.category,
    oe: row.oe,
    offer: row.offer,
    ratio: row.percentageAgainstOE,
    classification: row.classification ? classifications.get(row.classification) : undefined,
    oeTotal: row.oeTotal,
    offerTotal: row.offerTotal,
  };
}

/** Project a saved result as report lines. Amounts, subtotals and totals are shown as saved. */
export function buildPriceDeviationReport(snapshot: Snapshot): PriceDeviationReport {
  if (snapshot.module !== "PRICE_DEVIATION")
    throw new Error("Laporan ini hanya untuk Harga Timpang.");
  const owned = requirePriceSnapshot(snapshot);
  const summary = snapshot.summary;
  const rows: PriceDeviationReportRow[] = [];
  const babs: string[] = [];
  let open = false;
  let section: string | undefined;
  const close = () => {
    if (!open) return;
    const totals = summary && (section !== undefined ? summary.sections[section] : summary.totals);
    rows.push({ kind: "SUBTOTAL", description: "SUBTOTAL", components: [], totals });
    open = false;
  };
  snapshot.rows.forEach((row, index) => {
    const level = row.level;
    if (row.group) {
      if (level === 0) {
        close();
        section = row.number;
        if (row.number) babs.push(row.number);
      }
      const next = snapshot.rows[index + 1];
      const leaf = (level ?? 0) > 0 && !(next && (next.level ?? 0) > (level ?? 0));
      rows.push({
        kind: leaf ? "NOTE" : "TITLE",
        number: row.number,
        level,
        description: row.description,
        components: [],
      });
      open = true;
      return;
    }
    const part = component(row);
    const last = rows.at(-1);
    if (
      part &&
      last?.kind === "ITEM" &&
      last.components.length > 0 &&
      last.level === level &&
      last.number === row.number &&
      last.description === row.description &&
      !last.components.some((existing) => existing.category === part.category)
    ) {
      last.components.push(part);
    } else {
      rows.push({
        kind: "ITEM",
        number: row.number,
        level,
        description: row.description,
        unit: row.unit,
        volume: row.volume,
        components: part ? [part] : [],
      });
    }
    open = true;
  });
  if (rows.length === 0) open = true;
  close();
  const zero = { MATERIAL: "0", SERVICE: "0" };
  return {
    vendor: { id: owned.vendorId, name: owned.vendorName },
    rows,
    totals: summary?.totals ?? { oe: zero, offer: zero },
    priced: summary !== undefined,
    combined: summary?.combined ?? { oe: "0", offer: "0" },
    range:
      babs.length === 0 ? undefined : babs.length === 1 ? babs[0] : `${babs[0]}-${babs.at(-1)}`,
  };
}
