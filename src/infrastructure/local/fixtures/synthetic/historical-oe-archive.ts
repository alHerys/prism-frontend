/**
 * Eight more OE Historis of earlier work, 2022–2026, across five Fungsi, so Kalkulator OE and
 * Bantuan Estimasi meet a bank that feels like real data. Kelompok Pekerjaan recur across the
 * files with other volumes and with prices that move with the year and the Fungsi; a few common
 * jobs recur on purpose under the same unit (mobilisasi Ls, galian tanah m³, pengecatan tangki m²,
 * perancah m², pengelasan pipa titik, urugan pasir m³). Some Items appear once, some have only
 * Jasa or only Material, and some use a rare unit. Every description, volume, price, name and
 * place is invented; prices are written at 2024 level and scaled per file.
 */
import { item } from "./works";
import type { Bab, Group } from "./works";

/** Description, unit, volume, Material, Jasa and an optional Keterangan; null is an absent side. */
type Row = readonly [string, string, number, number | null, number | null, string?];

const group = (description: string, rows: readonly Row[]): Group => ({
  description,
  items: rows.map(([text, unit, volume, material, services, note]) =>
    item(
      text,
      unit,
      volume,
      material === null ? "J" : services === null ? "M" : "MJ",
      material ?? undefined,
      services ?? undefined,
      note ? { note } : {},
    ),
  ),
});
const bab = (description: string, ...groups: Group[]): Bab => ({ description, groups });

/** Every price times `prices`, every volume but a lump sum times `volumes`. */
export function scaled(babs: readonly Bab[], prices: number, volumes: number): Bab[] {
  const price = (value: number | undefined) =>
    value === undefined ? undefined : Math.round((value * prices) / 100) * 100;
  return babs.map((b) => ({
    ...b,
    groups: b.groups.map((g) => ({
      ...g,
      items: g.items.map((spec) => ({
        ...spec,
        volume: spec.unit === "Ls" ? spec.volume : Math.max(1, Math.round(spec.volume * volumes)),
        material: price(spec.material),
        services: price(spec.services),
      })),
    })),
  }));
}

const round = (value: number) => Math.round(value / 1000) * 1000;

/** Pipe, fittings and valves of one diameter, priced from the diameter. */
function pipeGroup(inches: number, length: number): Group {
  const d = inches / 6;
  const flanges = 2 * Math.ceil(length / 15);
  return group(`Pemasangan Pipa ${inches} Inci`, [
    [
      `Pipa baja karbon SCH 40 diameter ${inches} inci`,
      "m",
      length,
      round(985_000 * d ** 1.2),
      null,
    ],
    [`Pemasangan pipa diameter ${inches} inci`, "m", length, null, round(165_000 * d)],
    [
      `Elbow 90° diameter ${inches} inci`,
      "bh",
      Math.ceil(length / 12),
      round(685_000 * d ** 1.5),
      null,
    ],
    [
      `Tee diameter ${inches} inci`,
      "bh",
      Math.ceil(length / 40),
      round(1_150_000 * d ** 1.5),
      null,
    ],
    [
      `Flange weld neck 150# diameter ${inches} inci`,
      "bh",
      flanges,
      round(945_000 * d ** 1.4),
      null,
    ],
    [`Gasket spiral wound ${inches} inci`, "bh", flanges, round(285_000 * d), null],
    [
      `Baut stud dengan mur untuk flange ${inches} inci`,
      "set",
      flanges * 4,
      round(42_000 * d),
      null,
    ],
    [
      `Gate valve 150# diameter ${inches} inci`,
      "bh",
      Math.ceil(length / 40),
      round(14_500_000 * d ** 1.6),
      round(850_000 * d),
    ],
  ]);
}

// Kelompok Pekerjaan that recur across the files.

const safetyAdmin = group("Administrasi dan K3", [
  ["Penyusunan rencana mutu dan rencana K3", "Ls", 1, null, 7_500_000],
  ["Pengurusan izin kerja dan permit harian", "Ls", 1, null, 3_200_000],
  ["Alat pelindung diri pekerja", "Ls", 1, 6_800_000, null],
  ["Tenaga pengawas K3 lapangan", "bln", 3, null, 9_500_000],
  ["Dokumentasi dan pelaporan pekerjaan", "Ls", 1, null, 4_200_000],
  ["Induksi K3 dan rapat koordinasi pekerja", "Ls", 1, null, 2_400_000],
]);

const temporary = group("Fasilitas Sementara", [
  ["Direksi keet dan gudang sementara", "Ls", 1, 8_500_000, 3_000_000],
  ["Pagar pengaman area kerja", "m", 120, 95_000, 35_000],
  ["Penerangan kerja sementara", "Ls", 1, 2_800_000, 1_500_000],
  ["Sewa toilet portabel", "unit", 2, null, 1_850_000],
  ["Papan nama pekerjaan", "bh", 1, 1_200_000, 250_000],
]);

const survey = group("Pengukuran dan Pematokan", [
  ["Pengukuran dan pematokan lokasi", "Ls", 1, null, 3_500_000],
  ["Pemasangan bouwplank", "m", 60, 45_000, 25_000],
  ["Deteksi utilitas bawah tanah", "m", 150, null, 18_000],
]);

const earthRows: readonly Row[] = [
  ["Galian pondasi kedalaman sampai 1 m", "m³", 45, null, 88_000],
  ["Urugan tanah kembali dan pemadatan", "m³", 30, null, 52_000],
  ["Pemadatan tanah dasar dengan stamper", "m²", 120, null, 14_000],
  ["Pembuangan material sisa ke luar lokasi", "m³", 25, null, 47_000],
  ["Lantai kerja beton K-100 tebal 5 cm", "m²", 40, 62_000, 28_000],
  ["Sirtu urug dipadatkan", "m³", 35, 235_000, 48_000],
];

