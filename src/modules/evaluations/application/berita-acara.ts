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

/** What PRISM fills in a Berita Acara Rekapitulasi (F-03); every other blank stays for the Evaluator. */
export interface BeritaAcara {
  /** Nama Pekerjaan. */
  workName: string;
  /** Fungsi Pengadaan, written after "FPP - "; absent when the Pengadaan has none. */
  functionName?: string;
  /** In the order of the result's rows. */
  vendors: BeritaAcaraVendor[];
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
  if (snapshot.status !== "COMPLETE" || snapshot.rows.some((row) => row.hea === undefined))
    throw new Error(BERITA_ACARA_NEEDS_COMPLETE_RESULT);
  const saved = record(record(snapshot.inputs).procurement);
  return {
    workName: typeof saved.name === "string" ? saved.name : procurement.name,
    functionName: procurement.functionName.trim() || undefined,
    vendors: snapshot.rows.map((row) => {
      const tkdn = row.calculation?.tkdnCombined;
      const seri =
        row.rank !== undefined && snapshot.rows.filter((r) => r.rank === row.rank).length > 1;
      return {
        name: row.vendorName ?? "",
        tkdn: tkdn === undefined ? "" : reportValue(tkdn, "percent2").text,
        hea: `Rp${reportValue(row.hea, "money").text},00`,
        rank: row.rank === undefined ? "" : seri ? `${row.rank} (Seri)` : String(row.rank),
      };
    }),
  };
}

/** `Berita Acara - <Nomor Pengadaan>.docx`, without characters a file name cannot hold. */
export function beritaAcaraFilename(number: string) {
  return `Berita Acara - ${number.replace(/[\\/:*?"<>|]/g, "-")}.docx`;
}
