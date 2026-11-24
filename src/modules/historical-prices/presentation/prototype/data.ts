// PROTOTYPE — throwaway. In-memory synthetic data for the Bank Data OE prototype.
// Four variants of the Bank Data OE page, OE Workspace and one Kalkulator OE, on /bank?variant=.

export type OeStatus = "none" | "draft" | "done" | "uploaded";

export const oeStatusLabel: Record<OeStatus, string> = {
  none: "Belum ada",
  draft: "Draft",
  done: "Selesai",
  uploaded: "Diunggah",
};

export const oeStatusTone: Record<OeStatus, "neutral" | "warning" | "success" | "info"> = {
  none: "neutral",
  draft: "warning",
  done: "success",
  uploaded: "info",
};

/** One Referensi Historis in Bank Data OE. Empty Material or Jasa stays empty. */
export interface Reference {
  id: string;
  source: string;
  year: string;
  functionName: string;
  description: string;
  unit: string;
  material?: number;
  service?: number;
}

const ref = (
  id: string,
  source: string,
  year: string,
  functionName: string,
  description: string,
  unit: string,
  material?: number,
  service?: number,
): Reference => ({ id, source, year, functionName, description, unit, material, service });

export const REFERENCES: Reference[] = [
  ref(
    "r1",
    "OE-Historis-2024.xlsx",
    "2024",
    "Asset Operation Kalimantan",
    "Pengecatan tangki timbun",
    "m²",
    55000,
    30000,
  ),
  ref(
    "r2",
    "OE-Historis-2025.xlsx",
    "2025",
    "Supply & Distribution Kalimantan",
    "Pengecatan tangki",
    "m²",
    60000,
    30000,
  ),
  ref(
    "r3",
    "OE-Historis-2026.xlsx",
    "2026",
    "Asset Operation Kalimantan",
    "Pengecatan ulang tangki",
    "m²",
    65000,
    30000,
  ),
  ref(
    "r4",
    "OE-Historis-2025.xlsx",
    "2025",
    "Supply & Distribution Kalimantan",
    "Pengecatan pagar",
    "m²",
    25000,
    15000,
  ),
  ref(
    "r5",
    "OE-Historis-2024.xlsx",
    "2024",
    "Asset Operation Kalimantan",
    "Pengecatan tangki (lis)",
    "m",
    18000,
    9000,
  ),
  ref(
    "r6",
    "OE-Historis-2024.xlsx",
    "2024",
    "Asset Operation Kalimantan",
    "Mobilisasi dan demobilisasi peralatan",
    "Ls",
    undefined,
    12500000,
  ),
  ref(
    "r7",
    "OE-Terminal-2025.xlsx",
    "2025",
    "Distribution Reliability & Engineering Kalimantan",
    "Mobilisasi dan demobilisasi",
    "Ls",
    undefined,
    15000000,
  ),
  ref(
    "r8",
    "OE-Historis-2026.xlsx",
    "2026",
    "Asset Operation Kalimantan",
    "Mobilisasi dan demobilisasi alat berat",
    "Ls",
    2000000,
    18000000,
  ),
  ref(
    "r9",
    "OE-Pipa-2024.xlsx",
    "2024",
    "Distribution Reliability & Engineering Kalimantan",
    "Penggantian pipa 4 inch",
    "m",
    450000,
    120000,
  ),
  ref(
    "r10",
    "OE-Pipa-2025.xlsx",
    "2025",
    "Supply & Distribution Kalimantan",
    "Penggantian pipa baja 4 inch",
    "m",
    480000,
    125000,
  ),
  ref(
    "r11",
    "OE-Pipa-2025.xlsx",
    "2025",
    "Supply & Distribution Kalimantan",
    "Penggantian pipa 6 inch",
    "m",
    720000,
    150000,
  ),
  ref(
    "r12",
    "OE-Terminal-2025.xlsx",
    "2025",
    "Distribution Reliability & Engineering Kalimantan",
    "Pelapisan antikarat",
    "m²",
    85000,
    40000,
  ),
  ref(
    "r13",
    "OE-Genset-2024.xlsx",
    "2024",
    "Asset Operation Kalimantan",
    "Pengadaan genset 500 kVA",
    "unit",
    980000000,
    undefined,
  ),
  ref(
    "r14",
    "OE-Genset-2025.xlsx",
    "2025",
    "HSSE Kalimantan",
    "Pengadaan genset 500 kVA silent",
    "unit",
    1040000000,
    undefined,
  ),
  ref(
    "r15",
    "OE-Genset-2024.xlsx",
    "2024",
    "Asset Operation Kalimantan",
    "Pemasangan genset",
    "Ls",
    15000000,
    42000000,
  ),
  ref(
    "r16",
    "OE-Genset-2025.xlsx",
    "2025",
    "HSSE Kalimantan",
    "Pemasangan genset dan panel",
    "Ls",
    18000000,
    47000000,
  ),
  ref(
    "r17",
    "OE-Genset-2024.xlsx",
    "2024",
    "Asset Operation Kalimantan",
    "Instalasi kabel daya",
    "m",
    310000,
    45000,
  ),
  ref(
    "r18",
    "OE-Genset-2025.xlsx",
    "2025",
    "HSSE Kalimantan",
    "Instalasi kabel daya NYY",
    "m",
    335000,
    50000,
  ),
  ref(
    "r19",
    "OE-Genset-2025.xlsx",
    "2025",
    "HSSE Kalimantan",
    "Uji fungsi genset",
    "Ls",
    undefined,
    8500000,
  ),
  ref(
    "r20",
    "OE-Terminal-2025.xlsx",
    "2025",
    "Distribution Reliability & Engineering Kalimantan",
    "Pembersihan saluran drainase",
    "m",
    0,
    35000,
  ),
];