const concrete = group("Beton Bertulang", [
  ["Beton K-250 untuk pondasi", "m³", 18, 1_150_000, 285_000],
  ["Besi tulangan ulir", "kg", 1800, 15_500, 4_200],
  ["Bekisting kayu multipleks", "m²", 65, 98_000, 62_000],
  ["Beton K-300 untuk pelat dan balok", "m³", 12, 1_280_000, 310_000],
  ["Angkur baut M20 dengan mur dan ring", "set", 16, 185_000, 45_000],
  ["Grouting non-shrink dudukan peralatan", "kg", 250, 21_000, 9_500],
  ["Perawatan beton dengan karung basah", "m²", 80, null, 6_500],
]);

const masonry = group("Pasangan dan Plesteran", [
  ["Pembongkaran dinding bata lama", "m²", 45, null, 36_000],
  ["Pasangan bata ringan tebal 10 cm", "m²", 120, 118_000, 52_000],
  ["Plesteran dan acian dinding", "m²", 240, 42_000, 38_000],
  ["Pasangan batu kali pondasi", "m³", 15, 720_000, 265_000],
  ["Pasangan keramik lantai 40 × 40 cm", "m²", 90, 165_000, 58_000],
]);

const roof = group("Pekerjaan Atap", [
  ["Pembongkaran atap seng lama", "m²", 260, null, 22_000],
  ["Rangka atap baja ringan", "m²", 260, 165_000, 55_000],
  ["Penutup atap metal pasir tebal 0,4 mm", "m²", 260, 115_000, 32_000],
  ["Talang datar pelat galvanis", "m", 48, 185_000, 65_000],
  ["Lisplang GRC dan pengecatan", "m", 64, 92_000, 38_000],
  ["Plafon gypsum rangka hollow", "m²", 140, 128_000, 48_000],
]);

const openings = group("Kusen, Pintu, dan Jendela", [
  ["Kusen aluminium 4 inci", "m", 85, 165_000, 45_000],
  ["Daun pintu panel aluminium", "unit", 6, 2_350_000, 280_000],
  ["Jendela kaca nako aluminium", "unit", 10, 1_250_000, 180_000],
  ["Kunci pintu dan engsel", "set", 6, 485_000, 65_000],
  ["Rolling door baja galvanis", "m²", 24, 950_000, 185_000],
]);

const drainage = group("Drainase", [
  ["Saluran U-ditch 40 × 40 cm", "m", 75, 485_000, 115_000],
  ["Penutup saluran grating baja", "m", 20, 1_350_000, 150_000],
  ["Bak kontrol pasangan bata", "bh", 6, 850_000, 450_000],
  ["Pembersihan saluran eksisting dari sedimen", "m", 140, null, 18_000],
]);

const buildingPaint = group("Pengecatan Bangunan", [
  ["Pengecatan dinding interior", "m²", 300, 18_000, 14_000],
  ["Pengecatan dinding eksterior tahan cuaca", "m²", 260, 26_000, 16_000],
  ["Pengecatan pagar besi", "m²", 85, 28_000, 19_000],
  ["Pengecatan marka lantai jalur evakuasi", "m", 120, 12_000, 8_000],
]);

const electrical = group("Instalasi Listrik dan Penerangan", [
  ["Panel distribusi penerangan 12 grup", "unit", 1, 14_500_000, 2_800_000],
  ["Kabel NYY 4 × 16 mm²", "m", 120, 168_000, 22_000],
  ["Kabel NYM 3 × 2,5 mm²", "m", 400, 18_500, 6_500],
  ["Titik lampu penerangan dalam", "titik", 30, 185_000, 95_000],
  ["Lampu LED kedap ledakan 40 W", "bh", 12, 4_850_000, 350_000],
  ["Lampu sorot LED 150 W dengan tiang", "unit", 6, 3_650_000, 850_000],
  ["Stop kontak kedap air", "titik", 10, 245_000, 95_000],
  ["Pengujian tahanan isolasi instalasi", "Ls", 1, null, 2_800_000],
]);

const grounding = group("Pentanahan dan Penangkal Petir", [
  ["Elektroda pentanahan batang tembaga 5/8 inci", "btg", 8, 685_000, 165_000],
  ["Kabel BC 50 mm²", "m", 180, 115_000, 18_000],
  ["Bak kontrol pentanahan", "bh", 8, 285_000, 120_000],
  ["Pengukuran tahanan pentanahan", "titik", 8, null, 350_000],
  ["Terminal penangkal petir dengan tiang", "set", 1, 18_500_000, 4_500_000],
]);

const pipeTest = group("Pengujian Jalur Pipa", [
  ["Uji radiografi sambungan las", "film", 14, null, 265_000],
  ["Uji hidrostatik jalur pipa", "Ls", 1, null, 8_500_000, "Tekanan uji 1,5 kali tekanan desain"],
  ["Flushing dan pembersihan jalur pipa", "Ls", 1, null, 4_800_000],
  ["Pengeringan jalur dengan udara bertekanan", "Ls", 1, null, 2_600_000],
  ["Air untuk uji hidrostatik", "m³", 40, 35_000, null],
]);

const pipeSupport = group("Penyangga Pipa", [
  ["Penyangga pipa tipe T profil WF 150", "bh", 14, 1_850_000, 650_000],
  ["Pipe shoe dengan pelat aus", "bh", 24, 485_000, 120_000],
  ["U-bolt galvanis dengan mur", "set", 36, 85_000, 25_000],
  ["Pondasi beton penyangga pipa", "bh", 14, 1_250_000, 420_000],
]);

const pipePaint = group("Pengecatan Pipa", [
  ["Pembersihan permukaan pipa dengan power tool", "m²", 140, null, 26_000],
  ["Pengecatan pipa sistem epoksi", "m²", 140, 48_000, 24_000],
  ["Penandaan arah aliran dan nama produk", "titik", 24, 125_000, 45_000],
]);

