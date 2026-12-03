/**
 * The words of a Drive folder check that belong to no Pengadaan: the errors, the kinds of files and
 * why one cannot be taken. The PRISM backend reads Drive; the browser only knows these.
 */
/** Why a Drive folder could not be checked, as the PRISM backend reports it. */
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
  "NOT_READ",
] as const;
export type FolderFileProblem = (typeof FOLDER_FILE_PROBLEMS)[number];

/** A file in the main folder, as the check lists it. */
export interface DriveFile {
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
  /** What the file would add is already there (in the Pengadaan, or in Bank Data OE). */
  alreadyPresent: boolean;
  /** Only when checking since the last pengambilan. */
  change?: "NEW" | "CHANGED";
  /** PRISM address of the stored bytes; none when the file was not stored. */
  sourceUrl: string | null;
  /** Sheet names in workbook order, for XLSX and Google Sheets. */
  sheets?: string[];
  /** A workbook the server's reader failed on while checking; the review reads it on Coba lagi. */
  notRead?: true;
}

export interface DriveFolder {
  id: string;
  name: string;
  url: string;
}

export interface FolderCheckProgress {
  read: number;
  total: number;
}
