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

/** Whether two sets of Form A5 values carry the same figures and the same table. */
export function sameA5Values(a: A5Values, b: A5Values) {
  return (
    a5Keys.every((key) => normalize(a[key] ?? "") === normalize(b[key] ?? "")) &&
    normalizedTable(a.komponen_biaya) === normalizedTable(b.komponen_biaya)
  );
}