const tankSurface = group("Persiapan Permukaan Tangki", [
  ["Degassing dan gas free tangki", "Ls", 1, null, 12_500_000],
  ["Pembersihan sludge dasar tangki", "m³", 18, null, 650_000],
  ["Pengukuran ketebalan pelat dengan ultrasonik", "titik", 120, null, 45_000],
  ["Pembersihan permukaan dengan sandblasting", "m²", 900, null, 42_000],
  ["Thinner untuk pengenceran cat", "ltr", 120, 42_000, null],
]);

const finishing = group("Penyelesaian", [
  ["Pembersihan akhir lokasi pekerjaan", "Ls", 1, null, 4_500_000],
  ["Gambar terpasang dan dokumen akhir", "Ls", 1, null, 6_500_000],
  ["Pengangkutan limbah B3 ke pengolah berizin", "trip", 3, null, 4_850_000],
  ["Serah terima dan pelatihan operator", "Ls", 1, null, 3_500_000],
]);

const steel = group("Baja Struktur", [
  ["Profil WF 200 × 100", "kg", 1_600, 17_500, 6_500],
  ["Profil siku 50 × 50 × 5", "kg", 420, 17_000, 6_500],
  ["Pelat baja tebal 10 mm", "kg", 380, 18_500, 7_000],
  ["Baut mutu tinggi M16 dengan mur", "set", 96, 28_000, 8_500],
  ["Pengelasan struktur baja", "m", 60, null, 95_000],
  ["Pengecatan baja struktur", "m²", 110, 42_000, 22_000],
]);

const fence = group("Pagar Keliling", [
  ["Pagar BRC galvanis tinggi 1,8 m", "m", 140, 485_000, 95_000],
  ["Kawat duri silet", "m", 140, 38_000, 12_000],
  ["Pondasi menerus pagar beton", "m", 140, 185_000, 85_000],
  ["Pintu pagar geser baja", "unit", 1, 18_500_000, 2_850_000],
  ["Pengecatan pagar besi", "m²", 60, 28_000, 19_000],
]);

const road = group("Jalan Lingkungan", [
  ["Lapis pondasi agregat kelas A", "m³", 65, 385_000, 85_000],
  ["Paving block tebal 8 cm", "m²", 320, 125_000, 38_000],
  ["Kansteen beton pracetak", "m", 160, 85_000, 35_000],
  ["Lapis resap pengikat", "ltr", 260, 18_500, 4_500],
  ["Aspal hotmix tebal 5 cm", "m²", 240, 165_000, 28_000],
]);

const plumbing = group("Air Bersih dan Sanitasi", [
  ["Pipa PVC diameter 1 inci", "m", 90, 32_000, 18_000],
  ["Pipa PVC diameter 4 inci", "m", 45, 95_000, 32_000],
  ["Kloset duduk dengan perlengkapan", "unit", 3, 2_650_000, 450_000],
  ["Wastafel dengan kran", "unit", 3, 1_250_000, 285_000],
  ["Tandon air plastik 1.000 liter dengan dudukan", "unit", 1, 3_850_000, 950_000],
  ["Pompa air dorong 250 W", "unit", 1, 2_450_000, 350_000],
]);

const cctv = group("CCTV dan Komunikasi", [
  ["Kamera CCTV kedap ledakan", "unit", 4, 42_500_000, 1_850_000],
  ["Network video recorder 16 kanal", "unit", 1, 18_500_000, 1_250_000],
  ["Kabel UTP cat 6 berpelindung", "m", 320, 14_500, 6_500],
  ["Rak perangkat jaringan", "set", 1, 8_650_000, 650_000],
  ["Konfigurasi dan uji sistem CCTV", "Ls", 1, null, 4_500_000],
]);

const valveCare = group("Perawatan Katup", [
  ["Servis gate valve eksisting", "bh", 12, null, 850_000],
  ["Penggantian packing gland katup", "bh", 12, 285_000, 145_000],
  ["Penggantian handwheel katup", "bh", 4, 650_000, null],
  ["Pelumasan dan uji fungsi katup", "bh", 18, null, 185_000],
  ["Uji kebocoran seat katup", "bh", 6, null, 650_000],
]);

const demolition = group("Pembongkaran", [
  ["Pembongkaran beton bertulang", "m³", 12, null, 485_000],
  ["Pembongkaran pagar lama", "m", 60, null, 28_000],
  ["Pembongkaran instalasi listrik lama", "Ls", 1, null, 3_850_000],
  ["Pengangkutan puing ke tempat pembuangan", "trip", 6, null, 950_000],
]);

const tankFittings = group("Perlengkapan Tangki", [
  ["Gauge hatch aluminium", "bh", 1, 12_500_000, 850_000],
  ["Pressure vacuum valve", "set", 1, 32_500_000, 2_450_000],
  ["Roof drain fleksibel", "set", 1, 28_500_000, 4_850_000],
  ["Foam chamber dengan deflector", "set", 2, 24_500_000, 2_850_000],
  ["Cooling ring sprinkler", "m", 95, 385_000, 145_000],
  ["Nozzle sprinkler pendingin", "bh", 24, 285_000, 65_000],
]);

const soilInvestigation = group("Penyelidikan Tanah", [
  ["Sondir sampai tanah keras", "titik", 4, null, 2_850_000],
  ["Boring tanah kedalaman 20 m", "titik", 2, null, 14_500_000],
  ["Uji laboratorium contoh tanah", "sampel", 6, null, 1_250_000],
]);

const coating = group("Perbaikan Coating Pipa", [
  ["Pengupasan coating lama pipa", "m²", 85, null, 38_000],
  ["Coating pipa sistem tape wrap", "m²", 85, 145_000, 48_000],
  ["Holiday test coating", "m", 240, null, 12_500],
  ["Perbaikan coating titik kerusakan", "titik", 30, 95_000, 65_000],
  ["Sleeve pelindung pipa persimpangan jalan", "m", 24, 685_000, 185_000],
  ["Patok penanda jalur pipa", "bh", 20, 185_000, 65_000],
]);

