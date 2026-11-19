import type { A5Candidate } from "./intake";

/** Why a Folder Pengadaan could not be checked, as the PRISM backend reports it. */
export const FOLDER_CHECK_ERRORS = [
  "NOT_A_DRIVE_LINK",
  "FILE_NOT_FOLDER",
  "NO_FOLDER_IN_LINK",
  "FOLDER_NOT_ACCESSIBLE",
  "FOLDER_TRASHED",
  "CONTENT_NOT_LISTABLE",
  "ADMIN_RESTRICTED",
  "FOLDER_EMPTY",
  "DRIVE_BUSY",
  "CHECK_INTERRUPTED",
] as const;
export type FolderCheckError = (typeof FOLDER_CHECK_ERRORS)[number];

export const FOLDER_FILE_FORMATS = ["PDF", "XLSX", "GOOGLE_SHEET", "FOLDER", "OTHER"] as const;
export type FolderFileFormat = (typeof FOLDER_FILE_FORMATS)[number];

/** What the backend takes a file to be; a candidate like every extracted value. */
export const FOLDER_FILE_ROLES = ["OE", "FORM_A5", "VENDOR_BID", "OTHER"] as const;
export type FolderFileRole = (typeof FOLDER_FILE_ROLES)[number];

/** Why a file cannot be taken. */
export const FOLDER_FILE_PROBLEMS = [
  "UNSUPPORTED_FORMAT",
  "TOO_LARGE",
  "UNREADABLE",
  "NOT_DOWNLOADABLE",
  "BROKEN_SHORTCUT",
  "SUBFOLDER",
  "DUPLICATE",
  "NOT_INPUT",
  "CHANGED_WHILE_READING",
] as const;
export type FolderFileProblem = (typeof FOLDER_FILE_PROBLEMS)[number];

/** A Form A5 candidate read by the backend; the folder answer carries no SHA-256. */
export type FolderA5Candidate = Omit<A5Candidate, "sha256">;

export interface FolderFile {
  /** Drive file ID. */
  id: string;
  name: string;
  format: FolderFileFormat;
  /** Unknown for a subfolder or a broken shortcut. */
  byteSize: number | null;
  version: string;
  role: FolderFileRole;
  vendorName: string | null;
  problem: FolderFileProblem | null;
  /** The Pengadaan already has this document. */
  alreadyPresent: boolean;
  /** Only when checking since the last pengambilan. */
  change?: "NEW" | "CHANGED";
  /** PRISM address of the stored bytes; none when the file was not stored. */
  sourceUrl: string | null;
  /** Sheet names in workbook order, for XLSX and Google Sheets. */
  sheets?: string[];
  /** Only for FORM_A5: the candidate, or null when extraction failed. */
  formA5?: FolderA5Candidate | null;
}

export interface DriveFolder {
  id: string;
  name: string;
  url: string;
}

/** Another Pengadaan already linked to the same folder. */
export interface FolderUser {
  procurementId: string;
  name: string;
}

export interface ReadyFolderCheck {
  status: "READY";
  checkId: string;
  folder: DriveFolder;
  usedBy: FolderUser[];
  files: FolderFile[];
}
export type FolderCheck = ReadyFolderCheck | { status: "FAILED"; errorCode: FolderCheckError };

export interface FolderCheckProgress {
  read: number;
  total: number;
}

/**
 * The link card of one Pengadaan. The link stays in every phase, so the Evaluator can correct it.
 * "in-use" waits for "Tetap pakai"; "ready" is the open preview.
 */
export type FolderCheckState = { procurementId: string; link: string } & (
  | { phase: "idle" }
  | { phase: "checking"; progress?: FolderCheckProgress }
  | { phase: "failed"; error: FolderCheckError }
  | { phase: "in-use"; check: ReadyFolderCheck }
  | {
      phase: "ready";
      check: ReadyFolderCheck;
      /** "Ambil N berkas" is running. */
      taking?: boolean;
      /** The last pengambilan kept nothing. */
      takeFailed?: boolean;
    }
);

export interface FolderCheckData {
  checks: FolderCheckState[];
}
