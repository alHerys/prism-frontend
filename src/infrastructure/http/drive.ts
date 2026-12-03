import type { IntakeAssets } from "../../modules/documents/application/intake-ports";
import type { DriveFolderPort } from "../../modules/documents/application/folder-ports";
import { formA5Item, sheetItem } from "../../modules/documents/domain/drive-batch";
import type { DriveBatch, DriveBatchItem } from "../../modules/documents/domain/drive-batch";
import type {
  FolderCheck,
  FolderReadProgress,
  FolderFile,
  FolderFileProgress,
  FolderLink,
  FolderListAnswer,
} from "../../modules/documents/domain/folder";
import {
  FOLDER_FILE_PROBLEMS,
  FOLDER_FILE_ROLES,
  FOLDER_READ_STEPS,
} from "../../modules/documents/domain/folder";
import type { IntakeSource } from "../../modules/documents/domain/intake";
import type { BinarySource } from "../../shared/kernel/binary-source";
import type { LocalServices } from "../local/services";
import { storedName } from "../local/documents/drive-folders";
import type { HttpClient } from "./client";
import { readFolderCheck, readFolderFile, readFolderListing, readFolderTake } from "./folder-check";
import type { ServerModule } from "./server-module";

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Invalid response");
  return value as Record<string, unknown>;
}
function list(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new Error("Invalid list");
  return value;
}
function text(value: unknown, max = 1000) {
  if (typeof value !== "string" || !value.trim() || value.length > max)
    throw new Error("Invalid text");
  return value;
}
function count(value: unknown) {
  if (!Number.isSafeInteger(value) || (value as number) < 0) throw new Error("Invalid count");
  return value as number;
}
function httpsUrl(value: unknown) {
  const url = new URL(text(value, 2000));
  if (url.protocol !== "https:") throw new Error("Invalid link");
  return url.href;
}
const folderOf = (value: unknown) => {
  const folder = object(value);
  return { id: text(folder.id, 200), name: text(folder.name), url: httpsUrl(folder.url) };
};

type Running = { status: "RUNNING"; checkId: string; progress: FolderReadProgress };
type CheckAnswer = Running | { status: "DONE"; check: FolderCheck };
type ListAnswer = Running | { status: "DONE"; listing: FolderListAnswer };

function oneOf<T extends string>(values: readonly T[], value: unknown): T {
  if (!values.includes(value as T)) throw new Error("Invalid value");
  return value as T;
}

/** One chosen file while the chosen files are read; it never carries file content. */
function readFileProgress(value: unknown): FolderFileProgress {
  const raw = object(value);
  const base = { id: text(raw.id, 200), name: text(raw.name) };
  if (raw.state === "WAITING") return { ...base, state: "WAITING" };
  if (raw.state === "READING") {
    const file: FolderFileProgress = {
      ...base,
      state: "READING",
      step: raw.step === null || raw.step === undefined ? null : oneOf(FOLDER_READ_STEPS, raw.step),
    };
    if (raw.parts !== undefined) {
      file.done = count(raw.done);
      file.parts = count(raw.parts);
      file.seconds = count(raw.seconds);
    }
    return file;
  }
  if (raw.state !== "DONE") throw new Error("Invalid state");
  return {
    ...base,
    state: "DONE",
    role: oneOf(FOLDER_FILE_ROLES, raw.role),
    problem: raw.problem === null ? null : oneOf(FOLDER_FILE_PROBLEMS, raw.problem),
    ...(raw.not_read === true ? { notRead: true as const } : {}),
  };
}

function readRunning(root: Record<string, unknown>): Running {
  const progress = object(root.progress);
  return {
    status: "RUNNING",
    checkId: text(root.check_id, 200),
    progress: {
      read: count(progress.read),
      total: count(progress.total),
      ...(progress.files === undefined
        ? {}
        : { files: list(progress.files).map(readFileProgress) }),
    },
  };
}

/** A check still running reports its progress; any other answer is the FolderCheck. */
export function readCheckAnswer(value: unknown): CheckAnswer {
  const root = object(value);
  if (root.status !== "RUNNING") return { status: "DONE", check: readFolderCheck(value) };
  return readRunning(root);
}

