/**
 * The OE Historis of Bank Data OE: three OE of earlier work, 2024–2026, in the same layout as the
 * OE of a Pengadaan (Bab, Kelompok Pekerjaan, Item Pekerjaan with Material and Jasa, Keterangan).
 * None of them belongs to a Pengadaan in PRISM. Descriptions and units overlap across the years on
 * purpose (pengecatan tangki m², mobilisasi Ls, galian tanah m³), and some Items have only Jasa or
 * only Material. Every description, volume and price is invented; prices are printed exactly.
 */
import { item, oeLines } from "./works";
import type { Bab } from "./works";
import type { SyntheticProcurement } from "./data";
import type { Fungsi } from "../../../../shared/kernel/fungsi";

const exact = { exact: true };

const lines2024: Bab[] = [
  {
    description: "PEKERJAAN PERSIAPAN",
    groups: [
      {
        description: "Mobilisasi",
        items: [
          item("Mobilisasi dan demobilisasi peralatan", "Ls", 1, "J", undefined, 12_500_000, exact),
          item("Penyusunan rencana K3 dan metode kerja", "Ls", 1, "J", undefined, 6_000_000, exact),
        ],
      },
    ],
  },
  {
    description: "PEKERJAAN TANAH",
    groups: [
      {
        description: "Galian dan Urugan",
        items: [
          item("Galian tanah", "m³", 120, "J", undefined, 95_000, exact),
          item("Urugan pasir bawah pondasi", "m³", 40, "MJ", 210_000, 65_000, exact),
        ],
      },
    ],
  },
  {
    description: "PEKERJAAN PENGECATAN",
    groups: [
      {
        description: "Pengecatan Tangki",
        items: [
          item("Pembersihan permukaan dengan sandblasting", "m²", 850, "J", undefined, 42_000, {
            ...exact,
            note: "Sampai kebersihan permukaan Sa 2,5",
          }),
          item("Pengecatan tangki timbun", "m²", 850, "MJ", 55_000, 30_000, exact),
          item("Pengecatan tangki (lis)", "m", 120, "MJ", 18_000, 9_000, exact),
        ],
      },
    ],
  },
];

const lines2025: Bab[] = [
  {
    description: "PEKERJAAN PERSIAPAN",
    groups: [
      {
        description: "Mobilisasi",
        items: [
          item("Mobilisasi dan demobilisasi peralatan", "Ls", 1, "J", undefined, 13_200_000, exact),
          item("Direksi keet sementara", "Ls", 1, "MJ", 7_500_000, 2_500_000, exact),
        ],
      },
    ],
  },
  {
    description: "PEKERJAAN TANAH DAN PIPA",
    groups: [
      {
        description: "Galian",
        items: [item("Galian tanah", "m³", 80, "J", undefined, 98_000, exact)],
      },
      {
        description: "Pemasangan Pipa",
        items: [
          item("Pipa baja karbon SCH 40 diameter 4 inci", "m", 60, "M", 640_000, undefined, exact),
          item("Pemasangan pipa baja karbon", "m", 60, "J", undefined, 125_000, exact),
        ],
      },
    ],
  },
  {
    description: "PEKERJAAN PENGECATAN",
    groups: [
      {
        description: "Pengecatan",
        items: [
          item("Pengecatan tangki", "m²", 640, "MJ", 60_000, 30_000, exact),
          item("Pengecatan pagar", "m²", 300, "MJ", 25_000, 15_000, exact),
        ],
      },
    ],
  },
];

const lines2026: Bab[] = [
  {
    description: "PEKERJAAN PERSIAPAN",
    groups: [
      {
        description: "Mobilisasi",
        items: [
          item(
            "Mobilisasi dan demobilisasi alat berat",
            "Ls",
            1,
            "J",
            undefined,
            15_000_000,
            exact,
          ),
        ],
      },
    ],
  },
  {
    description: "PEKERJAAN TANAH",
    groups: [
      {
        description: "Galian",
        items: [
          item("Galian tanah untuk pondasi", "m³", 150, "J", undefined, 102_000, exact),
          item("Pembuangan tanah galian", "m³", 150, "J", undefined, 45_000, exact),
        ],
      },
    ],
  },
  {
    description: "PEKERJAAN PENGECATAN",
    groups: [
      {
        description: "Pengecatan Tangki",
        items: [
          item("Pengecatan ulang tangki timbun", "m²", 900, "MJ", 65_000, 30_000, {
            ...exact,
            note: "Cat dasar, cat antara, dan cat akhir",
          }),
          item("Cat penanda nomor tangki", "bh", 6, "M", 450_000, undefined, exact),
        ],
      },
    ],
  },
];

