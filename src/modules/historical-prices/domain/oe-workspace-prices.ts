import { DomainError, decimal, normalize } from "../../../shared/kernel/validation";
import { estimateAid, standardUnit } from "./estimate-aid";
import { exact, plus, text, times, type Exact } from "./exact-decimal";
import type { HistoricalItem } from "./models";
import { checkedTree, findWork, oeRows, type OeNode, type OeRow } from "./oe-workspace";

/** Harga satuan Material and Jasa, as decimal text. */
export interface UnitPrice {
  material: string;
  service: string;
}

/**
 * The uraian and satuan an Item asks a Bantuan Estimasi for; its quantity plays no part. The satuan
 * may be as typed: the Bantuan Estimasi is that of its Satuan Standar.
 */
export interface AidRequest {
  description: string;
  unit: string;
  /** "Pakai acuan mirip" was pressed for the Item: its Acuan Mirip go into the price. */
  useSimilar?: boolean;
}

/**
 * Bantuan Estimasi per satuan: the Referensi Historis the price comes from, the words' and once
 * used the Acuan Mirip, and with any, their price.
 */
export interface UnitPriceAid {
  references: HistoricalItem[];
  /** The Acuan Mirip among `references`; absent when none is used. */
  similarIds?: string[];
  /** Acuan Mirip found and not used yet; absent when there are none. */
  similarCandidates?: HistoricalItem[];
  /** The search by meaning failed; absent when it did not. */
  similarUnavailable?: true;
  price?: UnitPrice;
}

/** Jumlah harga: quantity × harga satuan, or the sum of a Kelompok. */
export interface Amount {
  material: string;
  service: string;
  total: string;
}

export interface PricedRow extends OeRow {
  /** An Item's Bantuan Estimasi; absent for a Kelompok, and while it is not known yet. */
  aid?: UnitPriceAid;
  /** The harga satuan an Item uses: typed by the Evaluator, otherwise its Bantuan Estimasi. */
  price?: UnitPrice;
  typed: boolean;
  /** Absent for an Item without harga and for a Kelompok without any Item priced. */
  amount?: Amount;
}

export interface PricedOe {
  rows: PricedRow[];
  /** Total OE sementara: every priced Item. */
  total: string;
  /** "x dari y item dihitung". */
  priced: number;
  items: number;
}

/**
 * Uraian that differ only in capital letters or spaces, with satuan of the same Satuan Standar, get
 * the same Bantuan Estimasi, one with the Acuan Mirip used and one without.
 */
export const aidKey = ({ description, unit, useSimilar }: AidRequest) =>
  `${standardUnit(unit)}\u0000${description.toLocaleLowerCase("id-ID").split(/\s+/).filter(Boolean).join(" ")}\u0000${useSimilar ? "mirip" : ""}`;

/**
 * The Bantuan Estimasi per satuan an estimate of one satuan gives, leaving out the Acuan Mirip it
 * has none of.
 */
export function unitPriceAidOf({
  references,
  similarIds = [],
  similarCandidates = [],
  similarUnavailable = false,
  price,
}: {
  references: HistoricalItem[];
  similarIds?: string[] | undefined;
  similarCandidates?: HistoricalItem[] | undefined;
  similarUnavailable?: boolean;
  price?: UnitPrice | undefined;
}): UnitPriceAid {
  return {
    references,
    ...(similarIds.length ? { similarIds } : {}),
    ...(similarCandidates.length ? { similarCandidates } : {}),
    ...(similarUnavailable ? { similarUnavailable } : {}),
    ...(price ? { price: { material: price.material, service: price.service } } : {}),
  };
}

/**
 * Bantuan Estimasi per satuan from the same Referensi Historis and rule as Kalkulator OE.
 * `scoreOf` tells how close an uraian means to the words; without it no Acuan Mirip are looked for.
 */
export const unitPriceAid = (
  references: readonly HistoricalItem[],
  request: AidRequest,
  scoreOf?: (uraian: string) => number | undefined,
) => unitPriceAidOf(estimateAid(references, { ...request, quantity: "1" }, scoreOf));

/**
 * What an Item asks its Bantuan Estimasi for: its uraian and Satuan Standar, with the Acuan Mirip
 * once it uses them. The tree keeps the satuan as typed.
 */
const aidRequestOf = (item: OeNode): AidRequest => ({
  description: item.description,
  unit: standardUnit(item.unit ?? ""),
  ...(item.useSimilar ? { useSimilar: true } : {}),
});

/** One request for each Bantuan Estimasi the Items of the tree ask for, in reading order. */
export function aidRequests(tree: readonly OeNode[]): AidRequest[] {
  const requests = new Map<string, AidRequest>();
  for (const { node } of oeRows(tree)) {
    if (node.kind !== "item") continue;
    const request = aidRequestOf(node);
    if (!requests.has(aidKey(request))) requests.set(aidKey(request), request);
  }
  return [...requests.values()];
}

const ZERO: Exact = { value: 0n, places: 0 };
interface Sum {
  material: Exact;
  service: Exact;
}
const amountOf = ({ material, service }: Sum): Amount => ({
  material: text(material),
  service: text(service),
  total: text(plus(material, service)),
});

