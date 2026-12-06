import type { Actor } from "../../../shared/kernel/actor";
import type { WhatIfWorkspace } from "./what-if";
import { rupiah, shortPercent, signedRupiah } from "./what-if-format";

export interface WhatIfReportColumn {
  label: string;
  align: "left" | "right" | "center";
  /** Share of the table width. */
  width: number;
}

export interface WhatIfReportTable {
  heading: string;
  columns: readonly WhatIfReportColumn[];
  /** One text per column. */
  rows: readonly (readonly string[])[];
}

/**
 * What the What-if PDF says (DEC-022, Pembaruan 6 Desember 2026): an internal paper for the
 * Negosiasi Opsi, never a Hasil Evaluasi or Berita Acara. Texts are as the screen writes them; the
 * PDF writer only lays them out.
 */
export interface WhatIfReport {
  title: string;
  /** Label and value, in order. */
  facts: readonly (readonly [string, string])[];
  tables: readonly WhatIfReportTable[];
  /** Under every page, beside its page number. */
  footer: string;
}

export interface WhatIfReportInput {
  /** The simulation as open, saved or not. */
  workspace: WhatIfWorkspace;
  procurement: { name: string; number: string };
  /** The Akun exporting it. */
  printedBy: Actor | null;
  printedAt: string;
  /** The time zone of the Profil. */
  timeZone: string;
}

/** A moment as the screen writes it: "6 Des 2026, 17.40 WITA". */
const reportTime = (value: string, timeZone: string) =>
  new Date(value).toLocaleString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
    timeZoneName: "short",
  });

export function buildWhatIfReport({
  workspace,
  procurement,
  printedBy,
  printedAt,
  timeZone,
}: WhatIfReportInput): WhatIfReport {
  const { titikAwal, preferences, thresholds } = workspace;
  const rank = (row: { rank: number; tied: boolean }) =>
    row.tied ? `${row.rank} (Seri)` : String(row.rank);
  return {
    title: "Hasil Simulasi What-if",
    facts: [
      ["Pengadaan", procurement.name],
      ["Nomor Pengadaan", procurement.number],
      ["Titik Awal", `Hasil Evaluasi HEA ${reportTime(titikAwal.createdAt, timeZone)}`],
      ...(titikAwal.actor ? [["Dihitung oleh", titikAwal.actor.name] as const] : []),
      [
        "Preferensi barang",
        `${shortPercent(preferences.goods)} (ambang TKDN ${shortPercent(thresholds.goods)})`,
      ],
      [
        "Preferensi jasa",
        `${shortPercent(preferences.services)} (ambang TKDN ${shortPercent(thresholds.services)})`,
      ],
    ],
    tables: [
      {
        heading: "HEA dan Peringkat Vendor",
        columns: [
          { label: "Peringkat Simulasi", align: "center", width: 1.1 },
          { label: "Vendor", align: "left", width: 2.6 },
          { label: "HEA Titik Awal", align: "right", width: 1.6 },
          { label: "HEA Simulasi", align: "right", width: 1.6 },
          { label: "Selisih HEA", align: "right", width: 1.5 },
          { label: "Peringkat Titik Awal", align: "center", width: 1.1 },
        ],
        rows: workspace.results.map((row) => {
          const was = titikAwal.results.find((other) => other.vendorId === row.vendorId)!;
          return [
            rank(row),
            row.vendorName,
            rupiah(was.hea),
            rupiah(row.hea),
            signedRupiah(row.heaChange),
            rank(was),
          ];
        }),
      },
    ],
    footer: `Simulasi What-if PRISM · bukan Hasil Evaluasi · dicetak ${reportTime(printedAt, timeZone)}${printedBy ? ` oleh ${printedBy.name}` : ""}`,
  };
}

/** "What-if-PRC-2026-009-2026-12-06.pdf": the Pengadaan and the day printed, in the Profil zone. */
export function whatIfReportFilename(
  procurement: { number: string },
  printedAt: string,
  timeZone: string,
) {
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(printedAt));
  return `What-if-${procurement.number.replace(/[^\w-]/g, "-")}-${day}.pdf`;
}
