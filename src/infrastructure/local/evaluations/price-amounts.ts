import Decimal from "decimal.js";
import type { PriceSummary, ResultRow } from "../../../modules/evaluations/domain/models";

const isCategory = (value?: string): value is "MATERIAL" | "SERVICE" =>
  value === "MATERIAL" || value === "SERVICE";

/**
 * Stands in for the calculation service: Jumlah Harga is volume × unit price and the summary
 * adds them up. Reports and exports only display these values.
 */
export function withPriceAmounts(rows: ResultRow[]): { rows: ResultRow[]; summary: PriceSummary } {
  const sums = {
    oe: { MATERIAL: new Decimal(0), SERVICE: new Decimal(0) },
    offer: { MATERIAL: new Decimal(0), SERVICE: new Decimal(0) },
  };
  const priced = rows.map((row) => {
    if (!isCategory(row.category) || row.volume === undefined || !row.oe || !row.offer) return row;
    const oeTotal = new Decimal(row.volume).times(row.oe);
    const offerTotal = new Decimal(row.volume).times(row.offer);
    sums.oe[row.category] = sums.oe[row.category].plus(oeTotal);
    sums.offer[row.category] = sums.offer[row.category].plus(offerTotal);
    return { ...row, oeTotal: oeTotal.toFixed(), offerTotal: offerTotal.toFixed() };
  });
  const text = (side: typeof sums.oe) => ({
    MATERIAL: side.MATERIAL.toFixed(),
    SERVICE: side.SERVICE.toFixed(),
  });
  return {
    rows: priced,
    summary: {
      sections: {},
      totals: { oe: text(sums.oe), offer: text(sums.offer) },
      combined: {
        oe: sums.oe.MATERIAL.plus(sums.oe.SERVICE).toFixed(),
        offer: sums.offer.MATERIAL.plus(sums.offer.SERVICE).toFixed(),
      },
    },
  };
}
