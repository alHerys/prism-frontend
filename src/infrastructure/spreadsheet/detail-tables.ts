import type {
  SpreadsheetAmount,
  SpreadsheetRow,
  SpreadsheetSheet,
  SpreadsheetText,
} from "../../modules/documents/domain/spreadsheet";
import { columnName, columnNumber, decimalLexeme, elements, openOOXML, readCells } from "./ooxml";
import type { XMLCell } from "./ooxml";

import { readCellStyles } from "./styles";

export type TableProfile = "OE" | "OFFER";
interface Layout {
  headerRow: number;
  firstRow: number;
  no: number;
  descriptionEnd: number;
  material: number;
  services: number;
  /** Read-only columns, when the table prints them. */
  volume?: number;
  unit?: number;
  unitPrice?: { material: number; services: number };
}
const label = (text: string) =>
  text
    .trim()
    .toUpperCase()
    .replace(/[.\s]+/g, " ");

function findLayouts(rows: Map<number, XMLCell[]>, merges: string[]): Layout[] {
  const layouts: Layout[] = [];
  for (const [row, cells] of rows) {
    const no = cells.find((c) => /^NO\s*$/.test(label(c.text)));
    const description = cells.find((c) => label(c.text) === "URAIAN PEKERJAAN");
    const amount = cells.find((c) => label(c.text) === "JUMLAH HARGA");
    if (!no || !description || !amount) continue;
    // A detail table includes the source's Volume / Harga Satuan groups.
    if (!cells.some((c) => /VOLUME|HARGA SATUAN/.test(label(c.text)))) continue;
    const below = [row + 1, row + 2].flatMap((r) => rows.get(r) ?? []);
    /** Last column of a merged header. */
    const span = (header: XMLCell) => {
      const group = merges.find((range) => range.split(":")[0] === header.address);
      return group ? columnNumber(group.split(":")[1]) : undefined;
    };
    // Material and Jasa in the header rows below a group header such as "JUMLAH HARGA".
    const split = (header: XMLCell) => {
      const right = span(header) ?? header.column + 1;
      const headers = below.filter((c) => c.column >= header.column && c.column <= right);
      const material = headers.find((c) => /^(MATERIAL|BARANG)$/.test(label(c.text)));
      const services = headers.find((c) => label(c.text) === "JASA");
      return material && services ? { material, services } : undefined;
    };
    const amounts = split(amount);
    if (!amounts) continue;
    const price = cells.find((c) => label(c.text) === "HARGA SATUAN");
    const unitPrice = price ? split(price) : undefined;
    const volume = cells.find((c) => label(c.text) === "VOLUME");
    const volumeEnd = volume ? span(volume) : undefined;
    const descriptionMerge = merges.find((range) => range.split(":")[0] === description.address);
    const descriptionEnd = descriptionMerge
      ? columnNumber(descriptionMerge.split(":")[1])
      : Math.min(...cells.filter((c) => c.column > description.column).map((c) => c.column)) - 1;
    const headerEnd = Math.max(
      row + 1,
      ...merges
        .filter(
          (range) =>
            range.startsWith(no.address + ":") ||
            range.startsWith(description.address + ":") ||
            range.startsWith(amounts.material.address + ":"),
        )
        .map((range) => Number(range.split(":")[1].replace(/\D/g, ""))),
    );
    // Satuan has its own header, or is the second column under a two-column "VOLUME".
    const headerCells = [
      ...cells,
      ...below.filter((c) => Number(c.address.replace(/\D/g, "")) <= headerEnd),
    ];
    const unit =
      headerCells.find((c) => /^SAT(UAN)?\s*$/.test(label(c.text)))?.column ??
      (volume && volumeEnd !== undefined && volumeEnd > volume.column
        ? volume.column + 1
        : undefined);
    layouts.push({
      headerRow: row,
      firstRow: headerEnd + 1,
      no: no.column,
      descriptionEnd,
      material: amounts.material.column,
      services: amounts.services.column,
      ...(volume ? { volume: volume.column } : {}),
      ...(unit !== undefined ? { unit } : {}),
      ...(unitPrice
        ? {
            unitPrice: { material: unitPrice.material.column, services: unitPrice.services.column },
          }
        : {}),
    });
  }
  return layouts;
}

