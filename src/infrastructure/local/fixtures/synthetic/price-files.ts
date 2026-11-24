import type { PricePair } from "../../../../modules/price-deviation/domain/models";
import type { Source } from "../../../../modules/documents/domain/models";
import { OWNER_NAME, SYNTHETIC_PROCUREMENTS } from "./data";
import { formatDate } from "./form-a5";
import { DRIVE_HISTORICAL_OE, SYNTHETIC_HISTORICAL_OE } from "./historical-oe";
import type {
  SyntheticOffer,
  SyntheticOwnerEstimate,
  SyntheticProcurement,
  SyntheticVendor,
} from "./data";
import type { UnitPrices, WorkLine } from "./works";

/**
 * Where the OE and Penawaran lines are printed, and what the app registers for them. The OE and
 * every Penawaran of a Pengadaan share one layout, so an Item Pekerjaan sits on the same row in
 * each of them.
 */

export const PRICE_GROUP = "Harga satuan material dan jasa";
export const SHEETS = {
  oe: { summary: "Rekapitulasi", detail: "Rincian OE" },
  offer: { summary: "Rekapitulasi", detail: "BOQ" },
} as const;
/** The detail table: two header rows, then one row per printed line. */
export const DETAIL = { headerRow: 8, firstRow: 10 } as const;
export const COLUMNS = {
  no: "A",
  bab: "B",
  group: "C",
  item: "D",
  volume: "E",
  unit: "F",
  priceMaterial: "G",
  priceServices: "H",
  amountMaterial: "I",
  amountServices: "J",
} as const;

export type DetailRow =
  | { row: number; kind: "line"; line: WorkLine }
  /** SUBTOTAL of one Bab: the sum of the rows from `first` to `last`. */
  | { row: number; kind: "subtotal"; bab: string; first: number; last: number }
  /** TOTAL of all Bab: the sum of the SUBTOTAL rows. */
  | { row: number; kind: "total"; subtotals: number[] };

/** Every row of the detail table in order, with its sheet row. */
export function detailRows(lines: readonly WorkLine[]): DetailRow[] {
  const rows: DetailRow[] = [];
  let row = DETAIL.firstRow;
  let open: { bab: string; first: number } | undefined;
  const close = () => {
    if (!open) return;
    rows.push({ row, kind: "subtotal", bab: open.bab, first: open.first, last: row - 1 });
    row++;
  };
  for (const line of lines) {
    if (line.kind === "bab") {
      close();
      open = { bab: line.number, first: row };
    }
    rows.push({ row: row++, kind: "line", line });
  }
  close();
  rows.push({
    row,
    kind: "total",
    subtotals: rows.flatMap((r) => (r.kind === "subtotal" ? [r.row] : [])),
  });
  return rows;
}

/** Fills of the detail table, as ARGB. */
export const FILLS = {
  oeHead: "FFB4C2D3",
  offerHead: "FFBDD7EE",
  bab: "FFD9D9D9",
  subtotal: "FFFFFF00",
} as const;

/** A Jumlah Harga cell: the formula written and the result stored with it. */
export interface StoredFormula {
  formula: string;
  result: number;
}
export interface DetailAmounts {
  material?: StoredFormula;
  services?: StoredFormula;
}
/**
 * Jumlah Harga Material and Jasa of every priced row of the detail table, by sheet row: volume ×
 * Harga Satuan on an Item, the sum of its rows on a SUBTOTAL, the sum of the SUBTOTAL on TOTAL.
 */
export function detailAmounts(
  lines: readonly WorkLine[],
  prices: (line: Extract<WorkLine, { kind: "item" }>) => UnitPrices,
) {
  const amounts = new Map<number, DetailAmounts>();
  const sum = (rows: number[], side: Side, formula: string): StoredFormula => ({
    formula,
    result: rows.reduce((total, row) => total + (amounts.get(row)?.[side]?.result ?? 0), 0),
  });
  for (const entry of detailRows(lines)) {
    const { row } = entry;
    if (entry.kind === "line") {
      if (entry.line.kind !== "item") continue;
      const { volume } = entry.line;
      const price = prices(entry.line);
      const cell = (side: Side) => {
        const value = price[side];
        if (value === undefined) return {};
        const column = side === "material" ? COLUMNS.priceMaterial : COLUMNS.priceServices;
        return {
          [side]: { formula: `${COLUMNS.volume}${row}*${column}${row}`, result: volume * value },
        };
      };
      amounts.set(row, { ...cell("material"), ...cell("services") });
      continue;
    }
    const rows =
      entry.kind === "subtotal"
        ? Array.from({ length: entry.last - entry.first + 1 }, (_, i) => entry.first + i)
        : entry.subtotals;
    const formula = (column: string) =>
      entry.kind === "subtotal"
        ? `SUM(${column}${entry.first}:${column}${entry.last})`
        : rows.map((r) => `${column}${r}`).join("+");
    amounts.set(row, {
      material: sum(rows, "material", formula(COLUMNS.amountMaterial)),
      services: sum(rows, "services", formula(COLUMNS.amountServices)),
    });
  }
  return amounts;
}

