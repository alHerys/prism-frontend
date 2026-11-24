import type { A5Candidate } from "./intake";
import type {
  DriveFile,
  DriveFolder,
  FolderCheckError,
  FolderCheckProgress,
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

/**
 * The link card of one Pengadaan. The link stays in every phase, so the Evaluator can correct it.
 * "in-use" waits for "Tetap pakai"; "ready" is the open preview. `sinceTakeId` marks "Periksa
 * lagi": a check of the linked folder for the files new or changed since that pengambilan.
 */
export type FolderCheckState = { procurementId: string; link: string; sinceTakeId?: string } & (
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
