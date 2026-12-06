import type { Snapshot } from "../domain/models";
import type { DocumentRecord } from "../../documents/domain/models";
import { confirmedRecap, currentOwnerEstimate } from "../../documents/application/queries";
import type { PrintedRecap } from "../../documents/application/queries";
import { currentPriceSources } from "../../price-deviation/application/queries";
import { reportValue } from "./report-format";

/**
 * The figures printed in the recap chain of a confirmed OE or Rincian Penawaran, as
 * `Rp5.500.000.000,00`; empty when the file is missing, not confirmed or does not print them.
 */
export interface CommercialFigures {
  primeCost: string;
  /** Total Harga + K&R. */
  totalWithMargin: string;
  /** Total Pembulatan Harga + K&R. */
  rounded: string;
}

/** One Vendor of a Berita Acara, its values written as the F-03 shows them. */
export interface BeritaAcaraVendor extends CommercialFigures {
  name: string;
  /** Komitmen TKDN, `35,15%`; empty when the result holds no combined TKDN. */
  tkdn: string;
  /** `Rp7.142.732.507,00`. */
  hea: string;
  /** `2`, or `2 (Seri)`. */
  rank: string;
  /** Rincian Penawaran terhadap OE/HPS: its Pembulatan against the OE's; empty when equal. */
  position: "Dibawah" | "Diatas" | "";
}

/**
 * The geometry of the two tables with a column per Vendor (Rincian TKDN dan Komersial,
 * Rekapitulasi), chosen so the widest HEA stays whole on a portrait page. Widths in twips.
 */
export interface VendorTableLayout {
  /** Font size in half-points: 18 (9 pt) down to 10 (5 pt). */
  size: number;
  /** "Rp" goes on a line of its own above every rupiah figure in a Vendor or OE column. */
  splitRp: boolean;
  /** "Rp" of the OE Pembulatan in the Aspek Komersial label goes on a line of its own. */
  splitTitle: boolean;
  /** Left and right cell margin. */
  margin: number;
  recap: { number: number; label: number; vendor: number };
  /** The OE column and every Vendor column share one width. */
  detail: { label: number; column: number };
}

/** What PRISM fills in a Berita Acara Rekapitulasi (F-03); every other blank stays for the Evaluator. */
export interface BeritaAcara {
  /** Nama Pekerjaan. */
  workName: string;
  /** Fungsi Pengadaan, written after "FPP - "; absent when the Pengadaan has none. */
  functionName?: string;
  /** In the order of the result's rows. */
  vendors: BeritaAcaraVendor[];
  /** The OE column of Rincian TKDN dan Komersial; its Pembulatan also heads Aspek Komersial. */
  oe: CommercialFigures;
  table: VendorTableLayout;
}

/** Text width of A4 portrait with 2.54 cm margins, in twips. */
const PORTRAIT_WIDTH = 9026;
/** Arial advance widths per 1000 em, enough for rupiah and percent figures. */
const ARIAL: Record<string, number> = {
  R: 722,
  p: 556,
  ".": 278,
  ",": 278,
  "%": 889,
  " ": 278,
  "(": 333,
  ")": 333,
};
const emWidth = (text: string) => [...text].reduce((sum, ch) => sum + (ARIAL[ch] ?? 556), 0) / 1000;
/** Whether every text fits a column of this width at a font size in half-points. */
const fitsAt = (texts: string[], width: number, margin: number, half: number) =>
  texts.every((text) => emWidth(text) * (half / 2) * 20 <= width - 2 * margin);
const withoutRp = (text: string) => text.replace(/^Rp/, "");

/** The rupiah texts of one column width. */
interface Column {
  texts: string[];
  width: number;
  /** Texts whose "Rp" never moves to a line of its own. */
  whole?: boolean;
}

/**
 * The largest font at which every rupiah figure fits its column: whole from 9 pt down to 6 pt;
 * when that is not enough, "Rp" moves to its own line and the font may go down to 5 pt.
 */
