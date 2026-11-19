import type { FolderCheckStore } from "../../../modules/documents/application/folder-ports";
import type { FolderCheckData } from "../../../modules/documents/domain/folder";
import { createSessionStore } from "../state/session-store";

/** Link card state and linked folder per Pengadaan, for this session only. */
export const createFolderCheckStore = (): FolderCheckStore =>
  createSessionStore<FolderCheckData>({ checks: [], links: [] });
