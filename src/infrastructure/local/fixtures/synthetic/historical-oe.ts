/**
 * The OE Historis of Bank Data OE: eleven OE of earlier work, 2022–2026, in the same layout as the
 * OE of a Pengadaan (Bab, Kelompok Pekerjaan, Item Pekerjaan with Material and Jasa, Keterangan).
 * None of them belongs to a Pengadaan in PRISM. Descriptions and units overlap across the years on
 * purpose (pengecatan tangki m², mobilisasi Ls, galian tanah m³), and some Items have only Jasa or
 * only Material. Every description, volume and price is invented. The first three and the Drive
 * folder's OE print their prices exactly; the eight in `historical-oe-archive.ts` spread them.
 */
import {
  AVIATION_BUILDING_2025,
  AVTUR_FACILITY_2023,
  CATHODIC_PROTECTION_2023,
  EMERGENCY_EQUIPMENT_2024,
  JETTY_MANIFOLD_2026,
  LUBRICANT_WAREHOUSE_2022,
  PUMP_DEPOT_2022,
  TANK_REVITALIZATION_2025,
} from "./historical-oe-archive";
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

interface HistoricalSpec {
  period: string;
  /** Tells apart two files of one year in the file name and ID; the first files have none. */
  key?: string;
  /** Month of the OE date, two digits. */
  month?: string;
  functionName: Fungsi;
  name: string;
  location: string;
  /** Unit kerja on the kop; when it is exactly a Fungsi, the reader fills the Fungsi in. */
  workUnit: string;
  babs: Bab[];
  preparedBy: string;
  checkedBy: string;
}

const historical = ({
  period,
  key,
  month = "03",
  functionName,
  name,
  location,
  workUnit,
  babs,
  preparedBy,
  checkedBy,
}: HistoricalSpec): SyntheticHistoricalOE => {
  const id = key ? `history-${period}-${key.toLowerCase()}` : `history-${period}`;
  return {
    period,
    functionName,
    work: {
      id,
      name,
      number: "",
      functionName,
      category: "Jasa",
      createdAt: `${period}-${month}-01T08:00:00+07:00`,
      location,
      vendors: [],
      ownerEstimate: {
        fixtureId: id,
        fileName: key ? `OE-Historis-${period}-${key}.xlsx` : `OE-Historis-${period}.xlsx`,
        workUnit,
        date: `${period}-${month}-01`,
        revision: 0,
        profitAndRisk: 10,
        preparedBy: { name: preparedBy, title: "Perencana Teknik" },
        checkedBy: { name: checkedBy, title: "Kepala Unit" },
        lines: oeLines(babs, id),
      },
    },
  };
};

