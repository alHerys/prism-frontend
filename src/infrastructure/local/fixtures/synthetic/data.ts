import type { Fungsi } from "../../../../shared/kernel/fungsi";
import type { ProcurementCategory } from "../../../../modules/procurement/domain/models";
/**
 * Synthetic standard-mode Pengadaan: the single source for the seed and for the files in
 * `public/files/`. Every name, address, person, description and figure is invented; only the shape
 * of the documents follows the Form A5 an Evaluator receives.
 *
 * Amounts are whole rupiah. TKDN is the printed ratio Biaya Dalam Negeri ÷ Biaya Total of a sub
 * jumlah; the tests check that it matches the lines exactly.
 */
import { offerPrices, PIPELINE_OE_LINES, workItems } from "./works";
import { JETTY_OE_LINES } from "./works-jetty";
import type { PricingProfile, UnitPrices, WorkLine } from "./works";

/** How a Vendor prints its Form A5; the generator alternates them. */
export type FormA5Style =
  /** Light blue table head, numbers as 1,234,567. */
  | "blue"
  /** Yellow table head, green sub jumlah, numbers as 1.234.567 and % TKDN on every line. */
  | "yellow"
  /** Black and white. */
  | "plain";

export interface SyntheticCostLine {
  name: string;
  /** Biaya Dalam Negeri. */
  domestic: number;
  /** Biaya Luar Negeri. */
  foreign: number;
}

/** Printed totals that differ from the sum of their lines: a Vendor's own arithmetic slip. */
export interface Misprint {
  servicesTotal?: number;
  combinedTotal?: number;
  offerTotal?: number;
}

export interface SyntheticFormA5 {
  fixtureId: string;
  fileName: string;
  style: FormA5Style;
  /** Place and date above the signature. */
  city: string;
  date: string;
  /** Printed TKDN as ratios, e.g. "0.249". */
  tkdn: { goods: string; services: string };
  /** A TKDN the reading gets wrong, as the ratio it gives; the Evaluator corrects it. */
  misread?: { goods?: string; services?: string };
  /** Komponen Bukan Biaya. */
  knb: number;
  /** The Komponen Biaya table: two Barang lines and four Jasa lines. */
  components?: { goods: SyntheticCostLine[]; services: SyntheticCostLine[] };
  /** Without a Komponen Biaya table the Form A5 prints only HPB and HPJ. */
  withoutComponents?: { hpb: number; hpj: number };
  misprint?: Misprint;
}

/** A Vendor's Penawaran: a Bill of Quantity with the OE's lines and the Vendor's Harga Satuan. */
export interface SyntheticOffer {
  fixtureId: string;
  fileName: string;
  /** Place and date above the signature. */
  city: string;
  date: string;
  /** Harga Satuan by Item Pekerjaan number, with the same Komponen Item as the OE. */
  prices: Record<string, UnitPrices>;
}

export interface SyntheticVendor {
  id: string;
  name: string;
  /** Kop surat: street, then city and postal code. */
  address: [string, string];
  /** Direktur who signs the Form A5 and the Penawaran. */
  signer: string;
  formA5: SyntheticFormA5;
  offer?: SyntheticOffer;
}

export interface Signatory {
  name: string;
  title: string;
}

/** The Owner Estimate of a Pengadaan: a Rekapitulasi and a detail sheet. */
export interface SyntheticOwnerEstimate {
  fixtureId: string;
  fileName: string;
  /** Unit kerja under the owner's name on the kop. */
  workUnit: string;
  date: string;
  revision: number;
  /** Keuntungan & Resiko on the Rekapitulasi, in whole percent of Total Sub Jumlah. */
  profitAndRisk: number;
  preparedBy: Signatory;
  checkedBy: Signatory;
  lines: readonly WorkLine[];
}