function amount(cell: XMLCell | undefined, address: string, styled = true): SpreadsheetAmount {
  const source = {
    cell: address,
    ...(styled && cell?.style
      ? { format: cell.style.numberFormat, appearance: cell.style.appearance }
      : {}),
    ...(cell?.formula !== undefined ? { formula: cell.formula } : {}),
  };
  if (!cell) return { ...source, state: "BLANK", value: null };
  if (cell.formula !== undefined && (!cell.cached || (cell.type !== "str" && !cell.raw)))
    return { ...source, state: "UNAVAILABLE", value: null };
  if (!cell.text.trim()) return { ...source, state: "BLANK", value: null };
  const value =
    cell.type === "n" || cell.type === "str" ? decimalLexeme(cell.raw ?? cell.text) : undefined;
  return { ...source, state: value === undefined ? "UNAVAILABLE" : "VALUE", value: value ?? null };
}

function text(cell: XMLCell | undefined, address: string): SpreadsheetText {
  if (cell && (cell.type === "e" || (cell.formula !== undefined && !cell.cached)))
    return { cell: address, state: "UNAVAILABLE", value: null };
  const value = cell?.text.trim();
  return value
    ? { cell: address, state: "VALUE", value }
    : { cell: address, state: "BLANK", value: null };
}

/** Satuan, Volume and Harga Satuan of a work line, as far as the table prints them; not styled. */
function printed(
  cells: XMLCell[],
  row: number,
  layout: Layout,
): Pick<SpreadsheetRow, "unit" | "volume" | "unitPrice"> {
  const at = (column: number) =>
    [cells.find((c) => c.column === column), `${columnName(column)}${row}`] as const;
  return {
    ...(layout.unit !== undefined ? { unit: text(...at(layout.unit)) } : {}),
    ...(layout.volume !== undefined ? { volume: amount(...at(layout.volume), false) } : {}),
    ...(layout.unitPrice
      ? {
          unitPrice: {
            material: amount(...at(layout.unitPrice.material), false),
            services: amount(...at(layout.unitPrice.services), false),
          },
        }
      : {}),
  };
}

function offerBlock(
  source: Map<number, XMLCell[]>,
  layout: Layout,
  limit: number,
): Map<number, XMLCell[]> {
  const body = [...source].filter(([r]) => r >= layout.firstRow && r <= limit);
  const end = body.find(([, cells]) => cells.some((c) => /^TERBILANG\b/i.test(c.text.trim())))?.[0];
  const signature = body.find(([, cells]) =>
    cells.some((c) => /^(DIBUAT|DIPERIKSA|DISETUJUI)\b/i.test(c.text.trim())),
  )?.[0];
  const lastContent = body
    .filter(([, cells]) => cells.some((c) => c.column <= layout.services && c.text.trim()))
    .at(-1)?.[0];
  const last =
    end ?? Math.min(signature ? signature - 1 : Infinity, lastContent ?? layout.firstRow - 1);
  return new Map(
    Array.from({ length: Math.max(0, last - layout.firstRow + 1) }, (_, i) => {
      const row = layout.firstRow + i;
      return [row, source.get(row) ?? []];
    }),
  );
}

