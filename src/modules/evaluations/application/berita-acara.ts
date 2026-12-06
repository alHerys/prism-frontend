import type { Snapshot } from "../domain/models";
import { reportValue } from "./report-format";

/** One Vendor of a Berita Acara, its values written as the F-03 shows them. */
export interface BeritaAcaraVendor {
  name: string;
  /** Komitmen TKDN, `35,15%`; empty when the result holds no combined TKDN. */
  tkdn: string;
  /** `Rp7.142.732.507,00`. */
  hea: string;
  /** `2`, or `2 (Seri)`. */
  rank: string;
}

/**
 * The geometry of the two tables with a column per Vendor (Rincian TKDN dan Komersial,
 * Rekapitulasi), chosen so the widest HEA stays whole on a portrait page. Widths in twips.
 */
export interface VendorTableLayout {
  /** Font size in half-points: 18 (9 pt) down to 10 (5 pt). */
  size: number;
  /** "Rp" goes on a line of its own above the HEA. */
  splitRp: boolean;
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
  table: VendorTableLayout;
}

/** Text width of A4 portrait with 2.54 cm margins, in twips. */
const PORTRAIT_WIDTH = 9026;
/** Arial advance widths per 1000 em, enough for rupiah and percent figures. */
const ARIAL: Record<string, number> = { R: 722, p: 556, ".": 278, ",": 278, "%": 889, " ": 278 };
const emWidth = (text: string) => [...text].reduce((sum, ch) => sum + (ARIAL[ch] ?? 556), 0) / 1000;

/**
 * The largest font at which the widest HEA fits its column: whole from 9 pt down to 6 pt; when
 * that is not enough, "Rp" moves to its own line and the font may go down to 5 pt.
 */
function fitSize(texts: string[], column: number, margin: number) {
  const room = column - 2 * margin;
  const fits = (list: string[], half: number) =>
    Math.max(...list.map(emWidth)) * (half / 2) * 20 <= room;
  for (let half = 18; half >= 12; half--)
    if (fits(texts, half)) return { size: half, splitRp: false };
  const numbers = texts.map((text) => text.replace(/^Rp/, ""));
  for (let half = 18; half >= 10; half--)
    if (fits(numbers, half)) return { size: half, splitRp: true };
  return { size: 10, splitRp: true };
}

function vendorTableLayout(heas: string[]): VendorTableLayout {
  const count = heas.length;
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
  return {
    ...fitSize(heas, recap.vendor, margin),
    margin,
    recap,
    detail: {
      label: detailLabel,
      column: Math.round((PORTRAIT_WIDTH - detailLabel) / (count + 1)),
    },
  };
}

/** Why a Berita Acara cannot be made yet. */
export const BERITA_ACARA_NEEDS_COMPLETE_RESULT =
  "Berita Acara butuh Hasil Evaluasi HEA yang lengkap.";

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

/**
 * The content of a Berita Acara from a complete Hasil Evaluasi HEA. It reads only the saved
 * values, rounded for display as the HEA report rounds them; nothing is recalculated.
 */
export function buildBeritaAcara(
  snapshot: Snapshot,
  procurement: { name: string; functionName: string },
): BeritaAcara {
  if (snapshot.module !== "HEA") throw new Error("Berita Acara hanya dari Hasil Evaluasi HEA.");
  if (
    snapshot.status !== "COMPLETE" ||
    !snapshot.rows.length ||
    snapshot.rows.some((row) => row.hea === undefined)
  )
    throw new Error(BERITA_ACARA_NEEDS_COMPLETE_RESULT);
  const saved = record(record(snapshot.inputs).procurement);
  const vendors = snapshot.rows.map((row) => {
    const tkdn = row.calculation?.tkdnCombined;
    const seri =
      row.rank !== undefined && snapshot.rows.filter((r) => r.rank === row.rank).length > 1;
    return {
      name: row.vendorName ?? "",
      tkdn: tkdn === undefined ? "" : reportValue(tkdn, "percent2").text,
      hea: `Rp${reportValue(row.hea, "money").text},00`,
      rank: row.rank === undefined ? "" : seri ? `${row.rank} (Seri)` : String(row.rank),
    };
  });
  return {
    workName: typeof saved.name === "string" ? saved.name : procurement.name,
    functionName: procurement.functionName.trim() || undefined,
    vendors,
    table: vendorTableLayout(vendors.map((vendor) => vendor.hea)),
  };
}

/** `Berita Acara - <Nomor Pengadaan>.docx`, without characters a file name cannot hold. */
export function beritaAcaraFilename(number: string) {
  return `Berita Acara - ${number.replace(/[\\/:*?"<>|]/g, "-")}.docx`;
}