export interface SyntheticProcurement {
  id: string;
  name: string;
  number: string;
  functionName: Fungsi;
  category: ProcurementCategory;
  createdAt: string;
  /** Lokasi printed on Form A5. */
  location: string;
  /**
   * Confirmed by the Evaluator; different on every Pengadaan. A Pengadaan without Preferensi is
   * still running: its documents are uploaded but not reviewed.
   */
  preferences?: { preferensi_barang: string; preferensi_jasa: string };
  vendors: SyntheticVendor[];
  ownerEstimate?: SyntheticOwnerEstimate;
}

/** The owner named in every statement. */
export const OWNER_NAME = "PT Contoh Energi Niaga";

const goods = (material: [number, number], equipment: [number, number]) => [
  { name: "Bahan Baku / Material Langsung", domestic: material[0], foreign: material[1] },
  { name: "Barang Jadi / Peralatan", domestic: equipment[0], foreign: equipment[1] },
];
const services = (
  management: [number, number],
  tools: [number, number],
  construction: [number, number],
  general: [number, number],
) => [
  { name: "Manajemen Proyek dan Perekayasaan", domestic: management[0], foreign: management[1] },
  { name: "Alat Kerja dan Fasilitas Kerja", domestic: tools[0], foreign: tools[1] },
  { name: "Konstruksi dan Fabrikasi", domestic: construction[0], foreign: construction[1] },
  { name: "Jasa Umum", domestic: general[0], foreign: general[1] },
];

/** Jumlah Harga Material and Jasa of a Penawaran: volume × Harga Satuan, summed. */
export function offerTotals(lines: readonly WorkLine[], prices: Record<string, UnitPrices>) {
  let material = 0,
    services = 0;
  for (const { number, volume } of workItems(lines)) {
    material += volume * (prices[number].material ?? 0);
    services += volume * (prices[number].services ?? 0);
  }
  return { material, services };
}

/**
 * Splits whole thousands by shares, the last part taking the remainder; with `limits`, a part
 * never exceeds its limit.
 */
function split(total: number, shares: number[], limits?: number[]) {
  const parts = shares.map((share) => Math.round((total * share) / 1_000) * 1_000);
  parts[parts.length - 1] = total - parts.slice(0, -1).reduce((sum, part) => sum + part, 0);
  if (parts.some((part, index) => part < 0 || (limits && part > limits[index])))
    throw new Error(`Pembagian ${total} tidak muat: ${parts.join(", ")}`);
  return parts;
}

interface ComponentShares {
  /** Per mille, e.g. 418 for TKDN 41,8%. */
  tkdn: { goods: number; services: number };
  goods: { total: number[]; domestic: number[] };
  services: { total: number[]; domestic: number[] };
}
/**
 * The Komponen Biaya table of a Vendor whose HPB and HPJ are the Material and Jasa totals of its
 * Penawaran. Biaya Dalam Negeri is exactly TKDN × Biaya Total of each sub jumlah.
 */
function componentsFor(
  totals: { material: number; services: number },
  shares: ComponentShares,
): NonNullable<SyntheticFormA5["components"]> {
  const lines = (
    names: readonly string[],
    total: number,
    tkdn: number,
    part: { total: number[]; domestic: number[] },
  ) => {
    const totalParts = split(total, part.total);
    const domestic = split((total / 1_000) * tkdn, part.domestic, totalParts);
    return names.map((name, index) => ({
      name,
      domestic: domestic[index],
      foreign: totalParts[index] - domestic[index],
    }));
  };
  return {
    goods: lines(
      ["Bahan Baku / Material Langsung", "Barang Jadi / Peralatan"],
      totals.material,
      shares.tkdn.goods,
      shares.goods,
    ),
    services: lines(
      [
        "Manajemen Proyek dan Perekayasaan",
        "Alat Kerja dan Fasilitas Kerja",
        "Konstruksi dan Fabrikasi",
        "Jasa Umum",
      ],
      totals.services,
      shares.tkdn.services,
      shares.services,
    ),
  };
}

