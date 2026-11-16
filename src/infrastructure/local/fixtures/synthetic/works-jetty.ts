/**
 * The OE lines of Pengadaan Perbaikan Dermaga dan Pengecatan: a smaller OE in the same layout as
 * Pengadaan 1, Bab I–IV with Kelompok Pekerjaan, numbered Item Pekerjaan and Keterangan. Every
 * description, volume and price is invented.
 */
import { item, oeLines } from "./works";
import type { Bab, WorkLine } from "./works";

/** Steel surface of the piles, beams and fittings, and concrete surface of deck and beams. */
const steelArea = 2_400;
const concreteArea = 1_850;

const preparation: Bab = {
  description: "PEKERJAAN PERSIAPAN",
  groups: [
    {
      description: "Administrasi dan Keselamatan Kerja",
      items: [
        item(
          "Penyusunan rencana mutu, rencana K3, dan metode kerja",
          "ls",
          1,
          "J",
          undefined,
          14_500_000,
        ),
        item(
          "Survei kondisi awal dermaga dan dokumentasi kerusakan",
          "ls",
          1,
          "J",
          undefined,
          21_000_000,
          { note: "Hasil survei diserahkan sebagai laporan bergambar sebelum pekerjaan dimulai" },
        ),
        item(
          "Rambu keselamatan, pelampung, dan jaring pengaman kerja di atas air",
          "ls",
          1,
          "MJ",
          18_600_000,
          4_200_000,
        ),
        item("Laporan kemajuan pekerjaan dan dokumentasi foto", "ls", 1, "J", undefined, 9_800_000),
      ],
    },
    {
      description: "Mobilisasi dan Fasilitas Kerja",
      items: [
        item("Mobilisasi ponton kerja dan kapal tunda", "ls", 1, "J", undefined, 86_000_000),
        item("Mobilisasi peralatan blasting dan pengecatan", "ls", 1, "J", undefined, 27_500_000),
        item("Sewa ponton kerja selama pekerjaan", "hari", 45, "J", undefined, 6_400_000),
        item("Direksi keet dan gudang material sementara", "ls", 1, "MJ", 12_800_000, 6_500_000),
        item("Demobilisasi seluruh peralatan", "ls", 1, "J", undefined, 52_000_000),
      ],
    },
  ],
};

const structure: Bab = {
  description: "PEKERJAAN PERBAIKAN STRUKTUR DERMAGA",
  groups: [
    {
      description: "Pembongkaran",
      items: [
        item("Pembongkaran beton lantai dermaga yang retak", "m³", 38, "J", undefined, 1_150_000),
        item("Pembongkaran fender karet yang rusak", "bh", 12, "J", undefined, 2_850_000),
        item(
          "Pembuangan puing bongkaran ke lokasi yang ditentukan",
          "m³",
          52,
          "J",
          undefined,
          285_000,
        ),
      ],
    },
    {
      description: "Perbaikan Beton",
      items: [
        item("Perbaikan retak beton dengan injeksi epoxy", "m", 320, "MJ", 385_000, 210_000),
        item(
          "Penambalan beton terkelupas dengan mortar tanpa susut",
          "m²",
          260,
          "MJ",
          465_000,
          240_000,
        ),
        item("Pengecoran ulang lantai dermaga beton K-350", "m³", 38, "MJ", 2_150_000, 780_000, {
          note: "Termasuk bekisting, perancah, dan perawatan beton selama 14 hari",
        }),
        item("Besi tulangan ulir BJTS 420", "kg", 4_600, "MJ", 16_800, 4_200),
        item("Pelapisan pelindung beton zona pasang surut", "m²", 410, "MJ", 245_000, 95_000),
      ],
    },
    {
      description: "Tiang Pancang dan Balok",
      items: [
        item(
          "Pembersihan tiang pancang baja dari biota laut",
          "titik",
          64,
          "J",
          undefined,
          1_250_000,
        ),
        item(
          "Pembungkusan tiang pancang dengan jaket pelindung",
          "titik",
          64,
          "MJ",
          8_900_000,
          2_600_000,
        ),
        item("Penggantian pelat penguat balok baja", "kg", 2_800, "MJ", 38_500, 18_000),
        item("Pengelasan ulang sambungan balok dermaga", "m", 140, "J", undefined, 325_000),
        item("Anoda korban aluminium untuk tiang pancang", "bh", 64, "M", 3_450_000, undefined),
        item("Pemasangan anoda korban oleh penyelam", "bh", 64, "J", undefined, 950_000),
      ],
    },
    {
      description: "Perlengkapan Dermaga",
      items: [
        item("Fender karet tipe V 400 H × 1.500 mm", "bh", 12, "MJ", 42_500_000, 3_800_000),
        item("Baut angkur fender galvanis celup panas", "set", 48, "M", 1_650_000, undefined),
        item(
          "Perbaikan bollard dan penggantian baut angkurnya",
          "bh",
          8,
          "MJ",
          4_800_000,
          2_100_000,
        ),
        item("Tangga monyet baja galvanis", "bh", 2, "MJ", 18_900_000, 4_600_000),
        item("Pagar pengaman tepi dermaga pipa galvanis", "m", 96, "MJ", 865_000, 240_000),
      ],
    },
  ],
};

