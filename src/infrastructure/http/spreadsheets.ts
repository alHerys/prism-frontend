import type { OwnerEstimatePort } from "../../modules/documents/application/owner-estimate-ports";
import type { OfferSpreadsheetPort } from "../../modules/documents/application/offer-spreadsheet-ports";
import type { DocumentSource } from "../../modules/documents/application/ports";
import { SPREADSHEET_NOT_READ } from "../../modules/documents/application/spreadsheet-ports";
import type {
  ReadingProgress,
  ReadingWatch,
} from "../../modules/documents/application/spreadsheet-ports";
import {
  ensureCurrentDocument,
  validateOwnerEstimateReplacement,
} from "../../modules/documents/domain/replacement";
import {
  applySpreadsheetEdits,
  identifySpreadsheet,
  spreadsheetIssues,
} from "../../modules/documents/domain/spreadsheet";
import type { SpreadsheetEdit, SpreadsheetSheet } from "../../modules/documents/domain/spreadsheet";
import { DomainError, copy } from "../../shared/kernel/validation";
import { toDocument } from "../local/documents/document-mapping";
import { OFFER_PREPARATION } from "../local/documents/offer-spreadsheet";
import { OE_PREPARATION } from "../local/documents/owner-estimate";
import {
  createPendingSpreadsheetSources,
  sha256Of,
} from "../local/documents/pending-spreadsheet-sources";
import type {
  PreparationProfile,
  SpreadsheetReading,
} from "../local/documents/pending-spreadsheet-sources";
import { WORKBOOK_EXTENSIONS } from "../../shared/kernel/binary-source";
import type { BinarySource } from "../../shared/kernel/binary-source";
import type { LocalDocumentRecord } from "../local/state/state";
import type { LocalStore } from "../local/state/store";
import { ServerError, type HttpClient } from "./client";
import { streamMessages } from "./event-stream";
import { createStoredFileSender, type StoredFileSender } from "./stored-files";

type Kind = "OE" | "OFFER";

/** An OE or Rincian Penawaran as the server lists it: the file and its review, without rows. */
export interface ServerSpreadsheet {
  id: string;
  procurementId: string;
  vendorId?: string;
  kind: Kind;
  name: string;
  sha256: string;
  uploadedAt: string;
  supersededBy?: string;
  removedAt?: string;
  revision: number;
  status: "REVIEW_REQUIRED" | "CONFIRMED";
  acknowledged: boolean;
  /** The source warnings of the reading, which the Evaluator acknowledges. */
  warnings: string[];
}

/** The table of one revision: as the browser read it, and as reviewed once confirmed. */
export interface ServerTable {
  revision: number;
  candidate: SpreadsheetSheet;
  reviewed?: SpreadsheetSheet;
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Invalid response");
  return value as Record<string, unknown>;
}
function text(value: unknown, max = 1000) {
  if (typeof value !== "string" || !value.trim() || value.length > max)
    throw new Error("Invalid text");
  return value;
}
function time(value: unknown) {
  const at = text(value, 64);
  if (Number.isNaN(Date.parse(at))) throw new Error("Invalid time");
  return at;
}
const optional = <T>(value: unknown, read: (value: unknown) => T) =>
  value === null || value === undefined ? undefined : read(value);
function revision(value: unknown) {
  if (!Number.isInteger(value) || Number(value) < 1) throw new Error("Invalid revision");
  return Number(value);
}
function status(value: unknown) {
  if (value !== "REVIEW_REQUIRED" && value !== "CONFIRMED") throw new Error("Invalid status");
  return value;
}
function strings(value: unknown) {
  if (!Array.isArray(value)) throw new Error("Invalid list");
  return value.map((item) => text(item));
}

/** A document of the list that is an OE or Rincian Penawaran; anything else is not. */
export function readServerSpreadsheet(value: unknown): ServerSpreadsheet | undefined {
  const raw = object(value);
  if (raw.role !== "OE" && raw.role !== "VENDOR_BID") return undefined;
  const kind: Kind = raw.role === "OE" ? "OE" : "OFFER";
  const sha256 = text(raw.sha256, 64);
  if (!/^[a-f0-9]{64}$/.test(sha256)) throw new Error("Invalid hash");
  const review = object(raw.spreadsheet);
  const vendorId = optional(raw.vendor_id, (v) => text(v, 64));
  if ((kind === "OFFER") !== Boolean(vendorId)) throw new Error("Invalid owner");
  const supersededBy = optional(raw.superseded_by, (v) => text(v, 64));
  const removedAt = optional(raw.removed_at, time);
  if (typeof review.acknowledged !== "boolean") throw new Error("Invalid acknowledgement");
  return {
    id: text(raw.id, 64),
    procurementId: text(raw.procurement_id, 64),
    ...(vendorId ? { vendorId } : {}),
    kind,
    name: text(raw.original_filename, 255),
    sha256,
    uploadedAt: time(raw.uploaded_at),
    ...(supersededBy ? { supersededBy } : {}),
    ...(removedAt ? { removedAt } : {}),
    revision: revision(review.revision),
    status: status(review.status),
    acknowledged: review.acknowledged,
    warnings: strings(review.warnings),
  };
}