interface PricedVendor extends Omit<SyntheticVendor, "formA5" | "offer"> {
  key: string;
  misread?: SyntheticFormA5["misread"];
  style: FormA5Style;
  city: string;
  formDate: string;
  offerDate: string;
  knb: number;
  shares: ComponentShares;
  pricing: PricingProfile;
}
const permille = (value: number) => (value / 1_000).toString();
/**
 * A Vendor that prices the OE lines; its Form A5 carries the Material and Jasa totals of its
 * Penawaran as HPB and HPJ.
 */
const pricedVendor =
  (lines: readonly WorkLine[]) =>
  (vendor: PricedVendor): SyntheticVendor => {
    const { key, style, city, formDate, offerDate, knb, shares, pricing, misread, ...identity } =
      vendor;
    const prices = offerPrices(`offer/${key}`, pricing, lines);
    const name = identity.name.replace(/^(PT|CV) /, "").replaceAll(" ", "-");
    return {
      ...identity,
      formA5: {
        fixtureId: `a5-${key}`,
        fileName: `Form-A5-${name}.pdf`,
        style,
        city,
        date: formDate,
        tkdn: { goods: permille(shares.tkdn.goods), services: permille(shares.tkdn.services) },
        ...(misread ? { misread } : {}),
        knb,
        components: componentsFor(offerTotals(lines, prices), shares),
      },
      offer: {
        fixtureId: `bid-${key}`,
        fileName: `Penawaran-${name}.xlsx`,
        city,
        date: offerDate,
        prices,
      },
    };
  };
const pipelineVendor = pricedVendor(PIPELINE_OE_LINES);

/**
 * Pengadaan 1: four Vendors price one OE of about 250 lines in Bab I–IV. The edge cases of Harga
 * Timpang sit on fixed Harga Satuan: Tanjung Arus offers the 8 inci gate valve at exactly 110% of
 * OE and Selat Baruna Rp1.000 above it; Lintang Pesisir prices mobilisation of equipment at exactly
 * 110% and demobilisation at a valid Rp0, as does Tanjung Arus for the valve training. Lintang
 * Pesisir also prices Bab I high. Each Form A5 carries the Material and Jasa totals of its
 * Penawaran as HPB and HPJ.
 */
