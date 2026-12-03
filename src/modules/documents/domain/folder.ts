import type { A5Candidate } from "./intake";
import type {
  DriveFile,
  DriveFolder,
  FolderCheckError,
  FolderCheckProgress,
  FolderFileFormat,
  FolderFileProblem,
  FolderFileRole,
} from "../../../shared/kernel/drive-folder";

export {
  FOLDER_CHECK_ERRORS,
  FOLDER_FILE_FORMATS,
  FOLDER_FILE_PROBLEMS,
  FOLDER_FILE_ROLES,
} from "../../../shared/kernel/drive-folder";
export type {
  DriveFile,
  DriveFolder,
  FolderCheckError,
  FolderCheckProgress,
  FolderFileFormat,
  FolderFileProblem,
  FolderFileRole,
} from "../../../shared/kernel/drive-folder";

/** A Form A5 candidate read by the backend; the folder answer carries no SHA-256. */
export type FolderA5Candidate = Omit<A5Candidate, "sha256">;

export interface FolderFile extends DriveFile {
  /** Only for FORM_A5: the candidate, or null when extraction failed. */
  formA5?: FolderA5Candidate | null;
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

/** A Folder Pengadaan listed before any file is read: the Evaluator chooses what is read. */
export interface FolderListing {
  status: "LISTED";
  checkId: string;
  folder: DriveFolder;
  usedBy: FolderUser[];
  items: FolderItem[];
}
export type FolderListAnswer = FolderListing | { status: "FAILED"; errorCode: FolderCheckError };

/**
 * The link card of one Pengadaan. The link stays in every phase, so the Evaluator can correct it.
 * "checking" lists the folder; "in-use" waits for "Tetap pakai"; "choosing" waits for the files to
 * read; "reading" reads them; "ready" is the open preview, behind the end summary while `summary`
 * is set. `sinceTakeId` marks "Periksa lagi": a check of the linked folder since that pengambilan.
 */
export type FolderCheckState = { procurementId: string; link: string; sinceTakeId?: string } & (
  | { phase: "idle" }
  | { phase: "checking" }
  | { phase: "failed"; error: FolderCheckError }
  | { phase: "in-use"; listing: FolderListing }
  | { phase: "choosing"; listing: FolderListing }
  | {
      phase: "reading";
      listing: FolderListing;
      /** The files being read, in folder order. */
      fileIds: string[];
      progress?: FolderReadProgress;
      /** When the reading started, in milliseconds. */
      startedAt: number;
      /** Coba lagi: the answer it started from, kept when it fails or is cancelled. */
      retrying?: ReadyFolderCheck;
    }
  | {
      phase: "ready";
      check: ReadyFolderCheck;
      listing?: FolderListing;
      /** The end summary shows until "Lihat hasil". */
      summary?: boolean;
      /** "Ambil N berkas" is running. */
      taking?: boolean;
      /** The last pengambilan kept nothing. */
      takeFailed?: boolean;
    }
);

/** The Folder Pengadaan a Pengadaan took files from. Taking from another folder replaces it. */
export interface FolderLink {
  procurementId: string;
  /** The link the Evaluator pasted; "Periksa lagi" checks it again. */
  link: string;
  folder: DriveFolder;
  /** "Periksa lagi" shows only the files new or changed since this pengambilan. */
  lastTake: { id: string; at: string };
  /** Drive file IDs taken from this folder so far. */
  taken: string[];
}

export interface FolderCheckData {
  checks: FolderCheckState[];
  links: FolderLink[];
}

/**
 * Where a file of a Folder Pengadaan stood the last time it was checked ("Periksa lagi"): new,
 * changed, chosen and not read, not chosen, or read and unchanged.
 */
export const FOLDER_ITEM_BEFORE = ["NEW", "CHANGED", "NOT_READ", "NOT_CHOSEN", "READ"] as const;
export type FolderItemBefore = (typeof FOLDER_ITEM_BEFORE)[number];

/** An item of a listed folder, before any file is read. */
export interface FolderItem {
  /** Drive file ID. */
  id: string;
  name: string;
  format: FolderFileFormat;
  /** A subfolder or another kind of file is shown but never read. */
  readable: boolean;
  /** Whether the choice starts with it. */
  chosen: boolean;
  /** Only when checking since the last pengambilan, on a file that can be read. */
  before?: FolderItemBefore;
}

/** The step of the reader under way (data-contracts §22.9); none while the file is fetched. */
export const FOLDER_READ_STEPS = ["OPEN", "STORED", "READ", "CHECK"] as const;
export type FolderReadStep = (typeof FOLDER_READ_STEPS)[number];

/** One chosen file while the chosen files are read. */
export type FolderFileProgress = { id: string; name: string } & (
  | { state: "WAITING" }
  | {
      state: "READING";
      step: FolderReadStep | null;
      /** The parts of a workbook read so far, of `parts`. */
      done?: number;
      parts?: number;
      /** The reader's rough estimate of the whole reading of this file. */
      seconds?: number;
    }
  | {
      state: "DONE";
      role: FolderFileRole;
      problem: FolderFileProblem | null;
      notRead?: true;
    }
);

/** The progress of the chosen files of a Folder Pengadaan while they are read. */
export interface FolderReadProgress extends FolderCheckProgress {
  /** Each chosen file, in folder order. */
  files?: FolderFileProgress[];
}

/** Problems trying again may mend: the file shows "Berkas belum bisa dibaca." with Coba lagi. */
const NOT_READ_PROBLEMS: readonly FolderFileProblem[] = [
  "NOT_READ",
  "NOT_DOWNLOADABLE",
  "CHANGED_WHILE_READING",
];

/** A chosen file that could not be read. */
export function folderFileFailed(file: { problem: FolderFileProblem | null; notRead?: true }) {
  return (
    Boolean(file.notRead) || (file.problem !== null && NOT_READ_PROBLEMS.includes(file.problem))
  );
}
