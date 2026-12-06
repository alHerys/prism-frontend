import { DomainError, decimal, normalize, requireText } from "../../../shared/kernel/validation";
import { standardUnit } from "./estimate-aid";

/** OE of a Pengadaan as OE Workspace sees it: Belum ada, Draft, Selesai or Diunggah. */
export type OeStatus = "none" | "draft" | "done" | "uploaded";

/**
 * One row of an OE Workspace: a Kelompok Pekerjaan with its rows, or an Item Pekerjaan. Numbers,
 * prices and sums are worked out from the tree and never kept.
 */
export interface OeNode {
  id: string;
  kind: "group" | "item";
  description: string;
  /** Decimal text, only on an Item Pekerjaan. */
  quantity?: string;
  unit?: string;
  /** Harga satuan the Evaluator typed. */
  typed?: { material: string; service: string };
  /**
   * "Pakai acuan mirip" was pressed: the Item's Bantuan Estimasi uses its Acuan Mirip, until its
   * uraian or Satuan Standar changes.
   */
  useSimilar?: true;
  children: OeNode[];
}

/** The one OE Workspace of a Pengadaan, kept from the first work added until it is deleted. */
export interface OeWorkspaceDraft {
  procurementId: string;
  status: "draft" | "done";
  tree: OeNode[];
  savedAt: string;
  /** The server's revision of the Draft; absent where the Draft stays in the browser. */
  revision?: number;
  /** Selesai: the OE Pengadaan it became. */
  documentId?: string;
  /** Selesai: the harga satuan of each Item, by id, as it was finished. */
  prices?: Record<string, { material: string; service: string }>;
}

/** Where a row goes: under a Kelompok (or at the top when `parentId` is null), at `index`. */
export interface OeSlot {
  parentId: string | null;
  index: number;
}

export interface OeRow {
  node: OeNode;
  number: string;
  depth: number;
  parentId: string | null;
}

const ROMAN: [number, string][] = [
  [1000, "M"],
  [900, "CM"],
  [500, "D"],
  [400, "CD"],
  [100, "C"],
  [90, "XC"],
  [50, "L"],
  [40, "XL"],
  [10, "X"],
  [9, "IX"],
  [5, "V"],
  [4, "IV"],
  [1, "I"],
];
const roman = (n: number) => {
  let out = "";
  for (const [value, letters] of ROMAN)
    while (n >= value) {
      out += letters;
      n -= value;
    }
  return out;
};

/**
 * Every row in reading order with the number its position gives: I, II for the top Kelompok,
 * then 1.1 and 1.2.1 under the first.
 */
export function oeRows(tree: readonly OeNode[]): OeRow[] {
  const rows: OeRow[] = [];
  const walk = (nodes: readonly OeNode[], prefix: string, depth: number, parentId: string | null) =>
    nodes.forEach((node, i) => {
      const number = depth === 0 ? roman(i + 1) : `${prefix}.${i + 1}`;
      rows.push({ node, number, depth, parentId });
      walk(node.children, depth === 0 ? String(i + 1) : number, depth + 1, node.id);
    });
  walk(tree, "", 0, null);
  return rows;
}

export function findWork(tree: readonly OeNode[], id: string): OeNode | undefined {
  for (const node of tree) {
    if (node.id === id) return node;
    const found = findWork(node.children, id);
    if (found) return found;
  }
  return undefined;
}

/** The rows directly under a Kelompok, or the top rows. */
export const rowsUnder = (tree: readonly OeNode[], parentId: string | null) =>
  parentId === null ? tree : (findWork(tree, parentId)?.children ?? []);

/** The number a row at `slot` gets, before it exists. */
export function slotNumber(tree: readonly OeNode[], slot: OeSlot): string {
  if (slot.parentId === null) return roman(slot.index + 1);
  const parent = oeRows(tree).find((row) => row.node.id === slot.parentId);
  if (!parent) return "";
  const prefix =
    parent.depth === 0 ? String(tree.findIndex((n) => n.id === parent.node.id) + 1) : parent.number;
  return `${prefix}.${slot.index + 1}`;
}

/** Below a Kelompok a new row becomes its first row; below an Item it comes right after it. */
export function slotBelow(tree: readonly OeNode[], rowId: string): OeSlot {
  const row = oeRows(tree).find((r) => r.node.id === rowId);
  if (!row) return { parentId: null, index: tree.length };
  if (row.node.kind === "group") return { parentId: row.node.id, index: 0 };
  const siblings = rowsUnder(tree, row.parentId);
  return { parentId: row.parentId, index: siblings.findIndex((s) => s.id === rowId) + 1 };
}