const pipeline: SyntheticProcurement = {
  id: "proc-pipa-penyalur",
  name: "Penggantian Pipa Penyalur BBM Terminal",
  number: "PRC-2026-009",
  functionName: "Supply & Distribution Kalimantan",
  category: "Barang/Jasa",
  createdAt: "2026-09-30T08:30:00+07:00",
  location: "Terminal Tanjung Seruni",
  preferences: { preferensi_barang: "0.11", preferensi_jasa: "0.07" },
  ownerEstimate: {
    fixtureId: "oe-pipa-penyalur",
    fileName: "OE-Penggantian-Pipa-Penyalur.xlsx",
    workUnit: "Unit Rekayasa Fasilitas Distribusi",
    date: "2026-09-21",
    revision: 1,
    profitAndRisk: 10,
    preparedBy: { name: "Yudistira Pramana Halim", title: "Perencana Teknik" },
    checkedBy: { name: "Kartika Sekarwangi Utomo", title: "Kepala Unit Rekayasa" },
    lines: PIPELINE_OE_LINES,
  },
  vendors: [
    pipelineVendor({
      key: "tanjung-arus",
      id: "vendor-tanjung-arus",
      name: "PT Tanjung Arus Pipindo",
      address: ["Jl. Nangka Lima No. 23, Kel. Karang Melati", "Balikpapan 76121"],
      signer: "Wahyu Adiprana Kusnadi",
      style: "blue",
      city: "Balikpapan",
      formDate: "2026-10-06",
      offerDate: "2026-10-06",
      knb: 95_000_000,
      shares: {
        tkdn: { goods: 418, services: 364 },
        goods: { total: [0.64, 0.36], domestic: [0.7, 0.3] },
        services: { total: [0.16, 0.22, 0.47, 0.15], domestic: [0.22, 0.12, 0.5, 0.16] },
      },
      pricing: {
        mean: 0.95,
        spread: 0.08,
        high: 0.03,
        highPreparation: 0.05,
        fixed: { "3.2.10": { material: 20_625_000 }, "4.3.5": { services: 0 } },
      },
    }),
    pipelineVendor({
      key: "selat-baruna",
      id: "vendor-selat-baruna",
      name: "PT Selat Baruna Konstruksi",
      address: ["Jl. Rambutan Manis No. 7, Kel. Sungai Pinang Hulu", "Samarinda 75119"],
      signer: "Theresia Mulyaningsih Rumapea",
      style: "yellow",
      city: "Samarinda",
      formDate: "2026-10-07",
      offerDate: "2026-10-07",
      knb: 120_000_000,
      shares: {
        tkdn: { goods: 262, services: 318 },
        goods: { total: [0.58, 0.42], domestic: [0.66, 0.34] },
        services: { total: [0.18, 0.2, 0.46, 0.16], domestic: [0.24, 0.1, 0.48, 0.18] },
      },
      pricing: {
        mean: 0.99,
        spread: 0.1,
        high: 0.1,
        highPreparation: 0.25,
        fixed: { "3.2.10": { material: 20_626_000 } },
      },
    }),
    pipelineVendor({
      key: "lintang-pesisir",
      id: "vendor-lintang-pesisir",
      name: "CV Lintang Pesisir Mekanikal",
      address: ["Jl. Pinus Raya No. 45, Kel. Teluk Dalam Asri", "Banjarmasin 70119"],
      signer: "Fajar Nugraha Simanjuntak",
      style: "plain",
      city: "Banjarmasin",
      formDate: "2026-10-08",
      offerDate: "2026-10-08",
      knb: 80_000_000,
      shares: {
        tkdn: { goods: 305, services: 297 },
        goods: { total: [0.61, 0.39], domestic: [0.62, 0.38] },
        services: { total: [0.15, 0.24, 0.45, 0.16], domestic: [0.2, 0.14, 0.48, 0.18] },
      },
      pricing: {
        mean: 0.9,
        spread: 0.1,
        high: 0.06,
        highPreparation: 0.6,
        fixed: { "1.2.1": { services: 53_350_000 }, "1.2.3": { services: 0 } },
      },
    }),
    pipelineVendor({
      key: "bumi-kenanga",
      id: "vendor-bumi-kenanga",
      name: "PT Bumi Kenanga Rekayasa",
      address: ["Jl. Melinjo Indah No. 58, Kel. Gunung Sari Hilir", "Balikpapan 76122"],
      signer: "Citra Anindya Pratiwi",
      style: "blue",
      city: "Balikpapan",
      formDate: "2026-10-09",
      offerDate: "2026-10-09",
      knb: 140_000_000,
      shares: {
        tkdn: { goods: 512, services: 455 },
        goods: { total: [0.66, 0.34], domestic: [0.68, 0.32] },
        services: { total: [0.17, 0.21, 0.48, 0.14], domestic: [0.2, 0.15, 0.5, 0.15] },
      },
      pricing: { mean: 1.02, spread: 0.07, high: 0.08, highPreparation: 0.1 },
    }),
  ],
};

/**
 * Pengadaan 2: Seri at the Titik Awal. Sungai Lebar and Kayu Ara both stay below the TKDN
 * thresholds (Sungai Lebar at TKDN Barang 24,9%), so neither gets Preferensi and their equal
 * HPB + HPJ + KNB gives exactly the same HEA. Bukit Lumpang is third, so its Harga Target to
 * Peringkat 2 has no room between the two.
 */