/**
 * The table as the browser's reader shapes it. The server checked its shape when it was
 * uploaded and sends it back as kept; only what the pages rely on is checked again here.
 */
function readSheet(value: unknown): SpreadsheetSheet {
  const sheet = object(value);
  text(sheet.id, 300);
  text(sheet.name, 300);
  if (!Array.isArray(sheet.rows) || !sheet.rows.length) throw new Error("Invalid rows");
  for (const item of sheet.rows) {
    const row = object(item);
    text(row.id, 400);
    if (!Number.isInteger(row.sourceRow) || !Number.isInteger(row.level))
      throw new Error("Invalid row");
    if (typeof row.description !== "string") throw new Error("Invalid row");
    object(row.material);
    object(row.services);
    // The labels of the server's reader are shown as they are.
    if (row.checks !== undefined) {
      if (!Array.isArray(row.checks)) throw new Error("Invalid checks");
      for (const check of row.checks) {
        const label = object(check);
        text(label.code, 64);
        text(label.reason, 200);
      }
    }
  }
  strings(sheet.warnings);
  return sheet as unknown as SpreadsheetSheet;
}

/** The answer of the server's reader: its detail tables, and the one it chose. */
export function readReading(value: unknown): SpreadsheetReading {
  const raw = object(value);
  if (!Array.isArray(raw.sheets)) throw new Error("Invalid sheets");
  const sheets = raw.sheets.map(readSheet);
  const sheetId = optional(raw.sheet_id, (v) => text(v, 300));
  if (sheetId !== undefined && !sheets.some((sheet) => sheet.id === sheetId))
    throw new Error("Invalid choice");
  return { sheets, ...(sheetId ? { sheetId } : {}) };
}

export function readTable(value: unknown): ServerTable {
  const raw = object(value);
  const reviewed = optional(raw.reviewed, readSheet);
  return {
    revision: revision(raw.revision),
    candidate: readSheet(raw.candidate),
    ...(reviewed ? { reviewed } : {}),
  };
}

const documentPath = (procurementId: string, documentId: string) =>
  `/procurements/${encodeURIComponent(procurementId)}/documents/${encodeURIComponent(documentId)}`;

/** Row ids the page uses carry the document id; the server knows the rows as read. */
const pageTable = (sheet: SpreadsheetSheet, documentId: string) =>
  identifySpreadsheet(sheet, documentId);

/**
 * Tables of the listed documents, fetched again only when a revision changed. A table of one
 * revision never changes, and replaced or removed documents keep theirs.
 */
export function createTableCache() {
  const tables = new Map<string, ServerTable>();
  return {
    async load(client: HttpClient, documents: readonly ServerSpreadsheet[]) {
      const loaded = await Promise.all(
        documents.map(async (document) => {
          const known = tables.get(document.id);
          if (known?.revision === document.revision) return [document.id, known] as const;
          const table = await client.request(
            `${documentPath(document.procurementId, document.id)}/spreadsheet`,
            { read: readTable },
          );
          return [document.id, table] as const;
        }),
      );
      // Only the documents the server still lists are kept.
      tables.clear();
      for (const [id, table] of loaded) tables.set(id, table);
      return new Map(loaded);
    },
    remember(id: string, table: ServerTable) {
      tables.set(id, table);
    },
    /** Pairs of the page's row id and the row id as read, for a document's table. */
    rowIds(id: string): [page: string, read: string][] {
      const table = tables.get(id);
      if (!table) return [];
      const page = pageTable(table.candidate, id);
      return table.candidate.rows.map((row, index) => [page.rows[index].id, row.id]);
    },
  };
}
export type TableCache = ReturnType<typeof createTableCache>;

/**
 * OE and Rincian Penawaran a publish answered with, until the reload after it lists them. A
 * reload asked for before the publish lands without them; `around` puts them back, with the
 * document each replaced marked as the server marked it.
 */