/** A quantity as typed, 2,5 or 2.5, as decimal text. */
function quantityOf(text: string) {
  const value = text.trim().replace(",", ".");
  requireText(value, "Kuantitas");
  decimal(value);
  return normalize(value);
}

function checked(node: OeNode): OeNode {
  requireText(node.description, "Uraian pekerjaan");
  const description = node.description.trim();
  if (node.kind === "group") {
    if (node.typed) throw new DomainError("INVALID_TREE", "Harga hanya untuk item pekerjaan.");
    return { ...node, description };
  }
  requireText(node.unit ?? "", "Satuan");
  if (node.typed) {
    decimal(node.typed.material);
    decimal(node.typed.service);
  }
  return {
    ...node,
    description,
    quantity: quantityOf(node.quantity ?? ""),
    unit: node.unit!.trim(),
  };
}

export interface NewWork {
  kind: OeNode["kind"];
  description: string;
  quantity?: string;
  unit?: string;
}

/** A new row from what the Evaluator typed; an Item needs its kuantitas and satuan. */
export function newWork(id: string, input: NewWork): OeNode {
  const base = { id, kind: input.kind, description: input.description, children: [] };
  return checked(
    input.kind === "item"
      ? { ...base, quantity: input.quantity ?? "", unit: input.unit ?? "" }
      : base,
  );
}

const ITEM_IN_GROUP = "Item pekerjaan harus berada di dalam kelompok.";

/** Puts `node` at `slot`. The top holds only Kelompok, and only a Kelompok holds rows. */
export function insertWork(tree: readonly OeNode[], slot: OeSlot, node: OeNode): OeNode[] {
  if (slot.parentId === null) {
    if (node.kind !== "group") throw new DomainError("INVALID_TREE", ITEM_IN_GROUP);
    return place([...tree], slot.index, node);
  }
  const parent = findWork(tree, slot.parentId);
  if (!parent) throw new DomainError("NOT_FOUND", "Kelompok tidak ditemukan.");
  if (parent.kind !== "group") throw new DomainError("INVALID_TREE", ITEM_IN_GROUP);
  return mapWork(tree, slot.parentId, (n) => ({
    ...n,
    children: place([...n.children], slot.index, node),
  }));
}

function place(list: OeNode[], index: number, node: OeNode) {
  if (index < 0 || index > list.length)
    throw new DomainError("INVALID_TREE", "Posisi pekerjaan tidak tersedia.");
  list.splice(index, 0, node);
  return list;
}

function mapWork(tree: readonly OeNode[], id: string, change: (n: OeNode) => OeNode): OeNode[] {
  return tree.map((n) =>
    n.id === id ? change(n) : { ...n, children: mapWork(n.children, id, change) },
  );
}

/**
 * Changes the uraian, and for an Item its kuantitas and satuan. A new uraian or Satuan Standar
 * undoes Pakai acuan mirip; a new kuantitas does not.
 */
export function updateWork(
  tree: readonly OeNode[],
  id: string,
  patch: Partial<Pick<OeNode, "description" | "quantity" | "unit">>,
): OeNode[] {
  if (!findWork(tree, id)) throw new DomainError("NOT_FOUND", "Pekerjaan tidak ditemukan.");
  return mapWork(tree, id, (n) => {
    const next = checked({
      ...n,
      description: patch.description ?? n.description,
      ...(n.kind === "item"
        ? { quantity: patch.quantity ?? n.quantity, unit: patch.unit ?? n.unit }
        : {}),
    });
    if (
      next.useSimilar &&
      (next.description !== n.description ||
        standardUnit(next.unit ?? "") !== standardUnit(n.unit ?? ""))
    )
      delete next.useSimilar;
    return next;
  });
}

/**
 * A whole tree as kept: Kelompok only at the top, rows only under a Kelompok, and every row as
 * `newWork` would make it. Ids are unique.
 */
export function checkedTree(tree: readonly OeNode[]): OeNode[] {
  const ids = new Set<string>();
  const walk = (nodes: readonly OeNode[], top: boolean): OeNode[] =>
    nodes.map((node) => {
      if (top && node.kind !== "group") throw new DomainError("INVALID_TREE", ITEM_IN_GROUP);
      if (node.kind === "item" && node.children.length)
        throw new DomainError("INVALID_TREE", ITEM_IN_GROUP);
      if (!node.id || ids.has(node.id))
        throw new DomainError("INVALID_TREE", "Pekerjaan ganda di OE.");
      ids.add(node.id);
      return { ...checked(node), children: walk(node.children, false) };
    });
  return walk(tree, true);
}

