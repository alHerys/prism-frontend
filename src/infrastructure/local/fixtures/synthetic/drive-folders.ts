/**
 * Demo Folder Pengadaan for the local Drive adapter, as the PRISM backend would answer them
 * (the PRISM folder check contract). Input files are the synthetic files in `public/files/`; the files that are
 * not input (photos, notes, a subfolder) are invented. Nothing comes from Pertamina files.
 */
import type { CostComponents, PrintedCostTotal } from "../../../../modules/documents/domain/models";
import { SYNTHETIC_PROCUREMENTS } from "./data";
import type { SyntheticVendor } from "./data";
import { formA5Values, formatAmount, formatTkdn } from "./form-a5";
import { SHEETS } from "./price-files";

/** A file as the backend lists it, in wire field names. */
export interface SampleFile {
  id: string;
  name: string;
  format: "PDF" | "XLSX" | "GOOGLE_SHEET" | "FOLDER" | "OTHER";
  byte_size: number | null;
  version: string;
  role: "OE" | "FORM_A5" | "VENDOR_BID" | "OTHER";
  vendor_name: string | null;
  problem: string | null;
  already_present: boolean;
  source_url: string | null;
  sheets?: string[];
  form_a5?: unknown;
  not_read?: true;
}
/** A folder the backend read. */
export interface SampleFolder {
  name: string;
  used_by?: { procurement_id: string; name: string }[];
  files: SampleFile[];
  /** The first pengambilan of each check keeps nothing, so "Coba lagi" can be tried. */
  take_fails_once?: boolean;
  /** The folder once its files were taken, as if someone added or changed files on Drive. */
  later?: SampleFile[];
}
/** A folder the backend could not read. */
export interface SampleFailure {
  error_code: string;
}

/** Byte sizes of the synthetic files in `public/files/`; a test keeps them in step. */
export const SYNTHETIC_FILE_SIZES: Record<string, number> = {
  "OE-Penggantian-Pipa-Penyalur.xlsx": 27080,
  "OE-Perbaikan-Dermaga.xlsx": 14182,
  "Form-A5-Tanjung-Arus-Pipindo.pdf": 8410,
  "Form-A5-Selat-Baruna-Konstruksi.pdf": 8490,
  "Form-A5-Lintang-Pesisir-Mekanikal.pdf": 8253,
  "Form-A5-Bumi-Kenanga-Rekayasa.pdf": 8444,
  "Form-A5-Karang-Bahari-Wiratama.pdf": 8403,
  "Form-A5-Lumut-Samudra-Catindo.pdf": 8454,
  "Form-A5-Sungai-Lebar-Rekatama.pdf": 8273,
  "Penawaran-Tanjung-Arus-Pipindo.xlsx": 26751,
  "Penawaran-Selat-Baruna-Konstruksi.xlsx": 26797,
  "Penawaran-Lintang-Pesisir-Mekanikal.xlsx": 26721,
  "Penawaran-Bumi-Kenanga-Rekayasa.xlsx": 26779,
  "Penawaran-Karang-Bahari-Wiratama.xlsx": 14156,
  "Penawaran-Lumut-Samudra-Catindo.xlsx": 14155,
};

const vendors = SYNTHETIC_PROCUREMENTS.flatMap((procurement) => procurement.vendors);
const vendorNamed = (name: string) => {
  const vendor = vendors.find((entry) => entry.name === name);
  if (!vendor) throw new Error(`Vendor sintetis tidak ada: ${name}`);
  return vendor;
};
const driveId = (name: string) =>
  `drv-${name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")}`;

/** A stored synthetic file, served from `public/files/`. */
function stored(
  fileName: string,
  file: Pick<SampleFile, "format" | "role" | "vendor_name"> & Partial<SampleFile>,
): SampleFile {
  const size = SYNTHETIC_FILE_SIZES[fileName];
  if (size === undefined) throw new Error(`Berkas sintetis tidak ada: ${fileName}`);
  return {
    id: driveId(file.name ?? fileName),
    name: fileName,
    byte_size: size,
    version: "1",
    problem: null,
    already_present: false,
    source_url: `/files/${fileName}`,
    ...file,
  };
}