/** Rows of a Penawaran signature block, three rows under the line it follows. */
export function signatureRows(above: number) {
  const place = above + 3;
  return { place, vendor: place + 1, signer: place + 6, title: place + 7 };
}

/** Harga Satuan of an Item line in a file: the OE's own, or the Vendor's. */
export const pricesOf =
  (file: { offer?: SyntheticOffer }) => (line: { number: string; price: UnitPrices }) =>
    file.offer ? file.offer.prices[line.number] : line.price;

/** Nesting depth as the workbook numbering gives it: 0 for a Bab, then the count of dots. */
const level = (number: string) => (/^[IVX]+$/.test(number) ? 0 : number.split(".").length - 1);

type Side = "material" | "services";
const SIDES: readonly { side: Side; category: "MATERIAL" | "SERVICE"; suffix: string }[] = [
  { side: "material", category: "MATERIAL", suffix: "M" },
  { side: "services", category: "SERVICE", suffix: "J" },
];
/** The Harga Satuan cell of one Komponen Item. */
const priceCell = (side: Side, row: number) =>
  `${side === "material" ? COLUMNS.priceMaterial : COLUMNS.priceServices}${row}`;

/** A registry line: a Komponen Item, or a Bab, Kelompok Pekerjaan or Keterangan without prices. */
export interface PriceFileRow {
  id: string;
  description: string;
  category?: "MATERIAL" | "SERVICE";
  unit?: string;
  oe?: string;
  offer?: string;
  source?: string;
  volume?: string;
  number?: string;
  level: number;
  group?: true;
}

/** Komponen Item of one printed Item line: Material first, then Jasa, as far as the OE has them. */
function components(
  line: Extract<WorkLine, { kind: "item" }>,
  row: number,
  sheet: string,
  offer?: UnitPrices,
): PriceFileRow[] {
  return SIDES.flatMap(({ side, category, suffix }) => {
    const oe = line.price[side];
    if (oe === undefined) return [];
    const quoted = offer?.[side];
    if (offer && quoted === undefined)
      throw new Error(`Penawaran tanpa Komponen Item ${line.number} ${suffix}`);
    return [
      {
        id: `${line.number}-${suffix}`,
        description: line.description,
        category,
        unit: line.unit,
        oe: String(oe),
        offer: quoted === undefined ? "" : String(quoted),
        source: `${sheet} · ${priceCell(side, row)}`,
        volume: String(line.volume),
        number: line.number,
        level: level(line.number),
      },
    ];
  });
}

function registryRows(
  lines: readonly WorkLine[],
  sheet: string,
  prices?: Record<string, UnitPrices>,
): PriceFileRow[] {
  let parent = 0;
  return detailRows(lines).flatMap((entry): PriceFileRow[] => {
    if (entry.kind !== "line") return [];
    const { line, row } = entry;
    switch (line.kind) {
      case "bab":
      case "group":
        parent = level(line.number);
        return [
          {
            id: `${line.kind === "bab" ? "bab" : "kel"}-${line.number}`,
            description: line.description,
            group: true,
            number: line.number,
            level: parent,
          },
        ];
      case "note":
        return [
          { id: `ket-${row}`, description: line.description, group: true, level: parent + 1 },
        ];
      case "item":
        parent = level(line.number);
        return components(line, row, sheet, prices?.[line.number]);
    }
  });
}

export const oeRegistryRows = (oe: SyntheticOwnerEstimate) =>
  registryRows(oe.lines, SHEETS.oe.detail);
/** A Penawaran carries the OE's lines; only the Komponen Item hold its own Harga Satuan. */
export const offerRegistryRows = (oe: SyntheticOwnerEstimate, offer: SyntheticOffer) =>
  registryRows(oe.lines, SHEETS.offer.detail, offer.prices).filter((row) => !row.group);

const sourcesOf = (rows: readonly PriceFileRow[]): Source[] =>
  rows
    .filter((row) => !row.group)
    .map((row) => ({
      field: row.id,
      location: row.source!,
      quote: `${row.number} ${row.description} · ${row.unit}`,
    }));

/** A synthetic OE, or a Penawaran with its Vendor. */
export interface PriceFile {
  procurement: SyntheticProcurement;
  oe: SyntheticOwnerEstimate;
  vendor?: SyntheticVendor;
  offer?: SyntheticOffer;
}
/** Every synthetic OE and Penawaran with its Pengadaan, in seed order. */
export const syntheticPriceFiles = (
  procurements: readonly SyntheticProcurement[] = SYNTHETIC_PROCUREMENTS,
): PriceFile[] =>
  procurements.flatMap((procurement) => {
    const oe = procurement.ownerEstimate;
    if (!oe) return [];
    return [
      { procurement, oe },
      ...procurement.vendors.flatMap((vendor) =>
        vendor.offer ? [{ procurement, oe, vendor, offer: vendor.offer }] : [],
      ),
    ];
  });

/**
 * The kop of an OE detail sheet, cell by cell in reading order: title, owner, unit kerja (the
 * Fungsi), pekerjaan, date and revision.
 */
