import type { A5Values, CostComponent, CostComponents, PrintedCostTotal } from "./models";
import { a5Keys } from "./models";
import { decimal, DomainError, normalize } from "../../../shared/kernel/validation";

const invalid = () =>
  new DomainError("INVALID_TABLE", "Tabel Komponen Biaya tidak sesuai bentuk Form A5.");

function amounts(line: PrintedCostTotal) {
  if (!line || typeof line !== "object") throw invalid();
  return [line.domestic, line.foreign, line.total];
}

/** Rejects a Komponen Biaya table that is not shaped like the printed Form A5 table. */
export function validateCostComponents(table: CostComponents) {
  if (
    !table ||
    typeof table !== "object" ||
    !Array.isArray(table.goods) ||
    !Array.isArray(table.services) ||
    !table.printed ||
    typeof table.printed !== "object"
  )
    throw invalid();
  for (const line of [...table.goods, ...table.services])
    if (typeof line?.name !== "string" || !line.name.trim()) throw invalid();
  const { goods, services, combined, offerTotal } = table.printed;
  [
    ...[...table.goods, ...table.services].flatMap(amounts),
    ...[goods, services, combined].flatMap(amounts),
    offerTotal,
  ].forEach((amount) => decimal(amount));
}

const known = new Set<string>([...a5Keys, "komponen_biaya"]);

/** Validates the five figures and, when printed, the Komponen Biaya table. */
export function validateA5Values(values: A5Values) {
  if (Object.keys(values).some((key) => !known.has(key)))
    throw new DomainError("INVALID_VALUE", "Nilai Form A5 tidak dikenal.");
  for (const key of a5Keys) decimal(values[key], key.startsWith("tkdn"));
  if (values.komponen_biaya !== undefined) validateCostComponents(values.komponen_biaya);
}

const figures = ({ domestic, foreign, total }: PrintedCostTotal) =>
  [domestic, foreign, total].map(normalize);
const line = (component: CostComponent) => [component.name, ...figures(component)];

/** Table content in a fixed order, so equality never depends on how fields were inserted. */
const normalizedTable = (table: CostComponents | undefined) =>
  table &&
  JSON.stringify([
    table.goods.map(line),
    table.services.map(line),
    [table.printed.goods, table.printed.services, table.printed.combined].map(figures),
    normalize(table.printed.offerTotal),
  ]);

// Exact arithmetic on non-negative decimal strings; core code has no decimal package.
function scaled(amounts: string[]) {
  amounts.forEach((amount) => decimal(amount));
  const parts = amounts.map((amount) => normalize(amount).split("."));
  const places = Math.max(0, ...parts.map(([, fraction = ""]) => fraction.length));
  const values = parts.map(([whole, fraction = ""]) =>
    BigInt((whole || "0") + fraction.padEnd(places, "0")),
  );
  const text = (value: bigint) => {
    const digits = value.toString().padStart(places + 1, "0");
    return normalize(places ? `${digits.slice(0, -places)}.${digits.slice(-places)}` : digits);
  };
  return { values, text };
}
const sum = (amounts: string[]) => {
  const { values, text } = scaled(amounts);
  return text(values.reduce((total, value) => total + value, 0n));
};
const gap = (a: string, b: string) => {
  const {
    values: [x, y],
    text,
  } = scaled([a, b]);
  return text(x > y ? x - y : y - x);
};

const column = (lines: PrintedCostTotal[], key: keyof PrintedCostTotal) =>
  sum(lines.map((line) => line[key]));

function subtotal(lines: CostComponent[]): PrintedCostTotal {
  const domestic = column(lines, "domestic");
  const foreign = column(lines, "foreign");
  return { domestic, foreign, total: sum([domestic, foreign]) };
}

export type CostColumn = keyof PrintedCostTotal;
type Section = "goods" | "services";

/** A printed total that differs from the one PRISM computes. */
export interface CostDifference {
  /** A line's Biaya Total, a sub jumlah, jumlah barang dan jasa, or Jumlah Nilai Penawaran. */
  where:
    | { kind: "line"; section: Section; index: number }
    | { kind: "subtotal"; section: Section; column: CostColumn }
    | { kind: "combined"; column: CostColumn }
    | { kind: "offerTotal" };
  printed: string;
  computed: string;
  /** Absolute gap in rupiah. */
  difference: string;
}

/** Totals PRISM computes from the Biaya Dalam Negeri and Biaya Luar Negeri lines and KNB. */
export interface CostReconciliation {
  /** Biaya Total of each line, in printed order. */
  lineTotals: Record<Section, string[]>;
  /** Shaped like the printed totals. */
  totals: CostComponents["printed"];
  /** Printed totals that differ from the computed ones, in printed order. */
  differences: CostDifference[];
}

const columns: CostColumn[] = ["domestic", "foreign", "total"];