export const SYNTHETIC_HISTORICAL_OE: readonly SyntheticHistoricalOE[] = [
  historical({
    period: "2024",
    functionName: "Asset Operation Kalimantan",
    name: "Pemeliharaan Tangki Timbun Terminal",
    location: "Terminal Teluk Rangas",
    workUnit: "Asset Operation Kalimantan",
    babs: lines2024,
    preparedBy: "Bagas Wiradana Putra",
    checkedBy: "Ratna Kemuning Sari",
  }),
  historical({
    period: "2025",
    functionName: "Supply & Distribution Kalimantan",
    name: "Perbaikan Jalur Pipa dan Pengecatan Tangki",
    location: "Depot Sungai Ambalat",
    workUnit: "Supply and Distribution Kalimantan",
    babs: lines2025,
    preparedBy: "Laras Pitaloka Ayu",
    checkedBy: "Ratna Kemuning Sari",
  }),
  historical({
    period: "2026",
    functionName: "Asset Operation Kalimantan",
    name: "Pengecatan Ulang Tangki dan Pondasi Pompa",
    location: "Terminal Teluk Rangas",
    workUnit: "Asset Operation Kalimantan",
    babs: lines2026,
    preparedBy: "Bagas Wiradana Putra",
    checkedBy: "Damar Seta Prakoso",
  }),
  historical({
    period: "2022",
    key: "Pompa-Depot",
    month: "04",
    functionName: "Asset Operation Kalimantan",
    name: "Pemeliharaan Pompa Transfer dan Jalur Pipa Depot",
    location: "Depot Tanjung Selaras",
    workUnit: "Asset Operation Kalimantan",
    babs: PUMP_DEPOT_2022,
    preparedBy: "Yudha Pranata Wibisono",
    checkedBy: "Ratna Kemuning Sari",
  }),
  historical({
    period: "2022",
    key: "Gudang-Pelumas",
    month: "09",
    functionName: "Supply & Distribution Kalimantan",
    name: "Perbaikan Gudang Pelumas dan Area Bongkar Muat",
    location: "Depot Muara Lintang",
    workUnit: "Supply & Distribution Kalimantan",
    babs: LUBRICANT_WAREHOUSE_2022,
    preparedBy: "Sekar Ayuningtyas",
    checkedBy: "Damar Seta Prakoso",
  }),
  historical({
    period: "2023",
    key: "Fasilitas-Avtur",
    month: "05",
    functionName: "Aviation Kalimantan",
    name: "Perbaikan Fasilitas Pengisian Avtur",
    location: "DPPU Padang Seruling",
    workUnit: "Aviation Kalimantan",
    babs: AVTUR_FACILITY_2023,
    preparedBy: "Galih Mahendra Saputra",
    checkedBy: "Nirmala Kusumawardani",
  }),
  historical({
    period: "2023",
    key: "Proteksi-Katodik",
    month: "10",
    functionName: "Distribution Reliability & Engineering Kalimantan",
    name: "Peningkatan Proteksi Katodik Jalur Pipa",
    location: "Terminal Kuala Seruni",
    workUnit: "Distribution Reliability & Engineering Kalimantan",
    babs: CATHODIC_PROTECTION_2023,
    preparedBy: "Arya Bimantara",
    checkedBy: "Citra Larasati Dewanti",
  }),
  historical({
    period: "2024",
    key: "Tanggap-Darurat",
    month: "07",
    functionName: "HSSE Kalimantan",
    name: "Penyediaan Sarana Tanggap Darurat dan Rambu K3",
    location: "Terminal Teluk Rangas",
    workUnit: "HSSE Kalimantan",
    babs: EMERGENCY_EQUIPMENT_2024,
    preparedBy: "Wulan Sasmita",
    checkedBy: "Rendra Adiputra",
  }),
  historical({
    period: "2025",
    key: "Revitalisasi-Tangki",
    month: "02",
    functionName: "Asset Operation Kalimantan",
    name: "Revitalisasi Tangki Timbun dan Dinding Penahan Tumpahan",
    location: "Terminal Teluk Rangas",
    workUnit: "Asset Operation Kalimantan",
    babs: TANK_REVITALIZATION_2025,
    preparedBy: "Yudha Pranata Wibisono",
    checkedBy: "Damar Seta Prakoso",
  }),
  historical({
    period: "2025",
    key: "Bangunan-DPPU",
    month: "08",
    functionName: "Aviation Kalimantan",
    name: "Penggantian Atap dan Perbaikan Bangunan DPPU",
    location: "DPPU Bukit Kemuning",
    workUnit: "Aviation Kalimantan",
    babs: AVIATION_BUILDING_2025,
    preparedBy: "Galih Mahendra Saputra",
    checkedBy: "Nirmala Kusumawardani",
  }),
  historical({
    period: "2026",
    key: "Manifold-Dermaga",
    month: "06",
    functionName: "Distribution Reliability & Engineering Kalimantan",
    name: "Penggantian Pipa Transfer dan Manifold Dermaga",
    location: "Terminal Kuala Seruni",
    workUnit: "Distribution Reliability & Engineering Kalimantan",
    babs: JETTY_MANIFOLD_2026,
    preparedBy: "Arya Bimantara",
    checkedBy: "Citra Larasati Dewanti",
  }),
];

/**
 * An OE Historis that only the demo Drive folder holds: it is not seeded, so it can be taken from
 * the folder and published. Its kop names a Fungsi exactly.
 */
export const DRIVE_HISTORICAL_OE: SyntheticHistoricalOE = historical({
  period: "2023",
  functionName: "Supply & Distribution Kalimantan",
  name: "Pengecatan Tangki dan Pipa Penyalur",
  location: "Depot Sungai Ambalat",
  workUnit: "Supply & Distribution Kalimantan",
  babs: lines2023,
  preparedBy: "Laras Pitaloka Ayu",
  checkedBy: "Damar Seta Prakoso",
});
