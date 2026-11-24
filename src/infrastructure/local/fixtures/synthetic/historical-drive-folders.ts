/**
 * Demo Drive folders of OE Historis for the local adapter, in wire field names. The OE are the
 * synthetic files in `public/files/`; the files that are not used are invented. Whether an OE is
 * already in Bank Data OE is not written here: the adapter reads the bytes and asks the bank.
 */
import { DRIVE_SAMPLE_FOLDERS } from "./drive-folders";
import type { SampleFailure, SampleFile } from "./drive-folders";

/** Byte sizes of the synthetic OE Historis in `public/files/`; a test keeps them in step. */
export const HISTORICAL_FILE_SIZES: Record<string, number> = {
  "OE-Historis-2023.xlsx": 9535,
  "OE-Historis-2024.xlsx": 9892,
  "OE-Historis-2025.xlsx": 9861,
  "OE-Historis-2026.xlsx": 9709,
};

export interface HistoricalSampleFolder {
  name: string;
  files: SampleFile[];
}

const driveId = (name: string) =>
  `drv-oe-${name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")}`;

/** A stored OE served from `public/files/`; `as` names a Google Sheet exported to these bytes. */
function oe(fileName: string, as?: string): SampleFile {
  const size = HISTORICAL_FILE_SIZES[fileName];
  if (size === undefined) throw new Error(`Berkas sintetis tidak ada: ${fileName}`);
  return {
    id: driveId(as ?? fileName),
    name: as ?? fileName,
    format: as ? "GOOGLE_SHEET" : "XLSX",
    byte_size: size,
    version: "1",
    role: "OE",
    vendor_name: null,
    problem: null,
    already_present: false,
    source_url: `/files/${fileName}`,
  };
}

/** An invented file that is not taken, so it has no stored bytes. */
const leftOut = (
  name: string,
  format: SampleFile["format"],
  role: SampleFile["role"],
  problem: string | null,
  byteSize: number | null,
): SampleFile => ({
  id: driveId(name),
  name,
  format,
  byte_size: byteSize,
  version: "1",
  role,
  vendor_name: null,
  problem,
  already_present: false,
  source_url: null,
});

/** The failures the Folder Pengadaan demo links already show, under the same folder IDs. */
const failures = Object.fromEntries(
  Object.entries(DRIVE_SAMPLE_FOLDERS).filter(([, folder]) => "error_code" in folder),
) as Record<string, SampleFailure>;

/** Answers by Drive folder ID; any other folder is not accessible. */
export const HISTORICAL_DRIVE_FOLDERS: Record<string, HistoricalSampleFolder | SampleFailure> = {
  /**
   * OE Historis 2023 as a Google Sheet, which only this folder holds, 2024–2026, which the mock
   * runtime already published, and a file that is not used.
   */
  "contoh-oe-historis": {
    name: "Arsip OE Historis",
    files: [
      oe("OE-Historis-2023.xlsx", "OE Historis 2023"),
      oe("OE-Historis-2024.xlsx"),
      oe("OE-Historis-2025.xlsx"),
      oe("OE-Historis-2026.xlsx"),
      leftOut("Notulen rapat.docx", "OTHER", "OTHER", "UNSUPPORTED_FORMAT", 41_984),
    ],
  },
  "contoh-oe-tanpa-oe": {
    name: "Arsip Pengadaan",
    files: [
      leftOut("Perhitungan HEA.xlsx", "XLSX", "OTHER", null, 52_480),
      leftOut("Notulen rapat.docx", "OTHER", "OTHER", "UNSUPPORTED_FORMAT", 41_984),
    ],
  },
  ...failures,
};
