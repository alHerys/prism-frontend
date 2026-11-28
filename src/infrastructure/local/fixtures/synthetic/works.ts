/**
 * The OE and Penawaran (Bill of Quantity) lines of Pengadaan Penggantian Pipa Penyalur BBM
 * Terminal. Every description, volume and price is invented; only the layout follows the
 * spreadsheets an Evaluator receives: Bab I–IV, Kelompok Pekerjaan, numbered Item Pekerjaan with
 * Material and Jasa, and Keterangan Pekerjaan without prices.
 *
 * Prices are whole rupiah. OE unit prices are rounded to Rp100, Vendor unit prices to Rp1.000, and
 * volumes are whole numbers, so every Jumlah Harga and every total is exact.
 */

/** Harga Satuan of one Item Pekerjaan; an absent side is a Komponen Item the line does not have. */
export interface UnitPrices {
  material?: number;
  services?: number;
}

export type WorkLine =
  | { kind: "bab"; number: string; description: string }
  /** Kelompok Pekerjaan. */
  | { kind: "group"; number: string; description: string }
  | {
      kind: "item";
      number: string;
      description: string;
      unit: string;
      volume: number;
      /** OE Harga Satuan. */
      price: UnitPrices;
    }
  /** Keterangan Pekerjaan of the Item above it. */
  | { kind: "note"; description: string };
export type WorkItem = Extract<WorkLine, { kind: "item" }>;

