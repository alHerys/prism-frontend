import type { BinarySource } from "../../../shared/kernel/binary-source";
import type { ReadStore } from "../../../shared/kernel/read-store";
import type { DriveBatchData } from "../domain/drive-batch";
import type {
  FolderCheck,
  FolderCheckData,
  FolderReadProgress,
  FolderFile,
  FolderListAnswer,
} from "../domain/folder";

export interface FolderCheckRequest {
  procurementId: string;
  link: string;
  /** Check only files new or changed since this pengambilan. */
  sinceTakeId: string | null;
}

export interface FolderReadRequest {
  procurementId: string;
  checkId: string;
  /** The chosen files; on a finished check, the files read again (Coba lagi). */
  fileIds: string[];
}

export interface FolderTakeRequest {
  checkId: string;
  /** The OE chosen when the folder holds more than one. */
  oeFileId: string | null;
}

/**
 * Reads a Folder Pengadaan through the PRISM backend, never Drive itself. A check first lists the
 * folder (LISTED or FAILED), with no file read; then only the chosen files are read (READY or
 * FAILED). Both reject only when cancelled or when the answer cannot be read.
 */
export interface DriveFolderPort {
  list(request: FolderCheckRequest, requestId: string): Promise<FolderListAnswer>;
  read(
    request: FolderReadRequest,
    requestId: string,
    onProgress?: (progress: FolderReadProgress) => void,
  ): Promise<FolderCheck>;
  /** Stops a running list or read. */
  cancel(requestId: string): void;
  /** Batal on the choice: the listed check is dropped. */
  drop(procurementId: string, checkId: string): void;
  /**
   * Keeps the files the preview takes and opens one review batch. All or nothing: it rejects when
   * nothing was kept.
   */
  take(request: FolderTakeRequest): Promise<{ batchId: string }>;
  /** Reads the bytes PRISM stored for a checked file. */
  source(file: FolderFile): Promise<BinarySource>;
  /** Keeps "Lewati dokumen" of a batch file where the batch is kept, if anywhere. */
  skip?(batchId: string, fileId: string): Promise<void>;
  /** Keeps "Ganti link": the Pengadaan forgets its folder where links are kept, if anywhere. */
  forget?(procurementId: string): Promise<void>;
}

export interface FolderCheckStore extends ReadStore<FolderCheckData> {
  replace(data: FolderCheckData): void;
}

export interface DriveBatchStore extends ReadStore<DriveBatchData> {
  replace(data: DriveBatchData): void;
}