const painting: Bab = {
  description: "PEKERJAAN PENGECATAN",
  groups: [
    {
      description: "Persiapan Permukaan",
      items: [
        item(
          "Pembersihan permukaan baja dengan air bertekanan tinggi",
          "m²",
          steelArea,
          "J",
          undefined,
          22_000,
        ),
        item("Sand blasting permukaan baja Sa 2½", "m²", steelArea, "MJ", 28_000, 58_000),
        item(
          "Pembersihan permukaan beton sebelum pengecatan",
          "m²",
          concreteArea,
          "J",
          undefined,
          18_000,
        ),
      ],
    },
    {
      description: "Pengecatan Struktur Baja",
      items: [
        item("Cat dasar epoxy zinc rich 75 mikron", "m²", steelArea, "MJ", 48_000, 19_000),
        item("Cat antara epoxy tebal 150 mikron", "m²", steelArea, "MJ", 52_000, 17_000),
        item(
          "Cat akhir polyurethane tahan cuaca laut 60 mikron",
          "m²",
          steelArea,
          "MJ",
          46_000,
          17_000,
        ),
        item("Pengukuran ketebalan lapisan cat kering", "ls", 1, "J", undefined, 6_200_000, {
          note: "Diukur pada setiap tiang pancang dan setiap bentang balok",
        }),
      ],
    },
    {
      description: "Pengecatan Beton dan Marka",
      items: [
        item("Cat pelapis beton akrilik dua lapis", "m²", concreteArea, "MJ", 38_000, 16_000),
        item("Cat marka jalur pejalan kaki dan area tambat", "m²", 180, "MJ", 92_000, 28_000),
        item("Cat bollard dan tangga warna keselamatan", "bh", 10, "MJ", 650_000, 380_000),
        item("Penulisan nama dan nomor tambatan dermaga", "ls", 1, "MJ", 3_400_000, 2_600_000),
      ],
    },
  ],
};

const finishing: Bab = {
  description: "PEKERJAAN PENGUJIAN DAN PENYELESAIAN",
  groups: [
    {
      description: "Pengujian",
      items: [
        item("Uji tekan sampel beton di laboratorium", "sampel", 18, "J", undefined, 420_000),
        item("Uji tidak merusak hasil las dengan ultrasonik", "titik", 60, "J", undefined, 285_000),
        item(
          "Pengukuran potensial proteksi katodik tiang pancang",
          "ls",
          1,
          "J",
          undefined,
          8_400_000,
        ),
      ],
    },
    {
      description: "Penyelesaian",
      items: [
        item(
          "Pembersihan akhir dermaga dan perairan sekitarnya",
          "ls",
          1,
          "J",
          undefined,
          12_500_000,
        ),
        item("Penyusunan gambar terpasang dan dokumen akhir", "ls", 1, "J", undefined, 15_800_000),
        item("Serah terima pekerjaan", "ls", 1, "J", undefined, 4_500_000),
      ],
    },
  ],
};

/** The OE of Pengadaan Perbaikan Dermaga dan Pengecatan. */
export const JETTY_OE_LINES: readonly WorkLine[] = oeLines(
  [preparation, structure, painting, finishing],
  "oe-dermaga",
);