/** Computes every total of a Komponen Biaya table from its lines and KNB. */
export function reconcileCostComponents(table: CostComponents, knb: string): CostReconciliation {
  const lineTotal = (line: CostComponent) => sum([line.domestic, line.foreign]);
  const goods = subtotal(table.goods);
  const services = subtotal(table.services);
  const combined = {
    domestic: sum([goods.domestic, services.domestic]),
    foreign: sum([goods.foreign, services.foreign]),
    total: sum([goods.total, services.total]),
  };
  const lineTotals = { goods: table.goods.map(lineTotal), services: table.services.map(lineTotal) };
  const totals = { goods, services, combined, offerTotal: sum([combined.total, knb]) };

  const differences: CostDifference[] = [];
  const compare = (where: CostDifference["where"], printed: string, computed: string) => {
    const difference = gap(printed, computed);
    if (difference !== "0") differences.push({ where, printed, computed, difference });
  };
  for (const section of ["goods", "services"] as const) {
    table[section].forEach((line, index) =>
      compare({ kind: "line", section, index }, line.total, lineTotals[section][index]),
    );
    for (const column of columns)
      compare(
        { kind: "subtotal", section, column },
        table.printed[section][column],
        totals[section][column],
      );
  }
  for (const column of columns)
    compare({ kind: "combined", column }, table.printed.combined[column], combined[column]);
  compare({ kind: "offerTotal" }, table.printed.offerTotal, totals.offerTotal);
  return { lineTotals, totals, differences };
}

const columnLabels: Record<CostColumn, string> = {
  domestic: "Biaya Dalam Negeri",
  foreign: "Biaya Luar Negeri",
  total: "Biaya Total",
};
const sectionLabels: Record<Section, string> = { goods: "Barang", services: "Jasa" };

function differenceLabel(table: CostComponents, where: CostDifference["where"]) {
  switch (where.kind) {
    case "line":
      return `Biaya Total ${table[where.section][where.index].name.replace(/\s+/g, " ").trim()}`;
    case "subtotal":
      return `${columnLabels[where.column]} sub jumlah ${sectionLabels[where.section]}`;
    case "combined":
      return `${columnLabels[where.column]} jumlah barang dan jasa`;
    case "offerTotal":
      return "Jumlah Nilai Penawaran";
  }
}

const rupiah = (amount: string) => {
  const [whole, fraction] = normalize(amount).split(".");
  return `Rp${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ".")}${fraction ? `,${fraction}` : ""}`;
};

/** Up to this gap a printed total is used silently (DEC-023; a team decision, HEA-Q03). */
const silentGap = "5";

/** One warning per printed total that differs from the computed one by more than Rp5. */
export function costDifferenceWarnings(values: A5Values | undefined): string[] {
  const table = values?.komponen_biaya;
  if (!table) return [];
  return reconcileCostComponents(table, values.knb)
    .differences.filter(({ difference }) => {
      const {
        values: [gapValue, limit],
      } = scaled([difference, silentGap]);
      return gapValue > limit;
    })
    .map(
      ({ where, printed, computed }) =>
        `${differenceLabel(table, where)}: tercetak ${rupiah(printed)}, hasil hitung ${rupiah(computed)}.`,
    );
}

/** The warnings a Form A5 carries: those from extraction, then its cost differences. */
export const formA5Warnings = (extracted: string[], values: A5Values | undefined) => [
  ...extracted,
  ...costDifferenceWarnings(values),
];

/** The figures of a table that come from the print and never from a correction. */
const printedFigures = (table: CostComponents | undefined) =>
  table &&
  JSON.stringify([
    [table.goods, table.services].map((lines) =>
      lines.map((line) => [line.name, normalize(line.total)]),
    ),
    [table.printed.goods, table.printed.services, table.printed.combined].map(figures),
    normalize(table.printed.offerTotal),
  ]);

/** A review may correct only Biaya Dalam Negeri and Biaya Luar Negeri of the extracted table. */
export function ensurePrintedCostComponents(candidate: A5Values, values: A5Values) {
  if (printedFigures(candidate.komponen_biaya) !== printedFigures(values.komponen_biaya))
    throw new DomainError(
      "PRINTED_TABLE",
      "Hanya Biaya Dalam Negeri dan Biaya Luar Negeri yang dapat dikoreksi.",
    );
}

/** With a table, HPB and HPJ are its computed sub jumlah; the printed figures stay in it. */
export function reconciledA5Values(values: A5Values): A5Values {
  if (!values.komponen_biaya) return values;
  const { totals } = reconcileCostComponents(values.komponen_biaya, values.knb);
  return { ...values, hpb: totals.goods.total, hpj: totals.services.total };
}

/** Whether two sets of Form A5 values carry the same figures and the same table. */
export function sameA5Values(a: A5Values, b: A5Values) {
  return (
    a5Keys.every((key) => normalize(a[key] ?? "") === normalize(b[key] ?? "")) &&
    normalizedTable(a.komponen_biaya) === normalizedTable(b.komponen_biaya)
  );
}
