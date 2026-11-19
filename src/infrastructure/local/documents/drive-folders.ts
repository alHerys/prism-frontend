import type { DriveFolderPort } from "../../../modules/documents/application/folder-ports";
import type { FolderCheckError } from "../../../modules/documents/domain/folder";
import { readFolderCheck } from "../../http/folder-check";
import { DRIVE_SAMPLE_FOLDERS } from "../fixtures/synthetic/drive-folders";
import type { SampleFailure, SampleFolder } from "../fixtures/synthetic/drive-folders";

/** The folder a link points to, or why the backend would refuse the link. */
function folderOf(link: string): { folderId: string } | { error: FolderCheckError } {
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

/** Waits, unless the check is cancelled first. */
function pause(milliseconds: number, signal: AbortSignal) {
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
 * by one, so the progress and Batal can be tried.
 */
export function createLocalDriveFolders({
  listingDelay = 700,
  fileDelay = 150,
  folders = DRIVE_SAMPLE_FOLDERS,
}: {
  listingDelay?: number;
  fileDelay?: number;
  folders?: Record<string, SampleFolder | SampleFailure>;
} = {}): DriveFolderPort {
  let checks = 0;
  const running = new Map<string, AbortController>();
  async function answer(
    link: string,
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
    for (let read = 1; read <= sample.files.length; read++) {
      await pause(fileDelay, signal);
      onProgress?.({ read, total: sample.files.length });
    }
    return {
      status: "READY",
      check_id: `drive-check-${++checks}`,
      folder: {
        id: target.folderId,
        name: sample.name,
        url: `https://drive.google.com/drive/folders/${target.folderId}`,
      },
      used_by: sample.used_by ?? [],
      files: sample.files,
    };
  }
  return {
    check: async (request, requestId, onProgress) => {
      const controller = new AbortController();
      running.set(requestId, controller);
      try {
        return readFolderCheck(await answer(request.link, controller.signal, onProgress));
      } finally {
        if (running.get(requestId) === controller) running.delete(requestId);
      }
    },
    cancel: (requestId) => running.get(requestId)?.abort(),
  };
}
