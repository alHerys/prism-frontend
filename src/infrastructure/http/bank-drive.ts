import type { HistoricalDrivePort } from "../../modules/historical-prices/application/ports";
import type { DocumentRecord } from "../../modules/documents/domain/models";
import {
  historicalFolderPreview,
  type HistoricalFolderCheck,
  type ReadyHistoricalFolderCheck,
} from "../../modules/historical-prices/domain/historical-folder";
import type { SpreadsheetSheet } from "../../modules/documents/domain/spreadsheet";
import type { FolderCheckProgress } from "../../shared/kernel/drive-folder";
import { OE_PREPARATION } from "../local/documents/owner-estimate";
import { ServerError, type HttpClient } from "./client";
import { readHistoricalFolderCheck } from "./folder-check";
import { SHARED_UPLOAD_MESSAGES } from "./spreadsheets";

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Invalid response");
  return value as Record<string, unknown>;
}
function list(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new Error("Invalid list");
  return value;
}
function count(value: unknown) {
  if (!Number.isSafeInteger(value) || (value as number) < 0) throw new Error("Invalid count");
  return value as number;
}

type CheckAnswer =
  | { status: "RUNNING"; checkId: string; progress: FolderCheckProgress }
  | { status: "DONE"; check: HistoricalFolderCheck };

/** A check still running reports its progress; any other answer is the folder of OE Historis. */
export function readHistoricalCheckAnswer(value: unknown): CheckAnswer {
  const root = object(value);
  if (root.status !== "RUNNING") return { status: "DONE", check: readHistoricalFolderCheck(value) };
  const progress = object(root.progress);
  if (typeof root.check_id !== "string" || !root.check_id || root.check_id.length > 200)
    throw new Error("Invalid check");
  return {
    status: "RUNNING",
    checkId: root.check_id,
    progress: { read: count(progress.read), total: count(progress.total) },
  };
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

async function sha256(bytes: ArrayBuffer) {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * A refused Ambil berkas in the words of the mock runtime. An OE that entered Bank Data OE since
 * the check is a duplicate, so the folder is checked again; refusals only the server can give
 * keep nothing and read as any other failed pengambilan.
 */
function explained(error: unknown): unknown {
  if (!(error instanceof ServerError)) return error;
  if (error.code === "ALREADY_IN_BANK")
    return new ServerError("DUPLICATE", "Sudah ada di Bank Data OE.", error.status);
  const shared = SHARED_UPLOAD_MESSAGES[error.code];
  if (shared) return new ServerError(error.code, shared, error.status);
  if (error.code === "DOCUMENT_TOO_LARGE")
    return new ServerError("INVALID_FILE", OE_PREPARATION.invalidFile, error.status);
  return new Error(error.message);
}

function draftId(value: unknown) {
  if (typeof value !== "string" || !value || value.length > 64) throw new Error("Invalid id");
  return value;
}

const CHECKS = "/bank/drive/checks";
const checkPath = (checkId: string) => `${CHECKS}/${encodeURIComponent(checkId)}`;

/**
 * Drive folder of OE Historis through the PRISM backend, without a Pengadaan and without keeping
 * the link. Periksa folder runs on the server and is read until it ends (its progress meanwhile,
 * Batal stops it). Ambil berkas reads each OE the preview takes from the bytes the server kept,
 * with the OE reader as an upload does, and sends them all at once: the server keeps all or none.
 */
export function createServerHistoricalDrive({
  client,
  reload,
  draft,
  fetchFile = (url) => fetch(url, { credentials: "include" }),
  pollInterval = 500,
}: {
  client: HttpClient;
  reload: () => Promise<void>;
  /** The Draft OE Historis of this id as the pages know it after the reload. */
  draft: (id: string) => Promise<DocumentRecord>;
  fetchFile?: (url: string) => Promise<Response>;
  pollInterval?: number;
}): HistoricalDrivePort {
  const running = new Map<string, { controller: AbortController; checkId?: string }>();
  /** What each check answered; the link itself is not kept. */
  const answered = new Map<string, ReadyHistoricalFolderCheck>();
  const stop = (checkId: string) =>
    client
      .request(checkPath(checkId), { method: "DELETE", read: () => undefined })
      .catch(() => undefined);
  async function reading(file: ReadyHistoricalFolderCheck["files"][number]) {
    if (!file.sourceUrl) throw new Error("Berkas tidak tersimpan.");
    const response = await fetchFile(file.sourceUrl);
    if (!response.ok) throw new Error("Berkas tidak dapat dibuka.");
    const bytes = await response.arrayBuffer();
    const sheets: SpreadsheetSheet[] = await OE_PREPARATION.parse(bytes);
    return { id: file.id, sha256: await sha256(bytes), sheet: sheets[0] };
  }
  return {
    async check(link, requestId, onProgress) {
      const controller = new AbortController();
      const entry: { controller: AbortController; checkId?: string } = { controller };
      running.set(requestId, entry);
      const { signal } = controller;
      try {
        let answer = await client.request(CHECKS, {
          method: "POST",
          body: { link },
          signal,
          read: readHistoricalCheckAnswer,
        });
        while (answer.status === "RUNNING") {
          entry.checkId = answer.checkId;
          if (signal.aborted) {
            void stop(answer.checkId);
            throw new Error("Pemeriksaan dibatalkan.");
          }
          onProgress?.(answer.progress);
          await pause(pollInterval, signal);
          answer = await client.request(checkPath(answer.checkId), {
            signal,
            read: readHistoricalCheckAnswer,
          });
        }
        if (answer.check.status === "READY") answered.set(answer.check.checkId, answer.check);
        return answer.check;
      } finally {
        if (running.get(requestId) === entry) running.delete(requestId);
      }
    },
    cancel(requestId) {
      const entry = running.get(requestId);
      if (!entry) return;
      entry.controller.abort();
      if (entry.checkId) void stop(entry.checkId);
    },
    async take(checkId) {
      const check = answered.get(checkId);
      if (!check) throw new Error("Pemeriksaan tidak ditemukan.");
      const { taken } = historicalFolderPreview(check.files);
      const files = await Promise.all(taken.map(reading));
      let ids: string[];
      try {
        ids = await client.request("/bank/drive/takes", {
          method: "POST",
          body: { check_id: checkId, files },
          read: (value) => list(object(value).items).map((d) => draftId(object(d).id)),
        });
      } catch (error) {
        throw explained(error);
      }
      await reload().catch(() => undefined);
      return Promise.all(ids.map(draft));
    },
  };
}