/** Deterministic pseudo-random numbers in [0, 1) from a text seed (FNV-1a, then mulberry32). */
function random(seed: string) {
  let state = 2166136261;
  for (const char of seed) state = Math.imul(state ^ char.charCodeAt(0), 16777619) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const roundTo = (value: number, step: number) => Math.round(value / step) * step;

type Sides = "MJ" | "M" | "J";
interface Spec {
  description: string;
  unit: string;
  volume: number;
  sides: Sides;
  /** Base OE prices before the small spread every estimate has. */
  material?: number;
  services?: number;
  /** Printed exactly, without spread. */
  exact?: boolean;
  /** Keterangan Pekerjaan printed under the Item. */
  note?: string;
}
export interface Group {
  description: string;
  items: Spec[];
}
export interface Bab {
  description: string;
  groups: Group[];
}

export const item = (
  description: string,
  unit: string,
  volume: number,
  sides: Sides,
  material: number | undefined,
  services: number | undefined,
  extra: Partial<Spec> = {},
): Spec => ({ description, unit, volume, sides, material, services, ...extra });

const preparation: Bab = {
  description: "PEKERJAAN PERSIAPAN",
  groups: [
    {
      description: "Administrasi dan Dokumentasi",
      items: [
        item(
          "Penyusunan rencana mutu dan rencana K3 pekerjaan",
          "ls",
          1,
          "J",
          undefined,
          18_500_000,
        ),
        item("Pembuatan gambar kerja dan gambar terpasang", "ls", 1, "J", undefined, 32_000_000, {
          note: "Gambar diserahkan dalam tiga rangkap cetak dan satu salinan digital",
        }),
        item(
          "Laporan harian, mingguan, dan bulanan beserta dokumentasi foto",
          "ls",
          1,
          "J",
          undefined,
          12_400_000,
        ),
        item(
          "Pengurusan izin kerja panas dan izin kerja dingin",
          "ls",
          1,
          "J",
          undefined,
          6_800_000,
        ),
      ],
    },
    {
      description: "Mobilisasi dan Demobilisasi",
      items: [
        item("Mobilisasi peralatan kerja ke lokasi", "ls", 1, "J", undefined, 48_500_000, {
          exact: true,
        }),
        item("Mobilisasi tenaga kerja", "ls", 1, "J", undefined, 21_600_000),
        item("Demobilisasi peralatan dan tenaga kerja", "ls", 1, "J", undefined, 27_300_000),
      ],
    },
    {
      description: "Fasilitas Sementara",
      items: [
        item(
          "Kantor lapangan dan gudang material sementara",
          "ls",
          1,
          "MJ",
          38_000_000,
          14_500_000,
        ),
        item(
          "Pagar pengaman area kerja seng gelombang tinggi 2 m",
          "m",
          180,
          "MJ",
          165_000,
          48_000,
        ),
        item(
          "Rambu keselamatan dan papan informasi pekerjaan",
          "ls",
          1,
          "MJ",
          9_400_000,
          2_100_000,
        ),
        item("Penerangan area kerja sementara", "titik", 24, "MJ", 1_250_000, 320_000),
        item("Penyediaan air kerja dan listrik kerja", "bln", 4, "J", undefined, 7_800_000),
        item(
          "Alat pemadam api ringan 6 kg selama pekerjaan",
          "unit",
          12,
          "M",
          1_150_000,
          undefined,
        ),
      ],
    },
    {
      description: "Keselamatan Kerja",
      items: [
        item("Alat pelindung diri tenaga kerja", "set", 40, "M", 1_480_000, undefined, {
          note: "Helm, kacamata, sarung tangan, sepatu keselamatan, dan pakaian kerja tahan api",
        }),
        item("Pengukuran gas mudah terbakar harian", "hari", 100, "J", undefined, 450_000),
        item("Petugas keselamatan dan penjaga api", "bln", 4, "J", undefined, 16_200_000),
        item("Pemeriksaan kesehatan tenaga kerja", "org", 40, "J", undefined, 380_000),
      ],
    },
    {
      description: "Survei dan Pengukuran",
      items: [
        item("Survei topografi jalur pipa", "ls", 1, "J", undefined, 24_600_000),
        item("Deteksi utilitas bawah tanah sepanjang jalur", "m", 620, "J", undefined, 21_000),
        item("Pemasangan patok dan bouwplank", "titik", 64, "MJ", 85_000, 42_000),
      ],
    },
  ],
};

const demolition: Bab = {
  description: "PEKERJAAN PEMBONGKARAN DAN PEKERJAAN TANAH",
  groups: [
    {
      description: "Pengosongan dan Pembersihan Jalur Lama",
      items: [
        item("Pengurasan sisa produk dalam pipa lama", "ls", 1, "J", undefined, 36_500_000, {
          note: "Sisa produk ditampung dalam drum dan diserahkan kepada pemilik pekerjaan",
        }),
        item("Pembilasan pipa lama dengan air", "m", 1_240, "J", undefined, 14_500),
        item(
          "Pembebasan gas dan pengukuran batas bawah mudah terbakar",
          "ls",
          1,
          "J",
          undefined,
          18_000_000,
        ),
        item("Blind flange isolasi sementara", "titik", 12, "MJ", 1_350_000, 260_000),
      ],
    },
    {
      description: "Pembongkaran Pipa Lama",
      items: [
        ...([10, 8, 6, 4, 2] as const).map((d, index) =>
          item(
            `Pemotongan dan pembongkaran pipa lama dia. ${d} inci`,
            "m",
            [420, 500, 530, 260, 180][index],
            "J",
            undefined,
            [96_000, 82_000, 68_000, 52_000, 38_000][index],
          ),
        ),
        item("Pembongkaran katup dan fitting lama", "bh", 46, "J", undefined, 420_000),
        item("Pembongkaran penyangga pipa lama", "bh", 88, "J", undefined, 185_000),
        item(
          "Pengangkutan material bongkaran ke tempat penampungan",
          "rit",
          18,
          "J",
          undefined,
          1_650_000,
          { note: "Material bongkaran diserahkan kepada pemilik pekerjaan dengan berita acara" },
        ),
      ],
    },
    {
      description: "Pekerjaan Tanah",
      items: [
        item("Galian tanah jalur pipa kedalaman sampai 1,2 m", "m³", 760, "J", undefined, 92_000),
        item("Urugan pasir bawah dan atas pipa", "m³", 310, "MJ", 245_000, 58_000),
        item("Urugan kembali tanah bekas galian dan pemadatan", "m³", 450, "J", undefined, 64_000),
        item("Pembuangan tanah sisa galian", "m³", 310, "J", undefined, 48_000),
        item("Pita penanda pipa bawah tanah", "m", 640, "MJ", 9_500, 3_200),
        item("Patok penanda jalur pipa beton", "bh", 42, "MJ", 285_000, 95_000),
      ],
    },
    {
      description: "Penyambungan ke Pipa Eksisting",
      items: [
        item(
          "Pemotongan pipa eksisting untuk sambungan baru",
          "titik",
          9,
          "J",
          undefined,
          2_850_000,
          {
            note: "Dilaksanakan setelah jalur eksisting dikosongkan dan dinyatakan bebas gas",
          },
        ),
        item("Spool penyambung prefabrikasi", "bh", 9, "MJ", 6_400_000, 2_150_000),
        item("Pengelasan sambungan ke pipa eksisting", "joint", 18, "J", undefined, 1_150_000),
        item("Uji penetran sambungan ke pipa eksisting", "joint", 18, "J", undefined, 360_000),
        item(
          "Penggantian katup isolasi pada titik sambungan",
          "bh",
          4,
          "MJ",
          15_800_000,
          1_200_000,
        ),
        item(
          "Pengawasan operasi penyambungan oleh operator terminal",
          "hari",
          6,
          "J",
          undefined,
          2_400_000,
        ),
      ],
    },
    {
      description: "Pekerjaan Sipil Penunjang",
      items: [
        item("Pembongkaran perkerasan beton jalan", "m²", 96, "J", undefined, 135_000),
        item(
          "Perbaikan perkerasan beton jalan mutu K-300 tebal 20 cm",
          "m²",
          96,
          "MJ",
          385_000,
          145_000,
        ),
        item("Pondasi penyangga pipa beton bertulang", "bh", 72, "MJ", 1_120_000, 460_000),
        item("Selongsong pipa penyeberangan jalan dia. 14 inci", "m", 36, "MJ", 1_780_000, 340_000),
        item("Bak kontrol katup pasangan bata", "bh", 8, "MJ", 3_450_000, 1_250_000),
      ],
    },
  ],
};

/** OE base prices by pipe diameter in inci. */
type Diameter = 2 | 4 | 6 | 8 | 10;
const by = (values: [number, number, number, number, number]) => (d: Diameter) =>
  values[[2, 4, 6, 8, 10].indexOf(d)];
const pipeM = by([168_000, 392_000, 688_000, 1_046_000, 1_478_000]);
const pipeJ = by([72_000, 118_000, 176_000, 238_000, 302_000]);
const elbowM = by([86_000, 265_000, 640_000, 1_180_000, 2_050_000]);
const elbowJ = by([45_000, 85_000, 130_000, 180_000, 240_000]);
const flangeM = by([310_000, 640_000, 1_050_000, 1_620_000, 2_380_000]);
const flangeJ = by([60_000, 95_000, 140_000, 190_000, 250_000]);
const gasketM = by([95_000, 165_000, 240_000, 330_000, 445_000]);
const boltM = by([120_000, 210_000, 330_000, 460_000, 640_000]);
const valveM = by([3_100_000, 7_400_000, 12_800_000, 18_750_000, 27_600_000]);
const valveJ = by([350_000, 520_000, 780_000, 1_050_000, 1_400_000]);
const weldJ = by([185_000, 340_000, 520_000, 690_000, 860_000]);
const shoeM = by([420_000, 560_000, 720_000, 890_000, 1_080_000]);
const uboltM = by([38_000, 62_000, 94_000, 128_000, 165_000]);

interface Run {
  description: string;
  diameter: Diameter;
  length: number;
  /** Prints the gate valve OE price exactly, so a Vendor can offer exactly 110% of it. */
  exactValve?: boolean;
  notes?: boolean;
}
function pipeRun({ description, diameter: d, length, exactValve, notes }: Run): Group {
  const elbows = Math.ceil(length / 35) + 2;
  const tees = Math.ceil(length / 120) + 1;
  const supports = Math.ceil(length / 6);
  const joints = Math.ceil(length / 6) + 2 * elbows + 3 * tees;
  const size = `dia. ${d} inci`;
  const reducer = d > 2;
  return {
    description: `${description} (${size})`,
    items: [
      item(
        `Pipa baja karbon API 5L Gr. B Sch. 40 seamless ${size}`,
        "m",
        length,
        "MJ",
        pipeM(d),
        pipeJ(d),
        notes
          ? { note: "Termasuk pemotongan, pembuatan kampuh las, dan penyetelan sambungan" }
          : {},
      ),
      item(`Elbow 90° LR butt weld Sch. 40 ${size}`, "bh", elbows, "MJ", elbowM(d), elbowJ(d)),
      item(
        `Elbow 45° butt weld Sch. 40 ${size}`,
        "bh",
        Math.ceil(length / 90) + 1,
        "MJ",
        roundTo(elbowM(d) * 0.8, 100),
        roundTo(elbowJ(d) * 0.9, 100),
      ),
      item(
        `Tee sama kaki butt weld Sch. 40 ${size}`,
        "bh",
        tees,
        "MJ",
        roundTo(elbowM(d) * 1.6, 100),
        roundTo(elbowJ(d) * 1.3, 100),
      ),
      ...(reducer
        ? [
            item(
              `Reducer konsentrik ${d} × ${d - 2} inci Sch. 40`,
              "bh",
              2,
              "MJ",
              roundTo(elbowM(d) * 0.9, 100),
              elbowJ(d),
            ),
          ]
        : []),
      item(`Flange weld neck ANSI 150 RF ${size}`, "bh", 12, "MJ", flangeM(d), flangeJ(d)),
      item(
        `Blind flange ANSI 150 RF ${size}`,
        "bh",
        2,
        "M",
        roundTo(flangeM(d) * 0.9, 100),
        undefined,
      ),
      item(`Gasket spiral wound SS316 ANSI 150 ${size}`, "bh", 14, "M", gasketM(d), undefined),
      item(
        `Stud bolt A193 B7 dan mur A194 2H untuk flange ${size}`,
        "set",
        14,
        "M",
        boltM(d),
        undefined,
      ),
      item(
        `Gate valve ANSI 150 flanged ${size}`,
        "bh",
        3,
        "MJ",
        valveM(d),
        valveJ(d),
        exactValve ? { exact: true } : {},
      ),
      ...(reducer
        ? [
            item(
              `Check valve swing ANSI 150 flanged ${size}`,
              "bh",
              1,
              "MJ",
              roundTo(valveM(d) * 0.85, 100),
              valveJ(d),
            ),
          ]
        : []),
      item(
        "Ball valve drain 1 inci dengan nipple dan cap",
        "bh",
        Math.ceil(length / 100),
        "MJ",
        1_650_000,
        210_000,
      ),
      item(
        `Pengelasan sambungan butt weld ${size}`,
        "joint",
        joints,
        "J",
        undefined,
        weldJ(d),
        notes ? { note: "Prosedur las dan juru las bersertifikat disediakan Penyedia Jasa" } : {},
      ),
      item(
        "Uji radiografi sambungan las",
        "film",
        Math.ceil(joints * 0.4),
        "J",
        undefined,
        245_000,
      ),
      item(
        "Penyangga pipa tipe shoe dengan pelat landasan",
        "bh",
        supports,
        "MJ",
        shoeM(d),
        roundTo(shoeM(d) * 0.35, 100),
      ),
      item(`U-bolt galvanis ${size}`, "bh", supports, "M", uboltM(d), undefined),
    ],
  };
}

const runs: Run[] = [
  { description: "Jalur Penerimaan dari Dermaga", diameter: 10, length: 420, notes: true },
  { description: "Jalur Penerimaan ke Tangki Timbun", diameter: 8, length: 360, exactValve: true },
  { description: "Jalur Hisap Pompa Distribusi", diameter: 8, length: 140, notes: true },
  { description: "Jalur Distribusi ke Gantry Pengisian", diameter: 6, length: 310, notes: true },
  { description: "Jalur Transfer Antar Tangki", diameter: 6, length: 220, notes: true },
  { description: "Jalur Pengembalian", diameter: 4, length: 260 },
  { description: "Jalur Penerimaan dari Mobil Tangki", diameter: 4, length: 150, notes: true },
  { description: "Jalur Drain dan Vent", diameter: 2, length: 180 },
];

const piping: Bab = {
  description: "PEKERJAAN MEKANIKAL PERPIPAAN",
  groups: [
    ...runs.map(pipeRun),
    {
      description: "Perlengkapan dan Instrumen",
      items: [
        item("Strainer tipe Y ANSI 150 dia. 8 inci", "bh", 2, "MJ", 14_600_000, 980_000),
        item("Insulating joint dia. 10 inci", "bh", 2, "MJ", 22_400_000, 1_350_000),
        item("Pressure gauge 0–16 bar dengan katup isolasi", "bh", 14, "MJ", 2_350_000, 260_000),
        item("Termometer bimetal dengan thermowell", "bh", 7, "MJ", 1_980_000, 240_000),
        item("Thermal relief valve 3/4 × 1 inci", "bh", 9, "MJ", 6_850_000, 420_000),
        item("Jumper pentanahan pada sambungan flange", "titik", 48, "MJ", 185_000, 65_000),
        item("Kalibrasi instrumen tekanan dan suhu", "ls", 1, "J", undefined, 9_600_000, {
          note: "Sertifikat kalibrasi dari laboratorium terakreditasi",
        }),
      ],
    },
  ],
};

// Outside surface of the pipe runs, about π × diameter × length.
const paintArea = roundTo(
  runs.reduce((sum, { diameter, length }) => sum + length * diameter * 0.0798, 0),
  10,
);
const finishing: Bab = {
  description: "PEKERJAAN PENGUJIAN, PENGECATAN, DAN PENYELESAIAN",
  groups: [
    {
      description: "Pengujian",
      items: [
        ...runs.map(({ description, diameter }) =>
          item(
            `Uji hidrostatik ${description.toLowerCase()} dia. ${diameter} inci`,
            "ls",
            1,
            "J",
            undefined,
            4_200_000 + diameter * 620_000,
          ),
        ),
        item("Penyediaan air uji dan pembuangannya", "m³", 260, "J", undefined, 38_000),
        item("Pengeringan pipa setelah uji tekan", "ls", 1, "J", undefined, 16_800_000),
        item("Kalibrasi alat pencatat tekanan", "ls", 1, "J", undefined, 3_400_000),
      ],
    },
    {
      description: "Proteksi Korosi",
      items: [
        item(
          "Pembersihan permukaan pipa dengan sand blasting Sa 2½",
          "m²",
          paintArea,
          "MJ",
          26_000,
          54_000,
        ),
        item("Cat dasar epoxy zinc rich 75 mikron", "m²", paintArea, "MJ", 46_000, 18_000),
        item("Cat antara epoxy 125 mikron", "m²", paintArea, "MJ", 39_000, 16_000),
        item("Cat akhir polyurethane 50 mikron", "m²", paintArea, "MJ", 42_000, 16_000),
        item("Pembungkusan pipa tertanam dengan pita anti korosi", "m", 240, "MJ", 86_000, 32_000),
        item("Anoda korban magnesium 17 lb", "bh", 18, "MJ", 2_450_000, 380_000),
        item("Test box proteksi katodik", "bh", 6, "MJ", 1_850_000, 420_000),
        item("Pengukuran potensial proteksi katodik", "ls", 1, "J", undefined, 7_600_000),
      ],
    },
    {
      description: "Penandaan dan Penyelesaian",
      items: [
        item("Penandaan arah aliran dan nama produk pada pipa", "titik", 86, "MJ", 145_000, 55_000),
        item("Label nomor katup pelat aluminium", "bh", 34, "M", 120_000, undefined),
        item("Pembersihan akhir lokasi pekerjaan", "ls", 1, "J", undefined, 8_900_000),
        item("Commissioning dan serah terima pekerjaan", "ls", 1, "J", undefined, 22_500_000),
        item(
          "Pelatihan pengoperasian katup bagi petugas terminal",
          "ls",
          1,
          "J",
          undefined,
          6_500_000,
        ),
        item("Penyusunan dokumen akhir pekerjaan", "ls", 1, "J", undefined, 11_800_000),
      ],
    },
  ],
};

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];