const tank: SyntheticProcurement = {
  id: "proc-tangki-timbun",
  name: "Pemeliharaan Tangki Timbun",
  number: "PRC-2026-014",
  functionName: "Asset Operation Kalimantan",
  category: "Jasa",
  createdAt: "2026-10-05T09:30:00+07:00",
  location: "Terminal Teluk Kenari",
  preferences: { preferensi_barang: "0.1", preferensi_jasa: "0.05" },
  vendors: [
    {
      id: "vendor-sungai-lebar",
      name: "PT Sungai Lebar Rekatama",
      address: ["Jl. Teratai Ungu No. 17, Kel. Teluk Seruni", "Balikpapan 76114"],
      signer: "Rangga Wiratmaja Sulistyo",
      formA5: {
        fixtureId: "a5-sungai-lebar",
        fileName: "Form-A5-Sungai-Lebar-Rekatama.pdf",
        style: "blue",
        city: "Balikpapan",
        date: "2026-10-09",
        tkdn: { goods: "0.249", services: "0.275" },
        knb: 185_000_000,
        components: {
          goods: goods([412_600_000, 1_187_400_000], [185_000_000, 615_000_000]),
          services: services(
            [210_000_000, 240_000_000],
            [96_250_000, 513_750_000],
            [412_000_000, 1_188_000_000],
            [148_000_000, 342_000_000],
          ),
        },
      },
    },
    {
      id: "vendor-kayu-ara",
      name: "PT Kayu Ara Teknindo",
      address: ["Jl. Cempedak Hijau No. 4, Kel. Padang Kemuning", "Samarinda 75117"],
      signer: "Sekar Ayu Prameswari",
      formA5: {
        fixtureId: "a5-kayu-ara",
        fileName: "Form-A5-Kayu-Ara-Teknindo.pdf",
        style: "yellow",
        city: "Samarinda",
        date: "2026-10-10",
        tkdn: { goods: "0.216", services: "0.26" },
        knb: 145_000_000,
        components: {
          goods: goods([401_400_000, 1_348_600_000], [171_000_000, 729_000_000]),
          services: services(
            [182_000_000, 238_000_000],
            [88_400_000, 471_600_000],
            [389_000_000, 1_121_000_000],
            [105_000_000, 345_000_000],
          ),
        },
      },
    },
    {
      id: "vendor-bukit-lumpang",
      name: "CV Bukit Lumpang Mandiri",
      address: ["Jl. Lumbung Padi No. 88, Kel. Bukit Kenanga", "Balikpapan 76125"],
      signer: "Bonifasius Tarigan Sembiring",
      formA5: {
        fixtureId: "a5-bukit-lumpang",
        fileName: "Form-A5-Bukit-Lumpang-Mandiri.pdf",
        style: "plain",
        city: "Balikpapan",
        date: "2026-10-12",
        tkdn: { goods: "0.45", services: "0.38" },
        knb: 120_000_000,
        components: {
          goods: goods([900_000_000, 1_000_000_000], [360_000_000, 540_000_000]),
          services: services(
            [300_000_000, 180_000_000],
            [154_000_000, 516_000_000],
            [640_000_000, 1_010_000_000],
            [160_000_000, 340_000_000],
          ),
        },
      },
    },
  ],
};

/**
 * Pengadaan 3: nearly all Barang. Daya Lentera offers no Jasa at all (HPJ Rp0, every Jasa line
 * zero); Rimba Arus prints no Komponen Biaya table.
 */
