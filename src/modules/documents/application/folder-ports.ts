import type { ReadStore } from "../../../shared/kernel/read-store";
import type { FolderCheck, FolderCheckData, FolderCheckProgress } from "../domain/folder";

export interface FolderCheckRequest {
  procurementId: string;
  link: string;
  /** Check only files new or changed since this pengambilan. */
  sinceTakeId: string | null;
}

/**
 * Reads a Folder Pengadaan through the PRISM backend, never Drive itself. A check answers READY or
 * FAILED; it rejects only when cancelled or when the answer cannot be read.
 */
export interface DriveFolderPort {
  check(
    request: FolderCheckRequest,
    requestId: string,
    onProgress?: (progress: FolderCheckProgress) => void,
  ): Promise<FolderCheck>;
  cancel(requestId: string): void;
}

export interface FolderCheckStore extends ReadStore<FolderCheckData> {
  replace(data: FolderCheckData): void;
}