export function oeKop(procurement: Pick<SyntheticProcurement, "name">, oe: SyntheticOwnerEstimate) {
  return [
    ["A1", "RINCIAN OWNER ESTIMATE (OE)"],
    ["A2", OWNER_NAME],
    ["A3", oe.workUnit],
    ["A4", `Pekerjaan : ${procurement.name}`],
    [`${COLUMNS.amountMaterial}5`, "Date :"],
    [`${COLUMNS.amountServices}5`, formatDate(oe.date)],
    [`${COLUMNS.amountMaterial}6`, "Rev :"],
    [`${COLUMNS.amountServices}6`, String(oe.revision)],
  ] as const;
}

/** Every OE Historis as a file of the work it was made for. */
export const historicalPriceFiles = (): PriceFile[] =>
  [...SYNTHETIC_HISTORICAL_OE, DRIVE_HISTORICAL_OE].map(({ work }) => ({
    procurement: work,
    oe: work.ownerEstimate!,
  }));

/** The registry entry of an OE Historis; the generator adds the SHA-256 of the written workbook. */
export function historicalRegistryEntry(file: PriceFile) {
  const { fixtureId, fileName } = file.oe;
  return {
    id: fixtureId,
    name: fileName,
    path: `/files/${fileName}`,
    kind: "HISTORICAL_OE" as const,
    period: file.oe.date.slice(0, 4),
    sources: [] as Source[],
    warnings: [] as string[],
    groups: [] as string[],
  };
}

/** One entry of `file-registry.json`; the generator adds the SHA-256 of the written workbook. */
export function priceRegistryEntry(file: PriceFile) {
  const { fixtureId, fileName } = file.offer ?? file.oe;
  return {
    id: fixtureId,
    name: fileName,
    path: `/files/${fileName}`,
    kind: file.offer ? ("OFFER" as const) : ("OE" as const),
    scenario: "normal",
    vendorName: file.vendor?.name ?? null,
    warnings: [] as string[],
    groups: [PRICE_GROUP, "Ringkasan total"],
  };
}

/**
 * The lines and sources the registry carries for each synthetic workbook, by fixture id. They come
 * from the data module when the app starts, so the registry file keeps only names and SHA-256.
 */
export const SYNTHETIC_PRICE_ROWS: Record<string, { rows: PriceFileRow[]; sources: Source[] }> =
  Object.fromEntries(
    syntheticPriceFiles().map(({ oe, offer }) => {
      const rows = offer ? offerRegistryRows(oe, offer) : oeRegistryRows(oe);
      return [(offer ?? oe).fixtureId, { rows, sources: sourcesOf(rows) }];
    }),
  );

/** Pasangan Item of a synthetic Penawaran: each Komponen Item with the OE's, by Item number. */
export function syntheticPairs(fixtureId: string): PricePair[] | undefined {
  const file = syntheticPriceFiles().find(({ offer }) => offer?.fixtureId === fixtureId);
  if (!file?.offer) return undefined;
  const oeRows = oeRegistryRows(file.oe);
  return offerRegistryRows(file.oe, file.offer).map((row) => {
    const oe = oeRows.find((candidate) => candidate.id === row.id);
    if (!oe || oe.number !== row.number || oe.oe !== row.oe)
      throw new Error(`Komponen Item ${row.id} tidak ada di OE`);
    return {
      id: row.id,
      description: row.description,
      category: row.category!,
      unit: row.unit!,
      oe: row.oe!,
      offer: row.offer!,
      source: row.source!,
      matched: true,
      confirmed: false,
      revision: 1,
    };
  });
}

const units = [
  "",
  "satu",
  "dua",
  "tiga",
  "empat",
  "lima",
  "enam",
  "tujuh",
  "delapan",
  "sembilan",
  "sepuluh",
  "sebelas",
];
function words(value: number): string {
  if (value < 12) return units[value];
  if (value < 20) return `${units[value - 10]} belas`;
  if (value < 100) return `${units[Math.floor(value / 10)]} puluh ${words(value % 10)}`.trim();
  if (value < 200) return `seratus ${words(value - 100)}`.trim();
  if (value < 1_000) return `${units[Math.floor(value / 100)]} ratus ${words(value % 100)}`.trim();
  if (value < 2_000) return `seribu ${words(value - 1_000)}`.trim();
  for (const [size, name] of [
    [1e12, "triliun"],
    [1e9, "miliar"],
    [1e6, "juta"],
    [1e3, "ribu"],
  ] as const)
    if (value >= size)
      return `${words(Math.floor(value / size))} ${name} ${words(value % size)}`.trim();
  return "";
}
/** Terbilang of a whole rupiah amount: "Enam Miliar ... Rupiah". */
export function terbilang(amount: number) {
  if (!Number.isSafeInteger(amount) || amount < 0) throw new Error(`Bukan rupiah bulat: ${amount}`);
  const text = amount === 0 ? "nol" : words(amount);
  return `${text} rupiah`.replace(/(^|\s)\S/g, (letter) => letter.toUpperCase());
}
