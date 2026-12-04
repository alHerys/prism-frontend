import type {
  DocumentsGateway,
  DocumentProcessing,
} from "../../modules/documents/application/ports";
import type {
  A5ExtractionPort,
  A5PublicationPort,
  IntakeAssets,
} from "../../modules/documents/application/intake-ports";
import type { A5Candidate } from "../../modules/documents/domain/intake";
import { emptyA5, intakeWarnings } from "../../modules/documents/domain/intake";
import type { A5Values, CostComponents } from "../../modules/documents/domain/models";
import { a5Keys } from "../../modules/documents/domain/models";
import { validateCostComponents } from "../../modules/documents/domain/cost-components";
import { ensureCurrentDocument } from "../../modules/documents/domain/replacement";
import { reviewedDocument } from "../../modules/documents/domain/review";
import type { BinarySource, StoredFile } from "../../shared/kernel/binary-source";
import { DomainError, copy } from "../../shared/kernel/validation";
import { toDocument } from "../local/documents/document-mapping";
import { removeVendorDocument } from "../local/documents/documents";
import { createA5Publication, planA5Publication } from "../local/intake/intake-publication";
import type { LocalDocumentRecord, LocalState } from "../local/state/state";
import type { LocalStore } from "../local/state/store";
import { readA5Candidate, readCandidate } from "./a5-intelligence";
import { ServerError, type HttpClient } from "./client";
import type { ServerModule } from "./server-module";
import {
  createServerSpreadsheets,
  createTableCache,
  createUnlistedDocuments,
  readServerSpreadsheet,
  serverSpreadsheet,
  spreadsheetSources,
  toSpreadsheetRecord,
} from "./spreadsheets";
import type { ServerSpreadsheet } from "./spreadsheets";
import { createStoredFileSender, type StoredFileSender } from "./stored-files";

const MAX_BYTES = 10 * 1024 * 1024;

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

/** The Evaluator's figures as the server keeps them: TKDN as a ratio, blanks while unread. */
export interface ServerReview {
  revision: number;
  status: "REVIEW_REQUIRED" | "CONFIRMED";
  values: A5Values;
  warnings: { id: string; message: string }[];
}

/** A Form A5 as the server keeps it: the original file's identity, its candidate and review. */
export interface ServerDocument {
  id: string;
  procurementId: string;
  vendorId: string;
  name: string;
  sha256: string;
  uploadedAt: string;
  supersededBy?: string;
  removedAt?: string;
  /** Blank figures when the extraction failed; the Evaluator types them. */
  candidate: Omit<A5Candidate, "sha256">;
  review: ServerReview;
}

const amount = (value: unknown) => {
  // As long as the page and the server let a figure be typed (80 characters).
  if (typeof value !== "string" || value.length > 80 || !/^[0-9]+(\.[0-9]+)?$/.test(value))
    throw new Error("Invalid amount");
  return value;
};
const amounts = (value: unknown) => {
  const raw = object(value);
  return { domestic: amount(raw.domestic), foreign: amount(raw.foreign), total: amount(raw.total) };
};
const lines = (value: unknown) => {
  if (!Array.isArray(value)) throw new Error("Invalid lines");
  return value.map((line) => ({ name: text(object(line).name, 200), ...amounts(line) }));
};

/** The reviewed Komponen Biaya table; the page names Jumlah Nilai Penawaran `offerTotal`. */
function readTable(value: unknown): CostComponents {
  const raw = object(value);
  const printed = object(raw.printed);
  const table = {
    goods: lines(raw.goods),
    services: lines(raw.services),
    printed: {
      goods: amounts(printed.goods),
      services: amounts(printed.services),
      combined: amounts(printed.combined),
      offerTotal: amount(printed.offer_total),
    },
  };
  validateCostComponents(table);
  return table;
}