const transport: Row = [
  "Pengangkutan peralatan dan tenaga kerja ke lokasi",
  "Ls",
  1,
  null,
  11_500_000,
];

const loadingArea = group("Area Bongkar Muat", [
  ["Perkerasan beton K-350 tebal 20 cm", "m²", 420, 285_000, 85_000],
  ["Dowel dan tie bar", "kg", 950, 16_500, 4_500],
  ["Joint sealant perkerasan", "m", 280, 38_000, 18_000],
  ["Wheel stopper beton", "bh", 14, 185_000, 45_000],
]);

/** Pemeliharaan Pompa Transfer dan Jalur Pipa Depot, Asset Operation, 2022. */
export const PUMP_DEPOT_2022 = scaled(
  [
    bab(
      "PEKERJAAN PERSIAPAN",
      group("Mobilisasi", [["Mobilisasi dan demobilisasi peralatan", "Ls", 1, null, 13_500_000]]),
      safetyAdmin,
      temporary,
      survey,
    ),
    bab(
      "PEKERJAAN SIPIL",
      group("Galian dan Urugan", [
        ["Galian tanah jalur pipa", "m³", 85, null, 92_000],
        ["Urugan pasir bawah pipa", "m³", 22, 225_000, 55_000],
        ...earthRows,
      ]),
      group("Pondasi Pompa", [
        ["Beton K-250 untuk pondasi", "m³", 9, 1_150_000, 285_000],
        ["Besi tulangan ulir", "kg", 850, 15_500, 4_200],
        ["Bekisting kayu multipleks", "m²", 32, 98_000, 62_000],
        ["Angkur baut M20 dengan mur dan ring", "set", 16, 185_000, 45_000],
        ["Grouting non-shrink dudukan peralatan", "kg", 180, 21_000, 9_500],
      ]),
    ),
    bab(
      "PEKERJAAN MEKANIKAL",
      group("Pemeliharaan Pompa", [
        ["Overhaul pompa sentrifugal 500 GPM", "unit", 2, null, 18_500_000],
        ["Penggantian mechanical seal pompa", "set", 2, 12_500_000, 1_850_000],
        ["Penggantian bantalan pompa dan motor", "set", 2, 4_850_000, 950_000],
        ["Alignment poros pompa dan motor dengan laser", "unit", 2, null, 2_650_000],
        ["Rewinding motor listrik 30 kW", "unit", 1, 8_200_000, 3_400_000],
        ["Penggantian kopling fleksibel", "set", 2, 3_650_000, 450_000],
        ["Pressure gauge 0–16 bar dengan siphon", "bh", 4, 1_250_000, 120_000],
        ["Strainer tipe Y diameter 4 inci", "bh", 2, 4_850_000, 550_000],
        [
          "Uji kinerja pompa setelah perbaikan",
          "unit",
          2,
          null,
          1_850_000,
          "Kurva head dan debit dilampirkan",
        ],
      ]),
      group("Instrumen Pompa", [
        ["Flow meter turbin 4 inci", "unit", 1, 38_500_000, 2_450_000],
        ["Switch tekanan rendah", "bh", 2, 4_850_000, 350_000],
        ["Transmitter suhu bantalan", "bh", 2, 6_850_000, 450_000],
      ]),
      valveCare,
      pipeGroup(4, 140),
      group("Pengelasan", [
        ["Pengelasan sambungan pipa diameter 4 inci", "titik", 42, null, 285_000],
        ["Uji penetran sambungan las sudut", "titik", 20, null, 125_000],
      ]),
      pipeTest,
      pipeSupport,
    ),
    bab(
      "PEKERJAAN ELEKTRIKAL",
      group("Panel dan Kabel Pompa", [
        ["Panel starter pompa star-delta 30 kW", "unit", 2, 38_500_000, 3_850_000],
        ["Kabel NYY 4 × 16 mm²", "m", 160, 168_000, 22_000],
        ["Push button stasiun kedap ledakan", "bh", 2, 6_850_000, 450_000],
        ["Pengujian tahanan isolasi instalasi", "Ls", 1, null, 2_800_000],
      ]),
      grounding,
    ),
    bab(
      "PEKERJAAN PENYELESAIAN",
      { ...steel, description: "Rak Pipa" },
      demolition,
      fence,
      pipePaint,
      finishing,
    ),
  ],
  0.9,
  1,
);

/** Perbaikan Gudang Pelumas dan Area Bongkar Muat, Supply & Distribution, 2022. */
export const LUBRICANT_WAREHOUSE_2022 = scaled(
  [
    bab("PEKERJAAN PERSIAPAN", group("Pengangkutan", [transport]), safetyAdmin, temporary),
    bab(
      "PEKERJAAN PEMBONGKARAN DAN SIPIL",
      group("Pembongkaran", [
        ["Pembongkaran lantai beton lama", "m²", 380, null, 48_000],
        ["Pembongkaran rak drum lama", "unit", 10, null, 850_000],
        ["Pengangkutan puing ke tempat pembuangan", "trip", 12, null, 950_000],
      ]),
      group("Tanah dan Pondasi", earthRows.slice(0, 4)),
      masonry,
    ),
    bab("PEKERJAAN BANGUNAN GUDANG", roof, openings, buildingPaint),
    bab(
      "PEKERJAAN AREA BONGKAR MUAT",
      loadingArea,
      group("Kanopi dan Peralatan", [
        ["Kanopi rangka baja dengan atap metal", "m²", 160, 685_000, 165_000],
        ["Perancah untuk pemasangan kanopi", "m²", 220, 32_000, 21_000],
        ["Dock leveler mekanis", "unit", 2, 48_500_000, 4_850_000],
        ["Rak penyimpanan drum pelumas baja", "unit", 12, 6_850_000, 650_000],
        ["Pelat checker tebal 4,5 mm", "lbr", 18, 1_450_000, 185_000],
      ]),
      drainage,
    ),
    bab("PEKERJAAN SARANA PENUNJANG", fence, road, plumbing),
    bab("PEKERJAAN ELEKTRIKAL", electrical, cctv),
  ],
  0.88,
  0.9,
);

