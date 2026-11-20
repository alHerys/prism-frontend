import type { Actor } from "../../../shared/kernel/actor";

export type Module = "HEA" | "PRICE_DEVIATION" | "BANK" | "PROCUREMENT";

export interface ResultRow {
  calculation?: HEACalculation;
  vendorId?: string;
  vendorName?: string;
  rank?: number;
  description?: string;
  category?: string;
  unit?: string;
  /** Quantity from the workbook's volume column. */
  volume?: string;
  /** Jumlah Harga (volume × unit price) as produced by the calculation; reports only display it. */
  oeTotal?: string;
  offerTotal?: string;
  offer?: string;
  oe?: string;
  deviation?: string;
  percentageAgainstOE?: string;
  classification?: string;
  hea?: string;
  source?: string;
  /** Workbook numbering of a work line (I, 1.1, 2.1.3.1); shown as written, never a key. */
  number?: string;
  /** Nesting depth from the numbering: 0 for a Bab, then the count of dots. */
  level?: number;
  /** A title line without Komponen Item of its own (Kelompok Pekerjaan or Keterangan). */
  group?: boolean;
}

/** Decimal strings returned by the calculation adapter, never recomputed by reports. */
export interface HEACalculation {
  total: string;
  tkdnCombined?: string;
  kpb: string;
  kpj: string;
  heGoods: string;
  heServices: string;
  heCombined: string;
}

export interface PriceAmounts {
  oe: Record<"MATERIAL" | "SERVICE", string>;
  offer: Record<"MATERIAL" | "SERVICE", string>;
}

/** Subtotals and totals delivered with a Harga Timpang result; reports never add them up. */
export interface PriceSummary {
  /** Keyed by the Bab numbering (I, II, …); empty for a result without Bab. */
  sections: Record<string, PriceAmounts>;
  totals: PriceAmounts;
  /** Material + Jasa for each side. */
  combined: { oe: string; offer: string };
}

export interface Snapshot {
  vendorId?: string;
  vendorName?: string;
  id: string;
  procurementId: string;
  module: "HEA" | "PRICE_DEVIATION" | "BANK";
  createdAt: string;
  status: "COMPLETE" | "PARTIAL";
  rows: ResultRow[];
  /** Present on Harga Timpang results that carry volume-based amounts. */
  summary?: PriceSummary;
  excluded: string[];
  inputs: unknown;
  policy: string;
  /** Who calculated it; `null` only where no Akun was signed in, such as a test runtime. */
  actor: Actor | null;
}

export interface Activity {
  id: string;
  createdAt: string;
  procurementId?: string;
  module: Module;
  type: string;
  summary: string;
  snapshotId?: string;
  /** Who did it; `null` only where no Akun was signed in, such as a test runtime. */
  actor: Actor | null;
}
