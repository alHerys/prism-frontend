import { sha256Of } from "../local/documents/pending-spreadsheet-sources";
import type { StoredFile } from "../../shared/kernel/binary-source";
import { ServerError, lostConnection, type HttpClient } from "./client";

/** A file to send: its bytes, a name that says what kind of file it is, and the upload it is for. */
export interface FileToSend {
  bytes: ArrayBuffer;
  filename: string;
  kind: "SPREADSHEET" | "PDF";
}

/**
 * Bytes of each part. The proxy in front of PRISM cut bodies of 440–880 KB; a reading of 605 KB
 * went through. Tune after trying it in a real browser; the server takes 1 KiB to 8 MiB.
 */
export const STORED_FILE_PART_BYTES = 256 * 1024;
/** Waits before each further try of one request: four tries in all. */
export const STORED_FILE_RETRY_WAITS = [1000, 2000, 4000] as const;
/** The server keeps at most this many parts of one file. */
const MAX_PARTS = 1024;

interface StoredUpload {
  id: string;
  partSize: number;
  partCount: number;
  complete: boolean;
  parts: number[];
}

/**
 * The server's answer for an upload of the file with this SHA-256 and size. Its parts are of the
 * size it answers: a file kept whole, or still received, may have started in parts of another
 * size than this sender's.
 */
function readUpload(value: unknown, sha256: string, size: number): StoredUpload {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Invalid upload");
  const raw = value as Record<string, unknown>;
  if (typeof raw.id !== "string" || !raw.id || raw.id.length > 64) throw new Error("Invalid id");
  if (raw.sha256 !== sha256) throw new Error("Another upload");
  if (raw.status !== "RECEIVING" && raw.status !== "COMPLETE") throw new Error("Invalid status");
  if (!Number.isInteger(raw.part_size) || Number(raw.part_size) < 1)
    throw new Error("Invalid part size");
  const partSize = Number(raw.part_size);
  if (raw.part_count !== Math.ceil(size / partSize)) throw new Error("Invalid count");
  const partCount = raw.part_count;
  if (!Array.isArray(raw.parts) || raw.parts.some((n) => !Number.isInteger(n)))
    throw new Error("Invalid parts");
  return {
    id: raw.id,
    partSize,
    partCount,
    complete: raw.status === "COMPLETE",
    parts: raw.parts as number[],
  };
}

function pause(milliseconds: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", stop);
      resolve();
    }, milliseconds);
    function stop() {
      clearTimeout(timer);
      reject(signal!.reason);
    }
    signal?.addEventListener("abort", stop, { once: true });
  });
}

/** Failures one more try of the same request may cure. */
const mayTryAgain = (error: unknown) =>
  error instanceof ServerError &&
  (error.code === "UNREACHABLE" || error.code === "DOCUMENT_STORAGE_FAILED");
/** Refusals of a step that names a stored upload the server no longer holds whole. */
const SEND_AGAIN = ["STORED_FILE_NOT_FOUND", "STORED_FILE_INCOMPLETE"];

/**
 * Sends files to the server in small parts and names them in later steps (data-contracts §23),
 * so no request carries a large body for the proxy to cut. Each request is tried up to four
 * times; a connection still lost then is told as lost ("Koneksi ke server terputus. Coba lagi.").
 * Sending the same file again resumes: the server answers the parts it holds, and a file it holds
 * whole is not sent at all.
 */
export function createStoredFileSender(
  client: HttpClient,
  {
    partBytes = STORED_FILE_PART_BYTES,
    waits = STORED_FILE_RETRY_WAITS,
    wait = pause,
  }: {
    partBytes?: number;
    waits?: readonly number[];
    wait?: (milliseconds: number, signal?: AbortSignal) => Promise<void>;
  } = {},
) {
  async function attempt<T>(ask: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    for (let tried = 0; ; tried++) {
      try {
        return await ask();
      } catch (error) {
        if (signal?.aborted || !mayTryAgain(error)) throw error;
        if (tried >= waits.length)
          throw (error as ServerError).code === "UNREACHABLE"
            ? lostConnection((error as ServerError).status)
            : error;
        await wait(waits[tried], signal);
      }
    }
  }

  async function send(file: FileToSend, signal?: AbortSignal): Promise<StoredFile> {
    const sha256 = await sha256Of(file.bytes);
    const size = file.bytes.byteLength;
    // A file of more parts than the server takes goes in larger parts.
    const partSize = Math.max(partBytes, Math.ceil(size / MAX_PARTS / 1024) * 1024);
    const read = (value: unknown) => readUpload(value, sha256, size);
    const start = () =>
      attempt(
        () =>
          client.request("/stored-files", {
            method: "POST",
            body: {
              filename: file.filename,
              byte_size: size,
              sha256,
              kind: file.kind,
              part_size: partSize,
            },
            signal,
            read,
          }),
        signal,
      );
    const part = (upload: StoredUpload, number: number) =>
      attempt(
        () =>
          client.request(`/stored-files/${encodeURIComponent(upload.id)}/parts/${number}`, {
            method: "PUT",
            body: file.bytes.slice((number - 1) * upload.partSize, number * upload.partSize),
            headers: { "Content-Type": "application/octet-stream" },
            signal,
            read,
          }),
        signal,
      );
    let upload = await start();
    let startedAgain = false;
    // Each pass sends the parts the server's last answer does not list; one is enough unless an
    // answer was lost on the way.
    for (let pass = 0; !upload.complete; pass++) {
      if (pass >= 3) throw lostConnection();
      const held = new Set(upload.parts);
      try {
        for (let number = 1; number <= upload.partCount && !upload.complete; number++)
          if (!held.has(number)) {
            signal?.throwIfAborted();
            upload = await part(upload, number);
          }
      } catch (error) {
        // The upload was swept, or is not this Akun's: start a new one, once.
        const gone =
          error instanceof ServerError &&
          error.status === 404 &&
          error.code === "RESOURCE_NOT_FOUND";
        if (!gone || startedAgain || signal?.aborted) throw error;
        startedAgain = true;
        upload = await start();
      }
    }
    return { id: upload.id, sha256 };
  }

  return {
    send,
    /**
     * Runs a step that names the file as a stored upload, sending it first unless `known` already
     * names it. A stored upload the server no longer holds whole (swept, or never finished) is
     * sent again once, then the step is asked again; any other refusal is the step's.
     */
    async withStoredFile<T>(
      file: FileToSend,
      step: (stored: StoredFile) => Promise<T>,
      { known, signal }: { known?: StoredFile; signal?: AbortSignal } = {},
    ): Promise<T> {
      const stored = known ?? (await send(file, signal));
      try {
        return await step(stored);
      } catch (error) {
        if (signal?.aborted || !(error instanceof ServerError) || !SEND_AGAIN.includes(error.code))
          throw error;
        return step(await send(file, signal));
      }
    },
  };
}
export type StoredFileSender = ReturnType<typeof createStoredFileSender>;