/** Perbaikan Fasilitas Pengisian Avtur, Aviation, 2023. */
export const AVTUR_FACILITY_2023 = scaled(
  [
    bab(
      "PEKERJAAN PERSIAPAN",
      group("Mobilisasi", [
        ["Mobilisasi dan demobilisasi peralatan ke DPPU", "Ls", 1, null, 15_500_000],
      ]),
      safetyAdmin,
      temporary,
      survey,
    ),
    bab(
      "PEKERJAAN HIDRAN PESAWAT",
      group("Hydrant Pit", [
        ["Perbaikan hydrant pit valve", "unit", 8, 14_500_000, 2_850_000],
        ["Penggantian penutup hydrant pit", "bh", 8, 6_850_000, 650_000],
        ["Pembersihan dan inspeksi hydrant pit", "unit", 12, null, 1_450_000],
        ["Low point drain dengan katup", "bh", 4, 3_850_000, 550_000],
        ["High point vent dengan katup", "bh", 3, 3_250_000, 550_000],
      ]),
      pipeGroup(6, 180),
      group("Pengelasan", [
        ["Pengelasan sambungan pipa diameter 6 inci", "titik", 48, null, 365_000],
        ["Uji penetran sambungan las sudut", "titik", 24, null, 125_000],
      ]),
      pipeTest,
      pipeSupport,
      pipePaint,
    ),
    bab(
      "PEKERJAAN FILTER DAN MUTU AVTUR",
      group("Filter dan Peralatan Mutu", [
        ["Elemen filter water separator", "set", 2, 38_500_000, 2_400_000],
        ["Elemen monitor filter", "bh", 12, 2_650_000, null],
        ["Uji differential pressure filter", "unit", 2, null, 1_250_000],
        ["Sampling point dengan quick coupling", "bh", 6, 1_850_000, 250_000],
        ["Bonding cable dengan reel pentanahan kendaraan", "set", 2, 8_650_000, 650_000],
        ["Kalibrasi meter arus avtur", "unit", 2, null, 6_500_000, "Disaksikan petugas metrologi"],
      ]),
    ),
    bab(
      "PEKERJAAN TANGKI TIMBUN",
      group("Perancah", [
        ["Perancah tabung baja dinding tangki", "m²", 520, 36_000, 22_000],
        ["Pagar pengaman tepi perancah", "m", 90, 45_000, 18_000],
      ]),
      tankSurface,
      group("Pengecatan", [
        ["Pengecatan tangki timbun avtur", "m²", 860, 58_000, 31_000, "Warna putih sesuai standar"],
        ["Penanda nomor dan produk tangki", "bh", 4, 650_000, 250_000],
      ]),
    ),
    bab("PEKERJAAN SARANA PENUNJANG", valveCare, tankFittings, steel, fence, road),
    bab("PEKERJAAN ELEKTRIKAL DAN PENYELESAIAN", electrical, grounding, cctv, finishing),
  ],
  0.95 * 1.06,
  1,
);

/** Peningkatan Proteksi Katodik Jalur Pipa, Distribution Reliability & Engineering, 2023. */
export const CATHODIC_PROTECTION_2023 = scaled(
  [
    bab(
      "PEKERJAAN PERSIAPAN",
      group("Pengangkutan", [transport]),
      safetyAdmin,
      temporary,
      survey,
      soilInvestigation,
    ),
    bab(
      "PEKERJAAN JALUR PIPA",
      coating,
      pipeGroup(8, 36),
      group("Pengelasan", [["Pengelasan sambungan butt weld 8 inci", "joint", 8, null, 425_000]]),
      pipeTest,
      valveCare,
    ),
    bab(
      "PEKERJAAN JALUR KABEL",
      group("Galian Jalur Kabel", [
        ["Galian parit kabel kedalaman 80 cm", "m", 650, null, 42_000],
        ["Urugan pasir pelindung kabel", "m³", 26, 245_000, 45_000],
        ["Batu bata pelindung kabel", "bh", 2600, 1_100, 250],
        ["Pita peringatan kabel", "m", 650, 4_500, 1_000],
        ["Patok penanda jalur kabel beton", "bh", 28, 185_000, 65_000],
        ["Galian lubang ground bed anoda", "m³", 18, null, 115_000],
        ["Urugan tanah kembali dan pemadatan", "m³", 40, null, 52_000],
      ]),
      group("Kabel", [
        ["Kabel NYY 1 × 16 mm² untuk anoda", "m", 650, 38_500, 6_500],
        ["Kabel NYY 1 × 25 mm² untuk rectifier", "m", 180, 58_000, 7_500],
        ["Sepatu kabel tembaga dan isolasi", "bh", 64, 45_000, 15_000],
      ]),
    ),
    bab(
      "PEKERJAAN PROTEKSI KATODIK",
      group("Anoda dan Rectifier", [
        ["Anoda magnesium 17 lb dengan backfill", "bh", 24, 1_650_000, 285_000],
        ["Anoda MMO tubular dengan coke breeze", "bh", 6, 8_500_000, 1_250_000],
        ["Coke breeze tambahan", "kg", 900, 9_500, null],
        ["Transformer rectifier 50 V 30 A", "unit", 1, 128_000_000, 8_500_000],
        ["Pondasi dan pelindung rectifier", "unit", 1, 6_500_000, 2_850_000],
        ["Junction box anoda", "bh", 2, 4_850_000, 650_000],
      ]),
      group("Titik Uji dan Isolasi", [
        ["Test point box dengan terminal", "bh", 12, 1_850_000, 450_000],
        ["Thermite welding sambungan kabel ke pipa", "titik", 36, 185_000, 145_000],
        ["Insulating flange kit diameter 8 inci", "set", 4, 6_850_000, 950_000],
        ["Coating ulang area sambungan thermite", "titik", 36, 65_000, 35_000],
        ["Elektroda referensi permanen Cu/CuSO₄", "bh", 6, 3_850_000, 450_000],
      ]),
      group("Pentanahan Peralatan", [
        ["Elektroda pentanahan batang tembaga 5/8 inci", "btg", 6, 685_000, 165_000],
        ["Kabel BC 50 mm²", "m", 120, 115_000, 18_000],
        ["Pengukuran tahanan pentanahan", "titik", 6, null, 350_000],
      ]),
      { description: "Pagar Rectifier", items: fence.items.slice(0, 4) },
    ),
    bab(
      "PEKERJAAN PENGUKURAN DAN KOMISIONING",
      group("Survei Potensial", [
        ["Survei potensial pipa terhadap tanah sebelum pekerjaan", "km", 4, null, 3_850_000],
        ["Pengukuran tahanan jenis tanah metode Wenner", "titik", 12, null, 450_000],
        ["Energisasi dan penyetelan rectifier", "Ls", 1, null, 4_500_000],
        ["Survei potensial setelah energisasi", "km", 4, null, 3_850_000],
        ["Close interval potential survey", "km", 4, null, 6_500_000],
      ]),
      group("Dokumen", [
        ["Laporan desain dan as built proteksi katodik", "Ls", 1, null, 12_500_000],
        ["Pembersihan akhir lokasi pekerjaan", "Ls", 1, null, 4_500_000],
      ]),
    ),
  ],
  0.95 * 1.03,
  1,
);

