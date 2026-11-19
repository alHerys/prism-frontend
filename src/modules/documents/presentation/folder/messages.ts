import type { FolderCheckError } from "../../domain/folder";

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
