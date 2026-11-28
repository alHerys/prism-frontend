import type { OwnerEstimatePort } from "../../modules/documents/application/owner-estimate-ports";
import type { OfferSpreadsheetPort } from "../../modules/documents/application/offer-spreadsheet-ports";
import type { DocumentSource } from "../../modules/documents/application/ports";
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
import { createPendingSpreadsheetSources } from "../local/documents/pending-spreadsheet-sources";
import type { LocalDocumentRecord } from "../local/state/state";
import type { LocalStore } from "../local/state/store";
import { ServerError, type HttpClient } from "./client";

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
  }
  strings(sheet.warnings);
  return sheet as unknown as SpreadsheetSheet;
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

/** The page's own words for refused commands; other refusals keep the shared client's text. */
const UPLOAD_MESSAGES: Record<Kind, Record<string, string>> = {
  OE: {
    DOCUMENT_TOO_LARGE: OE_PREPARATION.invalidFile,
    EMPTY_DOCUMENT: OE_PREPARATION.invalidFile,
    UNSUPPORTED_DOCUMENT: OE_PREPARATION.invalidFile,
    OWNER_ESTIMATE_EXISTS:
      "Pengadaan ini sudah memiliki OE. Gunakan Ganti OE untuk memperbaruinya.",
    STALE_REVISION: "OE telah berubah. Buka kembali dokumen terbaru sebelum menggantinya.",
    OE_WORKSPACE_DRAFT: "OE sedang disusun di OE Workspace.",
  },
  OFFER: {
    DOCUMENT_TOO_LARGE: OFFER_PREPARATION.invalidFile,
    EMPTY_DOCUMENT: OFFER_PREPARATION.invalidFile,
    UNSUPPORTED_DOCUMENT: OFFER_PREPARATION.invalidFile,
    VENDOR_NOT_FOUND: "Pilih vendor pemilik penawaran.",
  },
};
const UNREADABLE = "Berkas XLSX tidak dapat dibaca. Periksa berkas dan unggah kembali.";
export const SHARED_UPLOAD_MESSAGES: Record<string, string> = {
  DOCUMENT_TYPE_MISMATCH: UNREADABLE,
  DOCUMENT_UNREADABLE: UNREADABLE,
  DOCUMENT_LIMIT_EXCEEDED: UNREADABLE,
  ENCRYPTED_DOCUMENT: UNREADABLE,
  ENCRYPTED_OR_UNSUPPORTED_DOCUMENT: UNREADABLE,
  MACRO_DOCUMENT: UNREADABLE,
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
function worded(error: unknown, ...tables: Record<string, string>[]): unknown {
  if (!(error instanceof ServerError)) return error;
  const message = tables.map((table) => table[error.code]).find(Boolean);
  return message ? new ServerError(error.code, message, error.status, error.issues) : error;
}

/** Base64 of the original file, in slices so a 10 MiB workbook does not overflow the stack. */
export function base64(bytes: ArrayBuffer) {
  const view = new Uint8Array(bytes);
  let binary = "";
  for (let start = 0; start < view.length; start += 0x8000)
    binary += String.fromCharCode(...view.subarray(start, start + 0x8000));
  return btoa(binary);
}

/**
 * OE and Rincian Penawaran in the server runtime. The XLSX is still read in the browser
 * (`prepare`); publishing sends the original file and the chosen table, and saving, confirming
 * and removing are server commands. Each command is followed by a reload, which brings the
 * table of the new revision.
 */
export function createServerSpreadsheets(
  client: HttpClient,
  store: LocalStore,
  reload: () => Promise<void>,
  cache: TableCache,
) {
  const sources = {
    OE: createPendingSpreadsheetSources(OE_PREPARATION),
    OFFER: createPendingSpreadsheetSources(OFFER_PREPARATION),
  };

  /** Runs a command; a refusal because the document or its Pengadaan changed reloads too. */
  async function settle<T>(command: () => Promise<T>, words: (error: unknown) => unknown) {
    try {
      const result = await command();
      await reload().catch(() => undefined);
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

  /** Writes a document the server answered with, when a reload has not brought it in yet. */
  function keep(document: ServerSpreadsheet, table: ServerTable) {
    store.transaction(() => {
      const index = store.state.documents.findIndex((d) => d.id === document.id);
      if (index >= 0) return;
      store.state.documents.unshift(toSpreadsheetRecord(document, table));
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
    const document = await settle(
      () =>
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
            // A Folder Pengadaan file is already on the server: only which one, and the bytes read.
            ...(original.stored
              ? { drive_file: { id: original.stored.driveFileId, sha256: original.sha256 } }
              : { content: base64(original.bytes) }),
            sheet,
          },
          read: (value) => {
            const read = readServerSpreadsheet(value);
            if (!read) throw new Error("Not a spreadsheet");
            return read;
          },
        }),
      (error) => worded(error, UPLOAD_MESSAGES[kind], SHARED_UPLOAD_MESSAGES),
    );
    pending.release(input.pendingId);
    const table = { revision: document.revision, candidate: copy(sheet) };
    cache.remember(document.id, table);
    return toDocument(copy(keep(document, table)));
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