/** Penyediaan Sarana Tanggap Darurat dan Rambu K3, HSSE, 2024. */
export const EMERGENCY_EQUIPMENT_2024 = scaled(
  [
    bab(
      "PEKERJAAN PERSIAPAN",
      group("Mobilisasi", [["Mobilisasi peralatan dan material", "Ls", 1, null, 6_500_000]]),
      group("Administrasi dan K3", [
        ["Penyusunan rencana mutu dan rencana K3", "Ls", 1, null, 7_500_000],
        ["Pengurusan izin kerja dan permit harian", "Ls", 1, null, 3_200_000],
        ["Dokumentasi dan pelaporan pekerjaan", "Ls", 1, null, 4_200_000],
      ]),
    ),
    bab(
      "PEKERJAAN SARANA PEMADAM",
      group("Alat Pemadam Api", [
        ["Alat pemadam api ringan powder 6 kg", "bh", 24, 1_150_000, 75_000],
        ["Alat pemadam api ringan CO₂ 5 kg", "bh", 10, 2_650_000, 75_000],
        ["APAR beroda foam AFFF 50 liter", "unit", 4, 18_500_000, 450_000],
        ["Kotak APAR pelat baja dengan kaca", "bh", 12, 685_000, 85_000],
        ["Isi ulang dan pemeriksaan APAR eksisting", "bh", 36, 185_000, 45_000],
        ["Fire blanket", "bh", 6, 650_000, null],
      ]),
      group("Sarana Hidran", [
        ["Hydrant box lengkap dengan selang dan nozzle", "set", 6, 6_850_000, 650_000],
        ["Selang pemadam 2,5 inci panjang 30 m", "bh", 12, 2_450_000, null],
        ["Nozzle jet spray kuningan 2,5 inci", "bh", 6, 1_850_000, null],
        ["Pilar hidran dua kopling", "bh", 4, 8_650_000, 1_250_000],
        ["Uji aliran dan tekanan hidran", "titik", 10, null, 650_000],
      ]),
    ),
    bab(
      "PEKERJAAN RAMBU DAN SARANA EVAKUASI",
      group("Rambu dan Penanda", [
        ["Rambu K3 pelat aluminium reflektif", "bh", 60, 285_000, 45_000],
        ["Rambu jalur evakuasi fotoluminesen", "bh", 40, 165_000, 35_000],
        ["Papan titik kumpul dengan tiang", "bh", 3, 2_850_000, 650_000],
        ["Marka jalan cat termoplastik", "m²", 180, 145_000, 35_000],
        ["Pengecatan marka lantai jalur evakuasi", "m", 240, 12_000, 8_000],
        ["Cermin cembung tikungan 80 cm", "bh", 4, 1_650_000, 350_000],
        ["Windsock dengan tiang 6 m", "set", 2, 9_850_000, 2_250_000],
        ["Rambu batas kecepatan kendaraan", "bh", 8, 385_000, 65_000],
        ["Papan nomor telepon darurat", "bh", 6, 450_000, 45_000],
      ]),
      group("Penerangan Darurat", [
        ["Lampu darurat dengan baterai", "bh", 18, 685_000, 95_000],
        ["Kabel NYM 3 × 2,5 mm²", "m", 220, 18_500, 6_500],
        ["Sirene elektrik dengan tombol", "set", 1, 12_500_000, 1_850_000],
      ]),
      group("Alarm Kebakaran", [
        ["Detektor asap", "bh", 24, 685_000, 95_000],
        ["Detektor panas", "bh", 12, 585_000, 95_000],
        ["Manual call point", "bh", 6, 850_000, 125_000],
        ["Panel alarm kebakaran 4 zona", "unit", 1, 24_500_000, 2_850_000],
        ["Kabel tahan api 2 × 1,5 mm²", "m", 380, 22_500, 7_500],
        ["Alarm bell", "bh", 6, 650_000, 95_000],
      ]),
      cctv,
    ),
    bab(
      "PEKERJAAN PERALATAN TANGGAP DARURAT",
      group("Peralatan", [
        ["Eye wash dan safety shower", "unit", 2, 18_500_000, 2_850_000],
        ["Pipa air bersih untuk safety shower", "m", 40, 85_000, 35_000],
        ["Spill kit 240 liter", "set", 4, 8_650_000, null],
        ["Tandu lipat aluminium", "bh", 3, 2_450_000, null],
        ["Kotak P3K lengkap dengan isi", "bh", 8, 850_000, null],
        ["Alat pendeteksi gas portabel 4 gas", "unit", 2, 24_500_000, null],
        ["Breathing apparatus 30 menit", "set", 2, 42_500_000, null],
        ["Pelampung cincin dengan tali 30 m", "bh", 4, 1_250_000, null],
        ["Rompi pelampung kerja", "bh", 12, 685_000, null],
      ]),
      group("Ruang Posko Tanggap Darurat", [
        ["Lemari peralatan darurat baja", "unit", 2, 6_850_000, 350_000],
        ["Rak APD dinding", "set", 2, 2_850_000, 250_000],
        ["Papan informasi K3", "unit", 3, 1_850_000, 250_000],
        ["AC split 1 PK", "unit", 1, 5_850_000, 850_000],
        ["Meja dan kursi posko", "set", 1, 8_500_000, null],
      ]),
      plumbing,
      group("Pelatihan dan Simulasi", [
        ["Pelatihan pemadaman kebakaran tingkat dasar", "org", 40, null, 650_000],
        ["Sertifikasi petugas peran kebakaran", "org", 8, null, 2_850_000],
        ["Penyusunan prosedur tanggap darurat", "Ls", 1, null, 9_500_000],
        ["Simulasi tanggap darurat terpadu", "Ls", 1, null, 18_500_000],
      ]),
    ),
  ],
  1,
  1,
);