const genset: SyntheticProcurement = {
  id: "proc-genset",
  name: "Pengadaan dan Pemasangan Genset",
  number: "PRC-2026-021",
  functionName: "Distribution Reliability & Engineering Kalimantan",
  category: "Barang/Jasa",
  createdAt: "2026-10-12T10:15:00+07:00",
  location: "Depot Muara Lintang",
  preferences: { preferensi_barang: "0.125", preferensi_jasa: "0.06" },
  vendors: [
    {
      id: "vendor-daya-lentera",
      name: "PT Daya Lentera Kencana",
      address: ["Jl. Kenari Rimbun No. 21, Kel. Rawa Melati", "Banjarmasin 70117"],
      signer: "Yohana Purnamasari Lubis",
      formA5: {
        fixtureId: "a5-daya-lentera",
        fileName: "Form-A5-Daya-Lentera-Kencana.pdf",
        style: "blue",
        city: "Banjarmasin",
        date: "2026-10-16",
        tkdn: { goods: "0.32", services: "0" },
        knb: 64_000_000,
        components: {
          goods: goods([395_200_000, 324_800_000], [840_000_000, 2_300_000_000]),
          services: services([0, 0], [0, 0], [0, 0], [0, 0]),
        },
      },
    },
    {
      id: "vendor-rimba-arus",
      name: "PT Rimba Arus Elektrindo",
      address: ["Jl. Anggrek Bulan No. 9, Kel. Tanjung Delima", "Banjarmasin 70236"],
      signer: "Hendrawan Saputro Kusumo",
      formA5: {
        fixtureId: "a5-rimba-arus",
        fileName: "Form-A5-Rimba-Arus-Elektrindo.pdf",
        style: "yellow",
        city: "Banjarmasin",
        date: "2026-10-17",
        tkdn: { goods: "0.28", services: "0.42" },
        knb: 58_000_000,
        withoutComponents: { hpb: 3_720_000_000, hpj: 210_000_000 },
      },
    },
  ],
};

/**
 * Pengadaan 4: six Vendors, two with long names. Lembayung Saka has TKDN Jasa of exactly 30%,
 * which still gets Preferensi Jasa. Arunika Pelita misprints its Sub Jumlah Jasa by Rp10.000 and
 * carries the slip into the totals below it; the Evaluator has acknowledged the warnings.
 */