export function readReview(value: unknown): ServerReview {
  const raw = object(value);
  const revision = raw.revision;
  if (!Number.isInteger(revision) || Number(revision) < 1) throw new Error("Invalid revision");
  if (raw.status !== "REVIEW_REQUIRED" && raw.status !== "CONFIRMED")
    throw new Error("Invalid status");
  const figures = object(raw.values);
  const values = {} as A5Values;
  for (const key of a5Keys) {
    const figure = figures[key];
    values[key] = figure === null ? "" : amount(figure);
    if (key.startsWith("tkdn") && Number(values[key]) > 1) throw new Error("Invalid ratio");
  }
  if (raw.komponen_biaya !== null && raw.komponen_biaya !== undefined)
    values.komponen_biaya = readTable(raw.komponen_biaya);
  if (!Array.isArray(raw.warnings)) throw new Error("Invalid warnings");
  return {
    revision: Number(revision),
    status: raw.status,
    values,
    warnings: raw.warnings.map((warning) => {
      const w = object(warning);
      return { id: text(w.id, 64), message: text(w.message) };
    }),
  };
}

export function readServerDocument(value: unknown): ServerDocument | undefined {
  const raw = object(value);
  // OE and Rincian Penawaran have their own reader (spreadsheets.ts).
  if (raw.role !== "FORM_A5") return undefined;
  const sha256 = text(raw.sha256, 64);
  if (!/^[a-f0-9]{64}$/.test(sha256)) throw new Error("Invalid hash");
  const extraction = optional(raw.extraction, object);
  const warnings = extraction?.warnings ?? [];
  if (!Array.isArray(warnings) || warnings.some((w) => typeof w !== "string"))
    throw new Error("Invalid warnings");
  const read =
    extraction?.candidate === null || extraction?.candidate === undefined
      ? { vendorName: "", values: emptyA5(), sources: [], warnings: warnings as string[] }
      : readA5Candidate(extraction.candidate, warnings as string[]);
  const supersededBy = optional(raw.superseded_by, (v) => text(v, 64));
  const removedAt = optional(raw.removed_at, time);
  return {
    id: text(raw.id, 64),
    procurementId: text(raw.procurement_id, 64),
    vendorId: text(raw.vendor_id, 64),
    name: text(raw.original_filename, 255),
    sha256,
    uploadedAt: time(raw.uploaded_at),
    ...(supersededBy ? { supersededBy } : {}),
    ...(removedAt ? { removedAt } : {}),
    candidate: read,
    review: readReview(raw.review),
  };
}

/** Form A5, OE and Rincian Penawaran of the list, in the server's order (oldest first). */
function readDocuments(value: unknown) {
  const items = object(value).items;
  if (!Array.isArray(items)) throw new Error("Invalid list");
  return items.flatMap((item): (ServerDocument | ServerSpreadsheet)[] => {
    const document = readServerDocument(item) ?? readServerSpreadsheet(item);
    return document ? [document] : [];
  });
}
const isSpreadsheet = (
  document: ServerDocument | ServerSpreadsheet,
): document is ServerSpreadsheet => "kind" in document;

/** The server's Form A5 as the pages' record: status, revision, figures and warnings are the server's. */
export function toLocalRecord(document: ServerDocument): LocalDocumentRecord {
  const { review } = document;
  return {
    id: document.id,
    procurementId: document.procurementId,
    vendorId: document.vendorId,
    // The server's document id names the original file the review page opens.
    fixtureId: document.id,
    sha256: document.sha256,
    candidateVendorName: document.candidate.vendorName,
    name: document.name,
    kind: "FORM_A5",
    uploadedAt: document.uploadedAt,
    revision: review.revision,
    status: review.status,
    ...(document.supersededBy ? { supersededBy: document.supersededBy } : {}),
    ...(document.removedAt ? { removedAt: document.removedAt } : {}),
    candidate: copy(document.candidate.values),
    reviewed: copy(review.values),
    warnings: review.warnings.map((w) => w.message),
    acknowledged: review.status === "CONFIRMED",
    sources: copy(document.candidate.sources),
    groups: [],
    pairs: [],
    published: false,
  };
}