export const UNITS = ["m²", "m", "Ls", "unit", "titik", "m³", "kg"];

const words = (text: string) => text.toLocaleLowerCase("id-ID").split(/\s+/).filter(Boolean);

/** Referensi Historis with the same unit whose uraian holds every searched word. */
export function findReferences(description: string, unit: string): Reference[] {
  const wanted = words(description);
  if (!wanted.length) return [];
  return REFERENCES.filter((r) => {
    if (r.unit !== unit) return false;
    const text = r.description.toLocaleLowerCase("id-ID");
    return wanted.every((w) => text.includes(w));
  });
}

const middle = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const half = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
};

export interface UnitPrice {
  material: number;
  service: number;
}

/** Bantuan Estimasi: middle value of Material and of Jasa, empty counted as 0. */
export function estimateUnitPrice(refs: Reference[]): UnitPrice | undefined {
  if (!refs.length) return undefined;
  return {
    material: middle(refs.map((r) => r.material ?? 0)),
    service: middle(refs.map((r) => r.service ?? 0)),
  };
}

export const rupiah = (value: number | undefined) =>
  value === undefined ? "–" : `Rp${Math.round(value).toLocaleString("id-ID")}`;

/* ---------------- OE Workspace tree ---------------- */

export interface OeNode {
  id: string;
  kind: "group" | "item";
  description: string;
  quantity?: number;
  unit?: string;
  /** Harga satuan the Evaluator typed; overrides Bantuan Estimasi. */
  typed?: UnitPrice;
  children: OeNode[];
}

let counter = 0;
export const newId = () => `n${++counter}`;

const item = (description: string, quantity: number, unit: string, typed?: UnitPrice): OeNode => ({
  id: newId(),
  kind: "item",
  description,
  quantity,
  unit,
  typed,
  children: [],
});
const group = (description: string, children: OeNode[]): OeNode => ({
  id: newId(),
  kind: "group",
  description,
  children,
});

