import Decimal from "decimal.js";
import type {
  PriceAmounts,
  PriceSummary,
  ResultRow,
} from "../../../modules/evaluations/domain/models";
import { DomainError } from "../../../shared/kernel/validation";

type Category = "MATERIAL" | "SERVICE";

/** A Bab, Kelompok Pekerjaan or Keterangan line: placed in the result, never priced. */
export interface PriceHeading {
  group: true;
  description: string;
  number?: string;
  /** 0 for a Bab. */
  level: number;
}
/** One Komponen Item of a confirmed Pasangan Item, with the OE line's volume and placement. */
export interface PriceComponent {
  group?: false;
  description: string;
  category: Category;
  unit: string;
  volume?: string;
  oe: string;
  offer: string;
  source: string;
  number?: string;
  level?: number;
}
export type PriceLine = PriceHeading | PriceComponent;

// An independent context keeps document formatting and other library consumers isolated.
const D = Decimal.clone({ precision: 50, rounding: Decimal.ROUND_HALF_EVEN });
const LIMIT = new D("1.1");
/** Saved ratios have always carried at least two decimals (1.10, 0.80); longer ones stay exact. */
const ratioText = (value: Decimal) =>
  value.decimalPlaces() < 2 ? value.toFixed(2) : value.toFixed();
const zero = (): Record<Category, Decimal> => ({ MATERIAL: new D(0), SERVICE: new D(0) });
const amounts = (side: { oe: Record<Category, Decimal>; offer: Record<Category, Decimal> }) => {
  const text = (sums: Record<Category, Decimal>) => ({
    MATERIAL: sums.MATERIAL.toFixed(),
    SERVICE: sums.SERVICE.toFixed(),
  });
  return { oe: text(side.oe), offer: text(side.offer) } satisfies PriceAmounts;
};

/**
 * Stands in for the calculation service. Each Komponen Item is compared with OE on its own:
 * Timpang only when the offer is above 110% of OE. Jumlah Harga is volume × unit price, summed
 * per Bab and in total, Material and Jasa apart. Reports and exports only display these values.
 */
export function calculatePriceDeviation(lines: readonly PriceLine[]): {
  rows: ResultRow[];
  summary: PriceSummary;
} {
  const totals = { oe: zero(), offer: zero() };
  const sections = new Map<string, typeof totals>();
  let bab: typeof totals | undefined;
  const rows = lines.map((line): ResultRow => {
    if (line.group) {
      if (line.level === 0) {
        bab = line.number === undefined ? undefined : { oe: zero(), offer: zero() };
        if (line.number !== undefined && bab) sections.set(line.number, bab);
      }
      return {
        description: line.description,
        group: true,
        ...(line.number === undefined ? {} : { number: line.number }),
        level: line.level,
      };
    }
    const oe = new D(line.oe),
      offer = new D(line.offer);
    if (oe.lte(0)) throw new DomainError("INVALID_VALUE", "Harga OE harus lebih besar dari nol.");
    const ratio = offer.div(oe);
    const row: ResultRow = {
      description: line.description,
      category: line.category,
      unit: line.unit,
      volume: line.volume,
      oe: line.oe,
      offer: line.offer,
      source: line.source,
      percentageAgainstOE: ratioText(ratio),
      deviation: ratioText(ratio.minus(1)),
      classification: offer.gt(oe.times(LIMIT)) ? "TIMPANG" : "TIDAK_TIMPANG",
      ...(line.number === undefined ? {} : { number: line.number }),
      ...(line.level === undefined ? {} : { level: line.level }),
    };
    if (line.volume === undefined) return row;
    const oeTotal = new D(line.volume).times(oe),
      offerTotal = new D(line.volume).times(offer);
    for (const sums of bab ? [totals, bab] : [totals]) {
      sums.oe[line.category] = sums.oe[line.category].plus(oeTotal);
      sums.offer[line.category] = sums.offer[line.category].plus(offerTotal);
    }
    return { ...row, oeTotal: oeTotal.toFixed(), offerTotal: offerTotal.toFixed() };
  });
  return {
    rows,
    summary: {
      sections: Object.fromEntries([...sections].map(([number, sums]) => [number, amounts(sums)])),
      totals: amounts(totals),
      combined: {
        oe: totals.oe.MATERIAL.plus(totals.oe.SERVICE).toFixed(),
        offer: totals.offer.MATERIAL.plus(totals.offer.SERVICE).toFixed(),
      },
    },
  };
}
