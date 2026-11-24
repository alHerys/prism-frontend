import { compare, exact, half, plus, text, times, type Exact } from "./exact-decimal";
import type { EstimatePrice, HistoricalItem } from "./models";

export interface EstimateRequest {
  description: string;
  unit: string;
  quantity: string;
}

export interface EstimateAid {
  /** The Referensi Historis the price comes from, in Bank Data OE order. */
  references: HistoricalItem[];
  /** Absent when no reference matches. */
  price?: EstimatePrice;
}

const words = (text: string) => text.toLocaleLowerCase("id-ID").split(/\s+/).filter(Boolean);

/** Harga satuan of a Referensi Historis: Material plus Jasa, an empty price counted as 0. */
export const referencePrice = (item: Pick<HistoricalItem, "material" | "service">) =>
  text(plus(exact(item.material ?? "0"), exact(item.service ?? "0")));

/** Same unit, and an uraian holding every word typed, without regard to capital letters. */
export function matchingReferences(
  references: readonly HistoricalItem[],
  description: string,
  unit: string,
): HistoricalItem[] {
  const wanted = words(description);
  if (!wanted.length) return [];
  return references.filter((item) => {
    if (item.unit !== unit) return false;
    const uraian = item.description.toLocaleLowerCase("id-ID");
    return wanted.every((word) => uraian.includes(word));
  });
}

const middle = (values: readonly Exact[]) => {
  const sorted = [...values].sort(compare);
  const at = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[at] : half(plus(sorted[at - 1], sorted[at]));
};

/**
 * Bantuan Estimasi: Material and Jasa are each the middle value of the matching references, an
 * empty price counted as 0; the harga satuan acuan is their sum and the totals are the quantity
 * times each.
 */
export function estimateAid(
  references: readonly HistoricalItem[],
  request: EstimateRequest,
): EstimateAid {
  const quantity = exact(request.quantity);
  const matched = matchingReferences(references, request.description, request.unit);
  if (!matched.length) return { references: [] };
  const material = middle(matched.map((item) => exact(item.material ?? "0")));
  const service = middle(matched.map((item) => exact(item.service ?? "0")));
  const unitPrice = plus(material, service);
  return {
    references: matched,
    price: {
      material: text(material),
      service: text(service),
      unitPrice: text(unitPrice),
      totalMaterial: text(times(material, quantity)),
      totalService: text(times(service, quantity)),
      total: text(times(unitPrice, quantity)),
    },
  };
}