/**
 * Puts the server's documents into the browser store, newest first: Form A5, OE and Rincian
 * Penawaran as records of the pages, given in the server's order. OE Historis stay as they are;
 * the Bank Data OE module writes them.
 */
export function mergeServerDocuments(
  state: LocalState,
  documents: readonly (ServerDocument | LocalDocumentRecord)[],
) {
  state.documents = [
    ...[...documents]
      .reverse()
      .map((document) => ("kind" in document ? document : toLocalRecord(document))),
    ...state.documents.filter((d) => !SERVER_KINDS.includes(d.kind)),
  ];
}
const SERVER_KINDS: readonly string[] = ["FORM_A5", "OE", "OFFER"];

/** Where the page opens a document's original file. */
export const originalPath = (baseUrl: string, procurementId: string, documentId: string) =>
  `${baseUrl.replace(/\/$/, "")}/procurements/${encodeURIComponent(procurementId)}/documents/${encodeURIComponent(documentId)}/content`;

/** The page's own words for refused uploads; other refusals keep the shared client's text. */
const MESSAGES: Record<string, [code: string, message: string]> = {
  DOCUMENT_TOO_LARGE: ["TOO_LARGE", "Ukuran dokumen harus lebih dari 0 dan maksimal 10 MiB."],
  EMPTY_DOCUMENT: ["TOO_LARGE", "Ukuran dokumen harus lebih dari 0 dan maksimal 10 MiB."],
  UNSUPPORTED_DOCUMENT: ["UNSUPPORTED", "Pilih berkas PDF untuk jenis dokumen ini."],
  DOCUMENT_TYPE_MISMATCH: ["UNSUPPORTED", "Berkas bukan PDF yang valid."],
  DOCUMENT_UNREADABLE: ["UNREADABLE", "PDF rusak atau tidak dapat dibuka."],
  DOCUMENT_LIMIT_EXCEEDED: ["UNREADABLE", "PDF melebihi batas yang dapat dibaca."],
  ENCRYPTED_DOCUMENT: ["UNREADABLE", "PDF terkunci. Unggah PDF tanpa kata sandi."],
  INVALID_DOCUMENT_FILENAME: ["UNSUPPORTED", "Nama berkas tidak dapat dipakai. Ganti nama berkas."],
  FORM_A5_EXISTS: ["DUPLICATE", "Form A5 sudah tersedia. Gunakan penggantian dokumen vendor."],
  DUPLICATE_DOCUMENT: ["DUPLICATE", "PDF identik sudah terdaftar."],
  STALE_REVISION: [
    "STALE_REVISION",
    "A5 vendor telah berubah. Pilih kembali dokumen yang digunakan.",
  ],
  VENDOR_NOT_FOUND: ["VENDOR_REQUIRED", "Pilih vendor pemilik dokumen."],
  PROCUREMENT_NOT_FOUND: ["NOT_FOUND", "Pengadaan tidak ditemukan."],
  DUPLICATE_VENDOR: ["DUPLICATE", "Vendor sudah terdaftar. Pilih A5 yang digunakan."],
  DOCUMENT_STORAGE_FAILED: ["STORAGE", "Berkas belum dapat disimpan. Coba lagi."],
  ...Object.fromEntries(
    [
      "UPLOAD_MISMATCH",
      "STORED_FILE_MISMATCH",
      "INVALID_UPLOAD_PART",
      "INVALID_UPLOAD_REQUEST",
      "INVALID_STORED_FILE",
      "STORED_FILE_INCOMPLETE",
    ].map((code) => [code, ["STORAGE", "Berkas belum terkirim utuh. Coba lagi."]]),
  ),
};
/** The page's own words for refused review commands. */
const REVIEW_MESSAGES: Record<string, string> = {
  STALE_REVISION: "Data telah berubah. Buka kembali versi terbaru.",
  DOCUMENT_REMOVED: "Dokumen ini telah dihapus. Unggah dokumen baru untuk melanjutkan evaluasi.",
  DOCUMENT_REPLACED: "Dokumen ini telah diganti. Buka dokumen terbaru.",
  REVIEW_VERIFICATION_REQUIRED: "Verifikasi seluruh peringatan sebelum konfirmasi.",
  REVIEW_VALUES_REQUIRED: "Lengkapi kelima angka Form A5 sebelum konfirmasi.",
  INVALID_VALUE: "Nilai harus berupa angka desimal non-negatif.",
  PRINTED_TABLE: "Hanya Biaya Dalam Negeri dan Biaya Luar Negeri yang dapat dikoreksi.",
  INVALID_TABLE: "Tabel Komponen Biaya tidak sesuai bentuk Form A5.",
  RESOURCE_NOT_FOUND: "Dokumen tidak ditemukan.",
  DOCUMENT_CONFIRMED: "Dokumen ini sudah dikonfirmasi dan tidak dapat dibuang.",
};
function reviewRefusal(error: unknown): unknown {
  if (!(error instanceof ServerError)) return error;
  const message = REVIEW_MESSAGES[error.code];
  return message ? new ServerError(error.code, message, error.status, error.issues) : error;
}