const lines2023: Bab[] = [
  {
    description: "PEKERJAAN PERSIAPAN",
    groups: [
      {
        description: "Mobilisasi",
        items: [
          item("Mobilisasi dan demobilisasi peralatan", "Ls", 1, "J", undefined, 11_800_000, exact),
        ],
      },
    ],
  },
  {
    description: "PEKERJAAN TANAH",
    groups: [
      {
        description: "Galian",
        items: [item("Galian tanah", "m³", 60, "J", undefined, 90_000, exact)],
      },
    ],
  },
  {
    description: "PEKERJAAN PENGECATAN",
    groups: [
      {
        description: "Pengecatan Tangki",
        items: [
          item("Pengecatan tangki timbun", "m²", 720, "MJ", 50_000, 28_000, exact),
          item("Pengecatan pipa penyalur", "m²", 180, "MJ", 32_000, 18_000, exact),
        ],
      },
    ],
  },
];

/** One OE Historis: the work it was made for, and its year. */
export interface SyntheticHistoricalOE {
  period: string;
  /** The Fungsi the seed publishes it under. */
  functionName: Fungsi;
  /** The work as the OE kop names it; it is not a Pengadaan in PRISM. */
  work: SyntheticProcurement;
}

const historical = (
  period: string,
  functionName: Fungsi,
  name: string,
  location: string,
  workUnit: string,
  babs: Bab[],
  preparedBy: string,
  checkedBy: string,
): SyntheticHistoricalOE => ({
  period,
  functionName,
  work: {
    id: `history-${period}`,
    name,
    number: "",
    functionName,
    category: "Jasa",
    createdAt: `${period}-03-01T08:00:00+07:00`,
    location,
    vendors: [],
    ownerEstimate: {
      fixtureId: `history-${period}`,
      fileName: `OE-Historis-${period}.xlsx`,
      workUnit,
      date: `${period}-03-01`,
      revision: 0,
      profitAndRisk: 10,
      preparedBy: { name: preparedBy, title: "Perencana Teknik" },
      checkedBy: { name: checkedBy, title: "Kepala Unit" },
      lines: oeLines(babs, `history-${period}`),
    },
  },
});

export const SYNTHETIC_HISTORICAL_OE: readonly SyntheticHistoricalOE[] = [
  historical(
    "2024",
    "Asset Operation Kalimantan",
    "Pemeliharaan Tangki Timbun Terminal",
    "Terminal Teluk Rangas",
    "Asset Operation Kalimantan",
    lines2024,
    "Bagas Wiradana Putra",
    "Ratna Kemuning Sari",
  ),
  historical(
    "2025",
    "Supply & Distribution Kalimantan",
    "Perbaikan Jalur Pipa dan Pengecatan Tangki",
    "Depot Sungai Ambalat",
    "Supply and Distribution Kalimantan",
    lines2025,
    "Laras Pitaloka Ayu",
    "Ratna Kemuning Sari",
  ),
  historical(
    "2026",
    "Asset Operation Kalimantan",
    "Pengecatan Ulang Tangki dan Pondasi Pompa",
    "Terminal Teluk Rangas",
    "Asset Operation Kalimantan",
    lines2026,
    "Bagas Wiradana Putra",
    "Damar Seta Prakoso",
  ),
];

/**
 * An OE Historis that only the demo Drive folder holds: it is not seeded, so it can be taken from
 * the folder and published. Its kop names a Fungsi exactly.
 */
export const DRIVE_HISTORICAL_OE: SyntheticHistoricalOE = historical(
  "2023",
  "Supply & Distribution Kalimantan",
  "Pengecatan Tangki dan Pipa Penyalur",
  "Depot Sungai Ambalat",
  "Supply & Distribution Kalimantan",
  lines2023,
  "Laras Pitaloka Ayu",
  "Damar Seta Prakoso",
);