export function createUnlistedDocuments() {
  const kept = new Map<string, { record: LocalDocumentRecord; replaced?: string }>();
  return {
    keep(record: LocalDocumentRecord, replaced?: string) {
      kept.set(record.id, { record, replaced });
    },
    forget(id: string) {
      kept.delete(id);
    },
    /** The documents a reload brings, oldest first, with those it does not list yet. */
    around<T extends { id: string }>(listed: readonly T[]): (T | LocalDocumentRecord)[] {
      const ids = new Set(listed.map((document) => document.id));
      const missing = [...kept.values()].filter(({ record }) => !ids.has(record.id));
      const replaced = new Map(
        missing.flatMap(({ record, replaced }) => (replaced ? [[replaced, record.id]] : [])),
      );
      return [
        ...listed.map((document) =>
          replaced.has(document.id) && "kind" in document
            ? { ...document, supersededBy: replaced.get(document.id) }
            : document,
        ),
        ...missing.map(({ record }) => copy(record)),
      ];
    },
  };
}
export type UnlistedDocuments = ReturnType<typeof createUnlistedDocuments>;

/** The server's OE or Rincian Penawaran as the pages' record, its table included. */
export function toSpreadsheetRecord(
  document: ServerSpreadsheet,
  table: ServerTable,
): LocalDocumentRecord {
  const candidate = pageTable(table.candidate, document.id);
  const reviewed = table.reviewed ? pageTable(table.reviewed, document.id) : undefined;
  const review = { candidate, ...(reviewed ? { reviewed } : {}) };
  return {
    id: document.id,
    procurementId: document.procurementId,
    ...(document.vendorId ? { vendorId: document.vendorId } : {}),
    // The server's document id names the original file the review page opens.
    fixtureId: document.id,
    sha256: document.sha256,
    name: document.name,
    kind: document.kind,
    uploadedAt: document.uploadedAt,
    revision: document.revision,
    status: document.status,
    ...(document.supersededBy ? { supersededBy: document.supersededBy } : {}),
    ...(document.removedAt ? { removedAt: document.removedAt } : {}),
    // As the browser runtime keeps them: an OE carries its source warnings, a Penawaran's sit
    // with its table.
    warnings: document.kind === "OE" ? copy(document.warnings) : [],
    acknowledged: document.acknowledged,
    sources: [],
    groups: [],
    pairs: [],
    published: false,
    ...(document.kind === "OE"
      ? { ownerEstimate: review }
      : {
          offerSpreadsheet: {
            ...review,
            status: document.status,
            acknowledged: document.acknowledged,
          },
        }),
  };
}

/** An OE or Rincian Penawaran kept on the server. */
export const serverSpreadsheet = (store: LocalStore, id: string) =>
  store.state.documents.find(
    (d) => d.id === id && (d.kind === "OE" || d.kind === "OFFER") && d.fixtureId === d.id,
  );

export const spreadsheetSources = (store: LocalStore, baseUrl: string): DocumentSource[] =>
  store.state.documents
    .filter((d) => (d.kind === "OE" || d.kind === "OFFER") && d.fixtureId === d.id)
    .map((d) => ({
      id: d.id,
      name: d.name,
      path: `${baseUrl.replace(/\/$/, "")}${documentPath(d.procurementId, d.id)}/content`,
      kind: d.kind,
    }));

/** The largest workbook the server takes; a PDF stays at 10 MiB. */
export const SPREADSHEET_MAX_BYTES = 50 * 1024 * 1024;

/** A file the server's reader does not take, in the page's words. */
export const INVALID_FILE: Record<Kind, string> = {
  OE: "Pilih XLSX, XLSM, atau XLS OE dengan ukuran maksimal 50 MiB.",
  OFFER: "Pilih XLSX, XLSM, atau XLS penawaran dengan ukuran maksimal 50 MiB.",
};

