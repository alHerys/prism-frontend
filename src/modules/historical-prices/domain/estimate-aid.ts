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

/**
 * Satuan Standar and the spellings taken as the same satuan, spaces at either end left out. Any
 * other spelling is a Satuan Standar of its own; bh, Ea, pcs, unit, buah, m and m' stay apart.
 */
const SATUAN_STANDAR: Readonly<Record<string, readonly string[]>> = {
  "m²": ["m2", "M2", "m²"],
  "m³": ["m3", "M3", "m³"],
  kg: ["kg", "Kg", "KG"],
  l: ["ltr", "liter", "l", "L"],
  ls: ["ls", "Ls", "LS"],
};
const STANDARD_OF = new Map(
  Object.entries(SATUAN_STANDAR).flatMap(([standard, spellings]) =>
    spellings.map((spelling) => [spelling, standard] as const),
  ),
);

/**
 * The Satuan Standar of a satuan as written, spaces at either end left out; a spelling outside the
 * list stays as it is otherwise.
 */
export const standardUnit = (unit: string) => {
  const spelling = unit.trim();
  return STANDARD_OF.get(spelling) ?? spelling;
};

type Priced = Pick<HistoricalItem, "material" | "service">;
const unitPriceOf = (item: Priced) => plus(exact(item.material ?? "0"), exact(item.service ?? "0"));

/** Harga satuan of a Referensi Historis: Material plus Jasa, an empty price counted as 0. */
export const referencePrice = (item: Priced) => text(unitPriceOf(item));

/**
 * The lowest and highest harga satuan of the references, each Material plus Jasa with an empty
 * price counted as 0. Absent when there are none.
 */
export function priceRange(references: readonly Priced[]) {
  const prices = references.map(unitPriceOf).sort(compare);
  if (!prices.length) return undefined;
  return { lowest: text(prices[0]), highest: text(prices[prices.length - 1]) };
}

const isDigit = (char: string | undefined) => char !== undefined && char >= "0" && char <= "9";
const isSeparator = (char: string | undefined) => char === "," || char === ".";

/**
 * Whether `uraian` holds `word`. A word starting with a digit only matches where no digit, nor a
 * "," or "." right after a digit, comes before it; a word ending with a digit only matches where no
 * digit, nor a "," or "." right before a digit, comes after it. So "4" is not found in "14", "40",
 * "4,5" or "4.000", while an end that is a letter may sit inside a longer word.
 */
function holdsWord(uraian: string, word: string) {
  const startsWithDigit = isDigit(word[0]);
  const endsWithDigit = isDigit(word[word.length - 1]);
  for (let at = uraian.indexOf(word); at >= 0; at = uraian.indexOf(word, at + 1)) {
    const before = uraian[at - 1];
    const after = uraian[at + word.length];
    if (startsWithDigit && (isDigit(before) || (isSeparator(before) && isDigit(uraian[at - 2]))))
      continue;
    if (
      endsWithDigit &&
      (isDigit(after) || (isSeparator(after) && isDigit(uraian[at + word.length + 1])))
    )
      continue;
    return true;
  }
  return false;
}

/** Same Satuan Standar, and an uraian holding every word typed, without regard to capital letters. */
export function matchingReferences(
  references: readonly HistoricalItem[],
  description: string,
  unit: string,
): HistoricalItem[] {
  const wanted = words(description);
  if (!wanted.length) return [];
  const standard = standardUnit(unit);
  return references.filter((item) => {
    if (standardUnit(item.unit) !== standard) return false;
    const uraian = item.description.toLocaleLowerCase("id-ID");
    return wanted.every((word) => holdsWord(uraian, word));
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
