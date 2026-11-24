import type {
  SpreadsheetAmount,
  SpreadsheetAppearance,
  SpreadsheetRow,
  SpreadsheetSheet,
} from "../../../../modules/documents/domain/spreadsheet";
import { tintColor } from "../../../spreadsheet/colors";
import {
  COLUMNS as C,
  FILLS,
  SHEETS,
  detailAmounts,
  detailRows,
  pricesOf,
  signatureRows,
  historicalPriceFiles,
  oeKop,
  syntheticPriceFiles,
} from "./price-files";
import type { PriceFile, StoredFormula } from "./price-files";
import type { WorkItem } from "./works";

/**
 * The reading of a synthetic OE or Penawaran detail table, prepared from the data module the way
 * the registry prepares a Form A5 reading. The tests check that the app's XLSX reader gives exactly
 * this from the written file.
 */
function readingOf(file: PriceFile): SpreadsheetSheet {
  const offer = !!file.offer;
  const name = offer ? SHEETS.offer.detail : SHEETS.oe.detail;
  const id = (row: number) => `${name}:r${row}`;
  const amounts = detailAmounts(file.oe.lines, pricesOf(file));
  // Both readers keep how cells look.
  const look = (fill: string | undefined, bold: boolean): SpreadsheetAppearance | undefined => ({
    ...(fill ? { background: tintColor(fill.slice(-6), 0) } : {}),
    bold,
    underline: false,
    borderBottom: "solid",
  });
  const amount = (
    column: string,
    row: number,
    appearance?: SpreadsheetAppearance,
    stored?: StoredFormula,
  ): SpreadsheetAmount => ({
    cell: `${column}${row}`,
    ...(appearance
      ? { format: { decimalPlaces: offer ? 0 : 2, zeroAsDash: true }, appearance }
      : {}),
    ...(stored
      ? { formula: stored.formula, state: "VALUE" as const, value: String(stored.result) }
      : { state: "BLANK" as const, value: null }),
  });
  const line = (
    row: number,
    fields: {
      parent?: number;
      level: number;
      number?: string;
      description: string;
      column: string;
      kind: SpreadsheetRow["kind"];
      fill?: string;
      bold?: boolean;
    },
  ): SpreadsheetRow => {
    const appearance = look(fields.fill, fields.bold ?? false);
    const stored = amounts.get(row);
    return {
      id: id(row),
      sourceRow: row,
      ...(fields.parent === undefined ? {} : { parentId: id(fields.parent) }),
      level: fields.level,
      number: fields.number ?? "",
      ...(fields.number
        ? { numberSource: { cell: `${C.no}${row}`, position: "NO" as const } }
        : {}),
      description: fields.description,
      descriptionCells: [`${fields.column}${row}`],
      descriptionUnavailable: false,
      ...(appearance && fields.number ? { numberAppearance: appearance } : {}),
      ...(appearance ? { appearance } : {}),
      kind: fields.kind,
      scope: "SPLIT",
      material: amount(C.amountMaterial, row, appearance, stored?.material),
      services: amount(C.amountServices, row, appearance, stored?.services),
    };
  };
  const prices = pricesOf(file);
  /** Satuan, Volume and Harga Satuan as printed on a work line; a Kelompok or Keterangan has none. */
  const printed = (
    row: number,
    work?: WorkItem,
  ): Pick<SpreadsheetRow, "unit" | "volume" | "unitPrice"> => {
    const price = work ? prices(work) : {};
    const value = (column: string, number?: number): SpreadsheetAmount =>
      number === undefined
        ? { cell: `${column}${row}`, state: "BLANK", value: null }
        : { cell: `${column}${row}`, state: "VALUE", value: String(number) };
    return {
      unit: work
        ? { cell: `${C.unit}${row}`, state: "VALUE", value: work.unit }
        : { cell: `${C.unit}${row}`, state: "BLANK", value: null },
      volume: value(C.volume, work?.volume),
      unitPrice: {
        material: value(C.priceMaterial, price.material),
        services: value(C.priceServices, price.services),
      },
    };
  };
  const rows: SpreadsheetRow[] = [];
  let bab = 0,
    group = 0,
    item = 0,
    total = 0;
  for (const entry of detailRows(file.oe.lines)) {
    const { row } = entry;
    if (entry.kind === "subtotal") {
      rows.push(
        line(row, {
          parent: bab,
          level: 1,
          description: `SUBTOTAL BAB ${entry.bab}`,
          column: C.bab,
          kind: "SUBTOTAL",
          fill: FILLS.subtotal,
          bold: true,
        }),
      );
      continue;
    }
    if (entry.kind === "total") {
      total = row;
      rows.push(
        line(row, {
          level: 0,
          description: "TOTAL",
          column: C.bab,
          kind: "TOTAL",
          fill: FILLS.subtotal,
          bold: true,
        }),
      );
      continue;
    }
    const { line: work } = entry;
    switch (work.kind) {
      case "bab":
        bab = row;
        rows.push(
          line(row, {
            level: 0,
            number: work.number,
            description: work.description,
            column: C.bab,
            kind: "CATEGORY",
            fill: FILLS.bab,
            bold: true,
          }),
        );
        break;
      case "group":
        group = row;
        rows.push({
          ...line(row, {
            parent: bab,
            level: 1,
            number: work.number,
            description: work.description,
            column: C.group,
            kind: "ITEM",
            bold: true,
          }),
          ...printed(row),
        });
        break;
      case "item":
        item = row;
        rows.push({
          ...line(row, {
            parent: group,
            level: 2,
            number: work.number,
            description: work.description,
            column: C.item,
            kind: "ITEM",
          }),
          ...printed(row, work),
        });
        break;
      case "note":
        rows.push({
          ...line(row, {
            parent: item,
            level: 3,
            description: work.description,
            column: C.item,
            kind: "NOTE",
          }),
          bullet: { value: "-" as const, cell: `${C.bab}${row}` },
          // The "-" cell is styled like the line, so the reading carries its appearance.
          ...(look(undefined, false) ? { numberAppearance: look(undefined, false) } : {}),
          ...printed(row),
        });
        break;
    }
  }
  // A Penawaran is read down to its signature block, whose lines carry no table content.
  if (offer)
    for (let row = total + 1; row <= signatureRows(total).title; row++)
      rows.push({
        id: id(row),
        sourceRow: row,
        level: 0,
        number: "",
        description: "",
        descriptionCells: [],
        kind: "EMPTY",
        scope: "NONE",
        material: amount(C.amountMaterial, row),
        services: amount(C.amountServices, row),
      });
  return {
    id: name,
    name,
    ...(offer ? {} : { heading: oeKop(file.procurement, file.oe).map(([, text]) => text) }),
    headerBackground: tintColor((offer ? FILLS.offerHead : FILLS.oeHead).slice(-6), 0),
    rows,
    warnings: [],
  };
}

const readings = new Map<string, SpreadsheetSheet | undefined>();
/** The prepared reading of a synthetic OE, OE Historis or Penawaran, by fixture id. */
export function syntheticReading(fixtureId: string): SpreadsheetSheet | undefined {
  if (!readings.has(fixtureId)) {
    const file = [...syntheticPriceFiles(), ...historicalPriceFiles()].find(
      ({ oe, offer }) => (offer ?? oe).fixtureId === fixtureId,
    );
    readings.set(fixtureId, file && readingOf(file));
  }
  return readings.get(fixtureId);
}
