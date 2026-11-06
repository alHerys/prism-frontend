import type { ResultRow } from "../domain/models";

export interface PriceNode {
  /** Position of the node's first row; numbering can repeat, so it is not a key. */
  id: string;
  /** GROUP is a Kelompok Pekerjaan (never has a status); ITEM carries Komponen Item. */
  kind: "GROUP" | "ITEM";
  row: ResultRow;
  /** The Material and Jasa Komponen Item of an Item Pekerjaan. */
  parts: ResultRow[];
  children: PriceNode[];
  /** Keterangan Pekerjaan: lines with no price and no children, shown under this node. */
  notes: ResultRow[];
  /** Komponen Item of descendants only, so a parent never counts its own twice. */
  counts: { components: number; unequal: number };
}

interface Entry {
  node: PriceNode;
  level: number;
}

function entries(rows: ResultRow[]): Entry[] {
  const result: Entry[] = [];
  rows.forEach((row, index) => {
    const level = row.level ?? 0;
    const last = result.at(-1);
    const joins =
      !row.group &&
      last &&
      last.node.parts.length > 0 &&
      last.level === level &&
      last.node.row.number === row.number &&
      last.node.row.description === row.description &&
      !last.node.parts.some((part) => part.category === row.category);
    if (joins) {
      last.node.parts.push(row);
      return;
    }
    result.push({
      level,
      node: {
        id: String(index),
        kind: row.group ? "GROUP" : "ITEM",
        row,
        parts: row.group ? [] : [row],
        children: [],
        notes: [],
        counts: { components: 0, unequal: 0 },
      },
    });
  });
  return result;
}

function summarize(node: PriceNode) {
  node.counts = { components: 0, unequal: 0 };
  for (const child of node.children) {
    summarize(child);
    const own = child.parts;
    node.counts.components += own.length + child.counts.components;
    node.counts.unequal +=
      own.filter((part) => part.classification === "TIMPANG").length + child.counts.unequal;
  }
}

/** Nesting comes from the workbook's numbering depth and row order, nothing else. */
export function buildPriceTree(rows: ResultRow[]): PriceNode[] {
  const roots: PriceNode[] = [];
  const stack: Entry[] = [];
  for (const entry of entries(rows)) {
    while (stack.length && stack[stack.length - 1].level >= entry.level) stack.pop();
    const parent = stack.at(-1)?.node;
    (parent ? parent.children : roots).push(entry.node);
    stack.push(entry);
  }
  // A title with nothing under it is a Keterangan: it moves to its parent's notes.
  const arrange = (nodes: PriceNode[], parent?: PriceNode): PriceNode[] => {
    const kept: PriceNode[] = [];
    for (const node of nodes) {
      node.children = arrange(node.children, node);
      if (parent && node.kind === "GROUP" && node.children.length === 0)
        parent.notes.push(node.row);
      else kept.push(node);
    }
    return kept;
  };
  roots.splice(0, roots.length, ...arrange(roots));
  roots.forEach(summarize);
  return roots;
}

export interface PriceTreeFilter {
  query?: string;
  status?: "TIMPANG" | "TIDAK_TIMPANG";
  category?: "MATERIAL" | "SERVICE";
}

const label = (node: PriceNode) =>
  `${node.row.number ?? ""} ${node.row.description ?? ""}`.toLowerCase();

/**
 * Keeps matching Item Pekerjaan with the Kelompok above them; empty branches drop out.
 * A Kelompok whose own title matches the search shows everything under it that passes the
 * status and category filters.
 */
export function filterPriceTree(nodes: PriceNode[], filter: PriceTreeFilter): PriceNode[] {
  const query = filter.query?.trim().toLowerCase() || undefined;
  const narrow = (list: PriceNode[], search: string | undefined): PriceNode[] =>
    list.flatMap((node) => {
      const titled = search !== undefined && node.kind === "GROUP" && label(node).includes(search);
      const children = narrow(node.children, titled ? undefined : search);
      const parts = node.parts.filter(
        (part) =>
          (!filter.status || part.classification === filter.status) &&
          (!filter.category || part.category === filter.category),
      );
      const named = search === undefined || label(node).includes(search);
      const own = node.kind === "ITEM" && parts.length > 0 && named;
      if (!own && children.length === 0) return [];
      return [
        {
          ...node,
          parts: own ? parts : [],
          kind: own ? node.kind : ("GROUP" as const),
          children,
          notes: own ? node.notes : [],
        },
      ];
    });
  const result = narrow(nodes, query);
  result.forEach(summarize);
  return result;
}