function explained(error: unknown): unknown {
  if (!(error instanceof ServerError)) return error;
  const known = MESSAGES[error.code];
  return known ? new ServerError(known[0], known[1], error.status, error.issues) : error;
}

const SIZE_WORDS = "Ukuran dokumen harus lebih dari 0 dan maksimal 10 MiB.";

async function pdfBytes(file: BinarySource) {
  if (!file.name.toLowerCase().endsWith(".pdf"))
    throw new DomainError("UNSUPPORTED", "Pilih berkas PDF untuk jenis dokumen ini.");
  if (file.size <= 0 || file.size > MAX_BYTES) throw new DomainError("TOO_LARGE", SIZE_WORDS);
  return file.arrayBuffer();
}

/** The body and headers of a PDF route that names a stored upload (data-contracts §23.5). */
const namedPdf = (stored: StoredFile, name: string) => ({
  body: { stored_file: stored },
  headers: {
    "Content-Type": "application/json",
    "X-Document-Filename": encodeURIComponent(name),
  },
});

/**
 * Sends one PDF to a Vendor of a Pengadaan; the server reads it and keeps the original. The PDF
 * goes in parts as a stored upload, which the upload then names.
 */
function uploadFormA5(
  client: HttpClient,
  sender: StoredFileSender,
  input: {
    procurementId: string;
    vendorId: string;
    name: string;
    bytes: ArrayBuffer;
    replaces?: string;
  },
) {
  const query = new URLSearchParams({ role: "FORM_A5", vendor_id: input.vendorId });
  if (input.replaces) query.set("replaces", input.replaces);
  return sender
    .withStoredFile({ bytes: input.bytes, filename: input.name, kind: "PDF" }, (stored) =>
      client.request(
        `/procurements/${encodeURIComponent(input.procurementId)}/documents?${query}`,
        {
          method: "POST",
          ...namedPdf(stored, input.name),
          read: (value) => {
            const document = readServerDocument(value);
            if (!document) throw new Error("Not a Form A5");
            return document;
          },
        },
      ),
    )
    .catch((error: unknown) => {
      throw explained(error);
    });
}

/** Writes a document the server answered with, when a reload has not brought it in yet. */
function keep(store: LocalStore, document: ServerDocument, replaced?: string) {
  store.transaction(() => {
    const index = store.state.documents.findIndex((d) => d.id === document.id);
    const record = toLocalRecord(document);
    if (index >= 0) store.state.documents[index] = record;
    else store.state.documents.unshift(record);
    const old = store.state.documents.find((d) => d.id === replaced);
    if (old && !old.supersededBy) old.supersededBy = document.id;
    store.emit();
  });
  return store.state.documents.find((d) => d.id === document.id)!;
}