export function sampleDraft(): OeNode[] {
  return [
    group("PEKERJAAN PERSIAPAN", [
      item("Mobilisasi dan demobilisasi", 1, "Ls"),
      item("Pembersihan area kerja", 1, "Ls"),
    ]),
    group("PEKERJAAN PEMELIHARAAN TANGKI", [
      item("Pengecatan tangki", 450, "m²"),
      group("Perbaikan pipa", [
        item("Penggantian pipa 4 inch", 24, "m"),
        item("Pengelasan sambungan pipa", 16, "titik"),
      ]),
      item("Pelapisan antikarat dinding tangki", 450, "m²", { material: 82000, service: 38000 }),
    ]),
  ];
}

export function sampleDone(): OeNode[] {
  return [
    group("PENGADAAN DAN PEMASANGAN", [
      item("Pengadaan genset 500 kVA", 1, "unit"),
      item("Pemasangan genset", 1, "Ls"),
      item("Instalasi kabel daya", 120, "m"),
    ]),
    group("PENGUJIAN", [item("Uji fungsi genset", 1, "Ls")]),
  ];
}

export interface PricedNode {
  node: OeNode;
  number: string;
  depth: number;
  parentId: string | null;
  refs: Reference[];
  price?: UnitPrice;
  typed: boolean;
  material?: number;
  service?: number;
  total?: number;
}

const roman = (n: number) =>
  ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"][n - 1] ?? String(n);

/** Flattens the tree with numbers that follow the parent: I, 1.1, 1.2.1 … */
export function flatten(nodes: OeNode[]): PricedNode[] {
  const out: PricedNode[] = [];
  const walk = (list: OeNode[], prefix: string, depth: number, parentId: string | null) => {
    list.forEach((node, i) => {
      const number = depth === 0 ? roman(i + 1) : `${prefix}.${i + 1}`;
      const childPrefix = depth === 0 ? String(i + 1) : number;
      const entry: PricedNode = { node, number, depth, parentId, refs: [], typed: false };
      out.push(entry);
      if (node.kind === "item") {
        entry.refs = findReferences(node.description, node.unit ?? "");
        entry.typed = Boolean(node.typed);
        entry.price = node.typed ?? estimateUnitPrice(entry.refs);
        if (entry.price) {
          const q = node.quantity ?? 0;
          entry.material = entry.price.material * q;
          entry.service = entry.price.service * q;
          entry.total = entry.material + entry.service;
        }
      } else {
        walk(node.children, childPrefix, depth + 1, node.id);
        const kids = out.filter((e) => e.parentId === node.id);
        const sum = (pick: (e: PricedNode) => number | undefined) =>
          kids.reduce((s, e) => s + (pick(e) ?? 0), 0);
        entry.material = sum((e) => e.material);
        entry.service = sum((e) => e.service);
        entry.total = sum((e) => e.total);
      }
    });
  };
  walk(nodes, "", 0, null);
  return out;
}

export function summary(rows: PricedNode[]) {
  const items = rows.filter((r) => r.node.kind === "item");
  const priced = items.filter((r) => r.price);
  const total = rows.filter((r) => r.depth === 0).reduce((s, r) => s + (r.total ?? 0), 0);
  return { items: items.length, priced: priced.length, total };
}

/** Puts a node under `parentId` (null = top level) at `index`, returning a new tree. */
export function insertNode(
  nodes: OeNode[],
  parentId: string | null,
  index: number,
  node: OeNode,
): OeNode[] {
  if (parentId === null) {
    const next = [...nodes];
    next.splice(index, 0, node);
    return next;
  }
  return nodes.map((n) =>
    n.id === parentId
      ? { ...n, children: insertNode(n.children, null, index, node) }
      : { ...n, children: insertNode(n.children, parentId, index, node) },
  );
}

export function updateNode(nodes: OeNode[], id: string, patch: Partial<OeNode>): OeNode[] {
  return nodes.map((n) =>
    n.id === id ? { ...n, ...patch } : { ...n, children: updateNode(n.children, id, patch) },
  );
}

