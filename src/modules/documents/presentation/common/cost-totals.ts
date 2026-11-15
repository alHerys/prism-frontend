import type { A5Values, CostComponents } from "../../domain/models";
import { reconcileCostComponents } from "../../domain/cost-components";
import { decimal } from "../../../../shared/kernel/validation";

export const isAmount = (value: string) => {
  try {
    decimal(value);
    return true;
  } catch {
    return false;
  }
};

/** Totals for the figures being edited; none while one of them is not a valid amount. */
export function computedCostTotals(table: CostComponents, knb: string) {
  try {
    return reconcileCostComponents(table, knb);
  } catch {
    return undefined;
  }
}

/** Warnings for the figures being edited; the saved ones while a figure is not a valid amount. */
export function editedWarnings(warnings: () => string[], saved: string[]) {
  try {
    return warnings();
  } catch {
    return saved;
  }
}

/** HPB and HPJ as the table computes them, or blank while it cannot; KNB plays no part. */
export function computedPrices(values: A5Values) {
  if (!values.komponen_biaya) return undefined;
  const totals = computedCostTotals(values.komponen_biaya, "0")?.totals;
  return { hpb: totals?.goods.total ?? "", hpj: totals?.services.total ?? "" };
}