const documentPath = (procurementId: string, documentId: string) =>
  `/procurements/${encodeURIComponent(procurementId)}/documents/${encodeURIComponent(documentId)}`;

/** The figures and table as the server takes them: decimal text, TKDN as a ratio. */
function reviewBody(values: A5Values, expectedRevision: number) {
  const table = values.komponen_biaya;
  return {
    expected_revision: expectedRevision,
    values: Object.fromEntries(a5Keys.map((key) => [key, values[key]])),
    komponen_biaya: table
      ? {
          goods: table.goods.map(({ name, domestic, foreign, total }) => ({
            name,
            domestic,
            foreign,
            total,
          })),
          services: table.services.map(({ name, domestic, foreign, total }) => ({
            name,
            domestic,
            foreign,
            total,
          })),
          printed: {
            goods: table.printed.goods,
            services: table.printed.services,
            combined: table.printed.combined,
            offer_total: table.printed.offerTotal,
          },
        }
      : null,
  };
}

/** Review, confirmation and removal of one Form A5 on the server. */
function reviewCommands(client: HttpClient) {
  const send = (path: string, init: Omit<Parameters<HttpClient["request"]>[1], "read">) =>
    client
      .request(path, {
        ...init,
        read: (value) => {
          const document = readServerDocument(value);
          if (!document) throw new Error("Not a Form A5");
          return document;
        },
      })
      .catch((error: unknown) => {
        throw reviewRefusal(error);
      });
  return {
    save: (procurementId: string, documentId: string, values: A5Values, revision: number) =>
      send(`${documentPath(procurementId, documentId)}/review`, {
        method: "PUT",
        body: reviewBody(values, revision),
      }),
    /** Verifies the warnings the server lists for that revision, or none. */
    confirm: (procurementId: string, documentId: string, revision: number, verified: string[]) =>
      send(`${documentPath(procurementId, documentId)}/review/confirmation`, {
        method: "POST",
        body: { expected_revision: revision, verified_issue_ids: verified },
      }),
    warnings: (procurementId: string, documentId: string) =>
      client
        .request(`${documentPath(procurementId, documentId)}/review`, { read: readReview })
        .catch((error: unknown) => {
          throw reviewRefusal(error);
        }),
    /** Deletes an upload never confirmed, with its original file; the server answers 204. */
    discard: (procurementId: string, documentId: string, revision: number) =>
      client
        .request(
          `${documentPath(procurementId, documentId)}/discard?expected_revision=${revision}`,
          { method: "POST", read: () => undefined },
        )
        .catch((error: unknown) => {
          throw reviewRefusal(error);
        }),
    remove: (procurementId: string, documentId: string, revision: number) =>
      send(`${documentPath(procurementId, documentId)}?expected_revision=${revision}`, {
        method: "DELETE",
      }),
  };
}

/**
 * Per-Vendor upload in the server runtime. `process` checks the PDF and holds its bytes; the
 * gateway's `uploadDocument` sends them. Other kinds of document keep their browser services.
 */
