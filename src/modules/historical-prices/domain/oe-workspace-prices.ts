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
}

/** Bantuan Estimasi per satuan: the matching Referensi Historis and, with any, their price. */
export interface UnitPriceAid {
  references: HistoricalItem[];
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
 * the same Bantuan Estimasi.
 */
export const aidKey = ({ description, unit }: AidRequest) =>
  `${standardUnit(unit)}\u0000${description.toLocaleLowerCase("id-ID").split(/\s+/).filter(Boolean).join(" ")}`;

/** Bantuan Estimasi per satuan from the same Referensi Historis and rule as Kalkulator OE. */
export function unitPriceAid(
  references: readonly HistoricalItem[],
  request: AidRequest,
): UnitPriceAid {
  const found = estimateAid(references, { ...request, quantity: "1" });
  return found.price
    ? {
        references: found.references,
        price: { material: found.price.material, service: found.price.service },
      }
    : { references: found.references };
}

/**
 * One request for each uraian and Satuan Standar of the tree, in reading order. The satuan asked
 * for is the Satuan Standar; the tree keeps the satuan as typed.
 */
export function aidRequests(tree: readonly OeNode[]): AidRequest[] {
  const requests = new Map<string, AidRequest>();
  for (const { node } of oeRows(tree)) {
    if (node.kind !== "item") continue;
    const request = { description: node.description, unit: standardUnit(node.unit ?? "") };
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
      const aid = aids.get(aidKey({ description: node.description, unit: node.unit ?? "" }));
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

/** Types the harga satuan of an Item, or with nothing goes back to its Bantuan Estimasi. */
export function setTypedPrice(
  tree: readonly OeNode[],
  id: string,
  typed: UnitPrice | undefined,
): OeNode[] {
  const node = findWork(tree, id);
  if (!node) throw new DomainError("NOT_FOUND", "Pekerjaan tidak ditemukan.");
  if (node.kind !== "item")
    throw new DomainError("INVALID_TREE", "Harga hanya untuk item pekerjaan.");
  const price = typed && checkedPrice(typed);
  const change = (nodes: readonly OeNode[]): OeNode[] =>
    nodes.map((n) => {
      if (n.id !== id) return { ...n, children: change(n.children) };
      const rest = { ...n };
      delete rest.typed;
      return price ? { ...rest, typed: price } : rest;
    });
  return change(tree);
}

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