const fireProtection: SyntheticProcurement = {
  id: "proc-proteksi-kebakaran",
  name: "Perbaikan Sistem Proteksi Kebakaran",
  number: "PRC-2026-027",
  functionName: "HSSE Kalimantan",
  category: "Barang/Jasa",
  createdAt: "2026-10-19T08:45:00+07:00",
  location: "Terminal Bukit Seruni",
  preferences: { preferensi_barang: "0.15", preferensi_jasa: "0.08" },
  vendors: [
    {
      id: "vendor-sigap-rimbawan",
      name: "PT Sigap Rimbawan Proteksi Kebakaran dan Rekayasa Keselamatan Industri",
      address: ["Jl. Pelita Senja No. 112, Kel. Lembah Cemara", "Balikpapan 76114"],
      signer: "Antonius Wicaksono Hadiprawiro",
      formA5: {
        fixtureId: "a5-sigap-rimbawan",
        fileName: "Form-A5-Sigap-Rimbawan.pdf",
        style: "blue",
        city: "Balikpapan",
        date: "2026-10-23",
        tkdn: { goods: "0.36", services: "0.34" },
        knb: 140_000_000,
        components: {
          goods: goods([612_000_000, 1_188_000_000], [900_000_000, 1_500_000_000]),
          services: services(
            [260_000_000, 170_000_000],
            [144_000_000, 476_000_000],
            [510_000_000, 1_140_000_000],
            [140_000_000, 260_000_000],
          ),
        },
      },
    },
    {
      id: "vendor-lembayung-saka",
      name: "PT Lembayung Saka Hidranindo",
      address: ["Jl. Seruni Putih No. 30, Kel. Sungai Kenari", "Samarinda 75124"],
      signer: "Martina Kusumawardhani",
      formA5: {
        fixtureId: "a5-lembayung-saka",
        fileName: "Form-A5-Lembayung-Saka-Hidranindo.pdf",
        style: "yellow",
        city: "Samarinda",
        date: "2026-10-24",
        tkdn: { goods: "0.41", services: "0.3" },
        knb: 125_000_000,
        components: {
          goods: goods([719_500_000, 830_500_000], [900_000_000, 1_500_000_000]),
          services: services(
            [236_000_000, 214_000_000],
            [118_000_000, 522_000_000],
            [480_000_000, 1_250_000_000],
            [150_000_000, 310_000_000],
          ),
        },
      },
    },
    {
      id: "vendor-tirta-pualam",
      name: "CV Tirta Pualam Sejati",
      address: ["Jl. Delima Merah No. 5, Kel. Pasir Ambar", "Banjarmasin 70123"],
      signer: "Dewangga Prasetyo Nugroho",
      formA5: {
        fixtureId: "a5-tirta-pualam",
        fileName: "Form-A5-Tirta-Pualam-Sejati.pdf",
        style: "plain",
        city: "Banjarmasin",
        date: "2026-10-24",
        tkdn: { goods: "0.27", services: "0.29" },
        knb: 160_000_000,
        components: {
          goods: goods([529_600_000, 1_470_400_000], [680_000_000, 1_800_000_000]),
          services: services(
            [205_000_000, 195_000_000],
            [96_000_000, 504_000_000],
            [420_000_000, 1_080_000_000],
            [120_000_000, 280_000_000],
          ),
        },
      },
    },
    {
      id: "vendor-cakra-embun",
      name: "PT Cakra Embun Instalasi Pemadam Api dan Sistem Alarm Kebakaran Terpadu",
      address: ["Jl. Kamboja Kuning No. 64, Kel. Muara Asri", "Balikpapan 76115"],
      signer: "Fransiska Wulandari Siregar",
      formA5: {
        fixtureId: "a5-cakra-embun",
        fileName: "Form-A5-Cakra-Embun.pdf",
        style: "blue",
        city: "Balikpapan",
        date: "2026-10-26",
        tkdn: { goods: "0.52", services: "0.47" },
        knb: 110_000_000,
        components: {
          goods: goods([1_026_000_000, 574_000_000], [950_000_000, 1_250_000_000]),
          services: services(
            [345_000_000, 155_000_000],
            [210_500_000, 489_500_000],
            [940_000_000, 960_000_000],
            [220_000_000, 330_000_000],
          ),
        },
      },
    },
    {
      id: "vendor-arunika-pelita",
      name: "PT Arunika Pelita Safetindo",
      address: ["Jl. Melati Gading No. 12, Kel. Bukit Pelangi", "Samarinda 75126"],
      signer: "Ignatius Purbaya Santosa",
      formA5: {
        fixtureId: "a5-arunika-pelita",
        fileName: "Form-A5-Arunika-Pelita-Safetindo.pdf",
        style: "yellow",
        city: "Samarinda",
        date: "2026-10-27",
        tkdn: { goods: "0.33", services: "0.36" },
        knb: 150_000_000,
        components: {
          goods: goods([586_500_000, 1_113_500_000], [750_000_000, 1_600_000_000]),
          services: services(
            [252_000_000, 168_000_000],
            [165_200_000, 454_800_000],
            [520_000_000, 1_010_000_000],
            [150_000_000, 300_000_000],
          ),
        },
        misprint: {
          servicesTotal: 3_020_010_000,
          combinedTotal: 7_070_010_000,
          offerTotal: 7_220_010_000,
        },
      },
    },
    {
      id: "vendor-gemintang-rasa",
      name: "PT Gemintang Rasa Teknik Pemadam",
      address: ["Jl. Bougenvil Jingga No. 77, Kel. Teluk Mawar", "Banjarmasin 70122"],
      signer: "Larasati Ningrum Hapsari",
      formA5: {
        fixtureId: "a5-gemintang-rasa",
        fileName: "Form-A5-Gemintang-Rasa-Teknik.pdf",
        style: "plain",
        city: "Banjarmasin",
        date: "2026-10-27",
        tkdn: { goods: "0.22", services: "0.25" },
        knb: 95_000_000,
        components: {
          goods: goods([456_400_000, 1_643_600_000], [560_000_000, 1_960_000_000]),
          services: services(
            [210_000_000, 230_000_000],
            [110_000_000, 570_000_000],
            [400_000_000, 1_350_000_000],
            [130_000_000, 400_000_000],
          ),
        },
      },
    },
  ],
};