export function createServerUploads(
  client: HttpClient,
  store: LocalStore,
  reload: () => Promise<void>,
  base: { processing: DocumentProcessing; gateway: DocumentsGateway },
  baseUrl = "/api",
  sheets?: Pick<ReturnType<typeof createServerSpreadsheets>, "removeOwnerEstimate" | "removeOffer">,
  sender: StoredFileSender = createStoredFileSender(client),
) {
  const pending = new Map<string, { name: string; bytes: ArrayBuffer }>();
  let sequence = 0;
  const processing: DocumentProcessing = {
    async process(file, kind, onProgress) {
      if (kind !== "FORM_A5") return base.processing.process(file, kind, onProgress);
      onProgress("Memeriksa berkas");
      const bytes = await pdfBytes(file);
      const id = `server-upload-${++sequence}`;
      pending.set(id, { name: file.name, bytes });
      onProgress("Membaca isi dokumen");
      return { id, name: file.name, path: "", kind };
    },
    availableSources: () => [
      ...base.processing.availableSources(),
      ...store.state.documents
        .filter((d) => d.kind === "FORM_A5" && d.fixtureId === d.id)
        .map((d) => ({
          id: d.id,
          name: d.name,
          path: originalPath(baseUrl, d.procurementId, d.id),
          kind: "FORM_A5" as const,
        })),
      ...spreadsheetSources(store, baseUrl),
    ],
  };
  const gateway: DocumentsGateway = {
    ...base.gateway,
    async uploadDocument(input) {
      if (input.kind !== "FORM_A5") return base.gateway.uploadDocument(input);
      const file = pending.get(input.sourceId);
      pending.delete(input.sourceId);
      if (!file) throw new DomainError("UNSUPPORTED", "Pilih berkas kembali.");
      store.proc(input.procurementId);
      if (
        !input.vendorId ||
        !store.state.vendors.some(
          (v) => v.id === input.vendorId && v.procurementId === input.procurementId,
        )
      )
        throw new DomainError("VENDOR_REQUIRED", "Pilih vendor pemilik dokumen.");
      const document = await uploadFormA5(client, sender, {
        procurementId: input.procurementId,
        vendorId: input.vendorId,
        name: input.name,
        bytes: file.bytes,
      });
      await reload().catch(() => undefined);
      return toDocument(copy(keep(store, document)));
    },
    async reviewDocument(id, values, expectedRevision) {
      const record = serverRecord(store, id);
      if (!record) return base.gateway.reviewDocument(id, values, expectedRevision);
      // The page's own checks first, with its own words; the server checks again.
      ensureCurrentDocument(record);
      reviewedDocument(toDocument(record), values);
      const document = await settle(() =>
        review.save(record.procurementId, id, values, expectedRevision),
      );
      return toDocument(copy(keep(store, document)));
    },
    async confirmDocument(id, expectedRevision, acknowledged = false) {
      const record = serverRecord(store, id);
      if (!record) return base.gateway.confirmDocument(id, expectedRevision, acknowledged);
      ensureCurrentDocument(record);
      const document = await settle(async () => {
        // Warnings change only with the revision, so these are the ones the Evaluator saw.
        const { warnings } = await review.warnings(record.procurementId, id);
        const verified = acknowledged ? warnings.map((w) => w.id) : [];
        return review.confirm(record.procurementId, id, expectedRevision, verified);
      });
      keep(store, document);
      return toDocument(copy(store.state.documents.find((d) => d.id === id)!));
    },
    async removeOwnerEstimate(procurementId, documentId, expectedRevision) {
      if (!sheets)
        return base.gateway.removeOwnerEstimate(procurementId, documentId, expectedRevision);
      await sheets.removeOwnerEstimate(procurementId, documentId, expectedRevision);
    },
    async removeVendorDocument(procurementId, documentId, expectedRevision) {
      if (sheets && serverSpreadsheet(store, documentId)?.kind === "OFFER")
        return sheets.removeOffer(procurementId, documentId, expectedRevision);
      const record = serverRecord(store, documentId);
      // A document still kept in the browser. HEA is the server's, so removing one does not
      // calculate it here, as the browser runtime's removal would.
      if (!record) return removeVendorDocument(store, procurementId, documentId, expectedRevision);
      if (record.procurementId !== procurementId)
        throw new DomainError(
          "WRONG_SCOPE",
          "Pilih Form A5 atau Rincian Penawaran milik vendor pengadaan ini.",
        );
      ensureCurrentDocument(record);
      const document = await settle(() =>
        review.remove(procurementId, documentId, expectedRevision),
      );
      keep(store, document);
    },
    async discardUpload(procurementId, documentId, expectedRevision) {
      const record = serverRecord(store, documentId) ?? serverSpreadsheet(store, documentId);
      if (!record) return base.gateway.discardUpload(procurementId, documentId, expectedRevision);
      if (record.procurementId !== procurementId)
        throw new DomainError("WRONG_SCOPE", "Pilih dokumen milik pengadaan ini.");
      ensureCurrentDocument(record);
      await settle(() => review.discard(procurementId, documentId, expectedRevision));
    },
  };
  const review = reviewCommands(client);
  /**
   * Runs one command and reloads after it. A refusal because the document changed reloads too,
   * so opening it again shows the version that won.
   */
  async function settle<T>(command: () => Promise<T>) {
    try {
      const document = await command();
      await reload().catch(() => undefined);
      return document;
    } catch (error) {
      if (
        error instanceof ServerError &&
        ["STALE_REVISION", "DOCUMENT_REMOVED", "DOCUMENT_REPLACED"].includes(error.code)
      )
        await reload().catch(() => undefined);
      throw error;
    }
  }
  return { processing, gateway };
}

