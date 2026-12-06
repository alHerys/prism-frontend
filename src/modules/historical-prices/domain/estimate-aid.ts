import { compare, exact, half, plus, text, times, type Exact } from "./exact-decimal";
import type { EstimatePrice, HistoricalItem } from "./models";

export interface EstimateRequest {
  description: string;
  unit: string;
  quantity: string;
  /** "Pakai acuan mirip": the Acuan Mirip go into the price with the words' references. */
  useSimilar?: boolean;
}

export interface EstimateAid {
  /**
   * The Referensi Historis the price comes from: the words' in Bank Data OE order, then the Acuan
   * Mirip when they are used.
   */
  references: HistoricalItem[];
  /** The Acuan Mirip among `references`; absent when none is used. */
  similarIds?: string[];
  /** Acuan Mirip found but not used yet; absent when there are none or they are used. */
  similarCandidates?: HistoricalItem[];
  /** Absent when no reference is used. */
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
 * Bantuan Estimasi: Material and Jasa are each the middle value of the references used, an empty
 * price counted as 0; the harga satuan acuan is their sum and the totals are the quantity times
 * each. The references used are those the words match and, once asked for, the Acuan Mirip.
 * `scoreOf` tells how close an uraian means to the words; without it no Acuan Mirip are looked for.
 */
export function estimateAid(
  references: readonly HistoricalItem[],
  request: EstimateRequest,
  scoreOf?: (uraian: string) => number | undefined,
): EstimateAid {
  const quantity = exact(request.quantity);
  const matched = matchingReferences(references, request.description, request.unit);
  const similar = scoreOf
    ? similarReferences(
        request.description,
        matched.length,
        scoredCandidates(references, matched, request.unit, scoreOf),
      )
    : [];
  const used = request.useSimilar ? [...matched, ...similar] : matched;
  const marks = !similar.length
    ? {}
    : request.useSimilar
      ? { similarIds: similar.map((item) => item.id) }
      : { similarCandidates: similar };
  if (!used.length) return { references: [], ...marks };
  const material = middle(used.map((item) => exact(item.material ?? "0")));
  const service = middle(used.map((item) => exact(item.service ?? "0")));
  const unitPrice = plus(material, service);
  return {
    references: used,
    ...marks,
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

/** Every reference of the Satuan Standar the words did not find, with the score of its uraian. */
function scoredCandidates(
  references: readonly HistoricalItem[],
  matched: readonly HistoricalItem[],
  unit: string,
  scoreOf: (uraian: string) => number | undefined,
): SimilarCandidate[] {
  const standard = standardUnit(unit);
  const found = new Set(matched);
  return references.flatMap((item) => {
    if (found.has(item) || standardUnit(item.unit) !== standard) return [];
    const score = scoreOf(item.description);
    return score === undefined ? [] : [{ item, score }];
  });
}

/** A Referensi Historis that may be an Acuan Mirip, with how close its uraian means to the words. */
export interface SimilarCandidate {
  item: HistoricalItem;
  score: number;
}

/** Acuan Mirip top the references up to this many, words and Acuan Mirip together. */
const SIMILAR_UP_TO = 3;
/** The lowest score an Acuan Mirip may have, for now. */
const SIMILAR_THRESHOLD = 0.75;

const SIZE_FOLLOWED = /(\d+(?:[.,/]\d+)?)\s*(?:inci|inch|"|mm|cm)/g;
const SIZE_AFTER_MARK = /(?:dia\.|diameter|ø|dn)\s*(\d+(?:[.,/]\d+)?)/g;

/**
 * The size numbers of a text: a number followed by inci, inch, ", mm (mm2, mm²) or cm, or
 * preceded by dia., diameter, Ø or DN, a decimal comma read as a point. Other numbers, such as
 * K-275 or 1 PC : 3, are not sizes.
 */
export function sizeNumbers(text: string): ReadonlySet<string> {
  const lower = text.toLowerCase();
  return new Set(
    [...lower.matchAll(SIZE_FOLLOWED), ...lower.matchAll(SIZE_AFTER_MARK)].map((match) =>
      match[1].replace(",", "."),
    ),
  );
}

/**
 * The Acuan Mirip for the words typed, given how many references the words `found` and the
 * candidates of the same Satuan Standar that the words did not find. Only when the words found
 * fewer than 3: candidates below the threshold are left out; the rest, grouped by uraian (capital
 * letters aside), come a whole uraian at a time from the highest score, until words and Acuan
 * Mirip make 3 or more. An uraian without every size number of the words is passed over.
 */
export function similarReferences(
  description: string,
  found: number,
  candidates: readonly SimilarCandidate[],
): HistoricalItem[] {
  if (found >= SIMILAR_UP_TO) return [];
  const sizes = [...sizeNumbers(description)];
  const groups = new Map<string, HistoricalItem[]>();
  for (const { item } of candidates
    .filter((candidate) => candidate.score >= SIMILAR_THRESHOLD)
    .sort((a, b) => b.score - a.score)) {
    const uraian = item.description.toLowerCase();
    groups.set(uraian, [...(groups.get(uraian) ?? []), item]);
  }
  const picked: HistoricalItem[] = [];
  let total = found;
  for (const [uraian, members] of groups) {
    if (total >= SIMILAR_UP_TO) break;
    const held = sizeNumbers(uraian);
    if (!sizes.every((size) => held.has(size))) continue;
    picked.push(...members);
    total += members.length;
  }
  return picked;
}
