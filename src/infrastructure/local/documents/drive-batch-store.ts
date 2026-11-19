import type { DriveBatchStore } from "../../../modules/documents/application/folder-ports";
import type { DriveBatchData } from "../../../modules/documents/domain/drive-batch";
import { createSessionStore } from "../state/session-store";

/** Review batches of Folder Pengadaan files, for this session only. */
export const createDriveBatchStore = (): DriveBatchStore =>
  createSessionStore<DriveBatchData>({ batches: [] });