/** The page's own words for refused commands; other refusals keep the shared client's text. */
const UPLOAD_MESSAGES: Record<Kind, Record<string, string>> = {
  OE: {
    DOCUMENT_TOO_LARGE: INVALID_FILE.OE,
    EMPTY_DOCUMENT: INVALID_FILE.OE,
    UNSUPPORTED_DOCUMENT: INVALID_FILE.OE,
    OWNER_ESTIMATE_EXISTS:
      "Pengadaan ini sudah memiliki OE. Gunakan Ganti OE untuk memperbaruinya.",
    STALE_REVISION: "OE telah berubah. Buka kembali dokumen terbaru sebelum menggantinya.",
    OE_WORKSPACE_DRAFT: "OE sedang disusun di OE Workspace.",
  },
  OFFER: {
    DOCUMENT_TOO_LARGE: INVALID_FILE.OFFER,
    EMPTY_DOCUMENT: INVALID_FILE.OFFER,
    UNSUPPORTED_DOCUMENT: INVALID_FILE.OFFER,
    VENDOR_NOT_FOUND: "Pilih vendor pemilik penawaran.",
  },
};
const UNREADABLE = "Berkas tidak dapat dibaca. Periksa berkas dan unggah kembali.";
const NOT_WHOLE = "Berkas belum terkirim utuh. Coba lagi.";
/** Refusals of a stored upload the server did not get, or does not hold, whole. */
const NOT_WHOLE_CODES = [
  "UPLOAD_MISMATCH",
  "STORED_FILE_MISMATCH",
  "INVALID_UPLOAD_PART",
  "INVALID_UPLOAD_REQUEST",
  "INVALID_STORED_FILE",
  "STORED_FILE_INCOMPLETE",
];
export const SHARED_UPLOAD_MESSAGES: Record<string, string> = {
  ...Object.fromEntries(NOT_WHOLE_CODES.map((code) => [code, NOT_WHOLE])),
  SHEET_NOT_IN_READING: "Tabel yang dipilih tidak ditemukan. Unggah kembali berkasnya.",
  DOCUMENT_TYPE_MISMATCH: UNREADABLE,
  DOCUMENT_UNREADABLE: UNREADABLE,
  DOCUMENT_LIMIT_EXCEEDED: UNREADABLE,
  ENCRYPTED_DOCUMENT: UNREADABLE,
  ENCRYPTED_OR_UNSUPPORTED_DOCUMENT: UNREADABLE,
  INVALID_SHEET: UNREADABLE,
  INVALID_DOCUMENT_FILENAME: "Nama berkas tidak dapat dipakai. Ganti nama berkas.",
  DOCUMENT_STORAGE_FAILED: "Berkas belum dapat disimpan. Coba lagi.",
  PROCUREMENT_NOT_FOUND: "Pengadaan tidak ditemukan.",
};
const COMMAND_MESSAGES: Record<Kind, Record<string, string>> = {
  OE: {
    WARNING_REQUIRED: "Periksa peringatan sumber sebelum konfirmasi OE.",
    WRONG_SCOPE: "Pilih dokumen OE milik pengadaan ini.",
  },
  OFFER: {
    WARNING_REQUIRED: "Periksa peringatan sumber sebelum konfirmasi spreadsheet.",
    WRONG_SCOPE: "Pilih Form A5 atau Rincian Penawaran milik vendor pengadaan ini.",
  },
};
const UNRESOLVED = "Nilai belum tersedia. Isi angka atau tandai kosong setelah memeriksa sumber.";
const SHARED_COMMAND_MESSAGES: Record<string, string> = {
  STALE_REVISION: "Data telah berubah. Buka kembali versi terbaru.",
  DOCUMENT_REMOVED: "Dokumen ini telah dihapus. Unggah dokumen baru untuk melanjutkan evaluasi.",
  DOCUMENT_REPLACED: "Dokumen ini telah diganti. Buka dokumen terbaru.",
  OE_UNRESOLVED: UNRESOLVED,
  SPREADSHEET_UNRESOLVED: UNRESOLVED,
  INVALID_CELL: "Sel tidak sesuai struktur spreadsheet.",
  INVALID_VALUE: "Nilai harus berupa angka desimal non-negatif.",
  RESOURCE_NOT_FOUND: "Dokumen tidak ditemukan.",
};
/** The reader's own refusals; the file's are worded as for its upload. */
const READING_MESSAGES: Record<string, string> = {
  SPREADSHEET_NOT_READ: "Berkas belum bisa dibaca.",
  SPREADSHEET_READING_DISABLED: "Pembacaan berkas sedang tidak tersedia.",
  // The server's own words for a failure it did not expect are not the Evaluator's.
  INTERNAL_ERROR: "Berkas belum bisa dibaca.",
  NOT_INPUT: "Tabel rincian tidak ditemukan di berkas ini.",
};
/** A save may read the file again (by `sheet_id`): only the reader's own refusals are worded so. */
const SAVE_READING_MESSAGES: Record<string, string> = {
  SPREADSHEET_NOT_READ: READING_MESSAGES.SPREADSHEET_NOT_READ,
  SPREADSHEET_READING_DISABLED: READING_MESSAGES.SPREADSHEET_READING_DISABLED,
};
/**
 * Failures after the file was sent that say nothing about the file itself: reading the same file
 * again may work. A refusal of the file (its type, size, or content) is final.
 */