function parseRows(
  name: string,
  source: Map<number, XMLCell[]>,
  layout: Layout,
  lastRow = Infinity,
  profile: TableProfile = "OE",
): SpreadsheetRow[] {
  const result: SpreadsheetRow[] = [];
  const stack: SpreadsheetRow[] = [];
  let alphabet = false;
  let numbered: SpreadsheetRow | undefined;
  let roman: SpreadsheetRow | undefined;
  let hasTotal = false;
  const descriptive = new Map<number, SpreadsheetRow>();
  const entries = profile === "OFFER" ? offerBlock(source, layout, lastRow) : source;
  for (const [r, cells] of entries) {
    if (r < layout.firstRow || r > lastRow) continue;
    const texts = cells.filter(
      (c) =>
        c.column >= layout.no &&
        c.column <= layout.descriptionEnd &&
        (c.text.trim() || c.formula !== undefined),
    );
    const numbering = texts.find(
      (c) => c.column <= layout.no + 1 && /^(?:[IVX]+|[A-Z]|\d+(?:\.\d+)+)$/.test(c.text.trim()),
    );
    const numberSource: SpreadsheetRow["numberSource"] = numbering
      ? {
          cell: numbering.address,
          position: numbering.column === layout.no ? "NO" : "CHILD",
        }
      : undefined;
    const bullet = texts.find((c) => c.column === layout.no + 1 && c.text.trim() === "-");
    const descriptions = texts.filter((c) => c !== numbering && c.text.trim() !== "-");
    let missingDescription = descriptions.some(
      (c) => c.type === "e" || (c.formula !== undefined && !c.cached),
    );
    if (
      profile === "OFFER" &&
      !descriptions.some((c) => c.text.trim()) &&
      cells.some(
        (c) =>
          [layout.material, layout.services].includes(c.column) &&
          (c.text.trim() || (c.formula !== undefined && !c.cached)),
      )
    )
      missingDescription = true;
    const descriptionCells = descriptions.map((c) => c.address);
    let description = descriptions
      .map((c) => c.text.trim())
      .filter(Boolean)
      .join(" ");
    if (!description && !missingDescription && !numbering) {
      if (profile === "OFFER")
        result.push({
          id: `${name}:r${r}`,
          sourceRow: r,
          level: 0,
          number: "",
          description: "",
          descriptionCells: [],
          kind: "EMPTY",
          scope: "NONE",
          material: amount(undefined, `${columnName(layout.material)}${r}`),
          services: amount(undefined, `${columnName(layout.services)}${r}`),
        });
      continue;
    }
    const number = numbering?.text.trim() ?? "";
    const heading = descriptions[0];
    const material = amount(
      cells.find((c) => c.column === layout.material),
      `${columnName(layout.material)}${r}`,
    );
    const services = amount(
      cells.find((c) => c.column === layout.services),
      `${columnName(layout.services)}${r}`,
    );
    const isRoman = /^[IVX]+$/.test(number);
    const isAlphabet = /^[A-Z]$/.test(number) && !isRoman;
    const subtotal = /^SUBTOTAL\b/i.test(description);
    const total = /^(TOTAL\b|PEMBULATAN\b|KEUNTUNGAN\b)/i.test(description);
    const note =
      !total &&
      !(profile === "OFFER" && missingDescription) &&
      (/^(TERBILANG\b|DIBUAT\b|DIPERIKSA\b)/i.test(description) || (!number && hasTotal));
    if (total) hasTotal = true;
    if (/^TERBILANG\b/i.test(description)) {
      const words = cells.find((c) => c.column === layout.services);
      if (words?.text) description += " " + words.text;
      if (words && (words.text || words.formula !== undefined))
        descriptionCells.push(words.address);
      if (words?.type === "e" || (words?.formula !== undefined && !words.cached))
        missingDescription = true;
    }
    let level: number;
    if (isRoman || total || note) {
      level = 0;
      alphabet = false;
    } else if (isAlphabet) {
      level = 1;
      alphabet = true;
    } else if (subtotal) level = (roman?.level ?? -1) + 1;
    else if (number) level = Math.max(1, number.split(".").length - 1) + (alphabet ? 1 : 0);
    else {
      const column = heading?.column ?? layout.no + 1;
      const previous = [...descriptive].filter(([key]) => key < column).at(-1)?.[1];
      level = previous ? previous.level + 1 : (numbered?.level ?? 0) + 1;
    }
    while (stack.length && stack.at(-1)!.level >= level) stack.pop();
    const parent = subtotal ? roman : stack.at(-1);
    const kind = subtotal
      ? "SUBTOTAL"
      : total
        ? "TOTAL"
        : note
          ? "NOTE"
          : isRoman || isAlphabet || heading?.category
            ? "CATEGORY"
            : number
              ? "ITEM"
              : "NOTE";
    const scope = note ? "NONE" : total && material.state === "BLANK" ? "COMBINED" : "SPLIT";
    const row: SpreadsheetRow = {
      id: `${name}:r${r}`,
      sourceRow: r,
      ...(parent && !total && !note ? { parentId: parent.id } : {}),
      level,
      number,
      ...(numberSource ? { numberSource } : {}),
      ...(bullet ? { bullet: { value: "-" as const, cell: bullet.address } } : {}),
      description,
      descriptionCells,
      descriptionUnavailable: missingDescription,
      ...(numbering?.style || bullet?.style
        ? { numberAppearance: (numbering?.style ?? bullet?.style)!.appearance }
        : {}),
      ...(heading?.style ? { appearance: heading.style.appearance } : {}),
      kind,
      scope,
      material,
      services,
      ...(scope === "COMBINED" ? { combined: services } : {}),
      ...(scope === "SPLIT" && (kind === "ITEM" || kind === "NOTE")
        ? printed(cells, r, layout)
        : {}),
    };
    result.push(row);
    if (isRoman) roman = row;
    if (numbering) {
      numbered = row;
      descriptive.clear();
    } else if (!subtotal && !total && !note) {
      const column = heading?.column ?? layout.no + 1;
      for (const key of descriptive.keys()) if (key >= column) descriptive.delete(key);
      descriptive.set(column, row);
    }
    if (!subtotal) stack.push(row);
  }
  return result;
}