/**
 * Prices the tree: each Item from its typed harga, from the harga it was finished with, or from
 * its Bantuan Estimasi; each Kelompok as the sum of its rows. Nothing here is kept; the tree holds
 * only typed prices.
 */
export function pricedOe(
  tree: readonly OeNode[],
  aids: ReadonlyMap<string, UnitPriceAid>,
  finished?: Readonly<Record<string, UnitPrice>>,
): PricedOe {
  const rows: PricedRow[] = oeRows(tree).map((row) => ({ ...row, typed: false }));
  const byId = new Map(rows.map((row) => [row.node.id, row]));
  let priced = 0;
  let items = 0;
  /** Prices a row and gives its sum, or nothing when no Item below it has a price. */
  const walk = (node: OeNode): Sum | undefined => {
    const row = byId.get(node.id)!;
    if (node.kind === "item") {
      items++;
      const aid = aids.get(aidKey(aidRequestOf(node)));
      if (aid) row.aid = aid;
      row.typed = Boolean(node.typed);
      const price = node.typed ?? finished?.[node.id] ?? aid?.price;
      if (!price) return undefined;
      priced++;
      row.price = { ...price };
      const quantity = exact(node.quantity ?? "0");
      const sum = {
        material: times(exact(price.material), quantity),
        service: times(exact(price.service), quantity),
      };
      row.amount = amountOf(sum);
      return sum;
    }
    const sums = node.children.map(walk).filter((s): s is Sum => Boolean(s));
    if (!sums.length) return undefined;
    const sum = sums.reduce((a, b) => ({
      material: plus(a.material, b.material),
      service: plus(a.service, b.service),
    }));
    row.amount = amountOf(sum);
    return sum;
  };
  const total = tree
    .map(walk)
    .reduce<Exact>((all, sum) => (sum ? plus(all, plus(sum.material, sum.service)) : all), ZERO);
  return { rows, total: text(total), priced, items };
}

/** A typed harga, checked: decimal text for Material and Jasa. */
export function checkedPrice(price: UnitPrice): UnitPrice {
  decimal(price.material);
  decimal(price.service);
  return { material: normalize(price.material), service: normalize(price.service) };
}

/** Changes the harga of one Item of the tree; a Kelompok has none. */
function changeItem(
  tree: readonly OeNode[],
  id: string,
  change: (item: OeNode) => OeNode,
): OeNode[] {
  const node = findWork(tree, id);
  if (!node) throw new DomainError("NOT_FOUND", "Pekerjaan tidak ditemukan.");
  if (node.kind !== "item")
    throw new DomainError("INVALID_TREE", "Harga hanya untuk item pekerjaan.");
  const walk = (nodes: readonly OeNode[]): OeNode[] =>
    nodes.map((n) => (n.id === id ? change(n) : { ...n, children: walk(n.children) }));
  return walk(tree);
}

/** Types the harga satuan of an Item, or with nothing goes back to its Bantuan Estimasi. */
export function setTypedPrice(
  tree: readonly OeNode[],
  id: string,
  typed: UnitPrice | undefined,
): OeNode[] {
  const price = typed && checkedPrice(typed);
  return changeItem(tree, id, (item) => {
    const rest = { ...item };
    delete rest.typed;
    return price ? { ...rest, typed: price } : rest;
  });
}

/**
 * "Pakai acuan mirip": the Item's Bantuan Estimasi uses its Acuan Mirip from now on. A typed harga
 * still comes first.
 */
export const acceptSimilar = (tree: readonly OeNode[], id: string) =>
  changeItem(tree, id, (item) => ({ ...item, useSimilar: true }));

/** A harga as typed, "600.000" or "Rp 1.250,5", as decimal text; empty is 0. */
export function typedAmount(value: string): string {
  const plain = value.replace(/rp/i, "").replace(/\s/g, "").replace(/\./g, "").replace(",", ".");
  if (!plain) return "0";
  try {
    decimal(plain);
  } catch {
    throw new DomainError("INVALID_VALUE", "Isi dengan angka, misalnya 600.000");
  }
  return normalize(plain);
}

/** What "Selesaikan OE" keeps: the checked tree and the harga satuan of each Item. */
export interface FinishedOe {
  tree: OeNode[];
  prices: Record<string, UnitPrice>;
}

/**
 * The OE as Selesaikan OE takes it, with `prices` as the table shows them. Refused without any
 * Item Pekerjaan or while an Item has no harga.
 */
export function finishedOe(
  tree: readonly OeNode[],
  prices: Readonly<Record<string, UnitPrice | undefined>>,
): FinishedOe {
  const checked = checkedTree(tree);
  const kept: Record<string, UnitPrice> = {};
  for (const { node } of oeRows(checked)) {
    if (node.kind !== "item") continue;
    const price = prices[node.id];
    if (!price) throw new DomainError("OE_UNPRICED", "Semua Item Pekerjaan harus punya harga.");
    kept[node.id] = checkedPrice(price);
  }
  if (!Object.keys(kept).length)
    throw new DomainError("OE_UNPRICED", "OE belum punya Item Pekerjaan.");
  return { tree: checked, prices: kept };
}