const RETRYABLE = [
  "SPREADSHEET_NOT_READ",
  "SPREADSHEET_READING_DISABLED",
  "UNREACHABLE",
  "SESSION_EXPIRED",
  "INVALID_RESPONSE",
  // Sending the file again may get it there whole.
  ...NOT_WHOLE_CODES,
];
const mayReadAgain = (error: ServerError) => RETRYABLE.includes(error.code) || error.status >= 500;
function worded(error: unknown, ...tables: Record<string, string>[]): unknown {
  if (!(error instanceof ServerError)) return error;
  const message = tables.map((table) => table[error.code]).find(Boolean);
  return message ? new ServerError(error.code, message, error.status, error.issues) : error;
}

const STEPS: readonly ReadingProgress["step"][] = ["OPEN", "STORED", "READ", "CHECK"];
const count = (value: unknown) => {
  if (!Number.isInteger(value) || Number(value) < 0) throw new Error("Invalid count");
  return Number(value);
};
function readProgress(value: unknown): ReadingProgress {
  const raw = object(value);
  if (!STEPS.includes(raw.step as ReadingProgress["step"])) throw new Error("Invalid step");
  const seconds = Number(raw.seconds);
  if (typeof raw.seconds !== "number" || !Number.isFinite(seconds) || seconds < 0)
    throw new Error("Invalid estimate");
  return {
    step: raw.step as ReadingProgress["step"],
    done: count(raw.done),
    parts: count(raw.parts),
    seconds,
  };
}

const INVALID_ANSWER = "Jawaban server tidak dapat dibaca. Coba lagi.";
/** The connection was lost before the reading's last message. */
const broken = () =>
  new ServerError(
    "UNREACHABLE",
    "Server PRISM tidak dapat dihubungi. Periksa koneksi lalu coba lagi.",
    0,
  );

/**
 * One request to the reader's event stream (data-contracts §22.9): its steps go to `watch`, its
 * `result` is the reading, its `error` the refusal. A stream that ends or breaks before either is
 * a lost connection (`UNREACHABLE`).
 */
async function readStream(client: HttpClient, body: unknown, watch: ReadingWatch) {
  const response = await client.open("/spreadsheet-readings/stream", {
    method: "POST",
    headers: { Accept: "text/event-stream" },
    body,
    signal: watch.signal,
  });
  if (!response.body) throw broken();
  const parse = (data: string) => {
    try {
      return JSON.parse(data) as unknown;
    } catch {
      throw new ServerError("INVALID_RESPONSE", INVALID_ANSWER, response.status);
    }
  };
  try {
    for await (const { event, data } of streamMessages(response.body)) {
      if (event === "progress") {
        // News the page cannot read is left out; the reading goes on.
        let news: ReadingProgress | undefined;
        try {
          news = readProgress(parse(data));
        } catch {
          news = undefined;
        }
        if (news) watch.onProgress?.(news);
      } else if (event === "result") {
        try {
          return readReading(parse(data));
        } catch {
          throw new ServerError("INVALID_RESPONSE", INVALID_ANSWER, response.status);
        }
      } else if (event === "error") {
        const refused = object(parse(data));
        const code = typeof refused.code === "string" && refused.code ? refused.code : undefined;
        if (!code) throw new ServerError("INVALID_RESPONSE", INVALID_ANSWER, response.status);
        // The message carries no words of its own: an unknown code reads as an unread file.
        throw new ServerError(
          code,
          READING_MESSAGES.SPREADSHEET_NOT_READ,
          Number(refused.status) || 0,
        );
      }
    }
  } catch (error) {
    if (watch.signal?.aborted || error instanceof ServerError) throw error;
    throw broken();
  }
  throw broken();
}

/**
 * The reading over the event stream. A connection lost on the way is asked once more with the
 * same file, without asking the Evaluator: the server joins the reading under way or uses its
 * kept answer, so the AI is not asked twice.
 */
async function streamedReading(client: HttpClient, body: unknown, watch: ReadingWatch) {
  try {
    return await readStream(client, body, watch);
  } catch (error) {
    if (watch.signal?.aborted || !(error instanceof ServerError) || error.code !== "UNREACHABLE")
      throw error;
    return readStream(client, body, watch);
  }
}

/**
 * The reading in one answer. A connection lost on the way is asked once more with the same file,
 * as the event stream is: the server uses its kept answer, so the AI is not asked twice.
 */
async function plainReading(client: HttpClient, body: unknown) {
  const ask = () =>
    client.request("/spreadsheet-readings", { method: "POST", body, read: readReading });
  try {
    return await ask();
  } catch (error) {
    if (!(error instanceof ServerError) || error.code !== "UNREACHABLE") throw error;
    return ask();
  }
}

