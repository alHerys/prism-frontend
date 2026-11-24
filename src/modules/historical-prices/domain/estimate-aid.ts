import { decimal, normalize } from "../../../shared/kernel/validation";
import type { EstimatePrice, HistoricalItem } from "./models";

/**
 * An exact non-negative decimal: value × 10^-places. Sums, halves and products of decimals are
 * exact, so the Bantuan Estimasi needs no rounding.
 */
interface Exact {
  value: bigint;
  places: number;
}

const exact = (text: string): Exact => {
  decimal(text);
  const [whole, fraction = ""] = normalize(text).split(".");
  return { value: BigInt((whole || "0") + fraction), places: fraction.length };
};
const scaled = (a: Exact, places: number) => a.value * 10n ** BigInt(places - a.places);
const plus = (a: Exact, b: Exact): Exact => {
  const places = Math.max(a.places, b.places);
  return { value: scaled(a, places) + scaled(b, places), places };
};
const times = (a: Exact, b: Exact): Exact => ({
  value: a.value * b.value,
  places: a.places + b.places,
});
const half = (a: Exact): Exact =>
  a.value % 2n
    ? { value: a.value * 5n, places: a.places + 1 }
    : { value: a.value / 2n, places: a.places };
const compare = (a: Exact, b: Exact) => {
  const places = Math.max(a.places, b.places);
  const x = scaled(a, places),
    y = scaled(b, places);
  return x < y ? -1 : x > y ? 1 : 0;
};
const text = ({ value, places }: Exact) => {
  const digits = value.toString().padStart(places + 1, "0");
  return normalize(places ? `${digits.slice(0, -places)}.${digits.slice(-places)}` : digits);
};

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