/** Revitalisasi Tangki Timbun dan Dinding Penahan Tumpahan, Asset Operation, 2025. */
export const TANK_REVITALIZATION_2025 = scaled(
  [
    bab(
      "PEKERJAAN PERSIAPAN",
      group("Mobilisasi", [["Mobilisasi dan demobilisasi alat berat", "Ls", 1, null, 17_500_000]]),
      safetyAdmin,
      temporary,
      survey,
    ),
    bab(
      "PEKERJAAN TANGKI TIMBUN",
      group("Perancah dan Akses Kerja", [
        ["Perancah tabung baja dinding tangki", "m²", 1_150, 36_000, 22_000],
        ["Pagar pengaman tepi perancah", "m", 160, 45_000, 18_000],
        ["Tangga akses sementara", "unit", 2, 3_850_000, 850_000],
      ]),
      tankSurface,
      tankFittings,
      group("Perbaikan Pelat Tangki", [
        ["Penggantian pelat atap tangki tebal 6 mm", "kg", 4_200, 21_500, 12_500],
        ["Penambalan pelat dinding tangki", "kg", 650, 21_500, 16_500],
        ["Perbaikan sambungan las pelat dasar", "m", 45, null, 285_000],
        ["Uji vakum sambungan las dasar tangki", "m", 180, null, 32_000],
        ["Penggantian manhole dinding 24 inci", "bh", 1, 24_500_000, 6_500_000],
        ["Vent atap dengan flame arrester", "set", 2, 28_500_000, 2_850_000],
        ["Penggantian tangga spiral tangki", "m", 14, 1_850_000, 650_000],
        ["Handrail atap tangki pipa galvanis", "m", 60, 385_000, 125_000],
        ["Uji kebocoran tangki dengan air", "Ls", 1, null, 14_500_000],
        [
          "Kalibrasi tangki timbun",
          "unit",
          1,
          null,
          38_500_000,
          "Tabel kalibrasi disahkan instansi metrologi",
        ],
      ]),
      group("Pelapisan dan Pengecatan", [
        ["Pengecatan tangki sistem epoksi tiga lapis", "m²", 1_150, 62_000, 32_000],
        ["Pelapisan dasar tangki bagian dalam dengan glass flake", "m²", 620, 185_000, 65_000],
        ["Tulisan nama produk dan logo pada dinding", "bh", 2, 2_850_000, 950_000],
      ]),
    ),
    bab(
      "PEKERJAAN DINDING PENAHAN TUMPAHAN",
      group("Tanah", [["Urugan pasir bawah lantai bund", "m³", 48, 235_000, 58_000], ...earthRows]),
      concrete,
      group("Kedap Air dan Drainase Bund", [
        ["Waterstop PVC lebar 20 cm", "m", 140, 98_000, 28_000],
        ["Pelapisan kedap air dinding penahan", "m²", 560, 95_000, 38_000],
        ["Katup drain bund wall", "bh", 2, 8_650_000, 950_000],
      ]),
      drainage,
    ),
    bab(
      "PEKERJAAN PERPIPAAN",
      pipeGroup(8, 120),
      group("Pengelasan", [
        ["Pengelasan sambungan pipa diameter 8 inci", "titik", 32, null, 425_000],
        ["Uji penetran sambungan las sudut", "titik", 16, null, 125_000],
      ]),
      pipeTest,
      pipeSupport,
      pipePaint,
    ),
    bab(
      "PEKERJAAN INSTRUMEN DAN ELEKTRIKAL",
      group("Instrumentasi Tangki", [
        ["Level gauge radar", "unit", 1, 185_000_000, 8_500_000],
        ["Kabel instrumen 2 pair berpelindung", "m", 220, 32_000, 8_500],
        ["Termometer bimetal", "bh", 3, 2_850_000, 250_000],
        ["Alarm level tinggi", "set", 1, 38_500_000, 4_500_000],
        ["Kalibrasi instrumen level", "Ls", 1, null, 6_500_000],
      ]),
      electrical,
      grounding,
      cctv,
    ),
    bab(
      "PEKERJAAN SARANA PENUNJANG",
      soilInvestigation,
      steel,
      valveCare,
      demolition,
      road,
      fence,
      finishing,
    ),
  ],
  1.04,
  1,
);