/**
 * Reads an OE or Rincian Penawaran with the server's reader (`POST /spreadsheet-readings`, or its
 * event stream when a `watch` follows the steps). The workbook is sent in parts as a stored upload
 * first (data-contracts §23), and the reading names it; the answer says which, so saving names it
 * again. A Folder Pengadaan file the server keeps is named, not sent: its reading from the folder
 * check is kept there. A workbook PRISM wrote in its own layout is read in the browser, as before.
 */
export function serverReader(
  client: HttpClient,
  kind: Kind,
  profile: PreparationProfile,
  sender: StoredFileSender = createStoredFileSender(client),
) {
  return async (
    bytes: ArrayBuffer,
    file: BinarySource,
    watch?: ReadingWatch,
  ): Promise<SpreadsheetReading> => {
    if (file.ownLayout) return { sheets: await profile.parse(bytes) };
    const role = kind === "OE" ? "OE" : "VENDOR_BID";
    const ask = (named: Record<string, unknown>) => {
      const body = { filename: file.name, ...named, role };
      return watch ? streamedReading(client, body, watch) : plainReading(client, body);
    };
    let reading: SpreadsheetReading;
    try {
      if (file.stored)
        reading = await ask({
          drive_file: { id: file.stored.driveFileId, sha256: await sha256Of(bytes) },
        });
      else
        reading = await sender.withStoredFile(
          { bytes, filename: file.name, kind: "SPREADSHEET" },
          async (upload) => ({ ...(await ask({ stored_file: upload })), upload }),
          { signal: watch?.signal },
        );
    } catch (error) {
      if (watch?.signal?.aborted) throw error;
      const shown = worded(error, READING_MESSAGES, UPLOAD_MESSAGES[kind], SHARED_UPLOAD_MESSAGES);
      // Reading the same file again may work: the page offers to try again, and sending it again
      // goes on from the parts the server holds.
      if (shown instanceof ServerError && mayReadAgain(shown))
        throw new ServerError(SPREADSHEET_NOT_READ, shown.message, shown.status);
      throw shown;
    }
    if (!reading.sheets.length) throw new DomainError("NOT_INPUT", READING_MESSAGES.NOT_INPUT);
    return reading;
  };
}

/** What an upload shows while the server's reader reads its file. */
export const READING_PROGRESS = "Membaca berkas";

/** The table a reading chose (`sheet_id`), else its first. */
export const chosenSheet = (reading: SpreadsheetReading) =>
  reading.sheets.find((sheet) => sheet.id === reading.sheetId) ?? reading.sheets[0];

/**
 * OE and Rincian Penawaran in the server runtime. The server's reader reads the workbook,
 * .xlsx, .xlsm or .xls (`prepare`), sent in parts as a stored upload; publishing names that
 * upload and the chosen table's `sheet_id`, and saving, confirming and removing are server
 * commands. Each command is followed by a reload, which brings the
 * table of the new revision; a publish answers before its reload ends, so its review opens at
 * once, and confirming waits for that reload.
 */