/** A Form A5 kept on the server; documents of other kinds still live in the browser. */
const serverRecord = (store: LocalStore, id: string) =>
  store.state.documents.find((d) => d.id === id && d.kind === "FORM_A5" && d.fixtureId === d.id);

/**
 * Publishing a reviewed Form A5 from the drop area in the server runtime: a new Vendor is created
 * on the server, the PDF is uploaded to it, and its reviewed figures are saved and confirmed there.
 */
export function createServerA5Publication(
  client: HttpClient,
  store: LocalStore,
  reload: () => Promise<void>,
  assets: IntakeAssets,
  sender: StoredFileSender = createStoredFileSender(client),
): A5PublicationPort {
  const local = createA5Publication(store);
  return {
    existing: local.existing,
    async publish(procurementId, entry) {
      const { existing, current } = planA5Publication(store, procurementId, entry);
      const bytes = await assets.file(entry.source.id).arrayBuffer();
      const vendor =
        existing ??
        (await client
          .request(`/procurements/${encodeURIComponent(procurementId)}/vendors`, {
            method: "POST",
            body: { name: entry.vendorName.trim() },
            read: (value) => ({ id: text(object(value).id, 64) }),
          })
          .catch((error: unknown) => {
            throw explained(error);
          }));
      let document: ServerDocument;
      try {
        document = await uploadFormA5(client, sender, {
          procurementId,
          vendorId: vendor.id,
          name: entry.source.name,
          bytes,
          ...(current ? { replaces: current.id } : {}),
        });
      } catch (error) {
        // A Vendor created just now stays on the server; show it so the next try can target it.
        if (!existing) await reload().catch(() => undefined);
        throw error;
      }
      // The figures reviewed in the drop area, then the confirmation, as two server commands.
      try {
        const review = reviewCommands(client);
        const saved = await review.save(procurementId, document.id, entry.values, 1);
        const seen = new Set(entry.acknowledged ? intakeWarnings(entry) : []);
        // A Form A5 nothing could be read from (a Folder Pengadaan file the server could not
        // read): the page showed "belum terbaca" instead of the server's warning, and the
        // Evaluator typed the figures from the PDF before Simpan.
        if (!entry.candidate?.sources.length && !document.candidate.sources.length)
          for (const warning of document.candidate.warnings) seen.add(warning);
        // Only warnings the Evaluator saw in the drop area count as verified.
        const verified = saved.review.warnings.filter((w) => seen.has(w.message)).map((w) => w.id);
        document = await review.confirm(
          procurementId,
          document.id,
          saved.review.revision,
          verified,
        );
      } catch (error) {
        await reload().catch(() => undefined);
        throw error;
      }
      await reload().catch(() => undefined);
      keep(store, document, current?.id);
      return { documentId: document.id };
    },
  };
}

const EXTRACTION_MESSAGES: Record<string, string> = {
  DOCUMENT_TOO_LARGE: "Ukuran PDF maksimal 10 MiB.",
};

/**
 * Reads a Form A5 from the drop area through the shared client, so an ended session is noticed.
 * The time limit counts the reading alone, from when the PDF is stored.
 */