function fitSize(columns: Column[], margin: number) {
  const fits = (half: number, split: boolean) =>
    columns.every(({ texts, width, whole }) =>
      fitsAt(split && !whole ? texts.map(withoutRp) : texts, width, margin, half),
    );
  for (let half = 18; half >= 12; half--)
    if (fits(half, false)) return { size: half, splitRp: false };
  for (let half = 18; half >= 10; half--)
    if (fits(half, true)) return { size: half, splitRp: true };
  return { size: 10, splitRp: true };
}

const rupiahTexts = (figures: CommercialFigures) =>
  [figures.primeCost, figures.totalWithMargin, figures.rounded].filter(Boolean);

function vendorTableLayout(vendors: BeritaAcaraVendor[], oe: CommercialFigures): VendorTableLayout {
  const count = vendors.length;
  const many = count > 3;
  const crowded = count > 6;
  const margin = many ? 30 : 50;
  const recapLabel = crowded ? 1300 : many ? 1500 : 2200;
  const detailLabel = crowded ? 1100 : many ? 1300 : 1500;
  const recap = {
    number: 400,
    label: recapLabel,
    vendor: Math.round((PORTRAIT_WIDTH - recapLabel - 400) / count),
  };
  const detail = {
    label: detailLabel,
    column: Math.round((PORTRAIT_WIDTH - detailLabel) / (count + 1)),
  };
  // The Aspek Komersial label "(Rp…)" breaks after "(Rp" rather than shrink the table; what
  // follows must still fit.
  const title = oe.rounded ? `(${oe.rounded})` : "";
  const fit = fitSize(
    [
      // Rekapitulasi: HEA and Aspek Komersial.
      { texts: vendors.flatMap((v) => [v.hea, v.rounded]).filter(Boolean), width: recap.vendor },
      // Rincian TKDN dan Komersial, the OE column included.
      { texts: [oe, ...vendors].flatMap(rupiahTexts), width: detail.column },
      { texts: title ? [withoutRp(title.slice(1))] : [], width: recap.label, whole: true },
    ],
    margin,
  );
  return {
    ...fit,
    splitTitle: !fitsAt([title], recap.label, margin, fit.size),
    margin,
    recap,
    detail,
  };
}

/** Why a Berita Acara cannot be made yet. */
export const BERITA_ACARA_NEEDS_COMPLETE_RESULT =
  "Berita Acara butuh Hasil Evaluasi HEA yang lengkap.";

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

const NO_FIGURES: CommercialFigures = { primeCost: "", totalWithMargin: "", rounded: "" };
const rupiah = (value: string | undefined) =>
  value === undefined ? "" : `Rp${reportValue(value, "money2").text}`;

/** -1, 0 or 1 for two non-negative decimal strings, compared in full. */
function compareDecimal(a: string, b: string) {
  const places = Math.max(a.split(".")[1]?.length ?? 0, b.split(".")[1]?.length ?? 0);
  const scaled = (v: string) => {
    const [whole, fraction = ""] = v.split(".");
    return BigInt(whole + fraction.padEnd(places, "0"));
  };
  const [x, y] = [scaled(a), scaled(b)];
  return x < y ? -1 : x > y ? 1 : 0;
}

interface ReadFigures {
  figures: CommercialFigures;
  /** The Pembulatan as printed, for Dibawah/Diatas. */
  rounded?: string;
}

/** The figures of one file; a file that cannot be read empties only its own column. */
function readFigures(name: string, find: () => DocumentRecord | undefined): ReadFigures {
  try {
    const recap: PrintedRecap = confirmedRecap(find());
    return {
      figures: {
        primeCost: rupiah(recap.primeCost),
        totalWithMargin: rupiah(recap.totalWithMargin),
        rounded: rupiah(recap.rounded),
      },
      rounded: recap.rounded,
    };
  } catch (error) {
    console.warn(`Angka komersial ${name} untuk Berita Acara tidak terbaca.`, error);
    return { figures: NO_FIGURES };
  }
}