/** The Form A5 as the backend reads it: printed figures in the Vendor's number format. */
function candidate(vendor: SyntheticVendor) {
  const form = vendor.formA5;
  const values = formA5Values(form);
  const money = (value: string) => ({ value, quote: formatAmount(form.style, value), page: 1 });
  const ratio = (value: string) => ({ value, quote: formatTkdn(form.style, value), page: 1 });
  const totals = (total: PrintedCostTotal) => ({
    domestic: money(total.domestic),
    foreign: money(total.foreign),
    total: money(total.total),
  });
  const table = (components: CostComponents) => ({
    goods: components.goods.map((line) => ({ name: line.name, ...totals(line) })),
    services: components.services.map((line) => ({ name: line.name, ...totals(line) })),
    printed: {
      goods: totals(components.printed.goods),
      services: totals(components.printed.services),
      combined: totals(components.printed.combined),
      offer_total: money(components.printed.offerTotal),
    },
  });
  return {
    vendor_name: vendor.name,
    vendor_quote: vendor.name,
    hpb: money(values.hpb),
    hpj: money(values.hpj),
    knb: money(values.knb),
    tkdn_barang: ratio(values.tkdn_barang),
    tkdn_jasa: ratio(values.tkdn_jasa),
    komponen_biaya: values.komponen_biaya ? table(values.komponen_biaya) : null,
  };
}

const oe = (fileName: string, file: Partial<SampleFile> = {}) =>
  stored(fileName, {
    format: "XLSX",
    role: "OE",
    vendor_name: null,
    sheets: [SHEETS.oe.summary, SHEETS.oe.detail],
    ...file,
  });
const formA5 = (vendorName: string, file: Partial<SampleFile> = {}) => {
  const vendor = vendorNamed(vendorName);
  return stored(vendor.formA5.fileName, {
    format: "PDF",
    role: "FORM_A5",
    vendor_name: vendor.name,
    form_a5: candidate(vendor),
    ...file,
  });
};
const offer = (vendorName: string, file: Partial<SampleFile> = {}) => {
  const vendor = vendorNamed(vendorName);
  return stored(vendor.offer!.fileName, {
    format: "XLSX",
    role: "VENDOR_BID",
    vendor_name: vendor.name,
    sheets: [SHEETS.offer.summary, SHEETS.offer.detail],
    ...file,
  });
};
/** An invented file that is not taken, so it has no stored bytes. */
const leftOut = (
  name: string,
  format: SampleFile["format"],
  problem: string,
  byteSize: number | null,
  file: Partial<SampleFile> = {},
): SampleFile => ({
  id: driveId(name),
  name,
  format,
  byte_size: byteSize,
  version: "1",
  role: "OTHER",
  vendor_name: null,
  problem,
  already_present: false,
  source_url: null,
  ...file,
});

const PIPELINE = "Penggantian Pipa Penyalur BBM Terminal";
const JETTY = "Perbaikan Dermaga dan Pengecatan";
const pipelineFiles = (): SampleFile[] => [
  oe("OE-Penggantian-Pipa-Penyalur.xlsx"),
  ...[
    "PT Tanjung Arus Pipindo",
    "PT Selat Baruna Konstruksi",
    "CV Lintang Pesisir Mekanikal",
    "PT Bumi Kenanga Rekayasa",
  ].flatMap((name) => [formA5(name), offer(name)]),
];
const jettyFiles = (): SampleFile[] => [
  oe("OE-Perbaikan-Dermaga.xlsx"),
  formA5("PT Karang Bahari Wiratama"),
  offer("PT Karang Bahari Wiratama"),
  formA5("CV Lumut Samudra Catindo"),
  offer("CV Lumut Samudra Catindo"),
];

const notInput = (name: string, byteSize: number) => leftOut(name, "XLSX", "NOT_INPUT", byteSize);
const subfolder = () => leftOut("Lampiran", "FOLDER", "SUBFOLDER", null);

