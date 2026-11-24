import type {
  DriveFile,
  DriveFolder,
  FolderCheckError,
  FolderCheckProgress,
  FolderFileProblem,
} from "../../../shared/kernel/drive-folder";

/** A Drive folder of OE Historis, read without a Pengadaan. `alreadyPresent`: in Bank Data OE. */
export interface ReadyHistoricalFolderCheck {
  status: "READY";
  checkId: string;
  folder: DriveFolder;
  files: DriveFile[];
}
export type HistoricalFolderCheck =
  ReadyHistoricalFolderCheck | { status: "FAILED"; errorCode: FolderCheckError };

/** The link in "Tambah OE Historis"; it is never kept after the dialog closes. */
export type HistoricalFolderState = { link: string } & (
  | { phase: "idle" }
  | { phase: "checking"; progress?: FolderCheckProgress }
  | { phase: "failed"; error: FolderCheckError }
  | {
      phase: "ready";
      check: ReadyHistoricalFolderCheck;
      /** "Ambil N berkas" is running. */
      taking?: boolean;
      /** The last pengambilan kept nothing; the text says why. */
      takeFailed?: string;
    }
);

export interface HistoricalFolderPreview {
  /** Every OE found, those already in Bank Data OE included. */
  oes: DriveFile[];
  unused: { file: DriveFile; reason: FolderFileProblem }[];
  /** What "Ambil N berkas" takes: each becomes one Draft OE Historis. */
  taken: DriveFile[];
}

const SPREADSHEET: ReadonlySet<DriveFile["format"]> = new Set(["XLSX", "GOOGLE_SHEET"]);

/**
 * Arranges a checked folder for "Tambah OE Historis": every XLSX or Google Sheet taken to be an OE
 * is listed, the rest is "Tidak dipakai". An OE already in Bank Data OE is shown and not taken.
 */
export function historicalFolderPreview(files: readonly DriveFile[]): HistoricalFolderPreview {
  const oes: DriveFile[] = [];
  const unused: HistoricalFolderPreview["unused"] = [];
  for (const file of files) {
    if (file.problem) unused.push({ file, reason: file.problem });
    else if (file.role !== "OE") unused.push({ file, reason: "NOT_INPUT" });
    else if (!SPREADSHEET.has(file.format)) unused.push({ file, reason: "UNSUPPORTED_FORMAT" });
    else oes.push(file);
  }
  return { oes, unused, taken: oes.filter((file) => !file.alreadyPresent) };
}