interface Commercial {
  oe: CommercialFigures;
  vendors: (CommercialFigures & Pick<BeritaAcaraVendor, "position">)[];
}

/**
 * Prime Cost, Total + K&R and Pembulatan of the OE and of each row's Vendor, from the files in
 * force now. Nothing is calculated: Dibawah/Diatas only compares the two printed Pembulatan.
 */
function commercialFigures(snapshot: Snapshot, documents: readonly DocumentRecord[]): Commercial {
  const oe = readFigures("OE", () => currentOwnerEstimate(documents, snapshot.procurementId));
  const vendors = snapshot.rows.map((row): Commercial["vendors"][number] => {
    const offer = readFigures(`Rincian Penawaran ${row.vendorName ?? ""}`.trim(), () =>
      row.vendorId === undefined
        ? undefined
        : currentPriceSources(documents, snapshot.procurementId, row.vendorId).offer,
    );
    const order =
      offer.rounded === undefined || oe.rounded === undefined
        ? 0
        : compareDecimal(offer.rounded, oe.rounded);
    return { ...offer.figures, position: order < 0 ? "Dibawah" : order > 0 ? "Diatas" : "" };
  });
  return { oe: oe.figures, vendors };
}

/**
 * The content of a Berita Acara from a complete Hasil Evaluasi HEA. It reads only the saved
 * values, rounded for display as the HEA report rounds them, and the recap figures printed in the
 * confirmed OE and Rincian Penawaran; nothing is recalculated.
 */
export function buildBeritaAcara(
  snapshot: Snapshot,
  procurement: { name: string; functionName: string },
  documents: readonly DocumentRecord[] = [],
): BeritaAcara {
  if (snapshot.module !== "HEA") throw new Error("Berita Acara hanya dari Hasil Evaluasi HEA.");
  if (
    snapshot.status !== "COMPLETE" ||
    !snapshot.rows.length ||
    snapshot.rows.some((row) => row.hea === undefined)
  )
    throw new Error(BERITA_ACARA_NEEDS_COMPLETE_RESULT);
  const saved = record(record(snapshot.inputs).procurement);
  let commercial: Commercial;
  try {
    commercial = commercialFigures(snapshot, documents);
  } catch (error) {
    // The commercial figures never hold up a Berita Acara.
    console.warn("Angka komersial Berita Acara tidak terbaca.", error);
    commercial = {
      oe: NO_FIGURES,
      vendors: snapshot.rows.map(() => ({ ...NO_FIGURES, position: "" })),
    };
  }
  const vendors = snapshot.rows.map((row, i): BeritaAcaraVendor => {
    const tkdn = row.calculation?.tkdnCombined;
    const seri =
      row.rank !== undefined && snapshot.rows.filter((r) => r.rank === row.rank).length > 1;
    return {
      name: row.vendorName ?? "",
      tkdn: tkdn === undefined ? "" : reportValue(tkdn, "percent2").text,
      hea: `Rp${reportValue(row.hea, "money").text},00`,
      rank: row.rank === undefined ? "" : seri ? `${row.rank} (Seri)` : String(row.rank),
      ...commercial.vendors[i],
    };
  });
  return {
    workName: typeof saved.name === "string" ? saved.name : procurement.name,
    functionName: procurement.functionName.trim() || undefined,
    vendors,
    oe: commercial.oe,
    table: vendorTableLayout(vendors, commercial.oe),
  };
}

/** `Berita Acara - <Nomor Pengadaan>.docx`, without characters a file name cannot hold. */
export function beritaAcaraFilename(number: string) {
  return `Berita Acara - ${number.replace(/[\\/:*?"<>|]/g, "-")}.docx`;
}
