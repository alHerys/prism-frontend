import { spreadsheetIssues } from "../../domain/spreadsheet";
import type { SpreadsheetField, SpreadsheetRow, SpreadsheetSheet } from "../../domain/spreadsheet";

/** A Keterangan Pekerjaan with what needs a check on it. */
export interface WorkNote {
  row: SpreadsheetRow;
  checks: string[];
}

export interface WorkNode {
  id: string;
  /**
   * GROUP is a Kelompok Pekerjaan; ITEM is an Item Pekerjaan, which may have Item Pekerjaan of its
   * own under it; SUM is a subtotal or total line, last in the Kelompok it adds up, or at the end of
   * the table without one.
   */
  kind: "GROUP" | "ITEM" | "SUM";
  row: SpreadsheetRow;
  /** What needs a check on this row: what could not be read, and the server reader's labels. */
  checks: string[];
  children: WorkNode[];
  /** Keterangan Pekerjaan under this row, in sheet order. */
  notes: WorkNote[];
  /** Item Pekerjaan below this row, and how many of them need a check. */
  counts: { items: number; checks: number };
}

// The review rules' own checks, on the Uraian and the Jumlah Harga.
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

/** A row needs a check when it, or a Keterangan under it, has a label. */
export const needsCheck = (node: WorkNode) =>
  node.checks.length > 0 || node.notes.some((note) => note.checks.length > 0);

/**
 * Item Pekerjaan in a list of nodes and below them, and how many rows need a check: those Item
 * Pekerjaan, and a Kelompok, subtotal or total with a label of its own.
 */
export const workTreeCounts = (nodes: WorkNode[]) =>
  nodes.reduce(
    (sum, node) => ({
      items: sum.items + (node.kind === "ITEM" ? 1 : 0) + node.counts.items,
      checks: sum.checks + node.counts.checks + (needsCheck(node) ? 1 : 0),
    }),
    { items: 0, checks: 0 },
  );

/** The labels first, then the server reader's reasons the page has not already given. */
const withReasons = (labels: string[], row: SpreadsheetRow) => [
  ...labels,
  ...(row.checks ?? [])
    .map((check) => check.reason)
    .filter((reason, index, all) => !labels.includes(reason) && all.indexOf(reason) === index),
];

/** A Volume read, or one in the sheet that could not be read. */
const hasVolume = (row: SpreadsheetRow) => row.volume !== undefined && row.volume.state !== "BLANK";

const isSum = (row: SpreadsheetRow) => row.kind === "SUBTOTAL" || row.kind === "TOTAL";

/** Subtotals and totals after the work they add up, each list in sheet order. */
const sumsLast = (rows: SpreadsheetRow[]) => [
  ...rows.filter((row) => !isSum(row)),
  ...rows.filter(isSum),
];

/**
 * Nesting comes from each row's induk. A row with work or a subtotal under it is a Kelompok, unless
 * it has a Volume of its own: then it is an Item Pekerjaan with Item Pekerjaan under it, such as
 * priced "-" lines. An unpriced NOTE with nothing but notes under it is a Keterangan, and joins the
 * notes of the row it belongs to. A subtotal closes the Kelompok it adds up; a total, or a subtotal
 * without induk, closes the table. Empty lines are left out.
 */
export function buildWorkTree(sheet: SpreadsheetSheet): WorkNode[] {
  const checks = new Map<string, string[]>();
  for (const issue of spreadsheetIssues(sheet))
    checks.set(issue.rowId, [...(checks.get(issue.rowId) ?? []), issueLabels[issue.field]]);
  const rows = sheet.rows.filter((row) => row.kind !== "EMPTY");
  const ids = new Set(rows.map((row) => row.id));
  const children = new Map<string | undefined, SpreadsheetRow[]>();
  for (const row of rows) {
    const parent = row.parentId && ids.has(row.parentId) ? row.parentId : undefined;
    const siblings = children.get(parent);
    if (siblings) siblings.push(row);
    else children.set(parent, [row]);
  }
  const checksOf = (row: SpreadsheetRow) => withReasons(checks.get(row.id) ?? [], row);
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
    const work = sumsLast(under.filter((child) => !isNote(child))).map(node);
    const kind = isSum(row)
      ? "SUM"
      : row.kind !== "CATEGORY" && (work.length === 0 || hasVolume(row))
        ? "ITEM"
        : "GROUP";
    // Uraian first, then the columns in the order they are printed, then the server's labels.
    const issues = checks.get(row.id) ?? [];
    const uraian = issues.filter((check) => check === issueLabels.description);
    const jumlah = issues.filter((check) => check !== issueLabels.description);
    return {
      id: row.id,
      kind,
      row,
      checks: withReasons(
        [...uraian, ...(kind === "ITEM" ? printedChecks(row) : []), ...jumlah],
        row,
      ),
      children: work,
      notes: under.filter(isNote).flatMap(notesFrom),
      counts: workTreeCounts(work),
    };
  };
  // A note with no induk, such as Terbilang or a signature line, is not work.
  return sumsLast(
    (children.get(undefined) ?? []).filter((row) => !isNote(row) || checks.has(row.id)),
  ).map(node);
}

/** Every row, or only those that need a check ("Perlu dicek"). */
export type ShowRows = "ALL" | "CHECK";

export interface WorkTreeFilter {
  query?: string;
  /** Only rows that need a check. */
  checks?: boolean;
}

const label = (node: WorkNode) => `${node.row.number} ${node.row.description}`.toLowerCase();

/** A row's nomor and uraian, or a Keterangan under it, holds the search. */
const holds = (node: WorkNode, search: string) =>
  label(node).includes(search) ||
  node.notes.some((note) => note.row.description.toLowerCase().includes(search));

/**
 * Keeps matching Item Pekerjaan with the rows above them; a Kelompok with no match drops out. A row
 * whose own nomor, uraian or Keterangan matches the search stays, with everything under it that
 * passes the other filters. A subtotal stays wherever its Kelompok does, and keeps it when it
 * matches itself; a total stays only when it matches.
 */
export function filterWorkTree(nodes: WorkNode[], filter: WorkTreeFilter): WorkNode[] {
  const passes = (node: WorkNode) => !filter.checks || needsCheck(node);
  const narrow = (list: WorkNode[], search: string | undefined): WorkNode[] =>
    list.flatMap((node) => {
      const named = search === undefined || holds(node, search);
      const found = narrow(node.children, named ? undefined : search);
      // A row found stays when it passes the other filters, even with nothing under it.
      const kept = named && passes(node);
      if (!found.length && !kept) return [];
      if (!node.children.length) return [node];
      const children = node.children.flatMap((child) =>
        child.kind === "SUM" ? [child] : found.filter((match) => match.id === child.id),
      );
      return [{ ...node, children, counts: workTreeCounts(children) }];
    });
  return narrow(nodes, filter.query?.trim().toLowerCase() || undefined);
}