export function findNode(nodes: OeNode[], id: string): OeNode | undefined {
  for (const n of nodes) {
    if (n.id === id) return n;
    const found = findNode(n.children, id);
    if (found) return found;
  }
  return undefined;
}

export function childrenOf(nodes: OeNode[], parentId: string | null): OeNode[] {
  return parentId === null ? nodes : (findNode(nodes, parentId)?.children ?? []);
}

/** Where a new row lands when added "below" a row: same parent, right after it. */
export function slotAfter(rows: PricedNode[], tree: OeNode[], rowId: string) {
  const row = rows.find((r) => r.node.id === rowId);
  if (!row) return { parentId: null as string | null, index: tree.length };
  // Below an open group, the new row becomes its first child.
  if (row.node.kind === "group" && row.depth >= 0) return { parentId: row.node.id, index: 0 };
  const siblings = childrenOf(tree, row.parentId);
  return { parentId: row.parentId, index: siblings.findIndex((s) => s.id === rowId) + 1 };
}

/** Number the new row would get, before it exists. */
export function previewNumber(
  rows: PricedNode[],
  tree: OeNode[],
  parentId: string | null,
  index: number,
) {
  if (parentId === null) return roman(index + 1);
  const parent = rows.find((r) => r.node.id === parentId);
  if (!parent) return "";
  const prefix =
    parent.depth === 0
      ? String(rows.filter((r) => r.depth === 0).indexOf(parent) + 1)
      : parent.number;
  void tree;
  return `${prefix}.${index + 1}`;
}

/* ---------------- Historical documents ---------------- */

export interface HistoricalDoc {
  id: string;
  name: string;
  state: "published" | "confirmed" | "draft";
  functionName?: string;
  period?: string;
}

export const INITIAL_DOCS: HistoricalDoc[] = [
  {
    id: "d1",
    name: "OE-Historis-2024.xlsx",
    state: "published",
    functionName: "Asset Operation Kalimantan",
    period: "2024",
  },
  {
    id: "d2",
    name: "OE-Historis-2025.xlsx",
    state: "published",
    functionName: "Supply & Distribution Kalimantan",
    period: "2025",
  },
  {
    id: "d3",
    name: "OE-Historis-2026.xlsx",
    state: "published",
    functionName: "Asset Operation Kalimantan",
    period: "2026",
  },
  {
    id: "d4",
    name: "OE-Pipa-2024.xlsx",
    state: "published",
    functionName: "Distribution Reliability & Engineering Kalimantan",
    period: "2024",
  },
  {
    id: "d5",
    name: "OE-Pipa-2025.xlsx",
    state: "published",
    functionName: "Supply & Distribution Kalimantan",
    period: "2025",
  },
  {
    id: "d6",
    name: "OE-Genset-2024.xlsx",
    state: "published",
    functionName: "Asset Operation Kalimantan",
    period: "2024",
  },
  {
    id: "d7",
    name: "OE-Genset-2025.xlsx",
    state: "published",
    functionName: "HSSE Kalimantan",
    period: "2025",
  },
  {
    id: "d8",
    name: "OE-Terminal-2025.xlsx",
    state: "confirmed",
    functionName: "Distribution Reliability & Engineering Kalimantan",
    period: "2025",
  },
  { id: "d9", name: "OE-Dermaga-2023.xlsx", state: "draft" },
];

/* ---------------- Pengadaan in the prototype ---------------- */

export interface ProtoProcurement {
  id: string;
  name: string;
  number: string;
  functionName: string;
  status: OeStatus;
  tree: OeNode[];
  updatedAt?: string;
}

/** OE status per Pengadaan number of the synthetic set; anything else starts without OE. */
export const STATUS_BY_NUMBER: Record<string, OeStatus> = {
  "PRC-2026-033": "uploaded",
  "PRC-2026-027": "uploaded",
  "PRC-2026-021": "done",
  "PRC-2026-014": "draft",
  "PRC-2026-009": "none",
  "PRC-2026-002": "none",
};
