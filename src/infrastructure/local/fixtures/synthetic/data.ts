/**
 * Synthetic standard-mode Pengadaan: the single source for the seed and for the files in
 * `public/files/`. Every name, address, person, description and figure is invented; only the shape
 * of the documents follows the Form A5 an Evaluator receives.
 *
 * Amounts are whole rupiah. TKDN is the printed ratio Biaya Dalam Negeri ÷ Biaya Total of a sub
 * jumlah; the tests check that it matches the lines exactly.
 */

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
  /** Komponen Bukan Biaya. */
  knb: number;
  /** The Komponen Biaya table: two Barang lines and four Jasa lines. */
  components?: { goods: SyntheticCostLine[]; services: SyntheticCostLine[] };
  /** Without a Komponen Biaya table the Form A5 prints only HPB and HPJ. */
  withoutComponents?: { hpb: number; hpj: number };
  misprint?: Misprint;
}

export interface SyntheticVendor {
  id: string;
  name: string;
  /** Kop surat: street, then city and postal code. */
  address: [string, string];
  /** Direktur who signs the Form A5. */
  signer: string;
  formA5: SyntheticFormA5;
}

export interface SyntheticProcurement {
  id: string;
  name: string;
  number: string;
  functionName: string;
  createdAt: string;
  /** Lokasi printed on Form A5. */
  location: string;
  /** Confirmed by the Evaluator; different on every Pengadaan. */
  preferences: { preferensi_barang: string; preferensi_jasa: string };
  vendors: SyntheticVendor[];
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
  functionName: "Maintenance",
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
  functionName: "Engineering",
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
  functionName: "HSSE",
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

/** Pengadaan 2–4, in the order they were created. */
export const SYNTHETIC_PROCUREMENTS: readonly SyntheticProcurement[] = [
  tank,
  genset,
  fireProtection,
];