/** Penggantian Atap dan Perbaikan Bangunan DPPU, Aviation, 2025. */
export const AVIATION_BUILDING_2025 = scaled(
  [
    bab("PEKERJAAN PERSIAPAN", group("Pengangkutan", [transport]), safetyAdmin, temporary),
    bab(
      "PEKERJAAN BANGUNAN",
      group("Perancah", [["Perancah untuk pekerjaan atap", "m²", 340, 34_000, 21_000]]),
      roof,
      masonry,
      openings,
      buildingPaint,
    ),
    bab("PEKERJAAN APRON KENDARAAN", group("Tanah", earthRows.slice(0, 4)), loadingArea, drainage),
    bab(
      "PEKERJAAN TANGKI AVTUR KECIL",
      tankSurface,
      group("Pengecatan dan Perlengkapan", [
        ["Pengecatan tangki avtur bagian luar", "m²", 280, 60_000, 33_000],
        ["Penggantian dip hatch", "bh", 2, 6_850_000, 650_000],
        ["Bonding tangki ke jaringan pentanahan", "titik", 6, 285_000, 125_000],
      ]),
    ),
    bab(
      "PEKERJAAN SARANA PENUNJANG",
      demolition,
      steel,
      plumbing,
      fence,
      road,
      group("Ruang Operator", [
        ["AC split 1 PK", "unit", 2, 5_850_000, 850_000],
        ["Meja kerja operator", "set", 2, 4_850_000, null],
        ["Kaca film jendela", "m²", 24, 185_000, 45_000],
        ["Lantai vinyl tebal 3 mm", "m²", 48, 245_000, 55_000],
      ]),
    ),
    bab("PEKERJAAN ELEKTRIKAL", electrical, grounding, cctv),
  ],
  1.04 * 1.06,
  0.8,
);

/** Penggantian Pipa Transfer dan Manifold Dermaga, Distribution Reliability & Engineering, 2026. */
export const JETTY_MANIFOLD_2026 = scaled(
  [
    bab(
      "PEKERJAAN PERSIAPAN",
      group("Mobilisasi", [
        ["Mobilisasi dan demobilisasi peralatan las dan crane", "Ls", 1, null, 21_500_000],
      ]),
      safetyAdmin,
      temporary,
      survey,
    ),
    bab(
      "PEKERJAAN PEMBONGKARAN",
      group("Pembongkaran Jalur Lama", [
        ["Pembongkaran pipa lama diameter 10 inci", "m", 210, null, 68_000],
        ["Pemotongan pipa eksisting dengan cold cutter", "titik", 14, null, 650_000],
        ["Pembongkaran penyangga pipa lama", "bh", 22, null, 285_000],
        ["Pengangkutan besi bekas ke gudang", "trip", 6, null, 1_250_000],
        ["Perancah di bawah trestle dermaga", "m²", 480, 38_000, 24_000],
      ]),
    ),
    bab(
      "PEKERJAAN PERPIPAAN",
      pipeGroup(10, 220),
      pipeGroup(8, 90),
      group("Pengelasan", [
        ["Pengelasan sambungan pipa diameter 10 inci", "titik", 58, null, 485_000],
        ["Pengelasan sambungan butt weld 8 inci", "joint", 24, null, 425_000],
        ["Uji penetran sambungan las sudut", "titik", 28, null, 125_000],
      ]),
      pipeGroup(6, 60),
      pipeTest,
      pipeSupport,
      pipePaint,
      coating,
    ),
    bab(
      "PEKERJAAN MANIFOLD DERMAGA",
      group("Manifold dan Peralatan", [
        ["Manifold pipa 10 inci fabrikasi bengkel", "set", 1, 145_000_000, 28_500_000],
        ["Ball valve 150# diameter 10 inci", "bh", 6, 48_500_000, 2_850_000],
        ["Check valve 150# diameter 10 inci", "bh", 2, 38_500_000, 2_850_000],
        ["Pressure transmitter", "bh", 2, 18_500_000, 1_250_000],
        ["Breakaway coupling 8 inci", "set", 2, 85_000_000, 4_850_000],
        ["Selang marine 8 inci panjang 10 m", "set", 2, 68_500_000, 2_450_000],
        ["Camlock coupling 4 inci", "bh", 6, 2_850_000, null],
      ]),
      group("Drain Tertutup", [
        ["Tangki drain tertutup 2 m³", "unit", 1, 85_000_000, 12_500_000],
        ["Pompa drain submersible", "unit", 1, 28_500_000, 2_850_000],
        ["Level switch tangki drain", "bh", 2, 6_850_000, 450_000],
        ["Pipa drain galvanis 2 inci", "m", 60, 185_000, 65_000],
        ["Ball valve drain 2 inci", "bh", 6, 1_850_000, 185_000],
      ]),
      group("Perbaikan Trestle Dermaga", [
        ["Penggantian grating trestle galvanis", "m²", 85, 1_450_000, 285_000],
        ["Handrail trestle pipa galvanis", "m", 120, 385_000, 125_000],
        ["Pembersihan karat struktur trestle", "m²", 260, null, 38_000],
        ["Pengecatan struktur trestle sistem epoksi", "m²", 260, 68_000, 34_000],
        ["Fender karet tipe V", "unit", 2, 48_500_000, 6_500_000],
      ]),
      steel,
      group("Pondasi Manifold", [
        ["Urugan pasir bawah pondasi manifold", "m³", 12, 240_000, 60_000],
        ["Beton K-300 untuk pelat dan balok", "m³", 16, 1_280_000, 310_000],
        ["Besi tulangan ulir", "kg", 1_400, 15_500, 4_200],
        ["Bekisting kayu multipleks", "m²", 48, 98_000, 62_000],
        ["Angkur baut M20 dengan mur dan ring", "set", 24, 185_000, 45_000],
      ]),
    ),
    bab(
      "PEKERJAAN ELEKTRIKAL DAN PENYELESAIAN",
      group("Penerangan Dermaga", [
        ["Lampu LED kedap ledakan 40 W", "bh", 16, 4_850_000, 350_000],
        ["Kabel NYY 4 × 16 mm²", "m", 260, 168_000, 22_000],
        ["Pengujian tahanan isolasi instalasi", "Ls", 1, null, 2_800_000],
      ]),
      grounding,
      cctv,
      demolition,
      fence,
      finishing,
    ),
  ],
  1.08 * 1.03,
  1,
);