/** Answers by Drive folder ID; any other folder is not accessible. */
export const DRIVE_SAMPLE_FOLDERS: Record<string, SampleFolder | SampleFailure> = {
  /** Usable files, a Google Sheet, an unknown Vendor, a failed reading, and files left out. */
  "contoh-campuran": {
    name: JETTY,
    files: [
      oe("OE-Perbaikan-Dermaga.xlsx"),
      formA5("PT Karang Bahari Wiratama"),
      offer("PT Karang Bahari Wiratama"),
      formA5("CV Lumut Samudra Catindo"),
      // Exported by the backend; the stored bytes are the synthetic XLSX.
      offer("CV Lumut Samudra Catindo", {
        id: driveId("Penawaran Lumut Samudra Catindo sheet"),
        name: "Penawaran Lumut Samudra Catindo",
        format: "GOOGLE_SHEET",
      }),
      formA5("PT Sungai Lebar Rekatama", { form_a5: null }),
      offer("PT Selat Baruna Konstruksi", { vendor_name: null }),
      leftOut("Penawaran-Karang-Bahari-Wiratama (1).xlsx", "XLSX", "DUPLICATE", 14133, {
        role: "VENDOR_BID",
        vendor_name: "PT Karang Bahari Wiratama",
      }),
      notInput("Perhitungan HEA.xlsx", 52_480),
      leftOut("Foto lokasi dermaga.jpg", "OTHER", "UNSUPPORTED_FORMAT", 3_145_728),
      leftOut("Gambar teknis dermaga.pdf", "PDF", "TOO_LARGE", 25_794_560),
      subfolder(),
    ],
  },
  "contoh-lengkap": { name: PIPELINE, files: pipelineFiles() },
  "contoh-dua-oe": {
    name: JETTY,
    files: [oe("OE-Penggantian-Pipa-Penyalur.xlsx"), ...jettyFiles()],
  },
  /** For the Pengadaan that already has these documents. */
  "contoh-sudah-ada": {
    name: JETTY,
    files: jettyFiles().map((file, index) =>
      index < 2 ? { ...file, already_present: true } : file,
    ),
  },
  "contoh-berkas-bermasalah": {
    name: JETTY,
    files: [
      oe("OE-Perbaikan-Dermaga.xlsx"),
      formA5("PT Karang Bahari Wiratama"),
      ...(
        [
          ["Penawaran-Karang-Bahari-Wiratama.xlsx", "XLSX", "UNREADABLE", "VENDOR_BID", 14133],
          ["Form-A5-Lumut-Samudra-Catindo.pdf", "PDF", "NOT_DOWNLOADABLE", "FORM_A5", 8454],
          [
            "Penawaran-Lumut-Samudra-Catindo.xlsx",
            "XLSX",
            "CHANGED_WHILE_READING",
            "VENDOR_BID",
            14133,
          ],
        ] as const
      ).map(([name, format, problem, role, size]) =>
        leftOut(name, format, problem, size, {
          role,
          vendor_name: name.includes("Karang")
            ? "PT Karang Bahari Wiratama"
            : "CV Lumut Samudra Catindo",
        }),
      ),
      // Drive lists a shortcut with its target's kind; that it is broken shows once it is read.
      leftOut("Pintasan Form A5 Sungai Lebar", "PDF", "BROKEN_SHORTCUT", null),
      leftOut("Lampiran-2.xlsx", "XLSX", "NOT_READ", 14133, { not_read: true }),
    ],
  },
  "contoh-tanpa-berkas": {
    name: "Arsip Pengadaan",
    files: [
      notInput("Perhitungan HEA.xlsx", 52_480),
      leftOut("Notulen rapat.docx", "OTHER", "UNSUPPORTED_FORMAT", 41_984),
      subfolder(),
    ],
  },
  "contoh-gagal-simpan": { name: PIPELINE, files: pipelineFiles(), take_fails_once: true },
  /** After the first pengambilan, a Vendor is added and a Rincian Penawaran changes. */
  "contoh-periksa-lagi": {
    name: JETTY,
    files: [
      oe("OE-Perbaikan-Dermaga.xlsx"),
      formA5("PT Karang Bahari Wiratama"),
      offer("PT Karang Bahari Wiratama"),
    ],
    later: [
      oe("OE-Perbaikan-Dermaga.xlsx", { already_present: true }),
      formA5("PT Karang Bahari Wiratama", { already_present: true }),
      offer("PT Karang Bahari Wiratama", { version: "2", already_present: true }),
      formA5("CV Lumut Samudra Catindo"),
      offer("CV Lumut Samudra Catindo"),
      leftOut("Notulen klarifikasi.docx", "OTHER", "UNSUPPORTED_FORMAT", 38_912),
    ],
  },
  "contoh-dipakai": {
    name: PIPELINE,
    used_by: [{ procurement_id: "proc-pipa-penyalur", name: PIPELINE }],
    files: pipelineFiles(),
  },
  "contoh-tidak-bisa-dibuka": { error_code: "FOLDER_NOT_ACCESSIBLE" },
  "contoh-sampah": { error_code: "FOLDER_TRASHED" },
  "contoh-isi-tak-terbaca": { error_code: "CONTENT_NOT_LISTABLE" },
  "contoh-dibatasi-admin": { error_code: "ADMIN_RESTRICTED" },
  "contoh-kosong": { error_code: "FOLDER_EMPTY" },
  "contoh-sibuk": { error_code: "DRIVE_BUSY" },
  "contoh-terhenti": { error_code: "CHECK_INTERRUPTED" },
};
