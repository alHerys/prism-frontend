import type { HistoricalDrivePort } from "../../../modules/historical-prices/application/ports";
import type { DocumentRecord } from "../../../modules/documents/domain/models";
import { historicalFolderPreview } from "../../../modules/historical-prices/domain/historical-folder";
import type { ReadyHistoricalFolderCheck } from "../../../modules/historical-prices/domain/historical-folder";
import type { BinarySource } from "../../../shared/kernel/binary-source";
import type { DriveFile } from "../../../shared/kernel/drive-folder";
import { readHistoricalFolderCheck } from "../../http/folder-check";
import { folderOf, pause } from "../documents/drive-folders";
import { HISTORICAL_DRIVE_FOLDERS } from "../fixtures/synthetic/historical-drive-folders";
import type { HistoricalSampleFolder } from "../fixtures/synthetic/historical-drive-folders";
import type { SampleFailure, SampleFile } from "../fixtures/synthetic/drive-folders";

async function sha256(bytes: ArrayBuffer) {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function fetchBytes(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("Berkas tidak dapat dibuka.");
  return response.arrayBuffer();
}

/** Drive names need no extension; the stored bytes of an OE are an XLSX. */
const storedName = (file: DriveFile) =>
  file.name.toLowerCase().endsWith(".xlsx") ? file.name : `${file.name}.xlsx`;

/**
 * Answers demo links of OE Historis folders the way PRISM would, without a Pengadaan: it lists the
 * main folder, then reads each OE, so the progress and Batal can be tried. An OE whose contents
 * are already in Bank Data OE (`inBank`), or that repeats another OE of the folder, is marked.
 */
export function createLocalHistoricalDrive({
  inBank,
  keep,
  read = fetchBytes,
  takeDelay = 600,
  listingDelay = 700,
  fileDelay = 150,
  folders = HISTORICAL_DRIVE_FOLDERS,
}: {
  inBank: (sha256: string) => boolean;
  /** Reads the files into Drafts OE Historis, all or nothing, as an upload of several would. */
  keep: (files: BinarySource[]) => Promise<DocumentRecord[]>;
  /** The bytes PRISM keeps at a `source_url`. */
  read?: (url: string) => Promise<ArrayBuffer>;
  listingDelay?: number;
  fileDelay?: number;
  takeDelay?: number;
  folders?: Record<string, HistoricalSampleFolder | SampleFailure>;
}): HistoricalDrivePort {
  let checks = 0;
  const running = new Map<string, AbortController>();
  /** What each check answered; the link itself is not kept. */
  const answered = new Map<string, ReadyHistoricalFolderCheck>();
  const source = async (file: DriveFile): Promise<BinarySource> => {
    if (!file.sourceUrl) throw new Error("Berkas tidak tersimpan.");
    const bytes = await read(file.sourceUrl);
    return { name: storedName(file), size: bytes.byteLength, arrayBuffer: async () => bytes };
  };
  async function answer(
    link: string,
    signal: AbortSignal,
    onProgress?: (progress: { read: number; total: number }) => void,
  ) {
    await pause(listingDelay, signal);
    const target = folderOf(link);
    if ("error" in target) return { status: "FAILED", error_code: target.error };
    const sample = folders[target.folderId] ?? { error_code: "FOLDER_NOT_ACCESSIBLE" };
    if ("error_code" in sample) return { status: "FAILED", error_code: sample.error_code };
    const seen = new Set<string>();
    const files: SampleFile[] = [];
    for (const [index, file] of sample.files.entries()) {
      await pause(fileDelay, signal);
      if (file.role === "OE" && !file.problem && file.source_url) {
        const hash = await sha256(await read(file.source_url));
        const twin = seen.has(hash);
        seen.add(hash);
        files.push(
          twin ? { ...file, problem: "DUPLICATE" } : { ...file, already_present: inBank(hash) },
        );
      } else files.push(file);
      onProgress?.({ read: index + 1, total: sample.files.length });
    }
    return {
      status: "READY",
      check_id: `historical-check-${++checks}`,
      folder: {
        id: target.folderId,
        name: sample.name,
        url: `https://drive.google.com/drive/folders/${target.folderId}`,
      },
      files,
    };
  }
  return {
    check: async (link, requestId, onProgress) => {
      const controller = new AbortController();
      running.set(requestId, controller);
      try {
        const check = readHistoricalFolderCheck(await answer(link, controller.signal, onProgress));
        if (check.status === "READY") answered.set(check.checkId, check);
        return check;
      } finally {
        if (running.get(requestId) === controller) running.delete(requestId);
      }
    },
    cancel: (requestId) => running.get(requestId)?.abort(),
    take: async (checkId) => {
      await pause(takeDelay, new AbortController().signal);
      const check = answered.get(checkId);
      if (!check) throw new Error("Pemeriksaan tidak ditemukan.");
      const { taken } = historicalFolderPreview(check.files);
      return keep(await Promise.all(taken.map(source)));
    },
  };
}