export function createServerA5Extraction(
  client: HttpClient,
  {
    sender = createStoredFileSender(client),
    timeout = 60000,
  }: { sender?: StoredFileSender; timeout?: number } = {},
): A5ExtractionPort {
  const controllers = new Map<string, AbortController>();
  return {
    cancel: (requestId) => controllers.get(requestId)?.abort(),
    async extract(file, requestId) {
      // Sending nothing could not be stored: the server would refuse it as empty.
      if (file.size <= 0) throw new DomainError("EXTRACTION_FAILED", SIZE_WORDS);
      const controller = new AbortController();
      controllers.set(requestId, controller);
      let timedOut = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const bytes = await file.arrayBuffer();
        if (controller.signal.aborted) throw new Error("Cancelled");
        // The PDF goes in parts as a stored upload; publishing it later finds it kept.
        return await sender.withStoredFile(
          { bytes, filename: file.name, kind: "PDF" },
          (stored) => {
            clearTimeout(timer);
            timer = setTimeout(() => {
              timedOut = true;
              controller.abort();
            }, timeout);
            return client.request("/form-a5/extractions", {
              method: "POST",
              ...namedPdf(stored, file.name),
              signal: controller.signal,
              read: readCandidate,
            });
          },
          { signal: controller.signal },
        );
      } catch (error) {
        if (error instanceof ServerError) {
          if (error.code === "INVALID_RESPONSE")
            throw new DomainError(
              "INVALID_EXTRACTION",
              "Hasil ekstraksi tidak valid. Coba lagi atau gunakan tambah vendor manual.",
            );
          const known = EXTRACTION_MESSAGES[error.code] ?? (MESSAGES[error.code]?.[1] as string);
          throw known ? new DomainError("EXTRACTION_FAILED", known) : error;
        }
        throw new DomainError(
          "EXTRACTION_FAILED",
          timedOut
            ? "Pembacaan PDF melewati batas waktu. Coba lagi."
            : "Ekstraksi belum berhasil. Pastikan backend aktif lalu coba lagi.",
        );
      } finally {
        clearTimeout(timer);
        controllers.delete(requestId);
      }
    },
  };
}

/**
 * Form A5, OE and Rincian Penawaran live on the server: per-Vendor upload, drop-area
 * publication and reading, OE and Rincian Penawaran with the table the browser read, the
 * original file the review page opens, and review, confirmation and removal.
 */
export function documentsServerModule(baseUrl = "/api"): ServerModule {
  // Tables of OE and Rincian Penawaran, kept per revision across reloads.
  const tables = createTableCache();
  const unlisted = createUnlistedDocuments();
  return {
    async load(client) {
      const documents = await client.request("/documents", { read: readDocuments });
      const loaded = await tables.load(client, documents.filter(isSpreadsheet));
      const records = documents.map((document) =>
        isSpreadsheet(document)
          ? toSpreadsheetRecord(document, loaded.get(document.id)!)
          : document,
      );
      // Read when the reload lands: a publish answered meanwhile is kept.
      return (state) => mergeServerDocuments(state, unlisted.around(records));
    },
    connect(services, { client, store, reload }) {
      const sender = createStoredFileSender(client);
      const sheets = createServerSpreadsheets(client, store, reload, tables, sender, unlisted);
      const uploads = createServerUploads(
        client,
        store,
        reload,
        { processing: services.processing, gateway: services.documentsGateway },
        baseUrl,
        sheets,
        sender,
      );
      return {
        ...services,
        ownerEstimate: sheets.ownerEstimate,
        offerSpreadsheet: sheets.offerSpreadsheet,
        processing: uploads.processing,
        documentsGateway: uploads.gateway,
        intake: {
          ...services.intake,
          extraction: createServerA5Extraction(client, { sender }),
          publication: createServerA5Publication(
            client,
            store,
            reload,
            services.intake.assets,
            sender,
          ),
        },
      };
    },
  };
}
