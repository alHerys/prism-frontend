import { spreadsheetIssues } from "../../domain/spreadsheet";
import type { SpreadsheetField, SpreadsheetRow, SpreadsheetSheet } from "../../domain/spreadsheet";

/** A Keterangan Pekerjaan with what could not be read on it. */
export interface WorkNote {
  row: SpreadsheetRow;
  checks: string[];
}

export interface WorkNode {
  id: string;
  /** GROUP is a Kelompok Pekerjaan; ITEM is an Item Pekerjaan. */
  kind: "GROUP" | "ITEM";
  row: SpreadsheetRow;
  /** What could not be read on this row. */
  checks: string[];
  children: WorkNode[];
  /** Keterangan Pekerjaan under this row, in sheet order. */
  notes: WorkNote[];
  /** Item Pekerjaan below a Kelompok, and how many of them need a check. */
  counts: { items: number; checks: number };
}

// The review rules' own checks: the tree shows Harga Satuan, so a Jumlah Harga is named as such.
const issueLabels: Record<SpreadsheetField, string> = {
  description: "Uraian tidak terbaca",
  material: "Jumlah Harga Material tidak terbaca",
  services: "Jumlah Harga Jasa tidak terbaca",
  combined: "Jumlah Harga tidak terbaca",
};

type Side = "material" | "services";
const sideNames: Record<Side, string> = { material: "Material", services: "Jasa" };

/** Whether an Item Pekerjaan has a Material or a Jasa price, read or not. */
export const hasSide = (row: SpreadsheetRow, side: Side) =>
  row[side].state !== "BLANK" ||
  (row.unitPrice !== undefined && row.unitPrice[side].state !== "BLANK");

/**
 * Satuan, Volume and Harga Satuan an Item Pekerjaan lacks or that could not be read, for the columns
 * its table prints. A side the item has no price for is not missing.
 */
function printedChecks(row: SpreadsheetRow): string[] {
  const checks: string[] = [];
  if (row.unit && row.unit.state !== "VALUE") checks.push("Satuan tidak terbaca");
  if (row.volume && row.volume.state !== "VALUE") checks.push("Volume tidak terbaca");
  for (const side of ["material", "services"] as const)
    if (row.unitPrice && hasSide(row, side) && row.unitPrice[side].state !== "VALUE")
      checks.push(`Harga ${sideNames[side]} tidak terbaca`);
  return checks;
}

/** An Item Pekerjaan needs a check when it, or a Keterangan under it, has an unread value. */
export const needsCheck = (node: WorkNode) =>
  node.checks.length > 0 || node.notes.some((note) => note.checks.length > 0);

/** Item Pekerjaan in a list of nodes, and how many of them need a check. */
export const workTreeCounts = (nodes: WorkNode[]) =>
  nodes.reduce(
    (sum, node) =>
      node.kind === "ITEM"
        ? { items: sum.items + 1, checks: sum.checks + (needsCheck(node) ? 1 : 0) }
        : { items: sum.items + node.counts.items, checks: sum.checks + node.counts.checks },
    { items: 0, checks: 0 },
  );

// Subtotals, totals and empty lines are not part of the uraian pekerjaan.
const shown = (row: SpreadsheetRow) =>
  row.kind === "CATEGORY" || row.kind === "ITEM" || row.kind === "NOTE";

/**
 * Nesting comes from each row's induk. A row with work under it is a Kelompok; an unpriced NOTE with
 * nothing but notes under it is a Keterangan, and joins the notes of the row it belongs to.
 */
export function buildWorkTree(sheet: SpreadsheetSheet): WorkNode[] {
  const rows = sheet.rows.filter(shown);
  const ids = new Set(rows.map((row) => row.id));
  const children = new Map<string | undefined, SpreadsheetRow[]>();
  for (const row of rows) {
    const parent = row.parentId && ids.has(row.parentId) ? row.parentId : undefined;
    const siblings = children.get(parent);
    if (siblings) siblings.push(row);
    else children.set(parent, [row]);
  }
  const checks = new Map<string, string[]>();
  for (const issue of spreadsheetIssues(sheet))
    checks.set(issue.rowId, [...(checks.get(issue.rowId) ?? []), issueLabels[issue.field]]);
  const checksOf = (row: SpreadsheetRow) => checks.get(row.id) ?? [];
  // A line with a price is an Item Pekerjaan even without a number. Terbilang and signature lines
  // (scope NONE) print words in the price columns, not prices.
  const isNote = (row: SpreadsheetRow): boolean =>
    row.kind === "NOTE" &&
    (row.scope === "NONE" || (!hasSide(row, "material") && !hasSide(row, "services"))) &&
    (children.get(row.id) ?? []).every(isNote);
  const notesFrom = (row: SpreadsheetRow): WorkNote[] => [
    { row, checks: checksOf(row) },
    ...(children.get(row.id) ?? []).flatMap(notesFrom),
  ];
  const node = (row: SpreadsheetRow): WorkNode => {
    const under = children.get(row.id) ?? [];
    const work = under.filter((child) => !isNote(child)).map(node);
    const kind = row.kind !== "CATEGORY" && work.length === 0 ? "ITEM" : "GROUP";
    // Uraian first, then the columns in the order they are printed.
    const issues = checksOf(row);
    const uraian = issues.filter((check) => check === issueLabels.description);
    const jumlah = issues.filter((check) => check !== issueLabels.description);
    return {
      id: row.id,
      kind,
      row,
      checks: [...uraian, ...(kind === "ITEM" ? printedChecks(row) : []), ...jumlah],
      children: work,
      notes: under.filter(isNote).flatMap(notesFrom),
      counts: workTreeCounts(work),
    };
  };
  // A note with no induk, such as Terbilang or a signature line, is not work.
  return (children.get(undefined) ?? []).filter((row) => !isNote(row)).map(node);
}

export interface WorkTreeFilter {
  query?: string;
  /** Only Item Pekerjaan that need a check. */
  checks?: boolean;
  /** Only Item Pekerjaan with this price; one that could not be read still counts. */
  side?: Side;
}

const label = (node: WorkNode) => `${node.row.number} ${node.row.description}`.toLowerCase();

/**
 * Keeps matching Item Pekerjaan with the Kelompok above them; empty Kelompok drop out. A Kelompok
 * whose own nomor or uraian matches the search keeps everything under it that passes the other
 * filters.
 */
export function filterWorkTree(nodes: WorkNode[], filter: WorkTreeFilter): WorkNode[] {
  const passes = (node: WorkNode) =>
    (!filter.checks || needsCheck(node)) && (!filter.side || hasSide(node.row, filter.side));
  const narrow = (list: WorkNode[], search: string | undefined): WorkNode[] =>
    list.flatMap((node) => {
      const named = search === undefined || label(node).includes(search);
      if (node.kind === "ITEM") return named && passes(node) ? [node] : [];
      const children = narrow(node.children, named ? undefined : search);
      return children.length ? [{ ...node, children, counts: workTreeCounts(children) }] : [];
    });
  return narrow(nodes, filter.query?.trim().toLowerCase() || undefined);
}
