import type {
  DriveFolderPort,
  FolderCheckRequest,
  FolderReadRequest,
} from "../../../modules/documents/application/folder-ports";
import { folderFileFailed } from "../../../modules/documents/domain/folder";
import type {
  FolderCheckError,
  FolderReadProgress,
  FolderFile,
  FolderFileProblem,
  FolderFileProgress,
} from "../../../modules/documents/domain/folder";
import { WORKBOOK_EXTENSIONS } from "../../../shared/kernel/binary-source";
import type { BinarySource } from "../../../shared/kernel/binary-source";
import { readFolderCheck, readFolderListing, readFolderTake } from "../../http/folder-check";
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
  const kept = file.format === "PDF" ? [".pdf"] : WORKBOOK_EXTENSIONS;
  const name = file.name.toLowerCase();
  return kept.some((extension) => name.endsWith(extension)) ? file.name : `${file.name}${kept[0]}`;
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

const READABLE = ["PDF", "XLSX", "GOOGLE_SHEET"];
/** What "Periksa lagi" compares with: each file's version, and whether it was read or chosen. */
type Baseline = Map<string, { version: string; state?: "READ" | "NOT_READ" | "NOT_CHOSEN" }>;

function before(baseline: Baseline, file: SampleFile) {
  const entry = baseline.get(file.id);
  if (!entry) return "NEW";
  if (entry.state === "NOT_CHOSEN" || entry.state === "NOT_READ") return entry.state;
  return entry.version === file.version ? "READ" : "CHANGED";
}