export function createServerSpreadsheets(
  client: HttpClient,
  store: LocalStore,
  reload: () => Promise<void>,
  cache: TableCache,
  sender: StoredFileSender = createStoredFileSender(client),
  unlisted: UnlistedDocuments = createUnlistedDocuments(),
) {
  const sourcesFor = (kind: Kind, profile: PreparationProfile) =>
    createPendingSpreadsheetSources(
      {
        ...profile,
        progress: READING_PROGRESS,
        extensions: WORKBOOK_EXTENSIONS,
        maxBytes: SPREADSHEET_MAX_BYTES,
        invalidFile: INVALID_FILE[kind],
      },
      serverReader(client, kind, profile, sender),
    );
  const sources = {
    OE: sourcesFor("OE", OE_PREPARATION),
    OFFER: sourcesFor("OFFER", OFFER_PREPARATION),
  };

  /** The reload after the last publish, which goes on after its review opened. */
  let reloadAfterPublish: Promise<void> = Promise.resolve();

  /**
   * Runs a command; a refusal because the document or its Pengadaan changed reloads too. A
   * publish answers before its reload ends, so its review opens at once (`reloadAfterPublish`).
   */
  async function settle<T>(
    command: () => Promise<T>,
    words: (error: unknown) => unknown,
    { waitForReload = true } = {},
  ) {
    try {
      const result = await command();
      const reloaded = reload().catch(() => undefined);
      if (waitForReload) await reloaded;
      else reloadAfterPublish = reloaded;
      return result;
    } catch (error) {
      if (
        error instanceof ServerError &&
        // A Draft started elsewhere closes the OE upload; the reload shows it.
        ["STALE_REVISION", "DOCUMENT_REMOVED", "DOCUMENT_REPLACED", "OE_WORKSPACE_DRAFT"].includes(
          error.code,
        )
      )
        await reload().catch(() => undefined);
      throw words(error);
    }
  }

  /**
   * Writes a document the server answered with, when a reload has not brought it in yet, and
   * marks the one it replaced as the server did.
   */
  function keep(document: ServerSpreadsheet, table: ServerTable, replaced?: string) {
    store.transaction(() => {
      const index = store.state.documents.findIndex((d) => d.id === document.id);
      if (index >= 0) return;
      const record = toSpreadsheetRecord(document, table);
      store.state.documents.unshift(record);
      const old = store.state.documents.find((d) => d.id === replaced);
      if (old && !old.supersededBy) old.supersededBy = document.id;
      unlisted.keep(copy(record), replaced);
      store.emit();
    });
    return store.state.documents.find((d) => d.id === document.id)!;
  }

  async function publish(
    kind: Kind,
    input: {
      pendingId: string;
      sheetId: string;
      procurementId: string;
      vendorId?: string;
      replacement?: { id: string; revision: number };
    },
  ) {
    const pending = sources[kind];
    const original = pending.get(input.pendingId);
    const sheet = original?.sheets.find((s) => s.id === input.sheetId);
    if (!original || !sheet)
      throw new DomainError(
        "NOT_FOUND",
        kind === "OE"
          ? "Pembacaan OE tidak ditemukan. Unggah kembali."
          : "Pembacaan penawaran tidak ditemukan. Unggah kembali.",
      );
    const save = (named: Record<string, unknown>) =>
      client.request(`/procurements/${encodeURIComponent(input.procurementId)}/spreadsheets`, {
        method: "POST",
        body: {
          role: kind === "OE" ? "OE" : "VENDOR_BID",
          ...(input.vendorId ? { vendor_id: input.vendorId } : {}),
          ...(input.replacement
            ? {
                replaces: {
                  document_id: input.replacement.id,
                  expected_revision: input.replacement.revision,
                },
              }
            : {}),
          filename: original.name,
          ...named,
        },
        read: (value) => {
          const read = readServerSpreadsheet(value);
          if (!read) throw new Error("Not a spreadsheet");
          return read;
        },
      });
    const { upload } = original;
    const document = await settle(
      () =>
        // A Folder Pengadaan file is already on the server: only which one, and the bytes read.
        original.stored
          ? save({
              drive_file: { id: original.stored.driveFileId, sha256: original.sha256 },
              sheet,
            })
          : // A stored upload the reader read: the server takes the table from its reading.
            upload
            ? sender.withStoredFile(
                { bytes: original.bytes, filename: original.name, kind: "SPREADSHEET" },
                (stored) => save({ stored_file: stored, sheet_id: sheet.id }),
                { known: upload },
              )
            : // A workbook in PRISM's own layout, read in the browser: its table goes with it.
              sender.withStoredFile(
                { bytes: original.bytes, filename: original.name, kind: "SPREADSHEET" },
                (stored) => save({ stored_file: stored, sheet }),
              ),
      (error) =>
        worded(error, SAVE_READING_MESSAGES, UPLOAD_MESSAGES[kind], SHARED_UPLOAD_MESSAGES),
      { waitForReload: false },
    );
    pending.release(input.pendingId);
    // The reload after this publish lists it: nothing is put back after that.
    void reloadAfterPublish.then(() => unlisted.forget(document.id));
    const table = { revision: document.revision, candidate: copy(sheet) };
    // A table the server took from its reading is read back by the reload.
    if (!upload) cache.remember(document.id, table);
    return toDocument(copy(keep(document, table, input.replacement?.id)));
  }

  async function saveAndConfirm(
    kind: Kind,
    input: {
      documentId: string;
      expectedRevision: number;
      edits: SpreadsheetEdit[];
      acknowledged: boolean;
    },
  ) {
    // The row ids as read, and the table the server took, come with the reload after publishing.
    await reloadAfterPublish;
    const record = serverSpreadsheet(store, input.documentId);
    const table = kind === "OE" ? record?.ownerEstimate : record?.offerSpreadsheet;
    if (!record || record.kind !== kind || !table)
      throw new DomainError(
        "WRONG_KIND",
        kind === "OE"
          ? "Data tabel OE belum tersedia. Unggah ulang berkas OE."
          : "Tabel penawaran belum tersedia. Baca ulang berkas XLSX.",
      );
    // The page's own checks first, with its own words; the server checks again.
    ensureCurrentDocument(record);
    const reviewed = applySpreadsheetEdits(table.reviewed ?? table.candidate, input.edits);
    const issues = spreadsheetIssues(reviewed);
    if (issues.length)
      throw new DomainError(
        kind === "OE" ? "OE_UNRESOLVED" : "SPREADSHEET_UNRESOLVED",
        issues[0].message,
      );
    if (table.candidate.warnings.length && !input.acknowledged)
      throw new DomainError("WARNING_REQUIRED", COMMAND_MESSAGES[kind].WARNING_REQUIRED);
    // The server names rows as read; the page's ids carry the document id.
    const asRead = new Map(cache.rowIds(record.id));
    const prefix = `${record.id}/`;
    const readId = (rowId: string) =>
      asRead.get(rowId) ?? (rowId.startsWith(prefix) ? rowId.slice(prefix.length) : rowId);
    const answer = await settle(
      () =>
        client.request(
          `${documentPath(record.procurementId, record.id)}/spreadsheet/confirmation`,
          {
            method: "POST",
            body: {
              expected_revision: input.expectedRevision,
              edits: input.edits.map((edit) => ({
                row_id: readId(edit.rowId),
                field: edit.field,
                value: edit.value,
              })),
              acknowledged: input.acknowledged,
            },
            read: (value) => readServerSpreadsheet(value),
          },
        ),
      (error) => worded(error, COMMAND_MESSAGES[kind], SHARED_COMMAND_MESSAGES),
    );
    const current = store.state.documents.find((d) => d.id === record.id)!;
    if (answer && current.revision < answer.revision)
      // The reload after the command failed: keep what the server answered.
      store.transaction(() => {
        current.revision = answer.revision;
        current.status = answer.status;
        current.acknowledged = answer.acknowledged;
        if (current.ownerEstimate) current.ownerEstimate.reviewed = reviewed;
        if (current.offerSpreadsheet)
          Object.assign(current.offerSpreadsheet, {
            reviewed,
            status: answer.status,
            acknowledged: answer.acknowledged,
          });
        store.emit();
      });
    return toDocument(copy(current));
  }

  /** Removal of an OE or a Rincian Penawaran; the server marks it and keeps the file. */
  async function remove(kind: Kind, procurementId: string, documentId: string, revision: number) {
    store.proc(procurementId);
    const record = serverSpreadsheet(store, documentId);
    if (
      !record ||
      record.procurementId !== procurementId ||
      record.kind !== kind ||
      (kind === "OFFER" &&
        !store.state.vendors.some(
          (v) => v.id === record.vendorId && v.procurementId === procurementId,
        ))
    )
      throw new DomainError("WRONG_SCOPE", COMMAND_MESSAGES[kind].WRONG_SCOPE);
    ensureCurrentDocument(record);
    await settle(
      () =>
        client.request(`${documentPath(procurementId, documentId)}?expected_revision=${revision}`, {
          method: "DELETE",
          read: (value) => readServerSpreadsheet(value),
        }),
      (error) => worded(error, COMMAND_MESSAGES[kind], SHARED_COMMAND_MESSAGES),
    );
  }

  const ownerEstimate: OwnerEstimatePort & { sources(): DocumentSource[] } = {
    sources: () => [],
    prepare: sources.OE.prepare,
    reportsSteps: true,
    release: sources.OE.release,
    publish: async (input) => {
      store.proc(input.procurementId);
      // Ganti OE names the OE and revision the page saw, as the browser runtime checks.
      validateOwnerEstimateReplacement(
        store.state.documents.find(
          (d) =>
            d.procurementId === input.procurementId &&
            d.kind === "OE" &&
            !d.supersededBy &&
            !d.removedAt,
        ),
        input.replacement,
      );
      return publish("OE", input);
    },
    saveAndConfirm: (input) => saveAndConfirm("OE", input),
  };
  const offerSpreadsheet: OfferSpreadsheetPort & { sources(): DocumentSource[] } = {
    sources: () => [],
    prepare: sources.OFFER.prepare,
    reportsSteps: true,
    maxBytes: SPREADSHEET_MAX_BYTES,
    release: sources.OFFER.release,
    publish: async (input) => {
      store.proc(input.procurementId);
      if (
        !store.state.vendors.some(
          (v) => v.id === input.vendorId && v.procurementId === input.procurementId,
        )
      )
        throw new DomainError("VENDOR_REQUIRED", "Pilih vendor pemilik penawaran.");
      return publish("OFFER", input);
    },
    saveAndConfirm: (input) => saveAndConfirm("OFFER", input),
  };
  return {
    ownerEstimate,
    offerSpreadsheet,
    removeOwnerEstimate: (procurementId: string, documentId: string, revision: number) =>
      remove("OE", procurementId, documentId, revision),
    removeOffer: (procurementId: string, documentId: string, revision: number) =>
      remove("OFFER", procurementId, documentId, revision),
  };
}