export async function parseDetailTables(
  bytes: ArrayBuffer,
  profile: TableProfile,
): Promise<SpreadsheetSheet[]> {
  try {
    const archive = await openOOXML(bytes);
    const workbook = (await archive.read("xl/workbook.xml"))!;
    const relations = (await archive.read("xl/_rels/workbook.xml.rels"))!;
    const strings = await archive.read("xl/sharedStrings.xml", true);
    const styles = await archive.read("xl/styles.xml", true);
    const theme = await archive.read("xl/theme/theme1.xml", true);
    const cellStyles = readCellStyles(styles, theme);
    const shared = strings
      ? elements(strings, "si").map((si) =>
          elements(si, "t")
            .map((t) => t.textContent ?? "")
            .join(""),
        )
      : [];
    const sheets: SpreadsheetSheet[] = [];
    for (const sheet of elements(workbook, "sheet")) {
      if (sheet.getAttribute("state") === "hidden" || sheet.getAttribute("state") === "veryHidden")
        continue;
      const id = sheet.getAttributeNS(
        "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
        "id",
      );
      const relation = elements(relations, "Relationship").find((r) => r.getAttribute("Id") === id);
      const target = relation?.getAttribute("Target") ?? "";
      const path = target.startsWith("/xl/") ? target.slice(1) : `xl/${target}`;
      if (
        !/^xl\/worksheets\/[\w.-]+\.xml$/.test(path) ||
        relation?.getAttribute("TargetMode") === "External"
      )
        continue;
      const xml = (await archive.read(path))!;
      const rows = readCells(xml, shared, styles, cellStyles);
      const layouts = findLayouts(
        rows,
        elements(xml, "mergeCell").map((c) => c.getAttribute("ref") ?? ""),
      );
      const name = sheet.getAttribute("name") ?? "OE";
      // The kop of an OE: every text cell above the first table's title row.
      const heading =
        profile === "OE" && layouts.length
          ? [...rows]
              .filter(([row]) => row < layouts[0].headerRow)
              .sort(([a], [b]) => a - b)
              .flatMap(([, cells]) =>
                cells
                  .filter((c) => ["s", "inlineStr", "str"].includes(c.type) && c.text.trim())
                  .sort((a, b) => a.column - b.column)
                  .map((c) => c.text),
              )
          : undefined;
      layouts.forEach((layout, index) => {
        const parsed = parseRows(
          name,
          rows,
          layout,
          (layouts[index + 1]?.headerRow ?? Infinity) - 1,
          profile,
        );
        if (!parsed.length) return;
        const identity =
          layouts.length > 1
            ? {
                id: `${name}:table${layout.headerRow}`,
                name: `${name} · baris ${layout.headerRow}`,
                sourceSheet: name,
              }
            : { id: name, name };
        sheets.push({
          ...identity,
          ...(heading ? { heading } : {}),
          headerBackground: rows.get(layout.headerRow)?.find((c) => c.column === layout.no + 1)
            ?.style?.appearance.background,
          rows: parsed,
          warnings: [],
        });
      });
    }
    if (!sheets.length)
      throw new Error(
        `Tabel detail ${profile === "OE" ? "OE" : "penawaran"} belum dikenali. Gunakan struktur No., Uraian Pekerjaan, Volume, Harga Satuan dan Jumlah Harga Material/Jasa seperti referensi.`,
      );
    return sheets;
  } catch (error) {
    if (error instanceof Error && /Workbook|workbook|XLSX|XML|OE|Tabel detail/.test(error.message))
      throw error;
    throw new Error("Berkas XLSX tidak dapat dibaca. Periksa berkas dan unggah kembali.");
  }
}
