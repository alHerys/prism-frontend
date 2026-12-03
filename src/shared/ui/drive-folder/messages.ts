import type { DriveFile, FolderCheckError, FolderFileProblem } from "../../kernel/drive-folder";

/** Why a file is "Tidak dipakai" in the preview. */
export const unusedReasons: Record<FolderFileProblem, string> = {
  UNSUPPORTED_FORMAT: "Format tidak didukung",
  TOO_LARGE: "Lebih dari 10 MiB",
  UNREADABLE: "Berkas rusak atau terkunci",
  NOT_DOWNLOADABLE: "Tidak bisa diunduh dari Drive",
  BROKEN_SHORTCUT: "Shortcut rusak",
  SUBFOLDER: "Subfolder tidak dibaca",
  DUPLICATE: "Berkas kembar",
  NOT_INPUT: "Bukan OE, Form A5, atau Rincian Penawaran",
  CHANGED_WHILE_READING: "Berkas berubah saat diambil",
  NOT_READ: "Berkas belum bisa dibaca",
};

/** The reason a file is "Tidak dipakai": a workbook may be larger than a PDF. */
export function unusedReason(file: DriveFile, problem: FolderFileProblem) {
  return problem === "TOO_LARGE" && (file.format === "XLSX" || file.format === "GOOGLE_SHEET")
    ? "Lebih dari 50 MiB"
    : unusedReasons[problem];
}

export interface FolderCheckMessage {
  text: string;
  tone: "error" | "warning";
  /** Problems with the link show under the field; problems on Drive's side as a banner. */
  place: "field" | "banner";
  action?: "Coba lagi" | "Periksa lagi";
}

export const folderCheckMessages: Record<FolderCheckError, FolderCheckMessage> = {
  NOT_A_DRIVE_LINK: {
    text: "Tempel link folder dari Google Drive.",
    tone: "error",
    place: "field",
  },
  FILE_NOT_FOLDER: {
    text: "Link ini menuju satu berkas, bukan folder.",
    tone: "error",
    place: "field",
  },
  NO_FOLDER_IN_LINK: {
    text: "Link ini tidak menunjuk folder tertentu.",
    tone: "error",
    place: "field",
  },
  FOLDER_NOT_ACCESSIBLE: {
    text: "Folder tidak bisa dibuka. Pastikan akses folder “Siapa saja yang memiliki link”.",
    tone: "error",
    place: "field",
    action: "Coba lagi",
  },
  FOLDER_TRASHED: { text: "Folder ada di sampah Google Drive.", tone: "error", place: "field" },
  CONTENT_NOT_LISTABLE: {
    text: "Isi folder tidak bisa dibaca.",
    tone: "error",
    place: "field",
    action: "Coba lagi",
  },
  ADMIN_RESTRICTED: {
    text: "Akses dibatasi pengaturan Google Workspace organisasi.",
    tone: "error",
    place: "field",
  },
  FOLDER_EMPTY: { text: "Folder kosong.", tone: "warning", place: "field", action: "Periksa lagi" },
  DRIVE_BUSY: {
    text: "Google Drive sedang sibuk. Coba lagi beberapa menit lagi.",
    tone: "warning",
    place: "banner",
    action: "Coba lagi",
  },
  CHECK_INTERRUPTED: {
    text: "Pemeriksaan terhenti. Belum ada berkas yang diambil.",
    tone: "error",
    place: "banner",
    action: "Coba lagi",
  },
};