/**
 * Pengadaan 5, still running: both Form A5, the OE and both Penawaran are uploaded but not
 * reviewed, and the Evaluator has not filled in Preferensi. The reading of Lumut Samudra's Form A5
 * gives TKDN Jasa 21,6% where the form prints 31,6%, so the Evaluator has to correct it.
 */
const jettyVendor = pricedVendor(JETTY_OE_LINES);
const jetty: SyntheticProcurement = {
  id: "proc-dermaga",
  name: "Perbaikan Dermaga dan Pengecatan",
  number: "PRC-2026-033",
  functionName: "Sepinggan Group",
  category: "Jasa",
  createdAt: "2026-10-28T13:20:00+07:00",
  location: "Dermaga Terminal Pulau Kemiri",
  ownerEstimate: {
    fixtureId: "oe-dermaga",
    fileName: "OE-Perbaikan-Dermaga.xlsx",
    workUnit: "Unit Pemeliharaan Sarana Kelautan",
    date: "2026-10-20",
    revision: 0,
    profitAndRisk: 10,
    preparedBy: { name: "Bagas Wicaksana Lumbantoruan", title: "Perencana Teknik" },
    checkedBy: { name: "Nadia Puspitarini Hasibuan", title: "Kepala Unit Pemeliharaan" },
    lines: JETTY_OE_LINES,
  },
  vendors: [
    jettyVendor({
      key: "karang-bahari",
      id: "vendor-karang-bahari",
      name: "PT Karang Bahari Wiratama",
      address: ["Jl. Kerapu Merah No. 19, Kel. Tanjung Sirih", "Balikpapan 76127"],
      signer: "Gilang Purwadi Setiabudi",
      style: "blue",
      city: "Balikpapan",
      formDate: "2026-11-03",
      offerDate: "2026-11-03",
      knb: 65_000_000,
      shares: {
        tkdn: { goods: 336, services: 412 },
        goods: { total: [0.62, 0.38], domestic: [0.68, 0.32] },
        services: { total: [0.14, 0.26, 0.45, 0.15], domestic: [0.18, 0.16, 0.5, 0.16] },
      },
      pricing: { mean: 0.97, spread: 0.08, high: 0.05, highPreparation: 0.1 },
    }),
    jettyVendor({
      key: "lumut-samudra",
      id: "vendor-lumut-samudra",
      name: "CV Lumut Samudra Catindo",
      address: ["Jl. Teripang Biru No. 8, Kel. Sungai Bandeng", "Samarinda 75131"],
      signer: "Ratna Kemuning Situmorang",
      style: "yellow",
      city: "Samarinda",
      formDate: "2026-11-04",
      offerDate: "2026-11-04",
      knb: 90_000_000,
      shares: {
        tkdn: { goods: 284, services: 316 },
        goods: { total: [0.57, 0.43], domestic: [0.64, 0.36] },
        services: { total: [0.16, 0.22, 0.47, 0.15], domestic: [0.2, 0.12, 0.52, 0.16] },
      },
      misread: { services: "0.216" },
      pricing: { mean: 0.93, spread: 0.1, high: 0.08, highPreparation: 0.2 },
    }),
  ],
};

/** Pengadaan 1–5, in the order they were created. */
export const SYNTHETIC_PROCUREMENTS: readonly SyntheticProcurement[] = [
  pipeline,
  tank,
  genset,
  fireProtection,
  jetty,
];