/**
 * OE lines in printed order: Bab, Kelompok Pekerjaan, Item Pekerjaan and Keterangan. `seed` keeps
 * the price spread of one OE apart from another's with the same Item numbers.
 */
export function oeLines(babs: readonly Bab[], seed = "oe"): WorkLine[] {
  return babs.flatMap((bab, b): WorkLine[] => [
    { kind: "bab", number: ROMAN[b], description: bab.description },
    ...bab.groups.flatMap((group, g): WorkLine[] => [
      { kind: "group", number: `${b + 1}.${g + 1}`, description: group.description },
      ...group.items.flatMap((spec, i): WorkLine[] => {
        const number = `${b + 1}.${g + 1}.${i + 1}`;
        const next = random(`${seed}/${number}`);
        // An estimate rarely prints round figures: a small spread, rounded to Rp100.
        const price = (base: number | undefined) =>
          base === undefined
            ? undefined
            : spec.exact
              ? base
              : roundTo(base * (0.94 + 0.12 * next()), 100);
        const material = spec.sides === "J" ? undefined : price(spec.material);
        const services = spec.sides === "M" ? undefined : price(spec.services);
        return [
          {
            kind: "item",
            number,
            description: spec.description,
            unit: spec.unit,
            volume: spec.volume,
            price: {
              ...(material === undefined ? {} : { material }),
              ...(services === undefined ? {} : { services }),
            },
          },
          ...(spec.note ? [{ kind: "note" as const, description: spec.note }] : []),
        ];
      }),
    ]),
  ]);
}