/** Removes a row; a Kelompok goes with everything inside it. */
export function removeWork(tree: readonly OeNode[], id: string): OeNode[] {
  return tree
    .filter((n) => n.id !== id)
    .map((n) => ({ ...n, children: removeWork(n.children, id) }));
}

/** An OE file of the Pengadaan, as far as its status needs. */
interface OeFile {
  id?: string;
  procurementId?: string;
  kind: string;
  removedAt?: string;
  supersededBy?: string;
}

/**
 * Diunggah when the Pengadaan has a current OE file, Selesai when that file is the OE its
 * Workspace finished. Otherwise a Draft is Draft; a finished OE that was removed leaves Belum ada.
 */
export function oeStatusOf(
  procurementId: string,
  drafts: readonly OeWorkspaceDraft[],
  documents: readonly OeFile[],
): OeStatus {
  const draft = drafts.find((d) => d.procurementId === procurementId);
  const current = documents.find(
    (d) => d.procurementId === procurementId && d.kind === "OE" && !d.removedAt && !d.supersededBy,
  );
  if (current)
    return draft?.status === "done" && draft.documentId === current.id ? "done" : "uploaded";
  return draft?.status === "draft" ? "draft" : "none";
}

/** Harga satuan Material and Jasa of an Item as an OE file prints it; an absent side stays empty. */
export interface OePrice {
  material?: string;
  service?: string;
}

/** One printed line of an OE file: a Kelompok Pekerjaan or an Item Pekerjaan, with its number. */
export interface OeSheetLine {
  kind: OeNode["kind"];
  number: string;
  /** 0 for a top Kelompok. */
  depth: number;
  description: string;
  quantity?: string;
  unit?: string;
  price?: OePrice;
}

/** What "Ekspor Excel" writes: the kop of the Pengadaan and every line of its OE. */
export interface OeWorkbook {
  procurement: { name: string; number: string; functionName: string };
  status: "draft" | "done";
  lines: OeSheetLine[];
}

/** Typed harga satuan of an Item; an empty side is not a price. */
export function typedPrice(node: OeNode): OePrice | undefined {
  if (!node.typed) return undefined;
  const side = (text: string) => {
    const value = text.trim().replace(",", ".");
    if (!value) return undefined;
    decimal(value);
    return normalize(value);
  };
  const material = side(node.typed.material);
  const service = side(node.typed.service);
  if (material === undefined && service === undefined) return undefined;
  return {
    ...(material === undefined ? {} : { material }),
    ...(service === undefined ? {} : { service }),
  };
}

/**
 * The OE of a Pengadaan as a file prints it, from a checked tree. Prices come from `priceOf`; an
 * Item without one keeps empty price cells.
 */
export function oeWorkbook(
  procurement: OeWorkbook["procurement"],
  status: OeStatus,
  tree: readonly OeNode[],
  priceOf: (node: OeNode) => OePrice | undefined = typedPrice,
): OeWorkbook {
  return {
    procurement: {
      name: procurement.name,
      number: procurement.number,
      functionName: procurement.functionName,
    },
    status: status === "done" ? "done" : "draft",
    lines: oeRows(checkedTree(tree)).map(({ node, number, depth }) => {
      const base = { kind: node.kind, number, depth, description: node.description };
      if (node.kind === "group") return base;
      const price = printedPrice(priceOf(node));
      return {
        ...base,
        quantity: node.quantity,
        unit: node.unit,
        ...(price ? { price } : {}),
      };
    }),
  };
}

/**
 * A harga satuan as an OE prints it: a side of 0 stays empty, as an OE leaves the Material of an
 * Item with only Jasa empty, so the file carries no Komponen Item for it.
 */
function printedPrice(price: OePrice | undefined): OePrice | undefined {
  if (!price) return undefined;
  const side = (value: string | undefined) =>
    value === undefined || /^0*(\.0*)?$/.test(normalize(value)) ? undefined : value;
  const material = side(price.material);
  const service = side(price.service);
  if (material === undefined && service === undefined) return undefined;
  return {
    ...(material === undefined ? {} : { material }),
    ...(service === undefined ? {} : { service }),
  };
}

/** The file name of an exported OE: its Pengadaan number. */
export const oeWorkbookFileName = (number: string) =>
  `OE-${number.trim().replace(/[^\w.-]+/g, "-") || "Pengadaan"}.xlsx`;
