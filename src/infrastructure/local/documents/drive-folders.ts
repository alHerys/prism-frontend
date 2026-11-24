import type {
  DriveFolderPort,
  FolderCheckRequest,
} from "../../../modules/documents/application/folder-ports";
import type { FolderCheckError, FolderFile } from "../../../modules/documents/domain/folder";
import type { BinarySource } from "../../../shared/kernel/binary-source";
import { readFolderCheck, readFolderTake } from "../../http/folder-check";
import { DRIVE_SAMPLE_FOLDERS } from "../fixtures/synthetic/drive-folders";
import type { SampleFailure, SampleFile, SampleFolder } from "../fixtures/synthetic/drive-folders";

/** The folder a link points to, or why the backend would refuse the link. */
export function folderOf(link: string): { folderId: string } | { error: FolderCheckError } {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return { error: "NOT_A_DRIVE_LINK" };
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return { error: "NOT_A_DRIVE_LINK" };
  // Docs, Sheets and Slides links always point to one file.
  if (url.hostname === "docs.google.com") return { error: "FILE_NOT_FOLDER" };
  // Short links are not followed; the Evaluator pastes the link itself.
  if (url.hostname !== "drive.google.com") return { error: "NOT_A_DRIVE_LINK" };
  if (url.pathname.startsWith("/file/d/") || url.pathname === "/uc")
    return { error: "FILE_NOT_FOLDER" };
  const folderId =
    /^\/drive\/(?:u\/\d+\/)?folders\/([^/]+)\/?$/.exec(url.pathname)?.[1] ??
    (url.pathname === "/open" ? url.searchParams.get("id") : null);
  // My Drive, Terbaru and other personal views name no folder.
  return folderId ? { folderId } : { error: "NO_FOLDER_IN_LINK" };
}

/** Drive names need no extension; the stored bytes are named for their format. */
export function storedName(file: FolderFile) {
  const extension = file.format === "PDF" ? ".pdf" : ".xlsx";
  return file.name.toLowerCase().endsWith(extension) ? file.name : `${file.name}${extension}`;
}

/** Waits, unless the check is cancelled first. */
export function pause(milliseconds: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(new Error("Pemeriksaan dibatalkan."));
    const stop = () => {
      clearTimeout(timer);
      reject(new Error("Pemeriksaan dibatalkan."));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", stop);
      resolve();
    }, milliseconds);
    signal.addEventListener("abort", stop, { once: true });
  });
}

/**
 * Answers demo links the way the PRISM backend would: it lists the folder, then reads the files one
 * by one, so the progress and Batal can be tried. Taken files are the synthetic files it serves.
 */
export function createLocalDriveFolders({
  listingDelay = 700,
  fileDelay = 150,
  takeDelay = 600,
  folders = DRIVE_SAMPLE_FOLDERS,
}: {
  listingDelay?: number;
  fileDelay?: number;
  takeDelay?: number;
  folders?: Record<string, SampleFolder | SampleFailure>;
} = {}): DriveFolderPort {
  let checks = 0;
  let takes = 0;
  const running = new Map<string, AbortController>();
  /** What each check answered: its sample folder, the whole folder then, and a failed take. */
  const answered = new Map<
    string,
    {
      sample: SampleFolder;
      procurementId: string;
      folderId: string;
      content: SampleFile[];
      failed: boolean;
    }
  >();
  /** The whole folder as each pengambilan saw it, so "Periksa lagi" can tell what changed. */
  const taken = new Map<string, { folderId: string; content: SampleFile[] }>();
  /**
   * Folders each Pengadaan took files from; they answer their later content from then on. Kept per
   * Pengadaan because the later content marks the taken documents as already present.
   */
  const touched = new Set<string>();
  const touchKey = (procurementId: string, folderId: string) => `${procurementId}\n${folderId}`;
  async function answer(
    { procurementId, link, sinceTakeId }: FolderCheckRequest,
    signal: AbortSignal,
    onProgress?: (progress: { read: number; total: number }) => void,
  ) {
    await pause(listingDelay, signal);
    const target = folderOf(link);
    if ("error" in target) return { status: "FAILED", error_code: target.error };
    const sample = folders[target.folderId] ?? {
      error_code: "FOLDER_NOT_ACCESSIBLE",
    };
    if ("error_code" in sample) return { status: "FAILED", error_code: sample.error_code };
    const later = touched.has(touchKey(procurementId, target.folderId)) && sample.later;
    const content = later || sample.files;
    let files = content;
    if (sinceTakeId !== null) {
      const take = taken.get(sinceTakeId);
      if (!take) throw new Error("Pengambilan tidak ditemukan.");
      const before = new Map(take.content.map((file) => [file.id, file.version]));
      // Only what is new or changed since that pengambilan is read again.
      files = content.flatMap((file) => {
        const version = before.get(file.id);
        if (version === file.version) return [];
        return [{ ...file, change: version === undefined ? "NEW" : "CHANGED" }];
      });
    }
    for (let read = 1; read <= files.length; read++) {
      await pause(fileDelay, signal);
      onProgress?.({ read, total: files.length });
    }
    const checkId = `drive-check-${++checks}`;
    answered.set(checkId, {
      sample,
      procurementId,
      folderId: target.folderId,
      content,
      failed: false,
    });
    return {
      status: "READY",
      check_id: checkId,
      folder: {
        id: target.folderId,
        name: sample.name,
        url: `https://drive.google.com/drive/folders/${target.folderId}`,
      },
      used_by: sample.used_by ?? [],
      files,
    };
  }
  return {
    check: async (request, requestId, onProgress) => {
      const controller = new AbortController();
      running.set(requestId, controller);
      try {
        return readFolderCheck(await answer(request, controller.signal, onProgress));
      } finally {
        if (running.get(requestId) === controller) running.delete(requestId);
      }
    },
    cancel: (requestId) => running.get(requestId)?.abort(),
    take: async (request) => {
      await pause(takeDelay, new AbortController().signal);
      const known = answered.get(request.checkId);
      if (!known) throw new Error("Pemeriksaan tidak ditemukan.");
      if (known.sample.take_fails_once && !known.failed) {
        known.failed = true;
        throw new Error("Berkas belum tersimpan.");
      }
      const batchId = `drive-batch-${++takes}`;
      taken.set(batchId, { folderId: known.folderId, content: known.content });
      touched.add(touchKey(known.procurementId, known.folderId));
      return readFolderTake({ batch_id: batchId });
    },
    source: async (file): Promise<BinarySource> => {
      if (!file.sourceUrl) throw new Error("Berkas tidak tersimpan.");
      const response = await fetch(file.sourceUrl);
      if (!response.ok) throw new Error("Berkas tidak dapat dibuka.");
      // Drive's size of an exported Google Sheet is not the size of the stored bytes.
      const bytes = await response.arrayBuffer();
      return { name: storedName(file), size: bytes.byteLength, arrayBuffer: async () => bytes };
    },
  };
}