/** The OE of Pengadaan Penggantian Pipa Penyalur BBM Terminal. */
export const PIPELINE_OE_LINES: readonly WorkLine[] = oeLines([
  preparation,
  demolition,
  piping,
  finishing,
]);

export const workItems = (lines: readonly WorkLine[]) =>
  lines.filter((line): line is WorkItem => line.kind === "item");

/** How a Vendor prices against the OE: most Komponen Item close to it, some well above. */
export interface PricingProfile {
  /** Typical Harga Satuan as a ratio to OE. */
  mean: number;
  spread: number;
  /** Chance that a Komponen Item is priced 112%–142% of OE; Bab I has a chance of its own. */
  high: number;
  highPreparation: number;
  /** Harga Satuan set by hand, by Item number: the edge cases. */
  fixed?: Record<string, UnitPrices>;
}

/** The Vendor's Harga Satuan for every Item of the OE, with the same Komponen Item. */
export function offerPrices(
  seed: string,
  profile: PricingProfile,
  lines: readonly WorkLine[],
): Record<string, UnitPrices> {
  return Object.fromEntries(
    workItems(lines).map(({ number, price }) => {
      const next = random(`${seed}/${number}`);
      const chance = number.startsWith("1.") ? profile.highPreparation : profile.high;
      const quote = (oe: number | undefined) => {
        if (oe === undefined) return undefined;
        const ratio =
          next() < chance ? 1.12 + 0.3 * next() : profile.mean + profile.spread * (2 * next() - 1);
        return Math.max(1_000, roundTo(oe * ratio, 1_000));
      };
      const material = quote(price.material);
      const services = quote(price.services);
      return [
        number,
        {
          ...(material === undefined ? {} : { material }),
          ...(services === undefined ? {} : { services }),
          ...profile.fixed?.[number],
        },
      ];
    }),
  );
}