/** A folder still being listed, or the listing (or why it failed). */
export function readListAnswer(value: unknown): ListAnswer {
  const root = object(value);
  if (root.status !== "RUNNING") return { status: "DONE", listing: readFolderListing(value) };
  return readRunning(root);
}

/** The server's id of the bytes it keeps for a checked file, read from its PRISM address. */
export function storedFileId(file: Pick<FolderFile, "sourceUrl">) {
  return /^\/api\/drive\/files\/([0-9a-f-]{36})\/content$/.exec(file.sourceUrl ?? "")?.[1];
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

const procurementPath = (procurementId: string) =>
  `/procurements/${encodeURIComponent(procurementId)}`;

/**
 * Reads a stored file from its PRISM address with the session cookie. Its bytes stay on the
 * server, so a later save can name them instead of sending them again.
 */
export function storedSource(
  file: FolderFile,
  fetchFile: (url: string) => Promise<Response>,
): BinarySource & { load(): Promise<ArrayBuffer> } {
  if (!file.sourceUrl) throw new Error("Berkas tidak tersimpan.");
  const url = file.sourceUrl;
  let bytes: Promise<ArrayBuffer> | undefined;
  const load = () =>
    (bytes ??= fetchFile(url).then(async (response) => {
      if (!response.ok) throw new Error("Berkas tidak dapat dibuka.");
      return response.arrayBuffer();
    })).catch((error: unknown) => {
      bytes = undefined;
      throw error;
    });
  const id = storedFileId(file);
  return {
    name: storedName(file),
    size: file.byteSize ?? 0,
    arrayBuffer: load,
    load,
    ...(id ? { stored: { driveFileId: id } } : {}),
  };
}

/**
 * Folder Pengadaan through the PRISM backend: Periksa folder runs on the server and is read until
 * it ends (its progress meanwhile, Batal stops it), Ambil berkas opens the batch there, and the
 * files are the bytes the server kept. Drive itself is never called from the browser.
 */
export function createServerDriveFolders({
  client,
  fetchFile = (url) => fetch(url, { credentials: "include" }),
  pollInterval = 500,
}: {
  client: HttpClient;
  fetchFile?: (url: string) => Promise<Response>;
  pollInterval?: number;
}): DriveFolderPort {
  const running = new Map<
    string,
    { controller: AbortController; procurementId: string; checkId?: string }
  >();
  const stop = (procurementId: string, checkId: string) =>
    client
      .request(`${procurementPath(procurementId)}/drive/checks/${encodeURIComponent(checkId)}`, {
        method: "DELETE",
        read: () => undefined,
      })
      .catch(() => undefined);
  const checkPath = (procurementId: string, checkId: string) =>
    `${procurementPath(procurementId)}/drive/checks/${encodeURIComponent(checkId)}`;
  /** Reads the check from `first` until it no longer runs, reporting its progress. */
  async function follow<T extends { status: string }>(
    requestId: string,
    procurementId: string,
    first: (signal: AbortSignal) => Promise<T | Running>,
    readAnswer: (value: unknown) => T | Running,
    onProgress?: (progress: FolderReadProgress) => void,
    checkId?: string,
  ): Promise<T> {
    const controller = new AbortController();
    // A check already known is stopped on Batal even before its first answer.
    const entry: { controller: AbortController; procurementId: string; checkId?: string } = {
      controller,
      procurementId,
      checkId,
    };
    running.set(requestId, entry);
    const { signal } = controller;
    try {
      let answer = await first(signal);
      while (answer.status === "RUNNING") {
        const { checkId, progress } = answer as Running;
        entry.checkId = checkId;
        if (signal.aborted) {
          void stop(procurementId, checkId);
          throw new Error("Pemeriksaan dibatalkan.");
        }
        onProgress?.(progress);
        await pause(pollInterval, signal);
        answer = await client.request(checkPath(procurementId, checkId), {
          signal,
          read: readAnswer,
        });
      }
      return answer as T;
    } finally {
      if (running.get(requestId) === entry) running.delete(requestId);
    }
  }
  return {
    async list({ procurementId, link, sinceTakeId }, requestId) {
      const answer = await follow(
        requestId,
        procurementId,
        (signal) =>
          client.request(`${procurementPath(procurementId)}/drive/checks`, {
            method: "POST",
            body: { link, since_take_id: sinceTakeId },
            signal,
            read: readListAnswer,
          }),
        readListAnswer,
      );
      return (answer as { status: "DONE"; listing: FolderListAnswer }).listing;
    },
    async read({ procurementId, checkId, fileIds }, requestId, onProgress) {
      const answer = await follow(
        requestId,
        procurementId,
        (signal) =>
          client.request(`${checkPath(procurementId, checkId)}/read`, {
            method: "POST",
            body: { file_ids: fileIds },
            signal,
            read: readCheckAnswer,
          }),
        readCheckAnswer,
        onProgress,
        checkId,
      );
      return (answer as { status: "DONE"; check: FolderCheck }).check;
    },
    cancel(requestId) {
      const entry = running.get(requestId);
      if (!entry) return;
      entry.controller.abort();
      if (entry.checkId) void stop(entry.procurementId, entry.checkId);
    },
    drop(procurementId, checkId) {
      void stop(procurementId, checkId);
    },
    take: ({ checkId, oeFileId }) =>
      client.request("/drive/takes", {
        method: "POST",
        body: { check_id: checkId, oe_file_id: oeFileId },
        read: readFolderTake,
      }),
    source: async (file) => {
      const source = storedSource(file, fetchFile);
      // The stored size of an exported Google Sheet is the size of its bytes.
      const bytes = await source.load();
      return { ...source, size: bytes.byteLength, arrayBuffer: async () => bytes };
    },
    skip: (batchId, fileId) =>
      client.request(
        `/drive/batches/${encodeURIComponent(batchId)}/items/${encodeURIComponent(fileId)}/skip`,
        { method: "POST", read: () => undefined },
      ),
    forget: (procurementId) =>
      client.request(`${procurementPath(procurementId)}/drive/link`, {
        method: "DELETE",
        read: () => undefined,
      }),
  };
}

/** One file of a review batch as the server keeps it. */
export interface ServerBatchItem {
  file: FolderFile;
  vendor: string | null;
  status: "READY" | "DONE" | "SKIPPED";
  sha256: string;
  /** The document saved from it, while it is not yet done. */
  document: { id: string; revision: number } | null;
}

export interface ServerBatch {
  id: string;
  procurementId: string;
  folder: DriveBatch["folder"];
  items: ServerBatchItem[];
}

export interface DriveOverview {
  links: FolderLink[];
  batches: ServerBatch[];
}

function readItem(value: unknown): ServerBatchItem {
  const raw = object(value);
  const status = raw.status;
  if (status !== "READY" && status !== "DONE" && status !== "SKIPPED")
    throw new Error("Invalid status");
  const sha256 = text(raw.sha256, 64);
  if (!/^[0-9a-f]{64}$/.test(sha256)) throw new Error("Invalid hash");
  const file = readFolderFile(raw.file);
  if (file.role === "OTHER" || !file.sourceUrl) throw new Error("Invalid batch file");
  let document: ServerBatchItem["document"] = null;
  if (raw.document !== null && raw.document !== undefined) {
    const saved = object(raw.document);
    document = { id: text(saved.id, 200), revision: count(saved.revision) };
  }
  const vendor = raw.vendor === null ? null : text(raw.vendor, 300);
  if ((file.role === "OE") !== (vendor === null)) throw new Error("Invalid vendor");
  return { file, vendor, status, sha256, document };
}

/** Reads the linked folders and review batches of every Pengadaan. */
export function readDriveOverview(value: unknown): DriveOverview {
  const root = object(value);
  return {
    links: list(root.links).map((entry): FolderLink => {
      const link = object(entry);
      const last = object(link.last_take);
      return {
        procurementId: text(link.procurement_id, 200),
        link: text(link.link, 4000),
        folder: folderOf(link.folder),
        lastTake: { id: text(last.id, 200), at: text(last.at, 100) },
        taken: list(link.taken).map((id) => text(id, 200)),
      };
    }),
    batches: list(root.batches).map((entry): ServerBatch => {
      const batch = object(entry);
      return {
        id: text(batch.id, 200),
        procurementId: text(batch.procurement_id, 200),
        folder: folderOf(batch.folder),
        items: list(batch.items).map(readItem),
      };
    }),
  };
}

/** Intake assets that also hand out the stored PDFs of Form A5 in batches read from the server. */
export function withStoredSources<T extends IntakeAssets>(base: T) {
  const stored = new Map<string, BinarySource>();
  return {
    ...base,
    file: (id: string) => stored.get(id) ?? base.file(id),
    release: (id: string) => {
      if (!stored.delete(id)) base.release(id);
    },
    keep(source: IntakeSource, file: BinarySource) {
      stored.set(source.id, file);
    },
  };
}

/**
 * A review batch the server keeps, as the review page works on it. Done files are confirmed,
 * skipped files skipped; a saved but unconfirmed OE or Rincian Penawaran keeps its document.
 * The PDF of a Form A5 is read from the server when it is shown or saved.
 */
export function toDriveBatch(
  batch: ServerBatch,
  keep: (source: IntakeSource, file: BinarySource) => void,
  fetchFile: (url: string) => Promise<Response>,
): DriveBatch {
  const items = batch.items.map((entry): DriveBatchItem => {
    const { file, vendor, status, document } = entry;
    if (file.role === "FORM_A5") {
      const source: IntakeSource = {
        id: `drive-file-${storedFileId(file) ?? file.id}`,
        name: storedName(file),
        sha256: entry.sha256,
        path: file.sourceUrl!,
      };
      keep(source, storedSource(file, fetchFile));
      const item = formA5Item(file, vendor!, source);
      if (status === "DONE")
        return { ...item, phase: "confirmed", ...(document ? { documentId: document.id } : {}) };
      return status === "SKIPPED" ? { ...item, phase: "skipped" } : item;
    }
    return sheetItem(file.role === "OE" ? "OE" : "OFFER", file, vendor ?? undefined, {
      phase: status === "DONE" ? "confirmed" : status === "SKIPPED" ? "skipped" : "ready",
      ...(document && status !== "DONE" ? { document } : {}),
    });
  });
  return { id: batch.id, procurementId: batch.procurementId, folder: batch.folder, items };
}

/**
 * Folder Pengadaan on the server: the Drive port, the folder linked to each Pengadaan and the
 * review batches. Batches already open in this tab keep what the page is doing; batches the tab
 * does not know yet come from the server, so they are there after a reload and for every Akun.
 * Listed before the documents module, whose Form A5 publication reads the stored PDFs.
 */
export function driveServerModule({
  fetchFile = (url: string) => fetch(url, { credentials: "include" }),
  pollInterval = 500,
}: {
  fetchFile?: (url: string) => Promise<Response>;
  pollInterval?: number;
} = {}): ServerModule {
  let connected:
    | {
        folders: LocalServices["folders"];
        keep: (source: IntakeSource, file: BinarySource) => void;
      }
    | undefined;
  return {
    async load(client) {
      const overview = await client.request("/drive", { read: readDriveOverview });
      return () => {
        if (!connected) return;
        const { folders, keep } = connected;
        folders.store.replace({ ...folders.store.getSnapshot(), links: overview.links });
        const local = folders.batches.getSnapshot().batches;
        const known = new Set(local.map((batch) => batch.id));
        const added = overview.batches
          .filter((batch) => !known.has(batch.id))
          .map((batch) => toDriveBatch(batch, keep, fetchFile));
        if (added.length) folders.batches.replace({ batches: [...local, ...added] });
      };
    },
    connect(services, { client }) {
      const assets = withStoredSources(services.intake.assets);
      const folders = {
        ...services.folders,
        drive: createServerDriveFolders({ client, fetchFile, pollInterval }),
      };
      connected = { folders, keep: assets.keep };
      return { ...services, intake: { ...services.intake, assets }, folders };
    },
  };
}