/**
 * Answers demo links the way the PRISM backend would: it lists the folder, then reads the chosen
 * files with the steps of each, so the choice, the progress and Batal can be tried. Taken files are
 * the synthetic files it serves.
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
  /** Each listed check: its sample folder, the whole folder then, and what was read of it. */
  const known = new Map<
    string,
    {
      sample: SampleFolder;
      procurementId: string;
      folderId: string;
      content: SampleFile[];
      before: Map<string, string>;
      files: SampleFile[];
      failed: boolean;
    }
  >();
  /** The folder as each pengambilan saw it, so "Periksa lagi" can tell what changed. */
  const taken = new Map<string, Baseline>();
  /**
   * Folders each Pengadaan took files from; they answer their later content from then on. Kept per
   * Pengadaan because the later content marks the taken documents as already present.
   */
  const touched = new Set<string>();
  const touchKey = (procurementId: string, folderId: string) => `${procurementId}\n${folderId}`;
  async function list(
    { procurementId, link, sinceTakeId }: FolderCheckRequest,
    signal: AbortSignal,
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
    let baseline: Baseline | undefined;
    if (sinceTakeId !== null) {
      baseline = taken.get(sinceTakeId);
      if (!baseline) throw new Error("Pengambilan tidak ditemukan.");
    }
    const checkId = `drive-check-${++checks}`;
    const marks = new Map<string, string>();
    const items = content.map((file) => {
      const readable = READABLE.includes(file.format);
      const mark = baseline && readable ? before(baseline, file) : undefined;
      if (mark) marks.set(file.id, mark);
      return {
        id: file.id,
        name: file.name,
        format: file.format,
        readable,
        chosen: readable && (!mark || ["NEW", "CHANGED", "NOT_READ"].includes(mark)),
        ...(mark ? { before: mark } : {}),
      };
    });
    known.set(checkId, {
      sample,
      procurementId,
      folderId: target.folderId,
      content,
      before: marks,
      files: [],
      failed: false,
    });
    return {
      status: "LISTED",
      check_id: checkId,
      folder: {
        id: target.folderId,
        name: sample.name,
        url: `https://drive.google.com/drive/folders/${target.folderId}`,
      },
      used_by: sample.used_by ?? [],
      items,
    };
  }
  async function read(
    { checkId, fileIds }: FolderReadRequest,
    signal: AbortSignal,
    onProgress?: (progress: FolderReadProgress) => void,
  ) {
    const check = known.get(checkId);
    if (!check) throw new Error("Pemeriksaan tidak ditemukan.");
    const chosen = check.content.filter((file) => fileIds.includes(file.id));
    const states: FolderFileProgress[] = chosen.map((file) => ({
      id: file.id,
      name: file.name,
      state: "WAITING",
    }));
    const tell = (read: number) =>
      onProgress?.({ read, total: chosen.length, files: states.map((state) => ({ ...state })) });
    tell(0);
    for (const [index, file] of chosen.entries()) {
      const name = file.name;
      const steps: FolderFileProgress[] =
        file.format === "PDF"
          ? [
              { id: file.id, name, state: "READING", step: null },
              { id: file.id, name, state: "READING", step: "CHECK" },
            ]
          : [
              { id: file.id, name, state: "READING", step: null },
              { id: file.id, name, state: "READING", step: "OPEN", done: 0, parts: 2, seconds: 4 },
              { id: file.id, name, state: "READING", step: "READ", done: 1, parts: 2, seconds: 4 },
              { id: file.id, name, state: "READING", step: "CHECK", done: 2, parts: 2, seconds: 4 },
            ];
      for (const step of steps) {
        states[index] = step;
        tell(index);
        await pause(fileDelay, signal);
      }
      states[index] = {
        id: file.id,
        name,
        state: "DONE",
        role: file.role,
        problem: file.problem as FolderFileProblem | null,
        ...(file.not_read ? { notRead: true as const } : {}),
      };
      tell(index + 1);
    }
    const now = new Map(
      chosen.map((file) => {
        const mark = check.before.get(file.id);
        const change = mark === "NEW" || mark === "CHANGED" ? { change: mark } : {};
        return [file.id, { ...file, ...change }];
      }),
    );
    const earlier = new Map(check.files.map((file) => [file.id, file]));
    check.files = check.content.flatMap((file) => {
      const entry = now.get(file.id) ?? earlier.get(file.id);
      return entry ? [entry] : [];
    });
    return {
      status: "READY",
      check_id: checkId,
      folder: {
        id: check.folderId,
        name: check.sample.name,
        url: `https://drive.google.com/drive/folders/${check.folderId}`,
      },
      used_by: check.sample.used_by ?? [],
      files: check.files,
    };
  }
  async function run<T>(requestId: string, work: (signal: AbortSignal) => Promise<T>) {
    const controller = new AbortController();
    running.set(requestId, controller);
    try {
      return await work(controller.signal);
    } finally {
      if (running.get(requestId) === controller) running.delete(requestId);
    }
  }
  return {
    list: (request, requestId) =>
      run(requestId, async (signal) => readFolderListing(await list(request, signal))),
    read: (request, requestId, onProgress) =>
      run(requestId, async (signal) => readFolderCheck(await read(request, signal, onProgress))),
    cancel: (requestId) => running.get(requestId)?.abort(),
    drop: (_procurementId, checkId) => {
      known.delete(checkId);
    },
    take: async (request) => {
      await pause(takeDelay, new AbortController().signal);
      const check = known.get(request.checkId);
      if (!check || !check.files.length) throw new Error("Pemeriksaan tidak ditemukan.");
      if (check.sample.take_fails_once && !check.failed) {
        check.failed = true;
        throw new Error("Berkas belum tersimpan.");
      }
      const batchId = `drive-batch-${++takes}`;
      const read = new Map(check.files.map((file) => [file.id, file]));
      const baseline: Baseline = new Map(
        check.content.map((file) => {
          const answered = read.get(file.id);
          if (answered) {
            const failed = folderFileFailed({
              problem: answered.problem as FolderFileProblem | null,
              notRead: answered.not_read,
            });
            return [file.id, { version: file.version, state: failed ? "NOT_READ" : "READ" }];
          }
          if (!READABLE.includes(file.format)) return [file.id, { version: file.version }];
          const mark = check.before.get(file.id);
          return [
            file.id,
            { version: file.version, state: mark === "READ" ? "READ" : "NOT_CHOSEN" },
          ];
        }),
      );
      taken.set(batchId, baseline);
      touched.add(touchKey(check.procurementId, check.folderId));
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
